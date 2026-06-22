-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "littlehouse";

-- CreateEnum
CREATE TYPE "littlehouse"."Role" AS ENUM ('ADMIN', 'EDITOR', 'VIEWER');

-- CreateTable
CREATE TABLE "littlehouse"."users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "role" "littlehouse"."Role" NOT NULL DEFAULT 'VIEWER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "littlehouse"."learning" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "excerpt" TEXT NOT NULL,
    "coverImage" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "author" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "category" TEXT,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "readTime" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "ownerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "learning_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "littlehouse"."users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "learning_slug_key" ON "littlehouse"."learning"("slug");

-- CreateIndex
CREATE INDEX "learning_ownerId_idx" ON "littlehouse"."learning"("ownerId");

-- AddForeignKey
ALTER TABLE "littlehouse"."learning" ADD CONSTRAINT "learning_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "littlehouse"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
