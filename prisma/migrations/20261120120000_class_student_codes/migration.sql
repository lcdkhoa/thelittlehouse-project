-- Mã học sinh theo lớp (spec 2026-11-20). Additive only.

-- CreateTable
CREATE TABLE "littlehouse"."class_student_codes" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "codeNorm" TEXT NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "class_student_codes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "class_student_codes_classId_userId_key" ON "littlehouse"."class_student_codes"("classId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "class_student_codes_classId_codeNorm_key" ON "littlehouse"."class_student_codes"("classId", "codeNorm");

-- CreateIndex
CREATE INDEX "class_student_codes_userId_idx" ON "littlehouse"."class_student_codes"("userId");

-- AddForeignKey
ALTER TABLE "littlehouse"."class_student_codes" ADD CONSTRAINT "class_student_codes_classId_fkey" FOREIGN KEY ("classId") REFERENCES "littlehouse"."classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "littlehouse"."class_student_codes" ADD CONSTRAINT "class_student_codes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
