import { z } from 'zod';

export const interviewStage = z.enum(['READY', 'SCHEDULED', 'RETRY', 'RECORDED']);
const interviewTime = z.object({
  scheduledAt: z.iso.datetime({ offset: true }),
  instructions: z.string().trim().min(3).max(1000),
});
// null means the administrator observed no previous interview.
export const scheduling = interviewTime.extend({ interviewId: z.uuid().nullable() }).strict();
export const retryScheduling = interviewTime.extend({ previousInterviewId: z.uuid() }).strict();
export const outcome = z
  .object({
    interviewId: z.uuid(),
    outcome: z.enum(['PASSED', 'FAILED']),
  })
  .strict();
