-- Course ownership transfer (D-263). Additive: 1 enum + 1 table, nothing
-- existing is touched.
--
-- Hand-authored because `prisma migrate dev` cannot run here: the shadow
-- database replay fails on an older migration that references Supabase's `auth`
-- schema, which a shadow DB does not have.

-- CreateEnum
CREATE TYPE "littlehouse"."OwnerTransferStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'EXPIRED');

-- CreateTable
CREATE TABLE "littlehouse"."course_owner_transfers" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "fromUserId" TEXT NOT NULL,
    "toUserId" TEXT NOT NULL,
    "status" "littlehouse"."OwnerTransferStatus" NOT NULL DEFAULT 'PENDING',
    "keepAsCoTeacher" BOOLEAN NOT NULL DEFAULT true,
    "message" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "respondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "course_owner_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "course_owner_transfers_courseId_status_idx" ON "littlehouse"."course_owner_transfers"("courseId", "status");
CREATE INDEX "course_owner_transfers_toUserId_status_idx" ON "littlehouse"."course_owner_transfers"("toUserId", "status");
CREATE INDEX "course_owner_transfers_fromUserId_idx" ON "littlehouse"."course_owner_transfers"("fromUserId");

-- At most one PENDING transfer per course. Prisma cannot express a partial
-- unique index, so it is hand-authored here. This is also what makes two
-- concurrent accepts impossible without pessimistic locking.
CREATE UNIQUE INDEX "course_owner_transfers_one_pending" ON "littlehouse"."course_owner_transfers"("courseId") WHERE "status" = 'PENDING';

-- AddForeignKey
ALTER TABLE "littlehouse"."course_owner_transfers" ADD CONSTRAINT "course_owner_transfers_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."course_owner_transfers" ADD CONSTRAINT "course_owner_transfers_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."course_owner_transfers" ADD CONSTRAINT "course_owner_transfers_toUserId_fkey" FOREIGN KEY ("toUserId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
