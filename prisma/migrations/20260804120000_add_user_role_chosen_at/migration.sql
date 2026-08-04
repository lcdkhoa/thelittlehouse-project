-- Mốc chọn vai trò cho cổng onboarding OAuth (D-326).
--
-- AN TOÀN THEO THỨ TỰ: thuần cộng thêm. Code cũ không biết cột này vẫn chạy
-- bình thường, nên áp trước hay sau deploy đều được — ngược hẳn với
-- 20260801200000_drop_user_username (D-313) vốn phải deploy trước.
--
-- BACKFILL LÀ BẮT BUỘC, KHÔNG PHẢI TÙY CHỌN: bỏ nó thì mọi tài khoản đang tồn
-- tại đều có roleChosenAt = NULL, và ngay lần vào trang tiếp theo TẤT CẢ sẽ bị
-- đá vào màn hỏi vai trò — kể cả admin. Người dùng cũ đã chọn vai trò ở form
-- đăng ký rồi, nên đóng dấu bằng chính createdAt của họ.

ALTER TABLE "littlehouse"."users" ADD COLUMN "roleChosenAt" TIMESTAMP(3);

UPDATE "littlehouse"."users" SET "roleChosenAt" = "createdAt" WHERE "roleChosenAt" IS NULL;
