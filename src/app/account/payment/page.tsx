import type { Metadata } from "next";
import PaymentSection from "@/components/Auth/PaymentSection";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("account.tabs.payment");
}

export default async function AccountPaymentPage() {
  const t = await getT();
  const user = await getCurrentUser();

  // Fetch user order history
  const orders = user
    ? await prisma.order.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 10,
      })
    : [];

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("account.tabs.payment")} subtitle={t("account.payment.subtitle")} />
      <PaymentSection
        userTier={user?.tier ?? "free"}
        tierExpiresAt={user?.tierExpiresAt?.toISOString() ?? null}
        orders={orders.map((o) => ({
          id: o.id,
          orderCode: o.orderCode,
          planKey: o.planKey,
          interval: o.interval,
          amount: o.amount,
          provider: o.provider,
          status: o.status,
          createdAt: o.createdAt.toISOString(),
        }))}
      />
    </PageContainer>
  );
}
