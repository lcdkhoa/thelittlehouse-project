-- PlanPrice
CREATE TABLE "littlehouse"."plan_prices" (
  "id" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "interval" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'VND',
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "plan_prices_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "plan_prices_planId_interval_key" ON "littlehouse"."plan_prices"("planId", "interval");
ALTER TABLE "littlehouse"."plan_prices"
  ADD CONSTRAINT "plan_prices_planId_fkey" FOREIGN KEY ("planId")
  REFERENCES "littlehouse"."plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Order
CREATE TABLE "littlehouse"."orders" (
  "id" TEXT NOT NULL,
  "orderCode" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "planKey" TEXT NOT NULL,
  "interval" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'VND',
  "provider" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "gatewayTxnRef" TEXT,
  "rawPayload" JSONB,
  "paidAt" TIMESTAMP(3),
  "appliedAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "orders_orderCode_key" ON "littlehouse"."orders"("orderCode");
CREATE INDEX "orders_userId_idx" ON "littlehouse"."orders"("userId");
CREATE INDEX "orders_status_idx" ON "littlehouse"."orders"("status");
ALTER TABLE "littlehouse"."orders"
  ADD CONSTRAINT "orders_userId_fkey" FOREIGN KEY ("userId")
  REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- SubscriptionEvent
CREATE TABLE "littlehouse"."subscription_events" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "fromTier" TEXT,
  "toTier" TEXT,
  "fromExpiresAt" TIMESTAMP(3),
  "toExpiresAt" TIMESTAMP(3),
  "orderId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "subscription_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "subscription_events_userId_idx" ON "littlehouse"."subscription_events"("userId");
ALTER TABLE "littlehouse"."subscription_events"
  ADD CONSTRAINT "subscription_events_userId_fkey" FOREIGN KEY ("userId")
  REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- User columns
ALTER TABLE "littlehouse"."users" ADD COLUMN "tierExpiresAt" TIMESTAMP(3);
ALTER TABLE "littlehouse"."users" ADD COLUMN "expiryReminderFor" TIMESTAMP(3);
