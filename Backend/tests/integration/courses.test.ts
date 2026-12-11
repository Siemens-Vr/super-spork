import { describe, it, expect, afterAll } from 'vitest';
import { prisma } from '../../src/config/prisma.js';
import { seedCourses, trainingCourseCatalogue } from '../../prisma/seed-courses.js';
import { browseCourses } from '../../src/services/course.service.js';
import { browseTraining, requestTraining } from '../../src/services/direct-training.service.js';
import { saveTrainingSession, trainerTraining } from '../../src/services/training.service.js';
const suite = process.env.TEST_DATABASE_URL ? describe : describe.skip;
suite('seeded course catalogue on PostgreSQL', () => {
  afterAll(() => prisma.$disconnect());
  it('seeds repeatably, preserves maintained records and exposes outlines without scheduling fake sessions', async () => {
    for (const entry of trainingCourseCatalogue) {
      await prisma.jobRole.upsert({
        where: { title: entry.careerTitle },
        create: { title: entry.careerTitle, description: 'Seed prerequisite' },
        update: {},
      });
      await prisma.competency.upsert({
        where: { code: entry.competencyCode },
        create: {
          code: entry.competencyCode,
          name: 'Seed prerequisite',
          description: 'Seed prerequisite',
        },
        update: {},
      });
    }
    const beforeSessions = await prisma.trainingSession.count();
    await seedCourses();
    const slugs = trainingCourseCatalogue.map((course) => course.slug);
    const seeded = await prisma.trainingCourse.findMany({ where: { slug: { in: slugs } } });
    expect(seeded).toHaveLength(5);
    expect(
      seeded.every((course) => course.feeAmountMinor === null && course.currency === 'KES'),
    ).toBe(true);
    const course = seeded.find((row) => row.slug === 'plc-programming-fundamentals')!;
    await prisma.trainingCourse.update({
      where: { id: course.id },
      data: { feeAmountMinor: 750000, summary: 'Maintained outline', active: false },
    });
    await seedCourses();
    const maintained = await prisma.trainingCourse.findUniqueOrThrow({ where: { id: course.id } });
    expect(maintained).toMatchObject({
      feeAmountMinor: 750000,
      summary: 'Maintained outline',
      active: false,
    });
    expect(await prisma.trainingCourse.count({ where: { slug: { in: slugs } } })).toBe(5);
    expect(await prisma.trainingSession.count()).toBe(beforeSessions);
    expect((await browseCourses('PLC Programming Fundamentals', 1)).total).toBe(0);
    await prisma.trainingCourse.update({ where: { id: course.id }, data: { active: true } });
    const listed = await browseCourses('PLC Programming Fundamentals', 1);
    expect(listed.items[0]).toMatchObject({
      id: course.id,
      feeAmountMinor: 750000,
      summary: 'Maintained outline',
      _count: { sessions: 0 },
    });
    expect(listed.items[0]?.modules).toHaveLength(4);
    expect(JSON.stringify(listed)).not.toContain('paymentReference');
    expect((await browseCourses('', 2)).items).toHaveLength(0);
    const firstPage = await browseCourses('', 1, 4);
    const secondPage = await browseCourses('', 2, 4);
    expect(firstPage.items).toHaveLength(4);
    expect(secondPage.items.length).toBeGreaterThan(0);
    expect(secondPage.total).toBe(firstPage.total);
    expect(
      secondPage.items.every((row) => !firstPage.items.some((first) => first.id === row.id)),
    ).toBe(true);
    // Restore the starter row for repeated test runs.
    await prisma.trainingCourse.update({
      where: { id: course.id },
      data: { feeAmountMinor: null, summary: course.summary },
    });
  });
  it('links real sessions only to a matching published course and preserves legacy standalone training', async () => {
    const course = await prisma.trainingCourse.findUniqueOrThrow({
      where: { slug: 'plc-programming-fundamentals' },
    });
    const tag = crypto.randomUUID();
    const role = await prisma.role.upsert({
      where: { name: 'TRAINER' },
      create: { name: 'TRAINER' },
      update: {},
    });
    const trainer = await prisma.user.create({
      data: {
        email: `course-trainer-${tag}@example.test`,
        legalName: 'Course Trainer',
        roles: { create: { roleId: role.id } },
        trainerProfile: { create: { status: 'APPROVED' } },
      },
    });
    await prisma.trainerSkill.create({
      data: { trainerId: trainer.id, competencyId: course.competencyId },
    });
    const wrongSkill = await prisma.competency.create({
      data: { code: tag, name: 'Different skill', description: 'Different' },
    });
    await prisma.trainerSkill.create({
      data: { trainerId: trainer.id, competencyId: wrongSkill.id },
    });
    const input = {
      courseId: course.id,
      competencyId: course.competencyId,
      title: `Real intake ${tag}`,
      startsAt: new Date(Date.now() + 86400000).toISOString(),
      endsAt: new Date(Date.now() + 90000000).toISOString(),
      capacity: 10,
      location: 'Private teaching room',
    };
    await expect(
      saveTrainingSession(trainer.id, { ...input, competencyId: wrongSkill.id }),
    ).rejects.toMatchObject({ code: 'COURSE_UNAVAILABLE' });
    const session = await saveTrainingSession(trainer.id, input);
    expect((await browseTraining(tag, 1)).items[0]).toMatchObject({
      id: session.id,
      courseId: course.id,
      course: { title: course.title },
    });
    expect((await browseCourses(course.title, 1)).items[0]?._count.sessions).toBe(1);
    expect(
      (await trainerTraining(trainer.id)).some((group) =>
        group.competency.trainingCourses.some((row) => row.id === course.id),
      ),
    ).toBe(true);
    await expect(
      saveTrainingSession(trainer.id, { ...input, courseId: null }, session.id),
    ).rejects.toMatchObject({ code: 'SESSION_COURSE_LOCKED' });
    await prisma.trainingCourse.update({ where: { id: course.id }, data: { active: false } });
    expect((await browseTraining(tag, 1)).items).toHaveLength(0);
    await expect(requestTraining(trainer.id, session.id, 'cannot-enrol')).rejects.toMatchObject({
      code: 'TRAINING_UNAVAILABLE',
    });
    // Rescheduling an existing intake stays possible without changing its course.
    await saveTrainingSession(trainer.id, { ...input, title: 'Rescheduled intake' }, session.id);
    await prisma.trainingCourse.update({ where: { id: course.id }, data: { active: true } });
    await prisma.trainingSession.update({
      where: { id: session.id },
      data: { cancelledAt: new Date() },
    });
    const standalone = await saveTrainingSession(trainer.id, {
      ...input,
      courseId: null,
      title: `Standalone ${tag}`,
    });
    expect((await browseTraining(tag, 1)).items.map((row) => row.id)).toContain(standalone.id);
    await prisma.trainingSession.update({
      where: { id: standalone.id },
      data: { cancelledAt: new Date() },
    });
  });
});
