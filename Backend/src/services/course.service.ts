import { prisma } from '../config/prisma.js';
export async function browseCourses(search: string, page: number, pageSize = 24) {
  const where = {
    active: true,
    jobRole: { active: true },
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: 'insensitive' as const } },
            { summary: { contains: search, mode: 'insensitive' as const } },
            { competency: { name: { contains: search, mode: 'insensitive' as const } } },
            { jobRole: { title: { contains: search, mode: 'insensitive' as const } } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.trainingCourse.findMany({
      where,
      orderBy: [{ title: 'asc' }, { id: 'asc' }],
      take: pageSize,
      skip: (page - 1) * pageSize,
      select: {
        id: true,
        slug: true,
        title: true,
        summary: true,
        level: true,
        deliveryMode: true,
        durationHours: true,
        outcomes: true,
        prerequisites: true,
        equipment: true,
        modules: true,
        practicalProject: true,
        completionCriteria: true,
        feeAmountMinor: true,
        currency: true,
        competency: { select: { name: true } },
        jobRole: { select: { title: true } },
        _count: {
          select: {
            sessions: {
              where: {
                cancelledAt: null,
                startsAt: { gt: new Date() },
                skill: {
                  enabled: true,
                  trainer: {
                    status: 'APPROVED',
                    user: { status: 'ACTIVE', roles: { some: { role: { name: 'TRAINER' } } } },
                  },
                },
              },
            },
          },
        },
      },
    }),
    prisma.trainingCourse.count({ where }),
  ]);
  return { items, total, page };
}
