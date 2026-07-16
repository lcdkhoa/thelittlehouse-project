-- Multimedia asset registry (D-198, phase 1). Additive: 3 enums + 1 table.
-- Records every uploaded video/audio/image so the /teach/multimedia manager can
-- list, show usage (computed live, not stored), delete and replace them.

-- CreateEnum
CREATE TYPE "littlehouse"."MediaKind" AS ENUM ('VIDEO', 'AUDIO', 'IMAGE');
CREATE TYPE "littlehouse"."MediaProvider" AS ENUM ('BUNNY', 'R2', 'CLOUDINARY');
CREATE TYPE "littlehouse"."MediaStatus" AS ENUM ('UPLOADING', 'READY', 'FAILED');

-- CreateTable
CREATE TABLE "littlehouse"."media_assets" (
    "id" TEXT NOT NULL,
    "kind" "littlehouse"."MediaKind" NOT NULL,
    "provider" "littlehouse"."MediaProvider" NOT NULL,
    "status" "littlehouse"."MediaStatus" NOT NULL DEFAULT 'UPLOADING',
    "bunnyVideoId" TEXT,
    "url" TEXT,
    "providerKey" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "sizeBytes" INTEGER,
    "durationSec" INTEGER,
    "width" INTEGER,
    "height" INTEGER,
    "ownerId" TEXT,
    "uploadedById" TEXT,
    "courseId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_bunnyVideoId_key" ON "littlehouse"."media_assets"("bunnyVideoId");
CREATE UNIQUE INDEX "media_assets_url_key" ON "littlehouse"."media_assets"("url");
CREATE INDEX "media_assets_ownerId_kind_idx" ON "littlehouse"."media_assets"("ownerId", "kind");
CREATE INDEX "media_assets_courseId_idx" ON "littlehouse"."media_assets"("courseId");

-- AddForeignKey
ALTER TABLE "littlehouse"."media_assets" ADD CONSTRAINT "media_assets_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "littlehouse"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."media_assets" ADD CONSTRAINT "media_assets_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "littlehouse"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."media_assets" ADD CONSTRAINT "media_assets_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
