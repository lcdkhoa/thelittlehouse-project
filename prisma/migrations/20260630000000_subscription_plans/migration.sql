-- Subscription plans & feature catalog (D-XX). Purely additive — 3 new tables.
-- Plans are hierarchical (rank); PlanFeature is the explicit enablement matrix.
-- user.tier (String) references Plan.key. See docs/superpowers/specs/
-- 2026-06-29-subscription-feature-gating-design.md.

-- CreateTable: plans
CREATE TABLE "littlehouse"."plans" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "description" TEXT,
    "priceAmount" INTEGER,
    "badge" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable: features
CREATE TABLE "littlehouse"."features" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "icon" TEXT,
    "category" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "features_pkey" PRIMARY KEY ("id")
);

-- CreateTable: plan_features
CREATE TABLE "littlehouse"."plan_features" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "featureId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "plan_features_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "plans_key_key" ON "littlehouse"."plans"("key");

-- CreateIndex
CREATE UNIQUE INDEX "features_key_key" ON "littlehouse"."features"("key");

-- CreateIndex
CREATE UNIQUE INDEX "plan_features_planId_featureId_key" ON "littlehouse"."plan_features"("planId", "featureId");

-- CreateIndex
CREATE INDEX "plan_features_featureId_idx" ON "littlehouse"."plan_features"("featureId");

-- AddForeignKey
ALTER TABLE "littlehouse"."plan_features"
    ADD CONSTRAINT "plan_features_planId_fkey" FOREIGN KEY ("planId") REFERENCES "littlehouse"."plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "littlehouse"."plan_features"
    ADD CONSTRAINT "plan_features_featureId_fkey" FOREIGN KEY ("featureId") REFERENCES "littlehouse"."features"("id") ON DELETE CASCADE ON UPDATE CASCADE;
