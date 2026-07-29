import type { Metadata } from "next";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import PlansManager from "./PlansManager";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("admin.plans.title");
}

// Admin plans/features/matrix editor. Guarded by the admin layout's AuthGuard;
// every write re-checks requireAdmin server-side.
export default async function AdminPlansPage() {
  const t = await getT();
  const [plans, features] = await Promise.all([
    prisma.plan.findMany({
      orderBy: { rank: "asc" },
      include: {
        features: true,
        // Every term, active or not: a deactivated term still shows its last
        // price in the editor so re-selling it is a toggle, not a retype (D-284).
        prices: true,
      },
    }),
    prisma.feature.findMany({ orderBy: { order: "asc" } }),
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
          prices: p.prices.map((pr) => ({
            interval: pr.interval,
            amount: pr.amount,
            isActive: pr.isActive,
            savingPct: pr.savingPct,
            showSaving: pr.showSaving,
          })),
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
