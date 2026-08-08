-- Thùng rác media (spec 2026-08-08) — thuần cộng thêm, không xoá gì trên bảng có
-- dữ liệu (giống 20260807120000_add_demo_account_fields).
--
-- `deletedAt` là trục độc lập với `status`: status = vòng đời upload
-- (UPLOADING/READY/FAILED), deletedAt = có đang ở thùng rác hay không.

ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "deletedById" TEXT;
ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "purgeWarnedAt" TIMESTAMP(3);

CREATE INDEX "media_assets_ownerId_deletedAt_idx" ON "littlehouse"."media_assets"("ownerId", "deletedAt");
