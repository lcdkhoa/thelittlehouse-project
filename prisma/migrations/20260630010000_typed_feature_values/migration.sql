-- Typed feature values (boolean/number/enum) on the catalog.
ALTER TABLE "littlehouse"."features"
  ADD COLUMN "valueType" TEXT NOT NULL DEFAULT 'boolean',
  ADD COLUMN "enumOptions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "unit" TEXT;

ALTER TABLE "littlehouse"."plan_features"
  ADD COLUMN "value" TEXT;
