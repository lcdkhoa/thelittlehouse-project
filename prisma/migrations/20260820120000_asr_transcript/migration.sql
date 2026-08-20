-- Transcript tự động cho audio (D-394). Thuần cộng thêm, nullable, không default:
-- code cũ không biết bốn cột này vẫn chạy bình thường, nên áp trước hay sau deploy
-- đều được.
--
-- `transcriptStatus` là TEXT chứ không phải enum Postgres, để đồng bộ với
-- `transcriptSource` đã có sẵn trên CHÍNH bảng này. Tập giá trị đóng
-- (PENDING/RUNNING/DONE/FAILED) được ép ở tầng TypeScript, xem src/lib/asr.ts.
--
-- `transcriptError` giữ KHOÁ i18n, không giữ câu tiếng Anh của thư viện — cùng
-- luật với envelope lỗi 3 tầng (D-317).
--
-- `transcriptVtt` có thể tới ~366 KB cho một tệp 60 phút (đo 2026-08-19: 6,1 KB mỗi
-- phút trên tiếng nói thật). KHÔNG bao giờ đưa cột này vào `select` của một endpoint
-- danh sách.

ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "transcriptStatus" TEXT;
ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "transcriptError" TEXT;
ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "transcriptRequestedAt" TIMESTAMP(3);
ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "transcriptVtt" TEXT;

-- Cổng chặn hạn mức cộng theo NGÀY trên `transcriptRequestedAt`; không có index thì
-- mỗi lần bấm nút là một lần quét toàn bảng.
CREATE INDEX "media_assets_transcriptRequestedAt_idx"
  ON "littlehouse"."media_assets"("transcriptRequestedAt");
