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
    prisma.plan.findMany({ orderBy: { rank: "asc" }, include: { features: true } }),
    prisma.feature.findMany({ orderBy: { order: "asc" } }),
  ]);

  // Build the set of enabled (planId, featureId) cells for the client grid.
  const enabled = new Set<string>();
  for (const p of plans) {
    for (const pf of p.features) {
      if (pf.enabled) enabled.add(`${p.id}:${pf.featureId}`);
    }
  }

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("admin.plans.title")} subtitle={t("admin.plans.subtitle")} />
      <PlansManager
        plans={plans.map((p) => ({ id: p.id, key: p.key, name: p.name, rank: p.rank }))}
        features={features.map((f) => ({ id: f.id, key: f.key, name: f.name, category: f.category }))}
        enabledCells={[...enabled]}
      />
    </PageContainer>
  );
}
