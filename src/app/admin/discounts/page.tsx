import type { Metadata } from "next";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import DiscountsManager from "./DiscountsManager";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("admin.discounts.title");
}

// Admin discount-code console (D-153). Guarded by the admin layout's AuthGuard;
// every write re-checks requireAdmin server-side.
export default async function AdminDiscountsPage() {
  const t = await getT();
  const [discounts, plans] = await Promise.all([
    prisma.discount.findMany({
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { orders: true } } },
    }),
    prisma.plan.findMany({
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
