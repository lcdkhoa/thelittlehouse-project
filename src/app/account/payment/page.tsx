import type { Metadata } from "next";
import Link from "next/link";
import { Button, Paper, Typography } from "@mui/material";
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
  const plan = await prisma.plan.findUnique({
    where: { key: user?.tier ?? "free" },
    select: { name: true },
  });

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("account.tabs.payment")} subtitle={t("account.payment.subtitle")} />
      <Paper sx={{ p: 3, mb: 3 }}>
        <Typography sx={{ mb: 2 }}>
          {t("upgrade.currentPlan", { plan: plan?.name ?? user?.tier ?? "free" })}
        </Typography>
        <Button component={Link} href="/pricing" variant="contained">
          {t("pricing.title")}
        </Button>
      </Paper>
      <PaymentSection />
    </PageContainer>
  );
}
