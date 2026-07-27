/**
 * D-269 P0.1 — backfill the `storage_max_mb` catalog row.
 *
 * Production had NO `Feature` row for `storage_max_mb` at all (verified 2026-07-27),
 * so `getLimitForTier` fell through to the registry default for every tier — every
 * teacher, ultra included, was capped at the fail-closed baseline. This script
 * creates the `Feature` row plus the three `PlanFeature` cells.
 *
 * Deliberately NOT `npm run db:seed`: that seeds the whole matrix with a blanket
 * `update`, and production has drifted from the seed in ~9 other cells that were
 * tuned on purpose (device_limit 1/3/3, max_private_courses, co_teachers, …).
 * Re-seeding would silently revert them. This touches one key and nothing else.
 *
 * Idempotent — safe to re-run. Prints the resulting rows.
 *
 *   npx tsx scripts/backfill-storage-feature.ts
 */
import { config } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { SEED_FEATURES, SEED_MATRIX } from "../prisma/seed-content/plans";

config({ path: ".env.local" });
config();

const FEATURE_KEY = "storage_max_mb";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function main() {
  const def = SEED_FEATURES.find((f) => f.key === FEATURE_KEY);
  if (!def) throw new Error(`${FEATURE_KEY} missing from SEED_FEATURES`);

  const data = {
    name: def.name,
    category: def.category,
    icon: def.icon,
    order: def.order,
    valueType: def.valueType,
    enumOptions: [...def.enumOptions],
    unit: def.unit ?? null,
  };
  const feature = await prisma.feature.upsert({
    where: { key: FEATURE_KEY },
    create: { key: FEATURE_KEY, ...data },
    update: data,
  });
  console.log(`✓ Feature ${FEATURE_KEY} (${feature.id})`);

  const plans = await prisma.plan.findMany({ select: { id: true, key: true } });
  for (const plan of plans) {
    const cell = SEED_MATRIX[plan.key]?.[FEATURE_KEY];
    if (!cell) {
      console.log(`  (skip plan "${plan.key}" — no cell in SEED_MATRIX)`);
      continue;
    }
    const cellData = { enabled: cell.enabled, value: cell.value ?? null };
    await prisma.planFeature.upsert({
      where: { planId_featureId: { planId: plan.id, featureId: feature.id } },
      create: { planId: plan.id, featureId: feature.id, ...cellData },
      update: cellData,
    });
    console.log(`  ✓ ${plan.key}: enabled=${cellData.enabled} value=${cellData.value}`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
