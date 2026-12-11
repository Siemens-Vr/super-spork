import type { PrismaClient } from '../src/generated/prisma/client.js';
import { prisma } from '../src/config/prisma.js';
import { trainingCourseCatalogue } from './data/training-courses.js';
export { trainingCourseCatalogue } from './data/training-courses.js';

export async function seedCourses(client: PrismaClient = prisma) {
  return client.$transaction(async (tx) => {
    // Resolve every dependency before writing so incomplete base catalogues fail atomically.
    const resolved = [];
    for (const entry of trainingCourseCatalogue) {
      const competency = await tx.competency.findUnique({ where: { code: entry.competencyCode } });
      const career = await tx.jobRole.findUnique({ where: { title: entry.careerTitle } });
      if (!competency || !career)
        throw new Error(
          `Cannot seed ${entry.slug}: base career/competency missing. Run npm run db:seed first.`,
        );
      resolved.push({ entry, competencyId: competency.id, jobRoleId: career.id });
    }
    for (const { entry, competencyId, jobRoleId } of resolved) {
      const { competencyCode: _competencyCode, careerTitle: _careerTitle, ...data } = entry;
      await tx.trainingCourse.upsert({
        where: { slug: data.slug },
        create: {
          ...data,
          competencyId,
          jobRoleId,
          feeAmountMinor: null,
          currency: 'KES',
          active: true,
        },
        // Reseeding must preserve maintained prices, curriculum and publication status.
        update: {},
      });
    }
    return { catalogueSize: resolved.length };
  });
}
if (
  process.argv[1]?.endsWith('/seed-courses.ts') ||
  process.argv[1]?.endsWith('/seed-courses.js')
) {
  try {
    console.log(JSON.stringify(await seedCourses()));
  } finally {
    await prisma.$disconnect();
  }
}
