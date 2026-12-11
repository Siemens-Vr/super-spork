ALTER TABLE "ApplicantProfile" ADD COLUMN "currentlyStudying" BOOLEAN;
ALTER TABLE "TrainingAssignment" ALTER COLUMN "learningItemId" DROP NOT NULL;
ALTER TABLE "TrainingAssignment" ADD COLUMN "applicantId" UUID REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TrainingAssignment" ADD CONSTRAINT "TrainingAssignment_owner_check" CHECK (("learningItemId" IS NULL) <> ("applicantId" IS NULL));
CREATE TABLE "TrainingEnrollmentRequest" (
 "id" UUID NOT NULL PRIMARY KEY,
 "applicantId" UUID NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "sessionId" UUID NOT NULL REFERENCES "TrainingSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "paymentReference" TEXT NOT NULL,
 "assignmentId" UUID REFERENCES "TrainingAssignment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "TrainingEnrollmentRequest_applicantId_sessionId_key" ON "TrainingEnrollmentRequest"("applicantId", "sessionId");
CREATE UNIQUE INDEX "TrainingEnrollmentRequest_assignmentId_key" ON "TrainingEnrollmentRequest"("assignmentId");
CREATE INDEX "TrainingEnrollmentRequest_assignmentId_createdAt_idx" ON "TrainingEnrollmentRequest"("assignmentId", "createdAt");
