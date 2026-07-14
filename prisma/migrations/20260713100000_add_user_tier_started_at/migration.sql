-- Start of the current paid subscription period. Written at every tier
-- transition (purchase, renewal, upgrade, downgrade, admin grant); nulled on
-- expiry back to free.
ALTER TABLE "littlehouse"."users" ADD COLUMN "tierStartedAt" TIMESTAMP(3);

-- Backfill existing paid users. Best source: the most recent SubscriptionEvent
-- that moved the user ONTO their current tier — exact for anyone who checked out.
UPDATE "littlehouse"."users" u
SET "tierStartedAt" = e."createdAt"
FROM (
  SELECT DISTINCT ON ("userId") "userId", "toTier", "createdAt"
  FROM "littlehouse"."subscription_events"
  ORDER BY "userId", "createdAt" DESC
) e
WHERE e."userId" = u."id"
  AND e."toTier" = u."tier"
  AND u."tier" <> 'free'
  AND u."tierExpiresAt" IS NOT NULL;

-- Fallback for paid users with an expiry but no matching event (legacy rows):
-- assume the canonical 30-day term. Only affects the width of a progress bar,
-- never an entitlement.
UPDATE "littlehouse"."users"
SET "tierStartedAt" = "tierExpiresAt" - INTERVAL '30 days'
WHERE "tier" <> 'free'
  AND "tierExpiresAt" IS NOT NULL
  AND "tierStartedAt" IS NULL;
