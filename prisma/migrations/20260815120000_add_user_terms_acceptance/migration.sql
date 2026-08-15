-- Mốc chấp nhận Điều khoản dịch vụ + Chính sách bảo mật (D-389).
--
-- AN TOÀN THEO THỨ TỰ: thuần cộng thêm, nullable, không default. Code cũ không
-- biết hai cột này vẫn chạy bình thường ⇒ áp trước hay sau deploy đều được.
--
-- KHÔNG BACKFILL, và đó là chủ ý — khác 20260804120000_add_user_role_chosen_at
-- (ở đó NULL đá mọi người vào màn hỏi vai trò nên buộc phải backfill). Ở đây
-- NULL nghĩa là "tài khoản có TRƯỚC khi cổng chấp nhận tồn tại". Đóng dấu ngày
-- hôm nay cho người chưa từng bấm gì là **bịa ra bằng chứng** — đúng thứ hai cột
-- này sinh ra để tránh. Muốn những người cũ cũng chấp nhận thì phải hỏi lại họ
-- bằng một màn chặn riêng, không phải bằng một câu UPDATE.
--
-- `terms_version` giữ NGÀY HIỆU LỰC của bản đã đồng ý (`LEGAL_EFFECTIVE_DATE`),
-- vì văn bản còn sửa: biết "đã đồng ý" mà không biết đồng ý với BẢN NÀO thì
-- không dùng được khi tranh chấp.

ALTER TABLE "littlehouse"."users" ADD COLUMN "terms_accepted_at" TIMESTAMP(3);
ALTER TABLE "littlehouse"."users" ADD COLUMN "terms_version" TEXT;
