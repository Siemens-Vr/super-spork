import { z } from 'zod';
import { prisma, type Tx } from '../config/prisma.js';
import type { Principal } from '../middleware/authenticate.js';
import type { CareerSetupDraft, Prisma } from '../generated/prisma/client.js';
import { AppError, requireCondition } from '../errors/app-error.js';
import { audit } from '../utils/audit.js';
import * as v from '../validators/admin.schema.js';
import { availabilitySchema, deliverySchema } from '../validators/assessment.schema.js';
import { scenarioSchema } from '../validators/assessment-interaction.schema.js';
import {
  setupSections,
  setupDataSchema,
  type SetupData,
  type setupSaveSchema,
} from '../validators/career-setup.schema.js';
import { createAvailabilityInTransaction, generateSlots } from './scheduling.service.js';

const json = (value: unknown) => value as Prisma.InputJsonObject;
export function setupView(draft: CareerSetupDraft, principal: Principal) {
  const data = setupDataSchema.parse(draft.data);
  if (!principal.permissions.includes('assessments.manage')) delete data.scenarios;
  return { ...draft, data };
}
export async function listSetups(skip: number, take: number) {
  const drafts = await prisma.careerSetupDraft.findMany({
    where: { publishedAt: null },
    skip,
    take,
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
  });
  return drafts.map((d) => ({
    id: d.id,
    version: d.version,
    step: d.step,
    updatedAt: d.updatedAt,
    title: setupDataSchema.parse(d.data).career?.title || 'Untitled career',
  }));
}
export async function getSetup(id: string, principal: Principal) {
  const draft = await prisma.careerSetupDraft.findUnique({ where: { id } });
  requireCondition(draft, 404, 'NOT_FOUND', 'Career setup draft not found');
  return setupView(draft, principal);
}
export async function saveSetup(
  id: string,
  principal: Principal,
  input: z.infer<typeof setupSaveSchema>,
) {
  const permission = ['career', 'skills'].includes(input.section)
    ? 'careers.manage'
    : 'assessments.manage';
  requireCondition(
    principal.permissions.includes(permission),
    403,
    'FORBIDDEN',
    'You do not have permission to edit this setup step',
  );
  const value = setupSections[input.section].parse(input.value);
  return prisma.$transaction(async (tx) => {
    // Serialize the initial insert as well as later updates, including retries after a lost response.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))`;
    const draft = await tx.careerSetupDraft.findUnique({ where: { id } });
    requireCondition(
      !draft?.publishedAt,
      409,
      'SETUP_PUBLISHED',
      'This setup was published. Use the content tabs to maintain it.',
    );
    requireCondition(
      (draft?.version || 0) === input.version,
      409,
      'SETUP_CHANGED',
      'This draft changed. Reload it before saving again.',
    );
    requireCondition(
      draft || permission === 'careers.manage',
      403,
      'FORBIDDEN',
      'A career administrator must start the draft',
    );
    const data = { ...setupDataSchema.parse(draft?.data || {}), [input.section]: value };
    const saved = draft
      ? await tx.careerSetupDraft.update({
          where: { id },
          data: {
            data: json(data),
            step: input.step,
            version: { increment: 1 },
            updatedById: principal.id,
          },
        })
      : await tx.careerSetupDraft.create({
          data: {
            id,
            data: json(data),
            step: input.step,
            createdById: principal.id,
            updatedById: principal.id,
          },
        });
    await audit(tx, principal.id, 'career_setup.saved', id, {
      section: input.section,
      version: saved.version,
    });
    return setupView(saved, principal);
  });
}
export type SetupIssue = { step: number; message: string };
export async function validateSetup(data: SetupData, placeholderId: string, tx: Tx = prisma) {
  const issues: SetupIssue[] = [];
  async function part<T>(step: number, run: () => T | Promise<T>): Promise<T | undefined> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof z.ZodError) {
        for (const issue of error.issues.slice(0, 6))
          issues.push({
            step,
            message: issue.path.includes('competencyIds') ? 'Choose at least one assessed competency for each new scenario.' : `${issue.path.join('.') || 'This step'}: ${issue.message}`,
          });
      } else if (error instanceof AppError) issues.push({ step, message: error.message });
      else throw error;
      return undefined;
    }
  }
  const role = await part(0, async () => {
    const role = v.roleSchema.parse({ ...data.career, active: true });
    requireCondition(
      (await tx.industry.count({ where: { id: { in: role.industryIds }, active: true } })) ===
        role.industryIds.length,
      422,
      'INDUSTRY_INVALID',
      'Choose active industries.',
    );
    requireCondition(
      !(await tx.jobRole.count({ where: { title: role.title } })),
      422,
      'CAREER_EXISTS',
      'A career already uses this title. Choose another title or maintain the existing career.',
    );
    return role;
  });
  const skills = data.skills?.rows || [];
  const definitions = new Map<string, z.infer<typeof v.competencySchema>>();
  const skillIds = new Map(skills.map((s) => [s.key, s.competencyId || s.key]));
  const framework = await part(1, async () => {
    requireCondition(
      new Set(skills.map((s) => s.key)).size === skills.length,
      422,
      'DUPLICATE_SKILL',
      'Choose distinct competency rows.',
    );
    for (const row of skills) {
      if (row.competencyId) {
        requireCondition(
          await tx.competency.count({ where: { id: row.competencyId } }),
          422,
          'COMPETENCY_INVALID',
          'A selected competency is no longer available.',
        );
      } else {
        const definition = v.competencySchema.parse({
          code: row.code.trim(),
          name: row.name.trim(),
          description: row.description.trim(),
        });
        requireCondition(
          !(await tx.competency.count({
            where: { OR: [{ id: row.key }, { code: definition.code }] },
          })),
          422,
          'COMPETENCY_EXISTS',
          `Competency ${definition.code} already exists. Reuse it or choose a new code.`,
        );
        requireCondition(
          ![...definitions.values()].some((d) => d.code === definition.code),
          422,
          'COMPETENCY_EXISTS',
          'New competency codes must be distinct.',
        );
        definitions.set(row.key, definition);
      }
    }
    return v.frameworkSchema.parse({
      jobRoleId: placeholderId,
      title: data.skills?.title,
      version: 1,
      approved: true,
      scope: 'CORE',
      competencies: skills.map((s) => ({
        competencyId: skillIds.get(s.key),
        weight: Number(s.weight),
        requiredScore: Number(s.requiredScore),
        ...(s.learningObjective.trim() ? { learningObjective: s.learningObjective.trim() } : {}),
        learningResources: s.learningResources
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean),
      })),
    });
  });
  const blueprint = await part(2, () => {
    const a = data.assessment;
    return v.blueprintSchema.parse({
      jobRoleId: placeholderId,
      frameworkId: placeholderId,
      title: a?.title,
      version: 1,
      durationMinutes: Number(a?.durationMinutes),
      instructions: a?.instructions,
      active: true,
      requiresAuthenticatedIdentity: a?.requiresAuthenticatedIdentity,
      requiresAuthenticatedAcademic: a?.requiresAuthenticatedAcademic,
      interactionPolicy: {
        cameraRequired: true,
        microphoneRequired: true,
        allowText: a?.allowText,
        language: a?.language,
        cameraPurpose: a?.cameraPurpose,
        accommodationInstructions: a?.accommodationInstructions,
      },
    });
  });
  const scenarios = await part(3, async () => {
    const rows = data.scenarios?.rows || [];
    requireCondition(
      rows.length > 0 && rows.length <= 20,
      422,
      'SCENARIOS_REQUIRED',
      'Add 1–20 scenarios.',
    );
    requireCondition(
      new Set(rows.map((r) => r.scenarioId || r.key)).size === rows.length,
      422,
      'SCENARIO_DUPLICATE',
      'Choose distinct scenarios.',
    );
    const result: {
      id: string;
      create?: z.infer<typeof scenarioSchema>;
      competencyIds: string[];
    }[] = [];
    const codes = new Set<string>();
    for (const row of rows) {
      if (row.scenarioId) {
        const existing = await tx.assessmentScenario.findUnique({ where: { id: row.scenarioId } });
        requireCondition(
          existing?.approved,
          422,
          'SCENARIO_INVALID',
          'Reuse only approved scenarios.',
        );
        result.push({ id: existing.id, competencyIds: existing.competencyIds });
      } else {
        const scenario = scenarioSchema.parse({
          code: row.code.trim(),
          title: row.title.trim(),
          version: 1,
          approved: true,
          prompt: row.prompt.trim(),
          evaluationCriteria: row.evaluationCriteria.trim(),
          maxFollowups: Number(row.maxFollowups),
          competencyIds: row.competencyKeys.map((key) => skillIds.get(key)),
        });
        requireCondition(
          !codes.has(scenario.code) &&
            !(await tx.assessmentScenario.count({
              where: { OR: [{ id: row.key }, { code: scenario.code, version: 1 }] },
            })),
          422,
          'SCENARIO_EXISTS',
          `Scenario ${scenario.code} version 1 already exists. Reuse it or choose a new code.`,
        );
        codes.add(scenario.code);
        result.push({ id: row.key, create: scenario, competencyIds: scenario.competencyIds });
      }
    }
    for (const skill of skills)
      requireCondition(
        result.some((s) => s.competencyIds.includes(skillIds.get(skill.key)!)),
        422,
        'COVERAGE_INCOMPLETE',
        `Add a scenario covering ${skill.name || skill.code || 'each selected competency'}.`,
      );
    return result;
  });
  const delivery = await part(4, () => {
    const a = data.availability;
    requireCondition(a, 422, 'AVAILABILITY_REQUIRED', 'Choose scheduled or on-demand delivery.');
    const delivery = deliverySchema.parse({
      onDemandEnabled: a.mode === 'on-demand',
      onDemandCapacity: Number(a.onDemandCapacity),
      requiresSupervision: a.requiresSupervision,
      requiresEquipment: a.requiresEquipment,
    });
    if (a.mode === 'on-demand') return { delivery, window: null };
    const offset = a.timezone === 'UTC' ? 'Z' : '+03:00';
    const start = new Date(a.startsAt + offset),
      end = new Date(a.endsAt + offset);
    requireCondition(
      Number.isFinite(start.getTime()) && Number.isFinite(end.getTime()),
      422,
      'INVALID_WINDOW',
      'Enter valid scheduled start and end times.',
    );
    const window = availabilitySchema.parse({
      blueprintId: placeholderId,
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      timezone: a.timezone,
      capacity: Number(a.capacity),
      minNoticeMinutes: Number(a.minNoticeMinutes),
      maxHorizonDays: Number(a.maxHorizonDays),
      cancellationNoticeMinutes: Number(a.cancellationNoticeMinutes),
      rescheduleLimit: Number(a.rescheduleLimit),
    });
    const notice = window.minNoticeMinutes * 60000;
    requireCondition(
      start.getTime() >= Date.now() + notice &&
        start.getTime() <= Date.now() + window.maxHorizonDays * 86400000 &&
        end.getTime() - start.getTime() <= 90 * 86400000,
      422,
      'INVALID_WINDOW',
      'Choose a future window within the booking horizon and minimum notice, at most 90 days long.',
    );
    if (blueprint)
      requireCondition(
        generateSlots(start, end, blueprint.durationMinutes).length,
        422,
        'INVALID_WINDOW',
        'The window must fit at least one full assessment.',
      );
    return { delivery, window };
  });
  return {
    issues,
    ready: issues.length === 0,
    plan:
      role && framework && blueprint && scenarios && delivery
        ? { role, framework, blueprint, scenarios, definitions, delivery }
        : null,
  };
}
export async function reviewSetup(id: string, principal: Principal) {
  const draft = await prisma.careerSetupDraft.findUnique({ where: { id } });
  requireCondition(draft, 404, 'NOT_FOUND', 'Career setup draft not found');
  const { issues, ready } = await validateSetup(setupDataSchema.parse(draft.data), id);
  const careers = principal.permissions.includes('careers.manage'),
    assessments = principal.permissions.includes('assessments.manage');
  return {
    version: draft.version,
    issues: issues.filter((i) => (i.step < 2 ? careers : assessments)),
    ready: ready && careers && assessments,
    canPublish: careers && assessments,
  };
}
export async function publishSetup(id: string, actorId: string, version: number) {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))`;
      const draft = await tx.careerSetupDraft.findUnique({ where: { id } });
      requireCondition(draft, 404, 'NOT_FOUND', 'Career setup draft not found');
      // A retried publication returns its durable outcome without creating content twice.
      if (draft.publishedAt)
        return { careerId: draft.publishedCareerId!, blueprintId: draft.publishedBlueprintId! };
      requireCondition(
        draft.version === version,
        409,
        'SETUP_CHANGED',
        'This draft changed. Reload and review it before publishing.',
      );
      const { issues, plan } = await validateSetup(setupDataSchema.parse(draft.data), id, tx);
      if (!plan || issues.length)
        throw new AppError(
          422,
          'SETUP_INCOMPLETE',
          'Complete the highlighted setup steps before publishing.',
          issues,
        );
      const { industryIds, ...role } = plan.role;
      const career = await tx.jobRole.create({
        data: {
          ...role,
          industries: { create: industryIds.map((industryId) => ({ industryId })) },
        },
      });
      for (const [id, definition] of plan.definitions)
        await tx.competency.create({ data: { id, ...definition } });
      const { competencies, ...frameworkInput } = plan.framework;
      const framework = await tx.competencyFramework.create({
        data: { ...frameworkInput, jobRoleId: career.id, competencies: { create: competencies } },
      });
      const blueprint = await tx.assessmentBlueprint.create({
        data: {
          ...plan.blueprint,
          ...plan.delivery.delivery,
          jobRoleId: career.id,
          frameworkId: framework.id,
          interactionPolicy: json(plan.blueprint.interactionPolicy),
        },
      });
      for (const [position, scenario] of plan.scenarios.entries()) {
        if (scenario.create)
          await tx.assessmentScenario.create({ data: { id: scenario.id, ...scenario.create } });
        await tx.blueprintScenario.create({
          data: { blueprintId: blueprint.id, scenarioId: scenario.id, position },
        });
      }
      if (plan.delivery.window)
        await createAvailabilityInTransaction(tx, actorId, {
          ...plan.delivery.window,
          blueprintId: blueprint.id,
        });
      await tx.careerSetupDraft.update({
        where: { id },
        data: {
          publishedCareerId: career.id,
          publishedBlueprintId: blueprint.id,
          publishedAt: new Date(),
          step: 5,
          version: { increment: 1 },
          updatedById: actorId,
        },
      });
      await audit(tx, actorId, 'career_setup.published', id, {
        careerId: career.id,
        blueprintId: blueprint.id,
        frameworkId: framework.id,
        scenarioIds: plan.scenarios.map((s) => s.id),
        approved: true,
      });
      return { careerId: career.id, blueprintId: blueprint.id };
    },
    { timeout: 20000 },
  );
}
