import { z } from 'zod';
import { prisma, userLock } from '../config/prisma.js';
import type { Prisma } from '../generated/prisma/client.js';
import { requireCondition } from '../errors/app-error.js';
import { audit } from '../utils/audit.js';
import { notify } from './email.service.js';
import {
  scheduling,
  retryScheduling,
  outcome,
  interviewStage,
} from '../validators/hiring.schema.js';
export { scheduling, retryScheduling, outcome } from '../validators/hiring.schema.js';

const pageSize = 25;
export const paging = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1) });
export const procurement = z.object({ reference: z.string().trim().min(2).max(150) }).strict();

export const interviewReady = {
  completedAt: { not: null },
  target: { status: 'COMPLETED', applicant: { status: 'ACTIVE', emailVerifiedAt: { not: null } } },
  results: {
    some: {},
    every: {
      OR: [{ gap: 0 }, { learningItem: { trainingAssignment: { signedOffAt: { not: null } } } }],
    },
  },
  learningPlan: {
    items: { every: { trainingAssignment: { is: { signedOffAt: { not: null } } } } },
  },
} satisfies Prisma.AssessmentAttemptWhereInput;

function pageOptions(page: number) {
  return { take: pageSize + 1, skip: (page - 1) * pageSize, orderBy: { id: 'asc' as const } };
}

function resultPage<T>(rows: T[], page: number) {
  return { rows: rows.slice(0, pageSize), page, hasMore: rows.length > pageSize };
}

function qualifiedFor(roleId?: string) {
  return {
    outcome: 'PASSED',
    attempt: {
      ...interviewReady,
      target: {
        ...interviewReady.target,
        jobRole: { active: true, ...(roleId ? { id: roleId } : {}) },
      },
    },
  } satisfies Prisma.MockInterviewWhereInput;
}

export async function findRoles(search: string) {
  return prisma.jobRole.findMany({
    where: { active: true, title: { contains: search, mode: 'insensitive' } },
    select: { id: true, title: true },
    orderBy: { title: 'asc' },
    take: 50,
  });
}

export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => `${Array.from(part)[0]?.toUpperCase()}.`)
    .join(' ');
}

const verifiedAssessment = {
  results: { select: { gap: true, requirement: { select: { name: true } } } },
} satisfies Prisma.AssessmentAttemptSelect;

function assessmentSummary(attempt: { results: { gap: number; requirement: { name: string } }[] }) {
  return {
    verifiedSkills: [...new Set(attempt.results.map((row) => row.requirement.name))].sort(),
    assessmentStatus: attempt.results.some((row) => row.gap > 0)
      ? 'Upskilling and mock interview passed'
      : 'Initial assessment and mock interview passed',
  };
}

export async function shortlist(roleId: string, page: number) {
  const rows = await prisma.mockInterview.findMany({
    ...pageOptions(page),
    where: qualifiedFor(roleId),
    select: {
      id: true,
      attempt: {
        select: {
          ...verifiedAssessment,
          target: { select: { applicant: { select: { legalName: true } } } },
        },
      },
    },
  });
  return resultPage(
    rows.map(({ id, attempt }) => ({
      reference: id,
      initials: initials(attempt.target.applicant.legalName),
      ...assessmentSummary(attempt),
    })),
    page,
  );
}

export async function requestCandidate(employerId: string, interviewId: string) {
  await prisma.$transaction(async (tx) => {
    await userLock(tx, employerId);
    requireCondition(
      await tx.mockInterview.findFirst({
        where: { id: interviewId, ...qualifiedFor() },
        select: { id: true },
      }),
      404,
      'CANDIDATE_NOT_FOUND',
      'Candidate is unavailable',
    );
    const key = { employerId, interviewId };
    const existing = await tx.candidateAccess.findUnique({
      where: { employerId_interviewId: key },
    });
    if (existing) return;
    const row = await tx.candidateAccess.create({ data: key });
    await audit(tx, employerId, 'hiring.details_requested', row.id);
  });
}

export async function employerRequests(employerId: string, page: number) {
  const rows = await prisma.candidateAccess.findMany({
    ...pageOptions(page),
    where: { employerId, interview: qualifiedFor() },
    select: {
      id: true,
      interviewId: true,
      confirmedAt: true,
      interview: {
        select: {
          attempt: {
            select: {
              target: {
                select: {
                  applicant: { select: { legalName: true } },
                  jobRole: { select: { title: true } },
                },
              },
            },
          },
        },
      },
    },
  });
  return resultPage(
    rows.map((row) => ({
      id: row.id,
      candidateReference: row.interviewId,
      initials: initials(row.interview.attempt.target.applicant.legalName),
      role: row.interview.attempt.target.jobRole.title,
      approved: Boolean(row.confirmedAt),
    })),
    page,
  );
}

export async function candidateDetails(employerId: string, requestId: string) {
  const row = await prisma.candidateAccess.findFirst({
    where: { id: requestId, employerId, confirmedAt: { not: null }, interview: qualifiedFor() },
    select: {
      interview: {
        select: {
          attempt: {
            select: {
              ...verifiedAssessment,
              target: {
                select: {
                  applicant: {
                    select: {
                      legalName: true,
                      email: true,
                      phone: true,
                      profile: {
                        select: {
                          country: true,
                          region: true,
                          educationLevel: true,
                          institution: true,
                          discipline: true,
                          professionalStatus: true,
                          graduationYear: true,
                          summary: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  requireCondition(row, 404, 'DETAILS_UNAVAILABLE', 'Candidate details are unavailable');
  const { attempt } = row.interview;
  return { ...attempt.target.applicant, ...assessmentSummary(attempt) };
}

export async function adminRequests(page: number) {
  const rows = await prisma.candidateAccess.findMany({
    ...pageOptions(page),
    where: { confirmedAt: null, interview: qualifiedFor() },
    select: {
      id: true,
      requestedAt: true,
      employer: { select: { legalName: true, email: true } },
      interview: {
        select: {
          attempt: {
            select: {
              target: {
                select: {
                  jobRole: { select: { title: true } },
                  applicant: { select: { legalName: true } },
                },
              },
            },
          },
        },
      },
    },
  });
  return resultPage(rows, page);
}

export async function approveRequest(actorId: string, requestId: string, reference: string) {
  await prisma.$transaction(async (tx) => {
    const now = new Date();
    const result = await tx.candidateAccess.updateMany({
      where: { id: requestId, confirmedAt: null, interview: qualifiedFor() },
      data: { confirmedAt: now, confirmedBy: actorId, procurementReference: reference },
    });
    requireCondition(
      result.count,
      409,
      'REQUEST_UNAVAILABLE',
      'This request is no longer awaiting confirmation',
    );
    await audit(tx, actorId, 'hiring.procurement_confirmed', requestId);
  });
}

export async function grantEmployer(actorId: string, email: string) {
  await prisma.$transaction(async (tx) => {
    const user = await tx.user.findFirst({
      where: { email, status: 'ACTIVE', emailVerifiedAt: { not: null } },
      select: { id: true },
    });
    requireCondition(user, 404, 'ACCOUNT_NOT_FOUND', 'No active, verified account has that email');
    await userLock(tx, user.id);
    const role = await tx.role.findUniqueOrThrow({ where: { name: 'EMPLOYER' } });
    const key = { userId: user.id, roleId: role.id };
    await tx.userRole.upsert({ where: { userId_roleId: key }, create: key, update: {} });
    await audit(tx, actorId, 'hiring.employer_access_granted', user.id);
  });
}

export const publicInterviewSelect = {
  id: true,
  round: true,
  scheduledAt: true,
  instructions: true,
  outcome: true,
  recordedAt: true,
} satisfies Prisma.MockInterviewSelect;

export async function interviewQueue(page: number, stage: z.infer<typeof interviewStage>) {
  const mockInterviews: Prisma.MockInterviewListRelationFilter =
    stage === 'READY'
      ? { none: {} }
      : stage === 'SCHEDULED'
        ? { some: { outcome: null } }
        : stage === 'RETRY'
          ? {
              some: { outcome: 'FAILED' },
              none: { OR: [{ outcome: null }, { outcome: 'PASSED' }] },
            }
          : { some: { outcome: { not: null } }, none: { outcome: null } };
  const rows = await prisma.assessmentAttempt.findMany({
    ...pageOptions(page),
    where: {
      ...interviewReady,
      mockInterviews,
    },
    select: {
      id: true,
      mockInterviews: { select: publicInterviewSelect, orderBy: { round: 'desc' } },
      target: {
        select: {
          jobRole: { select: { title: true } },
          applicant: { select: { legalName: true } },
        },
      },
    },
  });
  return resultPage(
    rows.map(({ mockInterviews, ...row }) => ({
      ...row,
      mockInterview: mockInterviews[0] ?? null,
      mockInterviewHistory: mockInterviews,
    })),
    page,
  );
}

export async function scheduleInterview(
  actorId: string,
  attemptId: string,
  input: z.infer<typeof scheduling>,
) {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "AssessmentAttempt" WHERE id=${attemptId}::uuid FOR UPDATE`;
    const attempt = await tx.assessmentAttempt.findFirst({
      where: { id: attemptId, ...interviewReady },
      select: {
        mockInterviews: { select: publicInterviewSelect, orderBy: { round: 'desc' }, take: 1 },
        target: { select: { applicant: { select: { email: true } } } },
      },
    });
    const current = attempt?.mockInterviews[0];
    requireCondition(
      attempt && !current?.outcome && (current?.id ?? null) === input.interviewId,
      409,
      'INTERVIEW_NOT_READY',
      'This applicant is unavailable for scheduling',
    );
    const scheduledAt = new Date(input.scheduledAt);
    requireCondition(scheduledAt > new Date(), 422, 'INTERVIEW_DATE', 'Choose a future time');
    const data = { scheduledAt, instructions: input.instructions };
    const interview = current
      ? await tx.mockInterview.update({ where: { id: current.id }, data })
      : await tx.mockInterview.create({ data: { attemptId, round: 1, ...data } });
    await audit(tx, actorId, 'hiring.mock_interview_scheduled', attemptId, {
      interviewId: interview.id,
      round: interview.round,
    });
    await notify(
      tx,
      attempt.target.applicant.email,
      'Mock interview scheduled',
      `Your mock interview is scheduled for ${scheduledAt.toISOString()} (UTC).\n\n${input.instructions}`,
    );
  });
}

export async function retryInterview(
  actorId: string,
  attemptId: string,
  input: z.infer<typeof retryScheduling>,
) {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "AssessmentAttempt" WHERE id=${attemptId}::uuid FOR UPDATE`;
    const attempt = await tx.assessmentAttempt.findFirst({
      where: { id: attemptId, ...interviewReady },
      select: {
        mockInterviews: { select: publicInterviewSelect, orderBy: { round: 'desc' }, take: 1 },
        target: { select: { applicant: { select: { email: true } } } },
      },
    });
    const previous = attempt?.mockInterviews[0];
    requireCondition(
      attempt && previous?.id === input.previousInterviewId && previous.outcome === 'FAILED',
      409,
      'INTERVIEW_RETRY_UNAVAILABLE',
      'Refresh the queue. Only the latest failed mock interview can be retried.',
    );
    const scheduledAt = new Date(input.scheduledAt);
    requireCondition(scheduledAt > new Date(), 422, 'INTERVIEW_DATE', 'Choose a future time');
    const interview = await tx.mockInterview.create({
      data: {
        attemptId,
        round: previous.round + 1,
        scheduledAt,
        instructions: input.instructions,
      },
    });
    await audit(tx, actorId, 'hiring.mock_interview_retry_scheduled', attemptId, {
      previousInterviewId: previous.id,
      interviewId: interview.id,
      round: interview.round,
    });
    await notify(
      tx,
      attempt.target.applicant.email,
      'Mock interview retry scheduled',
      `Your mock interview retry (attempt ${interview.round}) is scheduled for ${scheduledAt.toISOString()} (UTC).\n\n${input.instructions}`,
    );
  });
}

export async function recordInterview(
  actorId: string,
  attemptId: string,
  input: z.infer<typeof outcome>,
) {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "AssessmentAttempt" WHERE id=${attemptId}::uuid FOR UPDATE`;
    const updated = await tx.mockInterview.updateMany({
      where: {
        attemptId,
        id: input.interviewId,
        scheduledAt: { lte: new Date() },
        outcome: null,
        attempt: interviewReady,
      },
      data: { outcome: input.outcome, recordedAt: new Date() },
    });
    requireCondition(
      updated.count,
      409,
      'INTERVIEW_NOT_COMPLETE',
      'Record an outcome after the scheduled interview',
    );
    await audit(tx, actorId, 'hiring.mock_interview_recorded', attemptId, {
      interviewId: input.interviewId,
      outcome: input.outcome,
    });
  });
}
