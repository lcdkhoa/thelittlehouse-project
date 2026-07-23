import assert from "node:assert";
import { createRequire } from "node:module";
import { config } from "dotenv";
config({ path: ".env.local" });
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

// `subscription.ts` opens with `import "server-only"`, whose default (CJS) entry
// throws outside the Next bundler. Under tsx we stub it to a no-op so the module
// can load; the marker has no runtime behavior to exercise here.
const require = createRequire(import.meta.url);
type ModuleWithLoader = { _load: (...args: unknown[]) => unknown };
const Module = require("node:module") as ModuleWithLoader;
const origLoad = Module._load.bind(Module);
Module._load = (...args: unknown[]) => (args[0] === "server-only" ? {} : origLoad(...args));

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

// Raw-client script: scoped rows must name their tenant (single root, P1a).
const ROOT_TENANT_ID = "root";

async function main() {
  const { applySubscriptionForOrder } = await import("../src/lib/subscription");
  const { getTenantDb } = await import("../src/lib/tenant/db");
  const { runAsPlatform } = await import("../src/lib/tenant/with-tenant");
  const tenantDb = getTenantDb();
  const email = `paytest_${Date.now()}@example.com`;
  const user = await prisma.user.create({
    data: { tenantId: ROOT_TENANT_ID, name: "Pay Test", email, tier: "free" },
  });
  const order = await prisma.order.create({
    data: {
      orderCode: `T${Date.now()}`,
      userId: user.id,
      planKey: "premium",
      interval: "MONTH",
      amount: 99000,
      provider: "VNPAY",
      status: "PAID",
      expiresAt: new Date(Date.now() + 9e5),
    },
  });

  await runAsPlatform(() => tenantDb.$transaction((tx) => applySubscriptionForOrder(order.id, tx)));
  const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  assert.equal(after.tier, "premium", "tier granted");
  assert.ok(after.tierExpiresAt, "expiry set");
  const events = await prisma.subscriptionEvent.count({ where: { userId: user.id } });
  assert.equal(events, 1, "one event");
  console.log("✓ applySubscriptionForOrder grants premium + writes one event");

  // Re-applying the SAME order must throw ORDER_ALREADY_APPLIED (appliedAt is set).
  await assert.rejects(
    () =>
      runAsPlatform(() => tenantDb.$transaction((tx) => applySubscriptionForOrder(order.id, tx))),
    /ORDER_ALREADY_APPLIED/,
    "re-apply throws ORDER_ALREADY_APPLIED",
  );
  console.log("✓ re-applying same order throws ORDER_ALREADY_APPLIED");

  // cleanup
  await prisma.subscriptionEvent.deleteMany({ where: { userId: user.id } });
  await prisma.order.deleteMany({ where: { userId: user.id } });
  await prisma.user.delete({ where: { id: user.id } });
  console.log("✓ cleaned up");
  await prisma.$disconnect();
}
main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
