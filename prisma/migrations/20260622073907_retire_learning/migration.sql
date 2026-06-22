/*
  Warnings:

  - You are about to drop the `learning` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "littlehouse"."learning" DROP CONSTRAINT "learning_ownerId_fkey";

-- DropTable
DROP TABLE "littlehouse"."learning";
