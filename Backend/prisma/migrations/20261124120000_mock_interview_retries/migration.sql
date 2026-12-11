-- Existing interview IDs and employer access references are preserved as round one.
ALTER TABLE "MockInterview"
  ADD COLUMN "round" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "recordedAt" TIMESTAMPTZ(3),
  ADD CONSTRAINT "MockInterview_round_positive" CHECK ("round" > 0);
DROP INDEX "MockInterview_attemptId_key";
CREATE UNIQUE INDEX "MockInterview_attemptId_round_key" ON "MockInterview" ("attemptId", "round");
CREATE UNIQUE INDEX "MockInterview_one_pending" ON "MockInterview" ("attemptId") WHERE outcome IS NULL;
CREATE UNIQUE INDEX "MockInterview_one_pass" ON "MockInterview" ("attemptId") WHERE outcome = 'PASSED';

-- Recorded outcomes are historical evidence. Retakes create new rows.
CREATE FUNCTION preserve_mock_interview_outcome() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.outcome IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Recorded mock interviews cannot be deleted' USING ERRCODE = '23514';
    ELSIF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'Recorded mock interviews cannot be changed' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "MockInterview_preserve_outcome"
  BEFORE UPDATE OR DELETE ON "MockInterview"
  FOR EACH ROW EXECUTE FUNCTION preserve_mock_interview_outcome();
