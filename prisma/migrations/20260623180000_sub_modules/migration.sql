-- CreateTable: sub-modules (lesson groups)
CREATE TABLE "littlehouse"."sections" (
    "id" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sections_moduleId_idx" ON "littlehouse"."sections"("moduleId");

-- AlterTable: lessons gain an optional section
ALTER TABLE "littlehouse"."lessons" ADD COLUMN     "sectionId" TEXT;

-- CreateIndex
CREATE INDEX "lessons_sectionId_idx" ON "littlehouse"."lessons"("sectionId");

-- AddForeignKey
ALTER TABLE "littlehouse"."sections" ADD CONSTRAINT "sections_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "littlehouse"."modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "littlehouse"."lessons" ADD CONSTRAINT "lessons_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "littlehouse"."sections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- DropColumn + DropEnum: ModuleKind is retired (see Decision Log D-39)
ALTER TABLE "littlehouse"."modules" DROP COLUMN "kind";
DROP TYPE "littlehouse"."ModuleKind";
