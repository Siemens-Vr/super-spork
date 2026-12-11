CREATE TABLE "TrainingCourse" (
 "id" UUID NOT NULL PRIMARY KEY,
 "slug" TEXT NOT NULL,
 "title" TEXT NOT NULL,
 "summary" TEXT NOT NULL,
 "level" TEXT NOT NULL DEFAULT 'BEGINNER',
 "deliveryMode" TEXT NOT NULL DEFAULT 'TRAINER_LED',
 "durationHours" INTEGER NOT NULL CHECK ("durationHours" > 0),
 "outcomes" TEXT[] NOT NULL,
 "prerequisites" TEXT[] NOT NULL,
 "equipment" TEXT[] NOT NULL,
 "modules" JSONB NOT NULL,
 "practicalProject" TEXT NOT NULL,
 "completionCriteria" TEXT NOT NULL,
 "feeAmountMinor" INTEGER CHECK ("feeAmountMinor" IS NULL OR "feeAmountMinor" >= 0),
 "currency" TEXT NOT NULL DEFAULT 'KES',
 "active" BOOLEAN NOT NULL DEFAULT true,
 "competencyId" UUID NOT NULL REFERENCES "Competency"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "jobRoleId" UUID NOT NULL REFERENCES "JobRole"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE UNIQUE INDEX "TrainingCourse_slug_key" ON "TrainingCourse"("slug");
CREATE UNIQUE INDEX "TrainingCourse_id_competencyId_key" ON "TrainingCourse"("id", "competencyId");
CREATE INDEX "TrainingCourse_competencyId_active_idx" ON "TrainingCourse"("competencyId", "active");
CREATE INDEX "TrainingCourse_jobRoleId_idx" ON "TrainingCourse"("jobRoleId");
ALTER TABLE "TrainingSession" ADD COLUMN "courseId" UUID;
ALTER TABLE "TrainingSession" ADD CONSTRAINT "TrainingSession_courseId_competencyId_fkey" FOREIGN KEY ("courseId", "competencyId") REFERENCES "TrainingCourse"("id", "competencyId") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "TrainingSession_courseId_startsAt_idx" ON "TrainingSession"("courseId", "startsAt");
