# Current architecture

All behavior here is verified from the working tree unless explicitly described as runtime evidence or a limitation. Source links are repository-relative; line anchors identify the audited snapshot and may move after implementation.

## Stack and component inventory

[Backend package manifest](../../Backend/package.json) declares Express 5, TypeScript, Prisma 7/PostgreSQL, LangChain core, LangGraph, undici, Zod, BullMQ and Redis. The frontend is JavaScript state stores and TSX templates compiled by esbuild, not a React interview component tree. Redis/BullMQ handles email/document jobs and lifecycle dispatch; interview inference itself runs synchronously in an HTTP request, not a durable interview job.

The model transport is a configurable `/chat/completions` API. It is not hardwired to Ollama or Qwen. Local `.env` selects compatible mode, localhost, `qwen3.5:9b`, reasoning effort `none`, 768 output tokens and `keep_alive=30m`; `AI_TIMEOUT_MS` is absent there and defaults to 90 seconds. These values were read without printing secrets. Ollama's inventory confirmed the configured model is installed; this does not prove every deployed backend uses it. TTS selects compatible Kokoro/`af_bella`; STT selects browser speech recognition. Kokoro reads saved question text, not a separate generated answer.

| Responsibility | Exact implementation |
| --- | --- |
| HTTP registration and shared controls | [app.ts:37](../../Backend/src/app.ts#L37), [authenticate.ts:14](../../Backend/src/middleware/authenticate.ts#L14), [security.ts](../../Backend/src/middleware/security.ts) |
| Target creation, frozen requirements and final completion | [assessment-target.service.ts:219](../../Backend/src/services/assessment-target.service.ts#L219), `prepareInTransaction`, `startAttempt`, `completeAttempt` |
| Admission and capacity | [scheduling.service.ts:28](../../Backend/src/services/scheduling.service.ts#L28), `eligibility`, `reserveOnDemand`, `createBooking` |
| Preflight, session, answer, recovery, review | [assessment-interaction.service.ts](../../Backend/src/services/assessment-interaction.service.ts), `preflight`, `startSession`, `respond`, `runSession`, `resumeSession`, `approveResults` |
| Public/admin interview endpoints | [assessment.routes.ts](../../Backend/src/routes/assessment.routes.ts), [assessment-session.routes.ts](../../Backend/src/routes/assessment-session.routes.ts) |
| Progress and conversation graph | [graph.ts:48](../../Backend/src/integrations/assessment-interview/graph.ts#L48), `assessmentGraph`, `Workflow`, `graphConfig` |
| Prompt, model call, strict output contract | [provider.ts:18](../../Backend/src/integrations/assessment-interview/provider.ts#L18), `interviewOutputSchema`, `interviewer.invoke`, `interviewRunnable` |
| Graph persistence | [checkpointer.ts:26](../../Backend/src/integrations/assessment-interview/checkpointer.ts#L26), `PrismaCheckpointSaver` |
| Expiry and accepted-answer grace | [assessment-lifecycle.service.ts:8](../../Backend/src/services/assessment-lifecycle.service.ts#L8), [assessment-processing.ts:4](../../Backend/src/services/assessment-processing.ts#L4) |
| Frontend state/retries | [assessment.js:3](../../Frontend/context/assessment.js#L3), `createAssessmentStore`, `load`, `action` |
| Assessment UI | [assessment-views.js:17](../../Frontend/context/assessment-views.js#L17), `connectedPreflight`, `connectedAssessment`, `connectedResults`; [assessments.tsx](../../Frontend/app/applicant/assessments/assessments.tsx) |
| Hardware, playback and dictation | [assessment-devices.js:4](../../Frontend/context/assessment-devices.js#L4), [assessment-speech.js:35](../../Frontend/context/assessment-speech.js#L35), [speech/providers.ts:68](../../Backend/src/integrations/speech/providers.ts#L68) |
| Frontend transport and event wiring | [api.js:14](../../Frontend/lib/api.js#L14), [app.js:295](../../Frontend/app/applicant/app.js#L295) |
| Human review UI | [admin/views.js:201](../../Frontend/app/admin/views.js#L201), [admin/store.js:228](../../Frontend/app/admin/store.js#L228) |
| Content administration | [assessment-session.routes.ts:173](../../Backend/src/routes/assessment-session.routes.ts#L173), [career-setup.service.ts:224](../../Backend/src/services/career-setup.service.ts#L224), [admin.service.ts](../../Backend/src/services/admin.service.ts) |
| Secondary development client | [assessment-dev.routes.ts](../../Backend/src/routes/assessment-dev.routes.ts), `src/web/assessment-dev/app.mjs`; not the primary applicant portal |
| Tests and diagnostic script | [unit/assessment-interaction.test.ts](../../Backend/tests/unit/assessment-interaction.test.ts), [workflow.test.ts:3545](../../Backend/tests/integration/workflow.test.ts#L3545), [assessment.test.js](../../Frontend/app/applicant/assessment.test.js), [assessment-speech.test.js](../../Frontend/app/applicant/assessment-speech.test.js), [check-assessment-provider.ts](../../Backend/scripts/check-assessment-provider.ts) |

`integrations/ai-assessment/contracts.ts` includes future planner/agent interfaces; these do not establish that a multi-agent planner, practical assessor, integrity agent or retrieval service runs today. The executed interviewer is the graph/provider path above.

## Existing architecture diagram

```mermaid
flowchart TD
  Admin[Admin content and result review] --> Content[Approved frameworks, blueprints and ordered scenarios]
  Candidate[Applicant portal] --> Auth[Express authentication, role, permission, MFA and CSRF checks]
  Auth --> Target[Target preparation and frozen requirements]
  Target --> Admission[Scheduled booking or immediate reservation]
  Admission --> Preflight[Identity, policy, device and consent checks]
  Preflight --> Session[Interaction service]
  Session --> AnswerDB[(Confirmed response and pending response pointer)]
  AnswerDB --> Lease[Session execution lease]
  Lease --> Graph[LangGraph scenario and follow-up workflow]
  Graph --> Adapter[Prompt and structured response validator]
  Adapter --> Model[Compatible model endpoint: local Qwen configuration]
  Graph <--> Checkpoints[(Prisma graph checkpoints and pending writes)]
  Graph --> Projection[Lease-checked conversation and evaluation transaction]
  Projection --> StateDB[(Session, messages and processed answers)]
  StateDB --> Candidate
  StateDB --> Admin
  Admin --> Final[Immutable final results and learning plan]
  Candidate --> Speech[Owned prompt TTS and consent-gated transcription]
  Speech --> Kokoro[Kokoro or configured speech provider]
  Clock[Lifecycle reconciliation and worker] --> StateDB
```

The checkpoint store and answer/conversation tables share PostgreSQL but **do not share one transaction per graph transition**. This distinction is central to recovery.

## Lifecycle, end to end

1. **Assignment/preparation.** The applicant selects a career, 1–3 industries and optional companies/qualifications. `prepareInTransaction` selects an active blueprint with approved CORE framework; merges latest applicable approved INDUSTRY/COMPANY/COURSE frameworks; takes the maximum threshold and sums weights for shared competencies. It creates one attempt per target and immutable requirement snapshots, then locks the target `PREPARED`.
2. **Admission.** Scheduled availability and immediate reservations use capacity and eligibility checks. Immediate admission checks model configuration and approved scenario coverage. `interviewer.ready()` checks configuration presence, not model health. Ordinary scheduled booking can precede scenario readiness; preflight can subsequently block it. Immediate reservations have a five-minute setup period; full duration starts on attempt entry.
3. **Preflight.** `preflight` returns readiness reasons, policy, device/consent guidance, speech configuration and any existing session ID. It does not disclose future scenarios or private criteria. Camera and microphone are required even for typed answers. Readiness is explicitly self-reported, not remote proctoring proof.
4. **Session creation.** `startSession` checks ownership, timing, approved content coverage, mode, devices and consent; reads approved scenarios in blueprint position order; starts the attempt; then creates a unique interaction session in a separate locked transaction. It freezes scenarios and policy at this point. Attempt preparation and scenario freezing therefore occur at different times. A failure between attempt start and session creation can leave a started attempt without an interaction.
5. **First question.** `present_scenario` concatenates static welcome text and the first approved scenario prompt. There is no initial LLM question-generation call. Later base scenarios also come directly from the approved bank.
6. **Submission.** The frontend requires review/confirmation, posts `promptId`, confirmed text, origin, device readiness, optional transcript ID and an idempotency key. No keystroke or partial transcript is evaluated. The service hashes immutable answer fields (excluding devices), checks ownership and current AI prompt, serializes by applicant/session locks, prevents a second pending answer and persists the answer plus pending pointer **before inference**.
7. **Classification/evaluation.** `runSession` claims a timed lease. The graph calls the adapter with current scenario/private criteria, related frozen requirements, selected career context and the full current-scenario conversation including this answer. The adapter validates JSON, classification/action compatibility, follow-up count and exact evaluation IDs. It does not independently establish semantic correctness of evidence or scores.
8. **Follow-up/assistance.** Ordinary technical follow-ups increment `followups`. Repeat/time/process assistance uses backend-generated text; wording clarification uses model text; none changes the technical counter or scenario cursor. First unrelated answer gets a fixed clarification; second unrelated answer completes that scenario. Explicit skip completes it, retaining earlier substantive evidence. The separate global response limit counts **all** submissions.
9. **Completion.** `COMPLETE` advances the server cursor by exactly one and resets per-scenario counters. The LLM cannot supply a new cursor, scenario ID, remaining count or final state. However, it decides substantive sufficiency within those bounds; no criterion-level sufficiency rule exists. Completed scenarios live in checkpoint cursor/evaluation state rather than separate scenario-completion records.
10. **Projection.** On graph success, the service verifies lease ownership and booking rules, persists messages with unique sequence/IDs, marks responses processed and clears pending state. It publishes `AWAITING_REVIEW` when graph work finishes. Proposed competency scores are rounded means across scenarios that evaluated that competency; prose evidence is concatenated/truncated to 4,000 characters.
11. **Final report.** `approveResults` invokes `completeAttempt`, which verifies complete requirement coverage, stores assessor-approved immutable scores, calculates weighted overall score and competency gaps, creates learning-plan items from frozen objectives/resources and completes the target/bookings. There is no separate LLM final-report-generation prompt. Admin can correct proposals; a privileged manual completion route also exists.
12. **Recovery.** Adapter/graph failures leave the confirmed response stored, set `INTERRUPTED`, and append an event. Frontend retains an in-memory original key/body and blocks new answers while uncertain. Reload reads saved state; resume processes the saved answer or resumes checkpoint work. Hard reload loses unsent draft and in-memory key, but a saved pending answer can still be recovered by session resume. Expiry limits processing recovery as discussed in F05.

## State ownership

| Decision | Current authority and limitation |
| --- | --- |
| A question begins | Backend selects initial/next approved scenario; validated LLM text supplies technical follow-up or wording clarification. |
| Applicant may answer | Frontend disables blocked controls; backend independently checks current prompt, session, window, devices and pending work. |
| An answer is final | Applicant explicit confirmation; immutable response persistence. Browser form prevents accidental unconfirmed submission; API requires `confirmed: true`, not proof of human intent. |
| Clarification needed | Model classifies meaning; graph applies one unrelated opportunity and special assistance behavior. |
| Follow-up allowed/count | Adapter validates model request against limit; graph increments counter. Transition node itself does not repeat every adapter semantic guard. |
| Evidence sufficient | Model's `COMPLETE` judgment, with structural/backend validation; no explicit criterion coverage gate. |
| Scenario/assessment advances | Graph increments by one; model cannot jump directly to an arbitrary scenario. All scenario positions must be traversed, but explicit skip/unrelated completion may leave insufficient evidence. |
| Time ends | Backend slot and lifecycle rules; frontend also checks local clock at render/action time. No continuously updated countdown was found in the primary client. |
| Results become final | Authorized human completion transaction, not the LLM. |

## Persistence and protection

[Prisma models:620](../../Backend/prisma/schema.prisma#L620) and [interaction models:726](../../Backend/prisma/schema.prisma#L726) define:

- `AssessmentAttempt` / `AssessmentRequirement`: frozen context, thresholds, weights and provenance; target/attempt/requirement immutability triggers exist in migrations.
- `AssessmentScenario` / `BlueprintScenario`: approved versioned prompt/private prose criteria, competency IDs, max follow-ups and ordered links.
- `AssessmentInteractionSession`: unique attempt and booking, status, frozen policy/scenarios, lease, pending response ID, provisional evaluation. No explicit aggregate version, current-question column or monotonic fencing epoch.
- `AssessmentResponse`: unique `(sessionId,idempotencyKey)`, payload hash, prompt ID, confirmed text, optional one-use transcript, processed timestamp. No explicit classification/receipt status/model-version columns; prompt and pending IDs are not modeled as full relational turn identities.
- `AssessmentConversationMessage`: unique `(sessionId,sequence)` and message UUID; messages are a projection of graph state.
- Transcriptions/corrections: original final text and confirmed correction, while raw server audio is transient.
- Checkpoints/writes: graph state serialized to database bytes; includes private criteria and evidence. Serialization is not encryption. Writes are outside the session projection transaction.
- Results/learning plan/audit/events: final human-approved evidence and resulting training work. No comprehensive interview retention workflow was found; the retention script reports document/auth counts only.

## External reference boundary

The persistence design is consistent with LangGraph's documented thread/checkpoint model; that documentation does not guarantee atomicity with independent application transactions. See [LangGraph persistence](https://docs.langchain.com/oss/javascript/langgraph/persistence). Ollama supports only a subset of the compatible API, so schema/extension support must be tested against the installed runtime: [Ollama compatibility](https://docs.ollama.com/api/openai-compatibility).
