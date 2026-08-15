/**
 * D-272 — apply the repricing to the live catalog.
 *
 * Writes, for every plan in SEED_MATRIX:
 *   · the Feature rows for keys the DB is missing (max_active_students,
 *     bandwidth_gb_per_month) plus refreshed metadata for existing ones,
 *   · every per-plan value cell,
 *   · the PlanPrice rows for MONTH / QUARTER / YEAR,
 *   · Plan.priceAmount (legacy display column).
 *
 * Deliberately NOT `npm run db:seed`: that also rewrites categories and the
 * admin role, and its blanket matrix update was already established as a
 * production hazard in D-270. This touches only the pricing catalog.
 *
 * Idempotent — safe to re-run. Prints a before/after diff of every change so
 * the effect is auditable rather than silent.
 *
 *   npx tsx scripts/apply-pricing-d272.ts          # dry run, prints the diff
 *   npx tsx scripts/apply-pricing-d272.ts --write  # actually writes
 */
import { config } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import {
  SEED_FEATURES,
  SEED_MATRIX,
  SEED_PLAN_PRICES,
  SEED_PLANS,
} from "../prisma/seed-content/plans";

config({ path: ".env.local" });
config();

const WRITE = process.argv.includes("--write");

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

const changes: string[] = [];
function note(line: string) {
  changes.push(line);
  console.log(`  ${line}`);
}

async function syncFeatures() {
  console.log("\n── Feature rows ──");
  for (const f of SEED_FEATURES) {
    const data = {
      name: f.name,
      category: f.category,
      icon: f.icon,
      order: f.order,
      valueType: f.valueType,
      enumOptions: [...f.enumOptions],
      unit: f.unit ?? null,
    };
    const existing = await prisma.feature.findUnique({ where: { key: f.key } });
    if (!existing) {
      note(`CREATE feature ${f.key}`);
      if (WRITE) await prisma.feature.create({ data: { key: f.key, ...data } });
      continue;
    }
    // enumOptions is the only metadata a value change depends on (a cell may
    // only hold one of the declared options), so it is the one worth reporting.
    const optsChanged = JSON.stringify(existing.enumOptions) !== JSON.stringify(data.enumOptions);
    if (optsChanged) {
      note(
        `UPDATE feature ${f.key} options ${JSON.stringify(existing.enumOptions)} → ${JSON.stringify(data.enumOptions)}`,
      );
    }
    if (WRITE) await prisma.feature.update({ where: { key: f.key }, data });
  }
}

async function syncMatrix() {
  console.log("\n── Per-plan values ──");
  const plans = await prisma.plan.findMany({ select: { id: true, key: true } });
  const features = await prisma.feature.findMany({ select: { id: true, key: true } });
  const planId = new Map(plans.map((p) => [p.key, p.id]));
  const featureId = new Map(features.map((f) => [f.key, f.id]));

  for (const [pKey, cells] of Object.entries(SEED_MATRIX)) {
    const pid = planId.get(pKey);
    if (!pid) {
      console.log(`  (skip plan "${pKey}" — not in DB)`);
      continue;
    }
    for (const [fKey, cell] of Object.entries(cells)) {
      const fid = featureId.get(fKey);
      if (!fid) {
        // Only reachable on a dry run, before syncFeatures() has created the row.
        console.log(`  (skip ${pKey}.${fKey} — feature row not created yet)`);
        continue;
      }
      const data = { enabled: cell.enabled, value: cell.value ?? null };
      const existing = await prisma.planFeature.findUnique({
        where: { planId_featureId: { planId: pid, featureId: fid } },
        select: { enabled: true, value: true },
      });
      const before = existing ? `${existing.enabled}/${existing.value ?? "-"}` : "(none)";
      const after = `${data.enabled}/${data.value ?? "-"}`;
      if (before !== after) note(`${pKey.padEnd(8)} ${fKey.padEnd(30)} ${before} → ${after}`);
      if (WRITE) {
        await prisma.planFeature.upsert({
          where: { planId_featureId: { planId: pid, featureId: fid } },
          create: { planId: pid, featureId: fid, ...data },
          update: data,
        });
      }
    }
  }
}

async function syncPrices() {
  console.log("\n── Prices ──");
  const plans = await prisma.plan.findMany({ select: { id: true, key: true, priceAmount: true } });
  const planId = new Map(plans.map((p) => [p.key, p.id]));

  for (const row of SEED_PLAN_PRICES) {
    const pid = planId.get(row.planKey);
    if (!pid) continue;
    const existing = await prisma.planPrice.findUnique({
      where: { planId_interval: { planId: pid, interval: row.interval } },
      select: { amount: true, isActive: true },
    });
    const before = existing
      ? `${existing.amount}${existing.isActive ? "" : " (inactive)"}`
      : "(none)";
    if (!existing || existing.amount !== row.amount || !existing.isActive) {
      note(`${row.planKey.padEnd(8)} ${row.interval.padEnd(8)} ${before} → ${row.amount}`);
    }
    if (WRITE) {
      await prisma.planPrice.upsert({
        where: { planId_interval: { planId: pid, interval: row.interval } },
        create: {
          planId: pid,
          interval: row.interval,
          amount: row.amount,
          currency: "VND",
          isActive: true,
        },
        // Re-activate as well as reprice: a term switched off in the past must
        // not stay hidden after we deliberately publish a price for it.
        update: { amount: row.amount, isActive: true },
      });
    }
  }

  for (const p of SEED_PLANS) {
    const current = plans.find((x) => x.key === p.key);
    if (current && current.priceAmount !== p.priceAmount) {
      note(`${p.key.padEnd(8)} Plan.priceAmount ${current.priceAmount} → ${p.priceAmount}`);
      if (WRITE) {
        await prisma.plan.update({ where: { key: p.key }, data: { priceAmount: p.priceAmount } });
      }
    }
  }
}

async function main() {
  console.log(WRITE ? "MODE: WRITE" : "MODE: DRY RUN (pass --write to apply)");
  await syncFeatures();
  await syncMatrix();
  await syncPrices();
  console.log(`\n${changes.length} change(s) ${WRITE ? "applied" : "pending"}.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
