import { z } from 'zod';
import { prisma, userLock } from '../config/prisma.js';
import { requireCondition } from '../errors/app-error.js';
import { audit } from '../utils/audit.js';
import { notify } from './email.service.js';

export const directPaymentSchema = z
  .object({ reference: z.string().trim().min(2).max(150) })
  .strict();
const availableTrainer = {
  enabled: true,
  trainer: {
    status: 'APPROVED' as const,
    user: { status: 'ACTIVE' as const, roles: { some: { role: { name: 'TRAINER' } } } },
  },
};
const availableCourse = {
  OR: [{ courseId: null }, { course: { active: true, jobRole: { active: true } } }],
};
export async function browseTraining(search: string, page: number) {
  const where = {
    cancelledAt: null,
    startsAt: { gt: new Date() },
    skill: availableTrainer,
    AND: [availableCourse],
    ...(search
      ? {
          OR: [
            { course: { title: { contains: search, mode: 'insensitive' as const } } },
            { course: { jobRole: { title: { contains: search, mode: 'insensitive' as const } } } },
            { title: { contains: search, mode: 'insensitive' as const } },
            { skill: { competency: { name: { contains: search, mode: 'insensitive' as const } } } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.trainingSession.findMany({
      where,
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      take: 24,
      skip: (page - 1) * 24,
      // Meeting links are available only after payment verification.
      select: {
        id: true,
        courseId: true,
        course: { select: { title: true } },
        title: true,
        startsAt: true,
        endsAt: true,
        capacity: true,
        skill: {
          select: {
            competency: { select: { name: true } },
            trainer: { select: { user: { select: { legalName: true } } } },
          },
        },
        _count: { select: { enrollments: true } },
      },
    }),
    prisma.trainingSession.count({ where }),
  ]);
  return { items, total, page };
}
export async function myTraining(applicantId: string) {
  const rows = await prisma.trainingEnrollmentRequest.findMany({
    where: { applicantId },
    orderBy: { createdAt: 'desc' },
    include: {
      session: { include: { skill: { select: { competency: { select: { name: true } } } } } },
      assignment: {
        select: {
          progress: true,
          signedOffAt: true,
          performanceNotes: true,
          enrollments: { select: { attendance: true } },
        },
      },
    },
  });
  return rows.map(({ session, ...row }) => ({
    ...row,
    session: {
      id: session.id,
      title: session.title,
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      cancelledAt: session.cancelledAt,
      competency: session.skill.competency.name,
      ...(row.assignmentId ? { location: session.location } : {}),
    },
  }));
}
export async function requestTraining(applicantId: string, sessionId: string, reference: string) {
  return prisma.$transaction(async (tx) => {
    const session = await tx.trainingSession.findUnique({ where: { id: sessionId } });
    requireCondition(session, 404, 'SESSION_NOT_FOUND', 'Training session not found');
    // Same trainer lock as scheduling, cancellation and verified enrollments.
    await userLock(tx, session.trainerId);
    const current = await tx.trainingSession.findFirst({
      where: {
        id: sessionId,
        cancelledAt: null,
        startsAt: { gt: new Date() },
        skill: availableTrainer,
        AND: [availableCourse],
      },
    });
    requireCondition(
      current,
      409,
      'TRAINING_UNAVAILABLE',
      'Choose an upcoming available training session',
    );
    const count = await tx.trainingEnrollment.count({ where: { sessionId } });
    requireCondition(
      count < current.capacity,
      409,
      'TRAINING_CAPACITY',
      'This training session is full',
    );
    const key = { applicantId, sessionId };
    const existing = await tx.trainingEnrollmentRequest.findUnique({
      where: { applicantId_sessionId: key },
    });
    if (existing?.assignmentId) return existing;
    const request = await tx.trainingEnrollmentRequest.upsert({
      where: { applicantId_sessionId: key },
      create: { ...key, paymentReference: reference },
      update: { paymentReference: reference },
    });
    await audit(tx, applicantId, 'training.enrollment_requested', request.id);
    return request;
  });
}
export async function directTrainingRequests(page: number) {
  const where = {
    assignmentId: null,
    session: { cancelledAt: null, startsAt: { gt: new Date() } },
  };
  const [items, total] = await Promise.all([
    prisma.trainingEnrollmentRequest.findMany({
      where,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 50,
      skip: (page - 1) * 50,
      include: {
        applicant: {
          select: { legalName: true, profile: { select: { currentlyStudying: true } } },
        },
        session: { select: { title: true, startsAt: true } },
      },
    }),
    prisma.trainingEnrollmentRequest.count({ where }),
  ]);
  return { items, total, page };
}
export async function approveDirectTraining(actorId: string, requestId: string, reference: string) {
  await prisma.$transaction(async (tx) => {
    const initial = await tx.trainingEnrollmentRequest.findUnique({
      where: { id: requestId },
      include: { session: true },
    });
    requireCondition(initial, 404, 'REQUEST_NOT_FOUND', 'Training request not found');
    await userLock(tx, initial.session.trainerId);
    const request = await tx.trainingEnrollmentRequest.findUniqueOrThrow({
      where: { id: requestId },
      include: {
        applicant: {
          select: {
            email: true,
            status: true,
            emailVerifiedAt: true,
            roles: { include: { role: true } },
          },
        },
        session: true,
      },
    });
    if (request.assignmentId) return;
    requireCondition(
      request.applicant.status === 'ACTIVE' &&
        request.applicant.emailVerifiedAt &&
        request.applicant.roles.some((r) => r.role.name === 'APPLICANT'),
      409,
      'APPLICANT_UNAVAILABLE',
      'An active verified applicant is required',
    );
    const session = await tx.trainingSession.findFirst({
      where: {
        id: request.sessionId,
        cancelledAt: null,
        startsAt: { gt: new Date() },
        skill: availableTrainer,
        AND: [availableCourse],
      },
    });
    requireCondition(
      session,
      409,
      'TRAINING_UNAVAILABLE',
      'This training session is no longer available',
    );
    requireCondition(
      (await tx.trainingEnrollment.count({ where: { sessionId: session.id } })) < session.capacity,
      409,
      'TRAINING_CAPACITY',
      'This training session is full',
    );
    const assignment = await tx.trainingAssignment.create({
      data: {
        applicantId: request.applicantId,
        trainerId: session.trainerId,
        competencyId: session.competencyId,
      },
    });
    await tx.trainingEnrollment.create({
      data: {
        sessionId: session.id,
        assignmentId: assignment.id,
        paymentReference: reference,
        verifiedBy: actorId,
      },
    });
    await tx.trainingEnrollmentRequest.update({
      where: { id: request.id },
      data: { assignmentId: assignment.id },
    });
    await audit(tx, actorId, 'training.payment_verified', assignment.id, {
      sessionId: session.id,
      requestId,
    });
    await notify(
      tx,
      request.applicant.email,
      'Training enrollment confirmed',
      `${session.title}\nStarts: ${session.startsAt.toISOString()} (UTC)\nLocation: ${session.location}`,
    );
  });
}
