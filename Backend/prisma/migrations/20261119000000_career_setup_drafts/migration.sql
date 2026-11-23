CREATE TABLE "CareerSetupDraft" (
  "id" UUID NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "step" INTEGER NOT NULL DEFAULT 0,
  "data" JSONB NOT NULL DEFAULT '{}',
  "createdById" UUID NOT NULL,
  "updatedById" UUID NOT NULL,
  "publishedCareerId" UUID,
  "publishedBlueprintId" UUID,
  "publishedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "CareerSetupDraft_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CareerSetupDraft_step_check" CHECK ("step" BETWEEN 0 AND 5),
  CONSTRAINT "CareerSetupDraft_version_check" CHECK ("version" > 0),
  CONSTRAINT "CareerSetupDraft_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CareerSetupDraft_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CareerSetupDraft_publishedCareerId_fkey" FOREIGN KEY ("publishedCareerId") REFERENCES "JobRole"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CareerSetupDraft_publishedBlueprintId_fkey" FOREIGN KEY ("publishedBlueprintId") REFERENCES "AssessmentBlueprint"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CareerSetupDraft_publishedCareerId_key" ON "CareerSetupDraft"("publishedCareerId");
CREATE UNIQUE INDEX "CareerSetupDraft_publishedBlueprintId_key" ON "CareerSetupDraft"("publishedBlueprintId");
CREATE INDEX "CareerSetupDraft_publishedAt_updatedAt_idx" ON "CareerSetupDraft"("publishedAt", "updatedAt");
