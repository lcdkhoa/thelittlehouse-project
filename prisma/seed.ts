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

// The seed is a platform bootstrap script that runs on the RAW client (no tenant
// context), so scoped rows it writes must carry the tenant explicitly. Today the
// platform is single-tenant: everything belongs to the `root` tenant (P1a).
const ROOT_TENANT_ID = "root";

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
  // `email` is no longer a standalone unique (re-scoped to the composite
  // `tenant_email`, P1a) — look up within the root tenant via findFirst.
  const user = await prisma.user.findFirst({ where: { tenantId: ROOT_TENANT_ID, email } });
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
      where: { tenant_slug: { tenantId: ROOT_TENANT_ID, slug: c.slug } },
      create: {
        tenantId: ROOT_TENANT_ID,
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

/** Upsert purchasable prices (PlanPrice). Keyed by (planId, interval) → idempotent. */
async function seedPlanPrices() {
  const plans = await prisma.plan.findMany({ select: { id: true, key: true } });
  const planId = new Map(plans.map((p) => [p.key, p.id]));
  for (const pr of SEED_PLAN_PRICES) {
    const pid = planId.get(pr.planKey);
    if (!pid) continue;
    const data = { amount: pr.amount, currency: "VND", isActive: true };
    await prisma.planPrice.upsert({
      where: { planId_interval: { planId: pid, interval: pr.interval } },
      create: { planId: pid, interval: pr.interval, ...data },
      update: data,
    });
  }
  console.log(`✓ Seeded ${SEED_PLAN_PRICES.length} plan prices`);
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
