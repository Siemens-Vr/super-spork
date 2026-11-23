import { z } from 'zod';
const text = (max: number) => z.string().max(max);
const numberText = text(16);
const skill = z
  .object({
    key: z.uuid(),
    competencyId: z.uuid().optional(),
    code: text(60),
    name: text(200),
    description: text(4000),
    weight: numberText,
    requiredScore: numberText,
    learningObjective: text(2000),
    learningResources: text(21000),
  })
  .strict();
const scenario = z
  .object({
    key: z.uuid(),
    scenarioId: z.uuid().optional(),
    code: text(60),
    title: text(200),
    prompt: text(6000),
    evaluationCriteria: text(6000),
    maxFollowups: numberText,
    competencyKeys: z.array(z.uuid()).max(30),
  })
  .strict();
export const setupSections = {
  career: z
    .object({ title: text(200), description: text(4000), industryIds: z.array(z.uuid()).max(10) })
    .strict(),
  skills: z.object({ title: text(200), rows: z.array(skill).max(100) }).strict(),
  assessment: z
    .object({
      title: text(200),
      durationMinutes: numberText,
      instructions: text(4000),
      language: text(20),
      allowText: z.boolean(),
      requiresAuthenticatedIdentity: z.boolean(),
      requiresAuthenticatedAcademic: z.boolean(),
      cameraPurpose: text(1000),
      accommodationInstructions: text(1000),
    })
    .strict(),
  scenarios: z.object({ rows: z.array(scenario).max(20) }).strict(),
  availability: z
    .object({
      mode: z.enum(['scheduled', 'on-demand']),
      requiresSupervision: z.boolean(),
      requiresEquipment: z.boolean(),
      onDemandCapacity: numberText,
      startsAt: text(30),
      endsAt: text(30),
      timezone: z.enum(['Africa/Nairobi', 'UTC']),
      capacity: numberText,
      minNoticeMinutes: numberText,
      maxHorizonDays: numberText,
      cancellationNoticeMinutes: numberText,
      rescheduleLimit: numberText,
    })
    .strict(),
};
export const setupDataSchema = z.object(setupSections).partial().strict();
export type SetupData = z.infer<typeof setupDataSchema>;
export const setupSaveSchema = z
  .object({
    version: z.number().int().min(0),
    section: z.enum(['career', 'skills', 'assessment', 'scenarios', 'availability']),
    value: z.unknown(),
    step: z.number().int().min(0).max(5),
  })
  .strict();
export const setupPublishSchema = z
  .object({ version: z.number().int().min(1), confirmed: z.literal(true) })
  .strict();
