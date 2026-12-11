import { randomUUID } from 'node:crypto';
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { PrismaCheckpointSaver } from './checkpointer.js';
import {
  interviewRunnable,
  interviewOutputSchema,
  isAssistance,
  type InterviewOutput,
} from './provider.js';
import { requireCondition } from '../../errors/app-error.js';
import type { FrozenScenario } from '../../validators/assessment-interaction.schema.js';
export interface InterviewMessage {
  id: string;
  role: 'AI' | 'APPLICANT';
  text: string;
  scenarioIndex: number;
}
export interface Workflow {
  scenarios: FrozenScenario[];
  requirements: {
    id: string;
    competencyId: string;
    name: string;
    description: string;
    requiredScore: number;
    weight: number;
  }[];
  context: unknown;
  endsAt?: string;
  technicalPrompt?: string;
  cursor: number;
  followups: number;
  clarificationUsed?: boolean;
  relevantSeen?: boolean;
  messages: InterviewMessage[];
  response: { id: string; text: string; skip?: boolean } | null;
  processed: string[];
  evaluation: { competencyId: string; score: number; evidence: string }[];
  output: InterviewOutput | null;
  finished: boolean;
}
const state = Annotation.Root({ workflow: Annotation<Workflow>() });
const message = (
  role: 'AI' | 'APPLICANT',
  text: string,
  scenarioIndex: number,
): InterviewMessage => ({ id: randomUUID(), role, text, scenarioIndex });
export const assessmentGraph = new StateGraph(state)
  .addNode('present_scenario', ({ workflow: w }) => ({
    workflow: {
      ...w,
      technicalPrompt: w.scenarios[0]!.prompt,
      messages: [
        message(
          'AI',
          `Welcome. This assessment evaluates your technical reasoning and safe engineering practice. You may answer in text or confirm a speech transcript.\n\n${w.scenarios[0]!.prompt}`,
          0,
        ),
      ],
    },
  }))
  .addNode('ai_interviewer', async ({ workflow: w }) => {
    const scenario = w.scenarios[w.cursor]!;
    const requirements = w.requirements.filter((r) =>
      scenario.competencyIds.includes(r.competencyId),
    );
    const priorRelevant =
      w.relevantSeen ??
      w.messages.some((m) => m.role === 'APPLICANT' && m.scenarioIndex === w.cursor);
    if (w.response?.skip && !priorRelevant)
      return {
        workflow: {
          ...w,
          output: {
            action: 'COMPLETE' as const,
            responseKind: 'DECLINED' as const,
            message: 'This scenario has been skipped.',
            evaluations: requirements.map((r) => ({
              competencyId: r.competencyId,
              score: 0,
              evidence:
                'Insufficient evidence: the applicant explicitly skipped this scenario. Human assessor review is required.',
            })),
          },
        },
      };
    const output = await interviewRunnable.invoke({
      scenario,
      followups: w.followups,
      clarificationUsed: w.clarificationUsed ?? false,
      technicalPrompt:
        w.technicalPrompt ??
        w.messages.findLast((m) => m.role === 'AI' && m.scenarioIndex === w.cursor)?.text ??
        scenario.prompt,
      forceComplete: !!w.response?.skip,
      requirements: w.requirements.filter((r) => scenario.competencyIds.includes(r.competencyId)),
      context: w.context,
      conversation: [
        ...w.messages
          .filter((m) => m.scenarioIndex === w.cursor)
          .map((m) => ({ role: m.role, text: m.text })),
        { role: 'APPLICANT', text: w.response!.text },
      ],
    });
    const classified = interviewOutputSchema.safeParse(output);
    requireCondition(
      classified.success,
      503,
      'AI_PROVIDER_RESPONSE_INVALID',
      'The AI interviewer returned an invalid or missing response classification; your answer remains saved',
    );
    return { workflow: { ...w, output: classified.data } };
  })
  .addNode('followup_or_next_scenario', ({ workflow: w }) => {
    const classified = interviewOutputSchema.safeParse(w.output);
    requireCondition(
      classified.success,
      503,
      'AI_PROVIDER_RESPONSE_INVALID',
      'The AI interviewer returned an invalid or missing response classification; your answer remains saved',
    );
    const output = classified.data;
    const kind = w.response?.skip ? 'DECLINED' : output.responseKind;
    const technicalPrompt =
      w.technicalPrompt ??
      w.messages.findLast((m) => m.role === 'AI' && m.scenarioIndex === w.cursor)?.text ??
      w.scenarios[w.cursor]!.prompt;
    if (isAssistance(kind)) {
      requireCondition(
        output.action === 'FOLLOW_UP' && output.evaluations.length === 0,
        503,
        'AI_PROVIDER_RESPONSE_INVALID',
        'Assistance cannot complete or score a scenario',
      );
      let assistance: string;
      if (kind === 'REPEAT_REQUEST') assistance = technicalPrompt;
      else if (kind === 'TIME_REQUEST') {
        const seconds = w.endsAt
          ? Math.max(0, Math.ceil((Date.parse(w.endsAt) - Date.now()) / 1000))
          : null;
        assistance =
          seconds !== null && Number.isFinite(seconds)
            ? `You have ${Math.floor(seconds / 60)} minutes and ${seconds % 60} seconds remaining as of this reply. Your assessment deadline stays fixed; continue with the same question when ready.`
            : 'Your session overview shows the assessment end time. The deadline stays fixed; continue with the same question when ready.';
      } else if (kind === 'CLARIFICATION_REQUEST') assistance = output.message;
      else
        assistance =
          'You can read or replay the question, type or dictate your answer, then review and confirm it before submitting. A technical follow-up asks for missing evidence; assistance requests do not use that budget, and you can choose “I don’t know / Skip this scenario” to continue.';
      return {
        workflow: {
          ...w,
          technicalPrompt,
          messages: [
            ...w.messages,
            message('APPLICANT', w.response!.text, w.cursor),
            message('AI', assistance, w.cursor),
          ],
          processed: [...w.processed, w.response!.id],
          output: null,
        },
      };
    }
    const unclear = kind === 'UNRELATED';
    const canClarify = unclear && !w.clarificationUsed;
    const relevantSeen =
      (w.relevantSeen ??
        w.messages.some((m) => m.role === 'APPLICANT' && m.scenarioIndex === w.cursor)) ||
      kind === 'RELEVANT';
    if (canClarify)
      return {
        workflow: {
          ...w,
          messages: [
            ...w.messages,
            message('APPLICANT', w.response!.text, w.cursor),
            message(
              'AI',
              'Your response does not appear to address this scenario. Please describe your approach, or choose “I don’t know / Skip this scenario” to continue.',
              w.cursor,
            ),
          ],
          processed: [...w.processed, w.response!.id],
          clarificationUsed: true,
          relevantSeen,
          output: null,
        },
      };
    const complete =
      kind === 'DECLINED' || (unclear && !!w.clarificationUsed) || output.action === 'COMPLETE';
    const evaluations =
      complete && !relevantSeen
        ? w.requirements
            .filter((r) => w.scenarios[w.cursor]!.competencyIds.includes(r.competencyId))
            .map((r) => ({
              competencyId: r.competencyId,
              score: 0,
              evidence:
                'Insufficient evidence: no relevant technical response was provided after the clarification opportunity or explicit skip. Human assessor review is required.',
            }))
        : output.evaluations;
    const messages = [
      ...w.messages,
      message('APPLICANT', w.response!.text, w.cursor),
      ...(!complete ? [message('AI', output.message, w.cursor)] : []),
    ];
    const processed = [...w.processed, w.response!.id];
    if (!complete)
      return {
        workflow: {
          ...w,
          messages,
          processed,
          followups: w.followups + 1,
          technicalPrompt: output.message,
          relevantSeen,
          output: null,
        },
      };
    const cursor = w.cursor + 1,
      finished = cursor >= w.scenarios.length;
    messages.push(
      message(
        'AI',
        finished
          ? 'You have completed all scenarios. Your evidence will be reviewed before your final competency report is issued.'
          : w.scenarios[cursor]!.prompt,
        cursor,
      ),
    );
    return {
      workflow: {
        ...w,
        messages,
        processed,
        cursor,
        technicalPrompt: finished ? undefined : w.scenarios[cursor]!.prompt,
        finished,
        followups: 0,
        clarificationUsed: false,
        relevantSeen: false,
        evaluation: [...w.evaluation, ...evaluations],
        output: null,
      },
    };
  })
  .addConditionalEdges(START, ({ workflow: w }) =>
    !w.messages.length
      ? 'present_scenario'
      : w.response && !w.processed.includes(w.response.id)
        ? 'ai_interviewer'
        : END,
  )
  .addEdge('present_scenario', END)
  .addEdge('ai_interviewer', 'followup_or_next_scenario')
  .addEdge('followup_or_next_scenario', END)
  .compile({ checkpointer: new PrismaCheckpointSaver() });
export const graphConfig = (sessionId: string) => ({
  configurable: { thread_id: sessionId },
  durability: 'sync' as const,
});
