-- D-272: per-owner, per-month usage counters behind the new pricing axes.
-- Holds the estimated video-bandwidth total plus the "already warned at this
-- level" watermarks for bandwidth and active students, so each threshold
-- notifies once per month instead of once per event.
CREATE TABLE "littlehouse"."owner_usage" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "bandwidthBytes" BIGINT NOT NULL DEFAULT 0,
    "bandwidthNotifiedPct" INTEGER NOT NULL DEFAULT 0,
    "activeNotifiedPct" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "owner_usage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "owner_usage_ownerId_period_key"
    ON "littlehouse"."owner_usage"("ownerId", "period");

ALTER TABLE "littlehouse"."owner_usage"
    ADD CONSTRAINT "owner_usage_ownerId_fkey"
    FOREIGN KEY ("ownerId") REFERENCES "littlehouse"."users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
