-- Khoá mật khẩu + lịch cho Nhóm và Bài học (D-410). Thuần cộng thêm, nullable, không
-- default: code cũ không đọc các cột/bảng này, nên áp trước hay sau deploy đều được.

ALTER TABLE "littlehouse"."sections" ADD COLUMN "passwordHash" TEXT;
ALTER TABLE "littlehouse"."sections" ADD COLUMN "availableFrom" TIMESTAMP(3);
ALTER TABLE "littlehouse"."sections" ADD COLUMN "availableUntil" TIMESTAMP(3);

ALTER TABLE "littlehouse"."lessons" ADD COLUMN "passwordHash" TEXT;
ALTER TABLE "littlehouse"."lessons" ADD COLUMN "availableFrom" TIMESTAMP(3);
ALTER TABLE "littlehouse"."lessons" ADD COLUMN "availableUntil" TIMESTAMP(3);

CREATE TABLE "littlehouse"."section_unlocks" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "unlockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "section_unlocks_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "littlehouse"."lesson_unlocks" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "unlockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lesson_unlocks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "section_unlocks_userId_idx" ON "littlehouse"."section_unlocks"("userId");
CREATE UNIQUE INDEX "section_unlocks_sectionId_userId_key" ON "littlehouse"."section_unlocks"("sectionId", "userId");
CREATE INDEX "lesson_unlocks_userId_idx" ON "littlehouse"."lesson_unlocks"("userId");
CREATE UNIQUE INDEX "lesson_unlocks_lessonId_userId_key" ON "littlehouse"."lesson_unlocks"("lessonId", "userId");

ALTER TABLE "littlehouse"."section_unlocks" ADD CONSTRAINT "section_unlocks_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "littlehouse"."sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."section_unlocks" ADD CONSTRAINT "section_unlocks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."lesson_unlocks" ADD CONSTRAINT "lesson_unlocks_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "littlehouse"."lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."lesson_unlocks" ADD CONSTRAINT "lesson_unlocks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
