-- D-486 / #50: Clear grade and rubricScores on existing RETURNED submissions and their latest version.
-- Older submission_versions keep their grades, including any 0 written by old code on an earlier return
-- (a version row has no status, so such a 0 cannot be told apart from a real 0).
-- Idempotent, data-only (no DDL). Do NOT apply before the new code is deployed.
-- Apply AFTER deploying the new code: the old code writes grade 0 again on every return.

UPDATE "littlehouse"."submissions"
SET "grade" = NULL, "rubricScores" = 'null'::jsonb
WHERE "status" = 'RETURNED'
  AND ("grade" IS NOT NULL OR "rubricScores" IS DISTINCT FROM 'null'::jsonb);

UPDATE "littlehouse"."submission_versions" v
SET "grade" = NULL, "rubricScores" = 'null'::jsonb
FROM "littlehouse"."submissions" s
WHERE v."submissionId" = s."id"
  AND s."status" = 'RETURNED'
  AND v."versionNo" = (
    SELECT MAX(v2."versionNo")
    FROM "littlehouse"."submission_versions" v2
    WHERE v2."submissionId" = v."submissionId"
  );
