-- Immediate delivery is the baseline. Explicit scheduled-only policies remain exceptions.
ALTER TABLE "AssessmentBlueprint" ALTER COLUMN "onDemandEnabled" SET DEFAULT true;

UPDATE "AssessmentBlueprint" AS b
SET "onDemandEnabled" = true
WHERE NOT b."onDemandEnabled"
  AND NOT b."requiresSupervision"
  AND NOT b."requiresEquipment"
  -- Preserve explicit administrator opt-outs made through delivery management.
  AND NOT EXISTS (
    SELECT 1 FROM "AuditLog" a
    WHERE a.action = 'assessment.delivery_updated'
      AND a."resourceId" = b.id::text
      AND a.details->>'onDemandEnabled' = 'false'
  )
  -- Publishing a scheduled setup is also an explicit delivery choice.
  AND NOT EXISTS (
    SELECT 1 FROM "CareerSetupDraft" d
    WHERE d."publishedBlueprintId" = b.id
      AND d.data->'availability'->>'mode' = 'scheduled'
  );
