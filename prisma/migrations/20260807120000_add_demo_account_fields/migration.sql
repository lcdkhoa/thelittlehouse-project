-- Tài khoản demo/marketing do admin cấp theo lô (D-343) — thuần cộng thêm,
-- không xoá gì trên bảng có dữ liệu (giống 20260804120000_add_user_role_chosen_at).

ALTER TABLE "littlehouse"."users" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "littlehouse"."users" ADD COLUMN "demoFirstLoginAt" TIMESTAMP(3);

CREATE INDEX "users_isDemo_demoFirstLoginAt_idx" ON "littlehouse"."users"("isDemo", "demoFirstLoginAt");
