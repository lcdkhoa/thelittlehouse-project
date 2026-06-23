-- CreateTable: per-learner course viewing preferences
CREATE TABLE "littlehouse"."course_settings" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "theme" TEXT,
    "bgType" TEXT NOT NULL DEFAULT 'none',
    "bgColor" TEXT,
    "bgImage" TEXT,
    "fontScale" INTEGER NOT NULL DEFAULT 100,
    "contentWidth" TEXT NOT NULL DEFAULT 'comfortable',
    "focusMode" BOOLEAN NOT NULL DEFAULT false,
    "hideWidgets" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "course_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "course_settings_userId_courseId_key" ON "littlehouse"."course_settings"("userId", "courseId");

-- CreateIndex
CREATE INDEX "course_settings_courseId_idx" ON "littlehouse"."course_settings"("courseId");

-- AddForeignKey
ALTER TABLE "littlehouse"."course_settings" ADD CONSTRAINT "course_settings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "littlehouse"."course_settings" ADD CONSTRAINT "course_settings_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
