-- AlterTable
ALTER TABLE "littlehouse"."users" ADD COLUMN     "tier" TEXT DEFAULT 'free';

-- CreateTable
CREATE TABLE "littlehouse"."device_login_requests" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "token" TEXT,
    "approvedById" TEXT,
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "device_login_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "device_login_requests_requestId_key" ON "littlehouse"."device_login_requests"("requestId");
