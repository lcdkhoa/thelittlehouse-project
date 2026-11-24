-- Migration 20261124120000_research_capture đã chạy trên DB dùng chung KHI production vẫn còn code CŨ:
-- trong khoảng migrate → deploy, code cũ tiếp tục ghi submissions (nộp lại, chấm điểm) và tạo bài nộp
-- mới không có dòng phiên bản nào, nên bản back-fill bị lệch so với dữ liệu thật. Migration này chạy
-- NGAY SAU khi deploy code mới để đồng bộ lại các bản ghi đó. Idempotent: chạy lại nhiều lần vẫn cho
-- cùng kết quả; không DROP, không DDL.

-- 1) Bản 1 duy nhất của bài nộp vẫn trỏ khoá R2 cũ ⇒ đồng bộ lại từ submissions.
UPDATE "littlehouse"."submission_versions" AS v
SET "submittedAt" = s."submittedAt",
    "attachments" = s."attachments",
    "grade" = s."grade",
    "rubricScores" = s."rubricScores",
    "feedback" = s."feedback",
    "gradedAt" = s."gradedAt",
    "gradedById" = s."gradedById"
FROM "littlehouse"."submissions" AS s
JOIN "littlehouse"."assignments" AS a ON a."id" = s."assignmentId"
JOIN "littlehouse"."lessons" AS l ON l."id" = a."lessonId"
JOIN "littlehouse"."modules" AS m ON m."id" = l."moduleId"
WHERE v."submissionId" = s."id"
  AND v."versionNo" = 1
  AND NOT EXISTS (
    SELECT 1
    FROM "littlehouse"."submission_versions" AS v2
    WHERE v2."submissionId" = v."submissionId"
      AND v2."versionNo" > 1
  )
  AND v."contentKey" =
      'courses/' || m."courseId" || '/submissions/' || s."assignmentId" || '/' || s."userId" || '.json';

-- 2) Bài nộp chưa có dòng phiên bản nào ⇒ tạo bản 1 y như bản back-fill gốc.
INSERT INTO "littlehouse"."submission_versions"
  ("id","submissionId","versionNo","submittedAt","contentKey","attachments","grade","rubricScores","feedback","gradedAt","gradedById")
SELECT gen_random_uuid()::text, s."id", 1, s."submittedAt",
       'courses/' || m."courseId" || '/submissions/' || s."assignmentId" || '/' || s."userId" || '.json',
       s."attachments", s."grade", s."rubricScores", s."feedback", s."gradedAt", s."gradedById"
FROM "littlehouse"."submissions" AS s
JOIN "littlehouse"."assignments" AS a ON a."id" = s."assignmentId"
JOIN "littlehouse"."lessons" AS l ON l."id" = a."lessonId"
JOIN "littlehouse"."modules" AS m ON m."id" = l."moduleId"
WHERE NOT EXISTS (
  SELECT 1
  FROM "littlehouse"."submission_versions" AS v
  WHERE v."submissionId" = s."id"
)
ON CONFLICT ("submissionId", "versionNo") DO NOTHING;
