import { describe, it, expect } from 'vitest';
import { trainingCourseCatalogue } from '../../prisma/data/training-courses.js';
describe('pilot course catalogue', () => {
  it('defines five unique practical beginner courses linked to seeded careers and skills', () => {
    expect(trainingCourseCatalogue).toHaveLength(5);
    expect(new Set(trainingCourseCatalogue.map((course) => course.slug)).size).toBe(5);
    for (const course of trainingCourseCatalogue) {
      expect(course.competencyCode).toMatch(/^[1-3]-COMP-[1-3]$/);
      expect(['PLC Programmer', 'Industrial Software Engineer', 'Mechatronics Engineer']).toContain(
        course.careerTitle,
      );
      expect(course.durationHours).toBeGreaterThan(0);
      expect(course.modules).toHaveLength(4);
      expect(course.outcomes.length).toBeGreaterThanOrEqual(3);
      expect(course.practicalProject.length).toBeGreaterThan(30);
      expect(course.completionCriteria.length).toBeGreaterThan(30);
      expect(JSON.stringify(course.prerequisites)).toMatch(/no (prior assessment|assessment)/i);
    }
  });
});
