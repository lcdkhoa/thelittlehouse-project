-- Độ đậm hoa văn nền do người dùng chọn (D-354 pha 4, D-360).
--
-- AN TOÀN THEO THỨ TỰ: thuần cộng thêm, nullable, không default. Code cũ không
-- biết cột này vẫn chạy bình thường ⇒ áp trước hay sau deploy đều được.
--
-- KHÔNG BACKFILL, và đó là chủ ý — ngược với 20260804120000_add_user_role_chosen_at
-- (ở đó NULL đá mọi người vào màn hỏi vai trò nên bắt buộc phải backfill). Ở đây
-- NULL nghĩa là "chưa từng chọn", và tầng ứng dụng giải nó thành "soft" (Nhạt)
-- tại `DEFAULT_PATTERN_INTENSITY` (src/styles/page-pattern.ts). Ghi cứng "soft"
-- vào từng hàng sẽ biến "chưa chọn" thành "đã chọn Nhạt" và khoá mặc định lại
-- trong dữ liệu — đổi mặc định sau này sẽ phải chạy thêm một migration nữa.

ALTER TABLE "littlehouse"."users" ADD COLUMN "pattern_intensity" TEXT;
