import { config as loadEnv } from "dotenv";

// Load env before constructing the client (robust whether run via
// `prisma db seed` or directly with `tsx prisma/seed.ts`).
loadEnv({ path: ".env.local" });
loadEnv();

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { SEED_CATEGORIES } from "./seed-content/categories";
import { SEED_FEATURES, SEED_MATRIX, SEED_PLANS, SEED_PLAN_PRICES } from "./seed-content/plans";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

/**
 * Promote the ADMIN_EMAIL account to the `admin` role. Admin is never
 * self-assignable at signup, so this is how the platform owner is granted
 * privileges: sign up normally with that email, then run the seed.
 */
async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!email) {
    console.log("(skip admin: ADMIN_EMAIL not set)");
    return;
  }
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    console.log(`(admin "${email}" not found — sign up with this email, then re-run db:seed)`);
    return;
  }
  if (user.role === "admin") {
    console.log(`admin already set: ${email}`);
    return;
  }
  await prisma.user.update({ where: { id: user.id }, data: { role: "admin" } });
  console.log(`✓ Promoted to admin: ${email}`);
}

/**
 * Upsert the controlled course-category vocabulary (see Decision Log D-96). Keyed
 * by `slug` so re-seeding is idempotent and name/group/order edits propagate.
 */
async function seedCategories() {
  for (const c of SEED_CATEGORIES) {
    await prisma.category.upsert({
      where: { slug: c.slug },
      create: {
        slug: c.slug,
        name: c.name,
        group: c.group,
        groupName: c.groupName,
        sortOrder: c.sortOrder,
      },
      update: {
        name: c.name,
        group: c.group,
        groupName: c.groupName,
        sortOrder: c.sortOrder,
      },
    });
  }
  console.log(`✓ Seeded ${SEED_CATEGORIES.length} course categories`);
}

/** Upsert the subscription catalog (plans, features, and the enable matrix). */
async function seedPlans() {
  for (const p of SEED_PLANS) {
    await prisma.plan.upsert({ where: { key: p.key }, create: p, update: p });
  }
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
    await prisma.feature.upsert({
      where: { key: f.key },
      create: { key: f.key, ...data },
      update: data,
    });
  }
  const plans = await prisma.plan.findMany({ select: { id: true, key: true } });
  const features = await prisma.feature.findMany({ select: { id: true, key: true } });
  const planId = new Map(plans.map((p) => [p.key, p.id]));
  const featureId = new Map(features.map((f) => [f.key, f.id]));

  for (const [pKey, cells] of Object.entries(SEED_MATRIX)) {
    const pid = planId.get(pKey);
    if (!pid) continue;
    for (const [fKey, cell] of Object.entries(cells)) {
      const fid = featureId.get(fKey);
      if (!fid) continue;
      const data = { enabled: cell.enabled, value: cell.value ?? null };
      await prisma.planFeature.upsert({
        where: { planId_featureId: { planId: pid, featureId: fid } },
        create: { planId: pid, featureId: fid, ...data },
        update: data,
      });
    }
  }
  console.log(`✓ Seeded ${SEED_PLANS.length} plans, ${SEED_FEATURES.length} features`);
}

/**
 * Seed purchasable prices (PlanPrice) — CREATE-ONLY, keyed by (planId, interval).
 *
 * Deliberately does NOT update an existing row: prices are admin-owned in
 * `/admin/plans`, and a re-seed that wrote them back would silently undo the
 * owner's pricing on a live DB (the same class of landmine as the hand-tuned
 * PlanFeature cells). Only terms listed in SEED_PLAN_PRICES exist at all — an
 * unpriced term is simply not for sale until the admin prices it.
 */
async function seedPlanPrices() {
  const plans = await prisma.plan.findMany({ select: { id: true, key: true } });
  const planId = new Map(plans.map((p) => [p.key, p.id]));
  let created = 0;
  for (const pr of SEED_PLAN_PRICES) {
    const pid = planId.get(pr.planKey);
    if (!pid) continue;
    const existing = await prisma.planPrice.findUnique({
      where: { planId_interval: { planId: pid, interval: pr.interval } },
      select: { id: true },
    });
    if (existing) continue;
    await prisma.planPrice.create({
      data: {
        planId: pid,
        interval: pr.interval,
        amount: pr.amount,
        currency: "VND",
        isActive: true,
      },
    });
    created += 1;
  }
  console.log(`✓ Plan prices: ${created} created, ${SEED_PLAN_PRICES.length - created} kept as-is`);
}

async function main() {
  await seedAdmin();
  await seedCategories();
  await seedPlans();
  await seedPlanPrices();
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error("Seeding failed:", error);
    await prisma.$disconnect();
    process.exit(1);
  });
