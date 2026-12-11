import { describe, it, expect, afterAll } from 'vitest';
import { prisma } from '../../src/config/prisma.js';
import {
  browseTraining,
  requestTraining,
  myTraining,
  directTrainingRequests,
  approveDirectTraining,
} from '../../src/services/direct-training.service.js';
import {
  recordAttendance,
  recordProgress,
  trainerTraining,
  cancelTrainingSession,
  saveTrainingSession,
} from '../../src/services/training.service.js';
import { updateProfile } from '../../src/services/applicant.service.js';
const suite = process.env.TEST_DATABASE_URL ? describe : describe.skip;
suite('direct paid training without an assessment', () => {
  afterAll(() => prisma.$disconnect());
  it('opens learning only after verified payment, preserves ownership and leaves recruitment untouched', async () => {
    const tag = crypto.randomUUID();
    const applicantRole = await prisma.role.upsert({
      where: { name: 'APPLICANT' },
      create: { name: 'APPLICANT' },
      update: {},
    });
    const trainerRole = await prisma.role.upsert({
      where: { name: 'TRAINER' },
      create: { name: 'TRAINER' },
      update: {},
    });
    const learner = await prisma.user.create({
      data: {
        email: `student-${tag}@example.test`,
        legalName: 'Current Student',
        emailVerifiedAt: new Date(),
        roles: { create: { roleId: applicantRole.id } },
        profile: { create: { consentVersion: 'test', currentlyStudying: true } },
      },
    });
    const other = await prisma.user.create({
      data: {
        email: `other-${tag}@example.test`,
        legalName: 'Other Student',
        emailVerifiedAt: new Date(),
        roles: { create: { roleId: applicantRole.id } },
      },
    });
    const trainer = await prisma.user.create({
      data: {
        email: `teacher-${tag}@example.test`,
        legalName: 'Approved Trainer',
        emailVerifiedAt: new Date(),
        roles: { create: { roleId: trainerRole.id } },
        trainerProfile: { create: { status: 'APPROVED' } },
      },
    });
    const competency = await prisma.competency.create({
      data: { code: tag, name: `Direct skill ${tag}`, description: 'Practical learning' },
    });
    await prisma.trainerSkill.create({
      data: { trainerId: trainer.id, competencyId: competency.id },
    });
    const start = new Date(Date.now() + 86400000),
      end = new Date(start.getTime() + 3600000);
    const session = await saveTrainingSession(trainer.id, {
      competencyId: competency.id,
      title: `Direct course ${tag}`,
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      capacity: 1,
      location: 'https://private-training.example.test/paid',
    });
    expect(await prisma.assessmentTarget.count({ where: { applicantId: learner.id } })).toBe(0);
    const catalogue = await browseTraining(tag, 1);
    expect(catalogue.items.map((row) => row.id)).toContain(session.id);
    expect(JSON.stringify(catalogue)).not.toContain(session.location);
    const request = await requestTraining(learner.id, session.id, 'student-reference');
    expect(await prisma.trainingEnrollment.count({ where: { sessionId: session.id } })).toBe(0);
    expect((await myTraining(learner.id))[0]?.session).not.toHaveProperty('location');
    expect(await myTraining(other.id)).toEqual([]);
    const updated = await requestTraining(learner.id, session.id, 'corrected-reference');
    expect(updated.id).toBe(request.id);
    expect((await directTrainingRequests(1)).items.some((row) => row.id === request.id)).toBe(true);
    const otherRequest = await requestTraining(other.id, session.id, 'other-reference');
    // Both requests are unverified. Concurrent verification cannot oversell the last place.
    const approvals = await Promise.allSettled([
      approveDirectTraining(trainer.id, request.id, 'verified-reference'),
      approveDirectTraining(trainer.id, otherRequest.id, 'verified-other'),
    ]);
    expect(approvals.filter((row) => row.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.trainingEnrollment.count({ where: { sessionId: session.id } })).toBe(1);
    const approved = await prisma.trainingEnrollmentRequest.findFirstOrThrow({
      where: { sessionId: session.id, assignmentId: { not: null } },
    });
    const pending = approved.id === request.id ? otherRequest : request;
    const mine = await myTraining(approved.applicantId);
    expect(mine[0]?.session.location).toBe(session.location);
    expect((await myTraining(pending.applicantId))[0]?.session).not.toHaveProperty('location');
    await approveDirectTraining(trainer.id, approved.id, 'duplicate-verification');
    expect(
      await prisma.trainingAssignment.count({ where: { applicantId: approved.applicantId } }),
    ).toBe(1);
    const assignmentId = approved.assignmentId!;
    expect(
      (await trainerTraining(trainer.id))[0]?.assignments.some(
        (row) =>
          row.id === assignmentId &&
          row.learningItem === null &&
          row.applicant?.id === approved.applicantId,
      ),
    ).toBe(true);
    await expect(
      recordProgress(other.id, assignmentId, {
        progress: 'COMPLETED',
        performanceNotes: 'Unauthorized',
      }),
    ).rejects.toMatchObject({ code: 'TRAINER_NOT_APPROVED' });
    await expect(
      recordProgress(trainer.id, assignmentId, {
        progress: 'COMPLETED',
        performanceNotes: 'Too early',
      }),
    ).rejects.toMatchObject({ code: 'TRAINING_NOT_FINISHED' });
    // Simulate the scheduled session having ended, then exercise ordinary delivery.
    await prisma.trainingSession.update({
      where: { id: session.id },
      data: { startsAt: new Date(Date.now() - 7200000), endsAt: new Date(Date.now() - 3600000) },
    });
    await recordAttendance(trainer.id, session.id, assignmentId, 'PRESENT');
    await recordProgress(trainer.id, assignmentId, {
      progress: 'COMPLETED',
      performanceNotes: 'Practical skills demonstrated',
    });
    expect((await myTraining(approved.applicantId))[0]?.assignment?.signedOffAt).not.toBeNull();
    expect(
      await prisma.assessmentTarget.count({
        where: { applicantId: { in: [learner.id, other.id] } },
      }),
    ).toBe(0);
    expect(
      await prisma.learningPlanItem.count({ where: { trainingAssignment: { id: assignmentId } } }),
    ).toBe(0);
    expect(
      await prisma.candidateAccess.count({
        where: { interview: { attempt: { target: { applicantId: approved.applicantId } } } },
      }),
    ).toBe(0);
    const profile = await updateProfile(learner.id, { currentlyStudying: false });
    expect(profile.profile?.currentlyStudying).toBe(false);
    const cancelled = await saveTrainingSession(trainer.id, {
      competencyId: competency.id,
      title: `Cancelled ${tag}`,
      startsAt: new Date(start.getTime() + 86400000).toISOString(),
      endsAt: new Date(end.getTime() + 86400000).toISOString(),
      capacity: 5,
      location: 'Room 2',
    });
    const cancelRequest = await requestTraining(learner.id, cancelled.id, 'payment-cancelled');
    await cancelTrainingSession(trainer.id, cancelled.id);
    await expect(
      approveDirectTraining(trainer.id, cancelRequest.id, 'verified'),
    ).rejects.toMatchObject({ code: 'TRAINING_UNAVAILABLE' });
    expect((await browseTraining(tag, 1)).items.map((row) => row.id)).not.toContain(cancelled.id);
  });
});
