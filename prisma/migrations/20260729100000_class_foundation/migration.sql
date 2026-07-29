-- Pha 1 (expand) của epic Class/Cohort.
-- Additive hoàn toàn: 3 enum + 2 bảng + 4 cột nullable. Không cột nào NOT NULL,
-- không dữ liệu nào bị đụng, nên code đang chạy trên production vẫn hoạt động
-- bình thường sau khi migration này áp.
--
-- Hand-authored vì `prisma migrate dev` không chạy được ở repo này: shadow DB
-- replay hỏng ở một migration cũ tham chiếu schema `auth` của Supabase.

-- CreateEnum
CREATE TYPE "littlehouse"."ClassKind" AS ENUM ('OPEN', 'MANAGED');
CREATE TYPE "littlehouse"."ClassStatus" AS ENUM ('ACTIVE', 'ENDED');
CREATE TYPE "littlehouse"."ScheduleAnchor" AS ENUM ('CLASS_START', 'ENROLLMENT');

-- CreateTable
CREATE TABLE "littlehouse"."classes" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "kind" "littlehouse"."ClassKind" NOT NULL DEFAULT 'MANAGED',
    "status" "littlehouse"."ClassStatus" NOT NULL DEFAULT 'ACTIVE',
    "title" TEXT,
    "note" TEXT,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "anchor" "littlehouse"."ScheduleAnchor" NOT NULL DEFAULT 'CLASS_START',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "classes_pkey" PRIMARY KEY ("id")
);

-- CreateTable: KHÔNG có foreign key, cố ý (xem docstring model ClassMembership).
CREATE TABLE "littlehouse"."class_memberships" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "ownerId" TEXT,
    "userId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMP(3),

    CONSTRAINT "class_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "classes_courseId_status_idx" ON "littlehouse"."classes"("courseId", "status");
CREATE INDEX "class_memberships_classId_userId_idx" ON "littlehouse"."class_memberships"("classId", "userId");
CREATE INDEX "class_memberships_ownerId_joinedAt_idx" ON "littlehouse"."class_memberships"("ownerId", "joinedAt");

-- AlterTable: courses
ALTER TABLE "littlehouse"."courses" ADD COLUMN "openClassId" TEXT;
CREATE UNIQUE INDEX "courses_openClassId_key" ON "littlehouse"."courses"("openClassId");

-- AlterTable: enrollments (tất cả nullable ở PR này)
ALTER TABLE "littlehouse"."enrollments" ADD COLUMN "classId" TEXT;
ALTER TABLE "littlehouse"."enrollments" ADD COLUMN "classJoinedAt" TIMESTAMP(3);
ALTER TABLE "littlehouse"."enrollments" ADD COLUMN "completedAt" TIMESTAMP(3);
CREATE INDEX "enrollments_classId_idx" ON "littlehouse"."enrollments"("classId");

-- AddForeignKey
ALTER TABLE "littlehouse"."classes" ADD CONSTRAINT "classes_courseId_fkey"
    FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "littlehouse"."courses" ADD CONSTRAINT "courses_openClassId_fkey"
    FOREIGN KEY ("openClassId") REFERENCES "littlehouse"."classes"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "littlehouse"."enrollments" ADD CONSTRAINT "enrollments_classId_fkey"
    FOREIGN KEY ("classId") REFERENCES "littlehouse"."classes"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
