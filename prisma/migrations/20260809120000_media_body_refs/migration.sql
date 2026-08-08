-- Index tham chiếu media ngoài SQL (spec 2026-08-08 §7, pha C). Thuần cộng thêm:
-- ba cột nullable + một bảng mới, không đụng dữ liệu sẵn có.
--
-- HAI unique riêng chứ không phải một unique gộp: Postgres coi `NULL != NULL`,
-- nên một unique chứa cả `lessonId` và `bankQuestionId` sẽ vô hiệu ngay khi một
-- trong hai là NULL — mà mỗi ref luôn có đúng một anchor NULL.
--
-- `source` phân biệt hai nguồn ref cùng neo vào `lessonId` (thân bài vs quiz);
-- thiếu nó thì lưu quiz sẽ xoá sạch ref của thân bài.

ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "usageKey" TEXT;
ALTER TABLE "littlehouse"."lessons" ADD COLUMN "bodyIndexedAt" TIMESTAMP(3);
ALTER TABLE "littlehouse"."bank_questions" ADD COLUMN "indexedAt" TIMESTAMP(3);

CREATE INDEX "media_assets_usageKey_idx" ON "littlehouse"."media_assets"("usageKey");

CREATE TABLE "littlehouse"."media_body_refs" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT,
    "bankQuestionId" TEXT,
    "source" TEXT NOT NULL,
    "usageKey" TEXT NOT NULL,
    "assetId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_body_refs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "media_body_refs_lessonId_source_usageKey_key" ON "littlehouse"."media_body_refs"("lessonId", "source", "usageKey");
CREATE UNIQUE INDEX "media_body_refs_bankQuestionId_usageKey_key" ON "littlehouse"."media_body_refs"("bankQuestionId", "usageKey");
CREATE INDEX "media_body_refs_usageKey_idx" ON "littlehouse"."media_body_refs"("usageKey");
CREATE INDEX "media_body_refs_assetId_idx" ON "littlehouse"."media_body_refs"("assetId");

ALTER TABLE "littlehouse"."media_body_refs" ADD CONSTRAINT "media_body_refs_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "littlehouse"."lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."media_body_refs" ADD CONSTRAINT "media_body_refs_bankQuestionId_fkey" FOREIGN KEY ("bankQuestionId") REFERENCES "littlehouse"."bank_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."media_body_refs" ADD CONSTRAINT "media_body_refs_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "littlehouse"."media_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
