-- Tệp đính kèm bài học / khoá học (D-329).
--
-- AN TOÀN THEO THỨ TỰ: thuần cộng thêm — 1 bảng mới, không đụng bảng nào đang có,
-- không cột NOT NULL nào thêm vào bảng cũ. Code đang chạy trên production không
-- biết bảng này vẫn hoạt động bình thường, nên áp trước hay sau deploy đều được.
--
-- Hand-authored vì `prisma migrate dev` không chạy được ở repo này (shadow DB
-- replay hỏng ở một migration cũ tham chiếu schema `auth` của Supabase).
--
-- KHÔNG có backfill: bảng mới, chưa có dữ liệu cũ nào cần đóng dấu.

-- CreateTable
CREATE TABLE "littlehouse"."lesson_attachments" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "lessonId" TEXT,
    "name" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "r2Key" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "ownerId" TEXT,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lesson_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "lesson_attachments_r2Key_key" ON "littlehouse"."lesson_attachments"("r2Key");
CREATE INDEX "lesson_attachments_lessonId_idx" ON "littlehouse"."lesson_attachments"("lessonId");
CREATE INDEX "lesson_attachments_courseId_lessonId_idx" ON "littlehouse"."lesson_attachments"("courseId", "lessonId");
CREATE INDEX "lesson_attachments_ownerId_idx" ON "littlehouse"."lesson_attachments"("ownerId");

-- AddForeignKey
ALTER TABLE "littlehouse"."lesson_attachments" ADD CONSTRAINT "lesson_attachments_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."lesson_attachments" ADD CONSTRAINT "lesson_attachments_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "littlehouse"."lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."lesson_attachments" ADD CONSTRAINT "lesson_attachments_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "littlehouse"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."lesson_attachments" ADD CONSTRAINT "lesson_attachments_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "littlehouse"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
