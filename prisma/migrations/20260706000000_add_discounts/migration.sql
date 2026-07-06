-- D-153: admin-managed discounts (Phase 1: codes; kind AUTO reserved for
-- Phase 2 campaigns) + snapshot columns on orders. orders.amount stays the
-- FINAL payable amount so the VietQR QR / webhook / IPN amount checks are
-- untouched.

-- CreateTable
CREATE TABLE "littlehouse"."discounts" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'CODE',
    "code" TEXT,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "maxDiscountAmount" INTEGER,
    "minOrderAmount" INTEGER,
    "planKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "intervals" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "maxRedemptions" INTEGER,
    "maxRedemptionsPerUser" INTEGER,
    "redemptionCount" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "discounts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "discounts_code_key" ON "littlehouse"."discounts"("code");

-- CreateIndex
CREATE INDEX "discounts_isActive_idx" ON "littlehouse"."discounts"("isActive");

-- AlterTable
ALTER TABLE "littlehouse"."orders"
    ADD COLUMN "discountId" TEXT,
    ADD COLUMN "originalAmount" INTEGER,
    ADD COLUMN "discountAmount" INTEGER NOT NULL DEFAULT 0;

-- AddForeignKey
ALTER TABLE "littlehouse"."orders"
    ADD CONSTRAINT "orders_discountId_fkey" FOREIGN KEY ("discountId")
    REFERENCES "littlehouse"."discounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
