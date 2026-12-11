import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createServer } from 'node:http';
import * as OTPAuth from 'otpauth';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/prisma.js';
import { hashPassword } from '../../src/services/auth.service.js';
import { getAttempt } from '../../src/services/assessment-target.service.js';
import { decrypt } from '../../src/utils/crypto.js';
import {
  scheduleInterview,
  retryInterview,
  recordInterview,
  interviewQueue,
  shortlist,
  requestCandidate,
} from '../../src/services/hiring.service.js';

const suite = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const server = createServer(createApp());
const password = 'isolated hiring retry passphrase';
type Agent = ReturnType<typeof request.agent>;
let hash: string, adminId: string, administrator: Agent;
async function token(agent: Agent) {
  return (await agent.get('/api/v1/auth/csrf')).body.data.csrfToken as string;
}
async function user(role: string) {
  const record = await prisma.user.create({
    data: {
      email: `retry-${crypto.randomUUID()}@example.test`,
      legalName: 'Synthetic Candidate',
      passwordHash: hash,
      emailVerifiedAt: new Date(),
      roles: { create: { role: { connect: { name: role } } } },
    },
  });
  const agent = request.agent(server);
  const csrf = await token(agent);
  expect(
    (
      await agent
        .post('/api/v1/auth/login')
        .set('X-CSRF-Token', csrf)
        .send({ email: record.email, password })
    ).status,
  ).toBe(200);
  return { record, agent };
}
async function fixture() {
  const applicant = await user('APPLICANT');
  const role = await prisma.jobRole.create({
    data: { title: `Retry career ${crypto.randomUUID()}`, description: 'Synthetic career' },
  });
  const competency = await prisma.competency.create({
    data: { code: crypto.randomUUID(), name: 'Safety', description: 'Safe practice' },
  });
  const framework = await prisma.competencyFramework.create({
    data: { jobRoleId: role.id, version: 1, title: 'Safety framework', approved: true },
  });
  const blueprint = await prisma.assessmentBlueprint.create({
    data: {
      jobRoleId: role.id,
      frameworkId: framework.id,
      version: 1,
      title: 'Safety',
      durationMinutes: 30,
      instructions: 'Synthetic assessment',
    },
  });
  const target = await prisma.assessmentTarget.create({
    data: { applicantId: applicant.record.id, jobRoleId: role.id },
  });
  const attempt = await prisma.assessmentAttempt.create({
    data: { targetId: target.id, blueprintId: blueprint.id, contextSnapshot: {} },
  });
  const requirement = await prisma.assessmentRequirement.create({
    data: {
      attemptId: attempt.id,
      competencyId: competency.id,
      code: 'SAFETY',
      name: 'Safety',
      description: 'Safe practice',
      requiredScore: 80,
      weight: 100,
      sources: [],
      learningObjective: 'Practice',
    },
  });
  await prisma.assessmentTarget.update({
    where: { id: target.id },
    data: { status: 'PREPARED', lockedAt: new Date() },
  });
  await prisma.assessmentTarget.update({
    where: { id: target.id },
    data: { status: 'IN_PROGRESS' },
  });
  await prisma.assessmentCompetencyResult.create({
    data: {
      attemptId: attempt.id,
      requirementId: requirement.id,
      score: 90,
      gap: 0,
      evidence: 'Human reviewed evidence',
    },
  });
  await prisma.assessmentAttempt.update({
    where: { id: attempt.id },
    data: {
      startedAt: new Date(Date.now() - 60000),
      completedAt: new Date(),
      assessorId: adminId,
      overallScore: 90,
      completionKey: crypto.randomUUID(),
      completionHash: 'synthetic',
    },
  });
  await prisma.assessmentTarget.update({
    where: { id: target.id },
    data: { status: 'COMPLETED', completedAt: new Date() },
  });
  await prisma.learningPlan.create({
    data: { attemptId: attempt.id, status: 'COMPLETED', completedAt: new Date() },
  });
  return { applicant, role, attempt };
}
const future = () => ({
  scheduledAt: new Date(Date.now() + 3600000).toISOString(),
  instructions: 'Join the synthetic lab',
});
async function latest(attemptId: string) {
  return prisma.mockInterview.findFirstOrThrow({
    where: { attemptId },
    orderBy: { round: 'desc' },
  });
}
async function makeDue(id: string) {
  await prisma.mockInterview.update({
    where: { id },
    data: { scheduledAt: new Date(Date.now() - 60000) },
  });
}
async function failedFixture() {
  const f = await fixture();
  await scheduleInterview(adminId, f.attempt.id, { ...future(), interviewId: null });
  const first = await latest(f.attempt.id);
  await makeDue(first.id);
  await recordInterview(adminId, f.attempt.id, { interviewId: first.id, outcome: 'FAILED' });
  return { ...f, first: await latest(f.attempt.id) };
}

suite('mock interview retakes', () => {
  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    hash = await hashPassword(password);
    for (const name of ['ADMIN', 'APPLICANT', 'EMPLOYER'])
      await prisma.role.upsert({ where: { name }, create: { name }, update: {} });
    const role = await prisma.role.findUniqueOrThrow({ where: { name: 'ADMIN' } });
    const permission = await prisma.permission.upsert({
      where: { name: 'assessments.review' },
      create: { name: 'assessments.review' },
      update: {},
    });
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
      create: { roleId: role.id, permissionId: permission.id },
      update: {},
    });
    const admin = await user('ADMIN');
    adminId = admin.record.id;
    administrator = admin.agent;
    const setup = await administrator
      .post('/api/v1/auth/mfa/setup')
      .set('X-CSRF-Token', await token(administrator))
      .send({});
    expect(setup.status).toBe(200);
    const totp = OTPAuth.URI.parse(setup.body.data.provisioningUri) as OTPAuth.TOTP;
    expect(
      (
        await administrator
          .post('/api/v1/auth/mfa/verify')
          .set('X-CSRF-Token', await token(administrator))
          .send({ code: totp.generate() })
      ).status,
    ).toBe(200);
  });
  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await prisma.$disconnect();
  });
  it('preserves failed rounds, notifies the applicant and qualifies only a later pass', async () => {
    const f = await failedFixture(),
      attemptId = f.attempt.id;
    expect((await interviewQueue(1, 'RETRY')).rows.some((r) => r.id === attemptId)).toBe(true);
    const employer = await user('EMPLOYER');
    await expect(requestCandidate(employer.record.id, f.first.id)).rejects.toMatchObject({
      code: 'CANDIDATE_NOT_FOUND',
    });
    const noticeSince = new Date();
    const response = await administrator
      .post(`/api/v1/admin/hiring/interviews/${attemptId}/retry`)
      .set('X-CSRF-Token', await token(administrator))
      .send({ ...future(), previousInterviewId: f.first.id });
    expect(response.status).toBe(204);
    const second = await latest(attemptId);
    expect(second).toMatchObject({ round: 2, outcome: null });
    expect(second.id).not.toBe(f.first.id);
    expect(await prisma.mockInterview.findUnique({ where: { id: f.first.id } })).toEqual(f.first);
    expect((await shortlist(f.role.id, 1)).rows).toEqual([]);
    expect((await interviewQueue(1, 'RETRY')).rows.some((r) => r.id === attemptId)).toBe(false);
    const owned = await getAttempt(f.applicant.record.id, attemptId);
    expect(owned.mockInterview?.id).toBe(second.id);
    expect(owned.id).toBe(attemptId);
    expect(owned.overallScore).toBe(90);
    expect(owned.mockInterviewHistory.map((row) => row.outcome)).toEqual([null, 'FAILED']);
    await expect(getAttempt(employer.record.id, attemptId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    const notices = await prisma.notificationOutbox.findMany({
      where: { encryptedPayload: { not: null }, createdAt: { gte: noticeSince } },
    });
    const notice = notices
      .map(
        (row) =>
          JSON.parse(decrypt(row.encryptedPayload!)) as {
            to: string;
            subject: string;
            text: string;
          },
      )
      .find(
        (row) =>
          row.to === f.applicant.record.email &&
          row.subject.endsWith('Mock interview retry scheduled'),
      );
    expect(notice).toMatchObject({
      to: f.applicant.record.email,
      text: expect.stringContaining('attempt 2'),
    });
    await makeDue(second.id);
    expect(
      (
        await administrator
          .post(`/api/v1/admin/hiring/interviews/${attemptId}/outcome`)
          .set('X-CSRF-Token', await token(administrator))
          .send({ interviewId: second.id, outcome: 'PASSED' })
      ).status,
    ).toBe(204);
    expect((await shortlist(f.role.id, 1)).rows).toEqual([
      expect.objectContaining({ reference: second.id }),
    ]);
    await expect(
      recordInterview(adminId, attemptId, { interviewId: second.id, outcome: 'FAILED' }),
    ).rejects.toMatchObject({ code: 'INTERVIEW_NOT_COMPLETE' });
    await requestCandidate(employer.record.id, second.id);
    await expect(
      retryInterview(adminId, attemptId, { ...future(), previousInterviewId: second.id }),
    ).rejects.toMatchObject({ code: 'INTERVIEW_RETRY_UNAVAILABLE' });
    await expect(
      prisma.mockInterview.update({ where: { id: f.first.id }, data: { outcome: 'PASSED' } }),
    ).rejects.toThrow();
    await expect(prisma.mockInterview.delete({ where: { id: f.first.id } })).rejects.toThrow();
    expect(
      await prisma.auditLog.count({
        where: { resourceId: attemptId, action: 'hiring.mock_interview_retry_scheduled' },
      }),
    ).toBe(1);
  });
  it('serializes duplicate retries and refuses stale results, stale schedules and early outcomes', async () => {
    const f = await failedFixture(),
      attemptId = f.attempt.id;
    const input = { ...future(), previousInterviewId: f.first.id };
    const results = await Promise.allSettled([
      retryInterview(adminId, attemptId, input),
      retryInterview(adminId, attemptId, input),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(await prisma.mockInterview.count({ where: { attemptId } })).toBe(2);
    const second = await latest(attemptId);
    await expect(
      recordInterview(adminId, attemptId, { interviewId: f.first.id, outcome: 'PASSED' }),
    ).rejects.toMatchObject({ code: 'INTERVIEW_NOT_COMPLETE' });
    await expect(
      recordInterview(adminId, attemptId, { interviewId: second.id, outcome: 'PASSED' }),
    ).rejects.toMatchObject({ code: 'INTERVIEW_NOT_COMPLETE' });
    await expect(
      scheduleInterview(adminId, attemptId, { ...future(), interviewId: f.first.id }),
    ).rejects.toMatchObject({ code: 'INTERVIEW_NOT_READY' });
    await scheduleInterview(adminId, attemptId, { ...future(), interviewId: second.id });
    expect(await prisma.mockInterview.count({ where: { attemptId } })).toBe(2);
    await makeDue(second.id);
    const outcomes = await Promise.allSettled([
      recordInterview(adminId, attemptId, { interviewId: second.id, outcome: 'FAILED' }),
      recordInterview(adminId, attemptId, { interviewId: second.id, outcome: 'FAILED' }),
    ]);
    expect(outcomes.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    await retryInterview(adminId, attemptId, { ...future(), previousInterviewId: second.id });
    const third = await latest(attemptId);
    expect(third.round).toBe(3);
    expect(
      (await getAttempt(f.applicant.record.id, attemptId)).mockInterviewHistory.map(
        (r) => r.outcome,
      ),
    ).toEqual([null, 'FAILED', 'FAILED']);
    expect((await shortlist(f.role.id, 1)).rows).toEqual([]);
    await expect(
      prisma.mockInterview.create({
        data: { attemptId, round: 4, ...future(), scheduledAt: new Date(future().scheduledAt) },
      }),
    ).rejects.toThrow();
  });
  it('requires admin MFA, review permission, CSRF, valid future dates and current readiness', async () => {
    const f = await failedFixture(),
      path = `/api/v1/admin/hiring/interviews/${f.attempt.id}/retry`;
    const body = { ...future(), previousInterviewId: f.first.id };
    expect((await request(server).get('/api/v1/admin/hiring/interviews?stage=RETRY')).status).toBe(
      401,
    );
    expect(
      (
        await f.applicant.agent
          .post(path)
          .set('X-CSRF-Token', await token(f.applicant.agent))
          .send(body)
      ).status,
    ).toBe(403);
    const withoutMfa = await user('ADMIN');
    expect(
      (
        await withoutMfa.agent
          .post(path)
          .set('X-CSRF-Token', await token(withoutMfa.agent))
          .send(body)
      ).body.error.code,
    ).toBe('MFA_REQUIRED');
    expect((await administrator.post(path).send(body)).body.error.code).toBe('CSRF_INVALID');
    expect(
      (
        await administrator
          .post(path)
          .set('X-CSRF-Token', await token(administrator))
          .send({ ...body, scheduledAt: new Date(Date.now() - 1000).toISOString() })
      ).status,
    ).toBe(422);
    expect(
      (
        await administrator
          .post(path)
          .set('X-CSRF-Token', await token(administrator))
          .send({ ...body, previousInterviewId: 'invalid' })
      ).status,
    ).toBe(422);
    const role = await prisma.role.findUniqueOrThrow({ where: { name: 'ADMIN' } });
    const permission = await prisma.permission.findUniqueOrThrow({
      where: { name: 'assessments.review' },
    });
    const grant = { roleId: role.id, permissionId: permission.id };
    await prisma.rolePermission.delete({ where: { roleId_permissionId: grant } });
    try {
      expect(
        (
          await administrator
            .post(path)
            .set('X-CSRF-Token', await token(administrator))
            .send(body)
        ).status,
      ).toBe(403);
    } finally {
      await prisma.rolePermission.create({ data: grant });
    }
    await prisma.user.update({
      where: { id: f.applicant.record.id },
      data: { status: 'SUSPENDED' },
    });
    expect(
      (
        await administrator
          .post(path)
          .set('X-CSRF-Token', await token(administrator))
          .send(body)
      ).status,
    ).toBe(409);
    expect(await prisma.mockInterview.count({ where: { attemptId: f.attempt.id } })).toBe(1);
  });
});
