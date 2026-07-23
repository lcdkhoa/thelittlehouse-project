import type { Metadata } from "next";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { getTenantDb } from "@/lib/tenant/db";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import PlansManager from "./PlansManager";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function generateMetadata$inner(): Promise<Metadata> {
  return pageTitleFromKey("admin.plans.title");
}

// Admin plans/features/matrix editor. Guarded by the admin layout's AuthGuard;
// every write re-checks requireAdmin server-side.
async function AdminPlansPage$inner() {
  const t = await getT();
  const [plans, features] = await Promise.all([
    getTenantDb().plan.findMany({
      orderBy: { rank: "asc" },
      include: {
        features: true,
        prices: { where: { interval: "MONTH", isActive: true } },
      },
    }),
    getTenantDb().feature.findMany({ orderBy: { order: "asc" } }),
  ]);

  // Build the enabled cell set + per-cell values for the client grid.
  const enabled = new Set<string>();
  const cellValues: Record<string, string> = {};
  for (const p of plans) {
    for (const pf of p.features) {
      if (pf.enabled) enabled.add(`${p.id}:${pf.featureId}`);
      if (pf.value != null) cellValues[`${p.id}:${pf.featureId}`] = pf.value;
    }
  }

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("admin.plans.title")} subtitle={t("admin.plans.subtitle")} />
      <PlansManager
        plans={plans.map((p) => ({
          id: p.id,
          key: p.key,
          name: p.name,
          rank: p.rank,
          description: p.description,
          monthlyAmount: p.prices[0]?.amount ?? null,
          badge: p.badge,
          order: p.order,
          isActive: p.isActive,
        }))}
        features={features.map((f) => ({
          id: f.id,
          key: f.key,
          valueType: f.valueType as "boolean" | "number" | "enum",
          enumOptions: f.enumOptions,
          unit: f.unit,
        }))}
        enabledCells={[...enabled]}
        cellValues={cellValues}
      />
    </PageContainer>
  );
}

export async function generateMetadata(...args: Parameters<typeof generateMetadata$inner>) {
  return runRequestTenant(() => generateMetadata$inner(...args));
}

export default async function AdminPlansPage(...args: Parameters<typeof AdminPlansPage$inner>) {
  return runRequestTenant(() => AdminPlansPage$inner(...args));
}
