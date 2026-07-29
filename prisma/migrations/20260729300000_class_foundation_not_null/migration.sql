-- Pha 1 (contract) của epic Class/Cohort.
-- Chỉ chạy SAU khi scripts/backfill-classes.ts báo "không còn ghi danh nào
-- thiếu classId". Nếu còn hàng null, câu lệnh này sẽ thất bại — đó là hành vi
-- mong muốn, không phải lỗi.
--
-- ⚠️ THỨ TỰ TRIỂN KHAI: migration này chỉ được áp SAU khi mã nguồn có
-- `enroll/route.ts` gán classId đã lên production. Áp trước = mọi lượt ghi danh
-- mới vi phạm NOT NULL và trả 500.

ALTER TABLE "littlehouse"."enrollments" ALTER COLUMN "classId" SET NOT NULL;
ALTER TABLE "littlehouse"."enrollments" ALTER COLUMN "classJoinedAt" SET NOT NULL;
