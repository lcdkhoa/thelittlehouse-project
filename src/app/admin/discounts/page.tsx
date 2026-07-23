import type { Metadata } from "next";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { getTenantDb } from "@/lib/tenant/db";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import DiscountsManager from "./DiscountsManager";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function generateMetadata$inner(): Promise<Metadata> {
  return pageTitleFromKey("admin.discounts.title");
}

// Admin discount-code console (D-153). Guarded by the admin layout's AuthGuard;
// every write re-checks requireAdmin server-side.
async function AdminDiscountsPage$inner() {
  const t = await getT();
  const [discounts, plans] = await Promise.all([
    getTenantDb().discount.findMany({
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { orders: true } } },
    }),
    getTenantDb().plan.findMany({
      where: { isActive: true },
      orderBy: { rank: "asc" },
      select: { key: true, name: true },
    }),
  ]);

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("admin.discounts.title")} subtitle={t("admin.discounts.subtitle")} />
      <DiscountsManager
        discounts={discounts.map((d) => ({
          id: d.id,
          kind: d.kind as "CODE" | "AUTO",
          code: d.code,
          name: d.name,
          type: d.type as "PERCENT" | "FIXED",
          value: d.value,
          maxDiscountAmount: d.maxDiscountAmount,
          minOrderAmount: d.minOrderAmount,
          planKeys: d.planKeys,
          intervals: d.intervals,
          startsAt: d.startsAt?.toISOString() ?? null,
          endsAt: d.endsAt?.toISOString() ?? null,
          maxRedemptions: d.maxRedemptions,
          maxRedemptionsPerUser: d.maxRedemptionsPerUser,
          redemptionCount: d.redemptionCount,
          isActive: d.isActive,
          orderCount: d._count.orders,
        }))}
        plans={plans}
      />
    </PageContainer>
  );
}

export async function generateMetadata(...args: Parameters<typeof generateMetadata$inner>) {
  return runRequestTenant(() => generateMetadata$inner(...args));
}

export default async function AdminDiscountsPage(
  ...args: Parameters<typeof AdminDiscountsPage$inner>
) {
  return runRequestTenant(() => AdminDiscountsPage$inner(...args));
}
