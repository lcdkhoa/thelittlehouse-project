-- D-284: per-term saving badge on the pricing page.
-- `savingPct` NULL = derive the badge from this plan's MONTH price; a number
-- pins it. `showSaving` hides the badge for that term entirely.
-- Additive and non-destructive: existing rows keep their price and get the
-- badge switched on with automatic (NULL) derivation, which reproduces the
-- previously hardcoded −10% / −20% for the seeded catalog.
ALTER TABLE "littlehouse"."plan_prices" ADD COLUMN "savingPct" INTEGER;
ALTER TABLE "littlehouse"."plan_prices" ADD COLUMN "showSaving" BOOLEAN NOT NULL DEFAULT true;
