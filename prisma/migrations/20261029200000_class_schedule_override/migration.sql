-- Class phase 3, part 2: per-class schedule and password overrides. Additive only.

CREATE TABLE "littlehouse"."class_schedule_overrides" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "moduleId" TEXT,
    "sectionId" TEXT,
    "lessonId" TEXT,
    "windowSet" BOOLEAN NOT NULL DEFAULT false,
    "availableFrom" TIMESTAMP(3),
    "availableUntil" TIMESTAMP(3),
    "dueSet" BOOLEAN NOT NULL DEFAULT false,
    "dueAt" TIMESTAMP(3),
    "passwordSet" BOOLEAN NOT NULL DEFAULT false,
    "passwordHash" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "class_schedule_overrides_pkey" PRIMARY KEY ("id"),
    -- Exactly one target per row; Prisma cannot declare this, so the DB enforces it.
    CONSTRAINT "class_schedule_overrides_one_target" CHECK (num_nonnulls("moduleId", "sectionId", "lessonId") = 1)
);

CREATE UNIQUE INDEX "class_schedule_overrides_classId_moduleId_key" ON "littlehouse"."class_schedule_overrides"("classId", "moduleId");
CREATE UNIQUE INDEX "class_schedule_overrides_classId_sectionId_key" ON "littlehouse"."class_schedule_overrides"("classId", "sectionId");
CREATE UNIQUE INDEX "class_schedule_overrides_classId_lessonId_key" ON "littlehouse"."class_schedule_overrides"("classId", "lessonId");
CREATE INDEX "class_schedule_overrides_moduleId_idx" ON "littlehouse"."class_schedule_overrides"("moduleId");
CREATE INDEX "class_schedule_overrides_sectionId_idx" ON "littlehouse"."class_schedule_overrides"("sectionId");
CREATE INDEX "class_schedule_overrides_lessonId_idx" ON "littlehouse"."class_schedule_overrides"("lessonId");

ALTER TABLE "littlehouse"."class_schedule_overrides" ADD CONSTRAINT "class_schedule_overrides_classId_fkey" FOREIGN KEY ("classId") REFERENCES "littlehouse"."classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."class_schedule_overrides" ADD CONSTRAINT "class_schedule_overrides_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "littlehouse"."modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."class_schedule_overrides" ADD CONSTRAINT "class_schedule_overrides_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "littlehouse"."sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."class_schedule_overrides" ADD CONSTRAINT "class_schedule_overrides_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "littlehouse"."lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
