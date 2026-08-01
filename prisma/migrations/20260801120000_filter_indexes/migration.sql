-- D-311: đóng nợ §6.10 của epic ModernFilter — ba cột giờ lọc được từ UI nhưng
-- chưa có index. Ở quy mô hiện tại (vài chục dòng) chưa đo được khác biệt; thêm
-- trước để khi dữ liệu lớn không phải nhớ lại.
--   orders.provider  ⇐ /admin/orders lọc theo phương thức (MOMO/VNPAY/VIETQR)
--   orders."planKey" ⇐ /admin/orders lọc theo gói (vốn đã lọc không index từ trước)
--   users.tier       ⇐ /admin/users lọc theo gói đăng ký
-- Thuần thêm mới, không đụng dữ liệu: CREATE INDEX không khoá ghi lâu trên bảng
-- nhỏ và có thể DROP INDEX để hoàn nguyên.
CREATE INDEX "orders_provider_idx" ON "littlehouse"."orders"("provider");
CREATE INDEX "orders_planKey_idx" ON "littlehouse"."orders"("planKey");
CREATE INDEX "users_tier_idx" ON "littlehouse"."users"("tier");
