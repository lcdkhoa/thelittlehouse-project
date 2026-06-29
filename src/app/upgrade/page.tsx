import type { Metadata } from "next";
import Link from "next/link";
import { Button, Paper, Typography } from "@mui/material";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("upgrade.title");
}

// Placeholder checkout. Real billing (payment gateway, webhook, auto-upgrade)
// lands later — for now this explains how to upgrade and links back to pricing.
export default async function UpgradePage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>;
}) {
  const t = await getT();
  const { plan: planKey } = await searchParams;
  const plan = planKey
    ? await prisma.plan.findUnique({ where: { key: planKey }, select: { name: true } })
    : null;

  return (
    <PageContainer tier="reading">
      <PageHeader title={t("upgrade.title")} subtitle={t("upgrade.comingSoon")} />
      <Paper sx={{ p: 3 }}>
        <Typography sx={{ mb: 2 }}>
          {plan ? t("upgrade.contact", { plan: plan.name }) : t("upgrade.contactGeneric")}
        </Typography>
        <Button component={Link} href="/pricing" variant="outlined">
          {t("upgrade.backToPricing")}
        </Button>
      </Paper>
    </PageContainer>
  );
}
