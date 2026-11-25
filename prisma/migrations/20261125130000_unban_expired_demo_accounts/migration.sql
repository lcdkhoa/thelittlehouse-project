-- D-470: tài khoản demo không còn bị khoá sau 14 ngày (cron demo-accounts đã gỡ).
-- Mở khoá ĐÚNG các tài khoản demo mà cron cũ đã khoá (khớp nguyên văn banReason cron ghi);
-- tài khoản admin khoá vì lý do khác giữ nguyên. Idempotent, không DDL.
-- Áp SAU khi deploy code mới: nếu áp trước, cron cũ (04:00 UTC) có thể khoá lại.
UPDATE "littlehouse"."users"
SET "banned" = false, "banReason" = NULL, "banExpires" = NULL, "updatedAt" = NOW()
WHERE "isDemo" = true
  AND "banned" = true
  AND "banReason" = 'Tài khoản demo — hết 14 ngày kể từ lần đăng nhập đầu';
