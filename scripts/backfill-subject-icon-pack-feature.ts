/**
 * D-357 — backfill the catalog row for `subject_icon_pack` (added by D-356).
 *
 * Adding a key to `prisma/seed-content/plans.ts` does NOT create the DB row.
 * `/pricing` renders features straight from the DB (`page.tsx:57`) and
 * `/admin/plans` only draws features that HAVE a DB row
 * (`PlansManager.tsx:87-96` filters unseeded registry entries out), so until
 * this runs `subject_icon_pack` is invisible on the pricing table, cannot be
 * toggled by hand, and resolves fail-closed `false` for premium/ultra too.
 *
 * DELIBERATELY NOT `npm run db:seed`: `seed.ts:99-103` upserts the WHOLE matrix
 * with `update: data`, and production has intentionally diverged from seed in
 * several cells (device_limit, max_private_courses, co_teachers…). A re-seed
 * would silently revert those. This touches exactly one key — same shape as
 * scripts/backfill-external-embed-feature.ts (D-325).
 *
 * Idempotent — safe to re-run. Prints the result per plan.
 *
 *   npx tsx scripts/backfill-subject-icon-pack-feature.ts
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { config } from "dotenv";
import { SEED_FEATURES, SEED_MATRIX } from "../prisma/seed-content/plans";

config({ path: ".env.local" });
config();

const FEATURE_KEY = "subject_icon_pack";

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
  console.log(`✓ Feature ${FEATURE_KEY} (${feature.id}) order=${data.order}`);

  const plans = await prisma.plan.findMany({ select: { id: true, key: true } });
  for (const plan of plans) {
    const cell = SEED_MATRIX[plan.key]?.[FEATURE_KEY];
    // `free` deliberately has NO cell — skip it rather than write a redundant
    // enabled=false row; the registry default already fails closed.
    if (!cell) {
      console.log(`  (skipping plan "${plan.key}" — no cell in SEED_MATRIX)`);
      continue;
    }
    const cellData = { enabled: cell.enabled, value: cell.value ?? null };
    await prisma.planFeature.upsert({
      where: { planId_featureId: { planId: plan.id, featureId: feature.id } },
      create: { planId: plan.id, featureId: feature.id, ...cellData },
      update: cellData,
    });
    console.log(`  ✓ ${plan.key}: enabled=${cellData.enabled}`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
