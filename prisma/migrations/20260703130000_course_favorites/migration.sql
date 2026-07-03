-- Server-persisted course favorites (bookmarks) — D-133.
CREATE TABLE "littlehouse"."course_favorites" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "course_favorites_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "course_favorites_userId_courseId_key" ON "littlehouse"."course_favorites"("userId", "courseId");

CREATE INDEX "course_favorites_courseId_idx" ON "littlehouse"."course_favorites"("courseId");

ALTER TABLE "littlehouse"."course_favorites" ADD CONSTRAINT "course_favorites_userId_fkey" FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "littlehouse"."course_favorites" ADD CONSTRAINT "course_favorites_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
