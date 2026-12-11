import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  confirmedResponseSchema,
  browserTranscriptSchema,
  interactionPolicySchema,
  sessionStartSchema,
} from '../../src/validators/assessment-interaction.schema.js';
import { validateWav } from '../../src/integrations/speech/providers.js';
import {
  interviewer,
  type InterviewInput,
} from '../../src/integrations/assessment-interview/provider.js';
import { env } from '../../src/config/env.js';
const competencyId = '11111111-1111-4111-8111-111111111111';
const input: InterviewInput = {
  scenario: {
    id: '22222222-2222-4222-8222-222222222222',
    code: 'UNIT_SCENARIO',
    version: 1,
    title: 'Approved scenario',
    prompt: 'Explain a safe evidence-based diagnostic approach.',
    evaluationCriteria: 'Assess reasoning from evidence, never accent or confidence.',
    competencyIds: [competencyId],
    maxFollowups: 1,
    approved: true,
  },
  followups: 1,
  conversation: [
    { role: 'APPLICANT', text: 'The PLC input is 24 V; the target speed is 1500 rpm.' },
  ],
  requirements: [
    {
      competencyId,
      name: 'Engineering',
      description: 'Apply safe diagnostic reasoning.',
      requiredScore: 70,
    },
  ],
  context: { career: 'Mechatronics Engineer' },
};
const original = env.AI_PROVIDER;
afterEach(() => {
  vi.unstubAllGlobals();
  env.AI_PROVIDER = original;
});
describe('assessment interaction contracts', () => {
  it('requires explicit start and privacy confirmation', () => {
    expect(sessionStartSchema.safeParse({ confirmed: false }).success).toBe(false);
    expect(interactionPolicySchema.parse({}).cameraRequired).toBe(true);
    expect(interactionPolicySchema.safeParse({ cameraRequired: false }).success).toBe(false);
  });
  it('requires final reviewed voice responses and rejects partial transcripts', () => {
    expect(browserTranscriptSchema.safeParse({ text: 'PLC', isFinal: false }).success).toBe(false);
    expect(
      confirmedResponseSchema.safeParse({
        promptId: competencyId,
        devices: { camera: 'READY', microphone: 'READY', speakerConfirmed: false },
        origin: 'VOICE',
        confirmed: true,
        text: 'PLC input 24 V',
      }).success,
    ).toBe(false);
    expect(
      confirmedResponseSchema.safeParse({
        promptId: competencyId,
        devices: { camera: 'READY', microphone: 'READY', speakerConfirmed: false },
        origin: 'TEXT',
        confirmed: true,
        text: 'PLC input 24 V',
      }).success,
    ).toBe(true);
  });
  it('validates WAV signatures and PCM duration from the actual bytes', () => {
    const b = Buffer.alloc(32044);
    b.write('RIFF');
    b.writeUInt32LE(32036, 4);
    b.write('WAVEfmt ', 8);
    b.writeUInt32LE(16, 16);
    b.writeUInt16LE(1, 20);
    b.writeUInt16LE(1, 22);
    b.writeUInt32LE(16000, 24);
    b.writeUInt32LE(32000, 28);
    b.writeUInt16LE(2, 32);
    b.writeUInt16LE(16, 34);
    b.write('data', 36);
    b.writeUInt32LE(32000, 40);
    expect(validateWav(b)).toBe(1000);
    expect(() => validateWav(Buffer.from('pretend audio'))).toThrow();
    b.writeUInt32LE(64000, 40);
    expect(() => validateWav(b)).toThrow();
  });
  it('fails closed when no live AI provider is configured', async () => {
    env.AI_PROVIDER = 'disabled';
    await expect(interviewer.invoke(input)).rejects.toMatchObject({
      code: 'AI_PROVIDER_UNAVAILABLE',
    });
  });
  it('uses confirmed technical text and accepts a bounded structured evaluation', async () => {
    env.AI_PROVIDER = 'compatible';
    const response = {
      action: 'COMPLETE',
      responseKind: 'RELEVANT',
      message: 'Your technical response has been recorded.',
      evaluations: [
        {
          competencyId,
          score: 75,
          evidence:
            'The confirmed answer correctly identifies a PLC input and specifies voltage and speed units.',
        },
      ],
    };
    const mock = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ choices: [{ message: { content: JSON.stringify(response) } }] }),
        ),
      );
    vi.stubGlobal('fetch', mock);
    expect(await interviewer.invoke(input)).toEqual(response);
    const payload = JSON.parse(mock.mock.calls[0]![1].body as string);
    expect(payload.messages[1].content).toContain('24 V');
    expect(payload.messages[1].content).toContain('1500 rpm');
    expect(payload.messages[0].content).toContain('never assess accent');
    expect(payload.max_tokens).toBe(env.AI_MAX_OUTPUT_TOKENS);
    expect(payload.reasoning_effort).toBe(env.AI_REASONING_EFFORT);
    expect(payload.keep_alive).toBe(env.AI_KEEP_ALIVE);
    expect(JSON.parse(payload.messages[1].content).scenario).not.toHaveProperty('approved');
  });
  it('rejects token-truncated output even if its JSON happens to parse', async () => {
    env.AI_PROVIDER = 'compatible';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            choices: [
              {
                finish_reason: 'length',
                message: {
                  content: JSON.stringify({
                    action: 'FOLLOW_UP',
                    responseKind: 'RELEVANT',
                    message: 'Tell me more about the measurements.',
                    evaluations: [],
                  }),
                },
              },
            ],
          }),
        ),
      ),
    );
    await expect(interviewer.invoke(input)).rejects.toMatchObject({
      code: 'AI_PROVIDER_RESPONSE_INVALID',
    });
  });
  it('rejects unapproved competency IDs and excessive followups', async () => {
    env.AI_PROVIDER = 'compatible';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(
        async () =>
          new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      action: 'FOLLOW_UP',
                      responseKind: 'RELEVANT',
                      message: 'One more unrelated question would exceed the approved limit.',
                      evaluations: [],
                    }),
                  },
                },
              ],
            }),
          ),
      ),
    );
    await expect(interviewer.invoke(input)).rejects.toMatchObject({
      code: 'AI_PROVIDER_RESPONSE_INVALID',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    action: 'COMPLETE',
                    responseKind: 'RELEVANT',
                    message: 'Your response has been recorded.',
                    evaluations: [
                      {
                        competencyId: '33333333-3333-4333-8333-333333333333',
                        score: 80,
                        evidence: 'This is an unsupported competency and must be rejected.',
                      },
                    ],
                  }),
                },
              },
            ],
          }),
        ),
      ),
    );
    await expect(interviewer.invoke(input)).rejects.toMatchObject({
      code: 'AI_PROVIDER_RESPONSE_INVALID',
    });
  });
  it('does not fabricate a response after a transport failure', async () => {
    env.AI_PROVIDER = 'compatible';
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('connection failed')));
    await expect(interviewer.invoke(input)).rejects.toMatchObject({
      code: 'AI_PROVIDER_UNAVAILABLE',
    });
  });
});

describe('bounded processing of on-time confirmed responses', () => {
  it('permits only on-time accepted answers within the processing grace period', async () => {
    const { mayFinishAcceptedAnswer } = await import('../../src/services/assessment-processing.js');
    const endsAt = new Date('2026-11-13T16:15:00Z');
    const booking = { status: 'SCHEDULED', slot: { endsAt } };
    expect(
      mayFinishAcceptedAnswer(
        booking,
        { createdAt: new Date(endsAt.getTime() - 100) },
        new Date(endsAt.getTime() + 1000),
      ),
    ).toBe(true);
    expect(mayFinishAcceptedAnswer(booking, null, endsAt)).toBe(false);
    expect(mayFinishAcceptedAnswer(booking, { createdAt: endsAt }, endsAt)).toBe(false);
    expect(
      mayFinishAcceptedAnswer(
        { ...booking, status: 'CANCELLED' },
        { createdAt: new Date(endsAt.getTime() - 100) },
        endsAt,
      ),
    ).toBe(false);
    expect(
      mayFinishAcceptedAnswer(
        booking,
        { createdAt: new Date(endsAt.getTime() - 100) },
        new Date(endsAt.getTime() + env.AI_TIMEOUT_MS + 30000),
      ),
    ).toBe(false);
  });
});

describe('response relevance and explicit skips', () => {
  it('accepts an explicitly confirmed skip without imposing text or voice input', () => {
    expect(
      confirmedResponseSchema.safeParse({
        promptId: competencyId,
        devices: { camera: 'READY', microphone: 'READY', speakerConfirmed: false },
        origin: 'SKIP',
        confirmed: true,
        text: 'I don’t know / Skip this scenario.',
      }).success,
    ).toBe(true);
    expect(
      confirmedResponseSchema.safeParse({
        promptId: competencyId,
        devices: { camera: 'READY', microphone: 'READY', speakerConfirmed: false },
        origin: 'SKIP',
        confirmed: true,
        text: 'Pretend this is a technical answer',
      }).success,
    ).toBe(false);
    expect(
      confirmedResponseSchema.safeParse({
        promptId: competencyId,
        devices: { camera: 'READY', microphone: 'READY', speakerConfirmed: false },
        origin: 'SKIP',
        confirmed: true,
        text: 'I don’t know / Skip this scenario.',
        transcriptionId: competencyId,
      }).success,
    ).toBe(false);
  });
  it('passes the clarification limit to the model and requires completion when forced', async () => {
    env.AI_PROVIDER = 'compatible';
    const fetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  action: 'FOLLOW_UP',
                  responseKind: 'UNRELATED',
                  message: 'Another repetitive question.',
                  evaluations: [],
                }),
              },
            },
          ],
        }),
      ),
    );
    vi.stubGlobal('fetch', fetcher);
    await expect(
      interviewer.invoke({ ...input, followups: 0, clarificationUsed: true, forceComplete: true }),
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_RESPONSE_INVALID' });
    const payload = JSON.parse(fetcher.mock.calls[0]![1].body as string);
    expect(JSON.parse(payload.messages[1].content).forceComplete).toBe(true);
    expect(payload.messages[0].content).toContain('Short technically valid answers');
    expect(payload.messages[0].content).toContain('never word count');
  });
});

describe('backend question synthesis', () => {
  it('sends the displayed text, configured model and female voice and requires real WAV bytes', async () => {
    const { speechProviders } = await import('../../src/integrations/speech/providers.js');
    const saved = {
      provider: env.TTS_PROVIDER,
      base: env.TTS_BASE_URL,
      model: env.TTS_MODEL,
      voice: env.TTS_VOICE,
    };
    env.TTS_PROVIDER = 'compatible';
    env.TTS_BASE_URL = 'http://localhost:8880/v1';
    env.TTS_MODEL = 'kokoro';
    env.TTS_VOICE = 'af_bella';
    const audio = Buffer.alloc(46);
    audio.write('RIFF');
    audio.write('WAVE', 8);
    const fetcher = vi.fn().mockResolvedValue(new Response(audio));
    vi.stubGlobal('fetch', fetcher);
    try {
      expect(
        await speechProviders.synthesize('Explain how you would isolate the PLC safely.'),
      ).toEqual(audio);
      expect(fetcher.mock.calls[0]![0]).toBe('http://localhost:8880/v1/audio/speech');
      expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toMatchObject({
        model: 'kokoro',
        voice: 'af_bella',
        input: 'Explain how you would isolate the PLC safely.',
        response_format: 'wav',
      });
      fetcher.mockResolvedValueOnce(Response.json({ error: 'not audio' }));
      await expect(speechProviders.synthesize('Question')).rejects.toMatchObject({
        code: 'TTS_RESPONSE_INVALID',
      });
    } finally {
      env.TTS_PROVIDER = saved.provider;
      env.TTS_BASE_URL = saved.base;
      env.TTS_MODEL = saved.model;
      env.TTS_VOICE = saved.voice;
    }
  });
});

describe('mandatory classification and ordinary interview assistance', () => {
  const mockOutput = (output: object) => {
    env.AI_PROVIDER = 'compatible';
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ choices: [{ message: { content: JSON.stringify(output) } }] }),
        ),
    );
  };
  it.each(['REPEAT_REQUEST', 'TIME_REQUEST', 'PROCESS_QUESTION'])(
    'accepts empty or omitted unused messages for %s without relaxing action or score checks',
    async (responseKind) => {
      for (const message of ['', undefined]) {
        mockOutput({
          action: 'FOLLOW_UP',
          responseKind,
          evaluations: [],
          ...(message !== undefined ? { message } : {}),
        });
        await expect(interviewer.invoke({ ...input, clarificationUsed: true })).resolves.toEqual({
          action: 'FOLLOW_UP',
          responseKind,
          message: '',
          evaluations: [],
        });
      }
      mockOutput({ action: 'COMPLETE', responseKind, message: '', evaluations: [] });
      await expect(interviewer.invoke(input)).rejects.toMatchObject({
        code: 'AI_PROVIDER_RESPONSE_INVALID',
      });
      mockOutput({
        action: 'FOLLOW_UP',
        responseKind,
        message: '',
        evaluations: [
          {
            competencyId,
            score: 0,
            evidence: 'Operational assistance must never produce a score.',
          },
        ],
      });
      await expect(interviewer.invoke(input)).rejects.toMatchObject({
        code: 'AI_PROVIDER_RESPONSE_INVALID',
      });
    },
  );
  it.each(['RELEVANT', 'CLARIFICATION_REQUEST'])(
    'still requires valid generated content for %s',
    async (responseKind) => {
      for (const message of ['', '   ', undefined, 'Short']) {
        mockOutput({
          action: 'FOLLOW_UP',
          responseKind,
          evaluations: [],
          ...(message !== undefined ? { message } : {}),
        });
        await expect(interviewer.invoke({ ...input, followups: 0 })).rejects.toMatchObject({
          code: 'AI_PROVIDER_RESPONSE_INVALID',
        });
      }
    },
  );
  it('keeps backend-authored assistance strict, typed and bounded', async () => {
    for (const extra of [
      { message: null },
      { message: 42 },
      { message: 'x'.repeat(2501) },
      { extra: true },
    ]) {
      mockOutput({
        action: 'FOLLOW_UP',
        responseKind: 'REPEAT_REQUEST',
        evaluations: [],
        ...extra,
      });
      await expect(interviewer.invoke(input)).rejects.toMatchObject({
        code: 'AI_PROVIDER_RESPONSE_INVALID',
      });
    }
  });
  it('retains completion score, evidence and exact competency coverage checks', async () => {
    const valid = {
      competencyId,
      score: 75,
      evidence: 'Confirmed safe diagnosis identifies the required measurement.',
    };
    for (const evaluations of [
      [{ ...valid, score: -1 }],
      [{ ...valid, score: 101 }],
      [{ ...valid, score: 70.5 }],
      [{ ...valid, evidence: '' }],
      [],
      [valid, valid],
      [{ ...valid, competencyId: '33333333-3333-4333-8333-333333333333' }],
    ]) {
      mockOutput({
        action: 'COMPLETE',
        responseKind: 'RELEVANT',
        message: 'This evidence has been recorded.',
        evaluations,
      });
      await expect(interviewer.invoke(input)).rejects.toMatchObject({
        code: 'AI_PROVIDER_RESPONSE_INVALID',
      });
    }
  });
  it('rejects absent or unknown response classifications instead of assuming relevance', async () => {
    const output = {
      action: 'COMPLETE',
      message: 'This response has been recorded.',
      evaluations: [
        { competencyId, score: 75, evidence: 'Confirmed evidence of safe diagnostic reasoning.' },
      ],
    };
    for (const classification of [undefined, 'UNKNOWN']) {
      mockOutput({ ...output, ...(classification ? { responseKind: classification } : {}) });
      await expect(interviewer.invoke(input)).rejects.toMatchObject({
        code: 'AI_PROVIDER_RESPONSE_INVALID',
      });
    }
  });
  it.each(['REPEAT_REQUEST', 'CLARIFICATION_REQUEST', 'TIME_REQUEST', 'PROCESS_QUESTION'])(
    'allows %s after both technical and unrelated-answer limits without an evaluation',
    async (responseKind) => {
      const output = {
        action: 'FOLLOW_UP',
        responseKind,
        message: 'Please continue with the same technical question.',
        evaluations: [],
      };
      mockOutput(output);
      await expect(
        interviewer.invoke({
          ...input,
          clarificationUsed: true,
          technicalPrompt: 'Which measurement would you take next?',
        }),
      ).resolves.toEqual(output);
      const call = vi.mocked(fetch).mock.calls[0]!;
      expect(
        JSON.parse(JSON.parse(String(call[1]!.body)).messages[1].content).technicalPrompt,
      ).toBe('Which measurement would you take next?');
    },
  );
  it('rejects assistance that completes a scenario or proposes a score', async () => {
    mockOutput({
      action: 'COMPLETE',
      responseKind: 'TIME_REQUEST',
      message: 'This must not finish the scenario.',
      evaluations: [{ competencyId, score: 0, evidence: 'There is no technical response here.' }],
    });
    await expect(interviewer.invoke(input)).rejects.toMatchObject({
      code: 'AI_PROVIDER_RESPONSE_INVALID',
    });
    mockOutput({
      action: 'FOLLOW_UP',
      responseKind: 'REPEAT_REQUEST',
      message: 'Please repeat the question safely.',
      evaluations: [{ competencyId, score: 0, evidence: 'Assistance must not be graded.' }],
    });
    await expect(interviewer.invoke(input)).rejects.toMatchObject({
      code: 'AI_PROVIDER_RESPONSE_INVALID',
    });
  });
});
