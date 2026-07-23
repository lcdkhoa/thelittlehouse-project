import { getRequestBrand } from "@/brands/server";
import "server-only";

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTenantDb } from "@/lib/tenant/db";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
import { getCurrentUser } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import UpgradeForm from "./UpgradeForm";
import { getPlanContext } from "@/lib/subscription";
import { effectiveTier, computeGrant, computeDowngrade } from "@/lib/subscription-core";
import { resolveCheckoutDiscount } from "@/lib/discounts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function generateMetadata$inner(): Promise<Metadata> {
  return pageTitleFromKey("upgrade.title");
}

async function UpgradePage$inner({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  // Billing surfaces are hidden on white-label brands (D-154, brand hygiene).
  if (!(await getRequestBrand()).flags.billing) redirect("/courses");

  const t = await getT();
  const { plan: planKey } = await searchParams;

  if (!planKey) {
    redirect("/pricing");
  }

  const user = await getCurrentUser();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/upgrade?plan=${planKey}`)}`);
  }

  const targetPlan = await getTenantDb().plan.findUnique({
    where: { key: planKey, isActive: true },
    include: { prices: { where: { isActive: true } } },
  });

  if (!targetPlan) {
    redirect("/pricing");
  }

  const { ranks } = await getPlanContext();
  const now = new Date();
  const curTier = effectiveTier(user.tier, user.tierExpiresAt, now);
  const userRank = ranks[curTier] ?? 0;
  const targetRank = ranks[planKey] ?? 0;

  const isDowngrade = targetRank < userRank;

  let prorationPreview = null;

  const targetMonthlyPrice = targetPlan.prices.find((pr) => pr.interval === "MONTH")?.amount ?? 0;

  if (isDowngrade) {
    // Downgrade calculations
    const currentPlan = await getTenantDb().plan.findUnique({
      where: { key: curTier },
      include: { prices: { where: { isActive: true } } },
    });
    const curMonthlyPrice = currentPlan?.prices.find((pr) => pr.interval === "MONTH")?.amount ?? 0;

    if (curMonthlyPrice > 0) {
      const preview = computeDowngrade({
        now,
        currentExpiresAt: user.tierExpiresAt,
        currentMonthly: curMonthlyPrice,
        targetMonthly: targetMonthlyPrice,
        targetTier: planKey,
      });

      // calculate converted days
      const diffMs = preview.expiresAt.getTime() - now.getTime();
      const convertedDays = diffMs <= 0 ? 0 : Math.floor(diffMs / 86400000);

      prorationPreview = {
        isDowngrade: true,
        currentPlanName: currentPlan?.name ?? curTier,
        targetPlanName: targetPlan.name,
        convertedDays,
        newExpiresAt: preview.expiresAt.toISOString(),
      };
    }
  } else {
    // Upgrade / Renew calculations
    const currentPlan = await getTenantDb().plan.findUnique({
      where: { key: curTier },
      include: { prices: { where: { isActive: true } } },
    });
    const curMonthlyPrice = currentPlan?.prices.find((pr) => pr.interval === "MONTH")?.amount ?? 0;

    const preview = computeGrant({
      now,
      currentTier: curTier,
      currentExpiresAt: user.tierExpiresAt,
      currentMonthly: curMonthlyPrice || null,
      purchasedTier: planKey,
      purchasedMonthly: targetMonthlyPrice,
      interval: "MONTH",
      ranks,
    });

    // Calculate new expiry and bonus days (if any)
    const diffMs = preview.expiresAt.getTime() - now.getTime();
    const totalDays = diffMs <= 0 ? 0 : Math.floor(diffMs / 86400000);
    const purchasedDays = 30; // MONTH is 30 days
    const bonusDays = Math.max(0, totalDays - purchasedDays);

    prorationPreview = {
      isDowngrade: false,
      currentPlanName: currentPlan?.name ?? curTier,
      targetPlanName: targetPlan.name,
      bonusDays,
      newExpiresAt: preview.expiresAt.toISOString(),
    };
  }

  // Best auto-applied campaign for this plan (D-160). Shown pre-applied on the
  // form; checkout re-resolves best-for-buyer, so this is display-only. Skipped
  // for downgrades (no purchase). User-aware, so per-user caps are honored here.
  let autoDiscount = null;
  if (!isDowngrade && targetMonthlyPrice > 0) {
    const quote = await resolveCheckoutDiscount({
      userId: user.id,
      planKey,
      interval: "MONTH",
      amount: targetMonthlyPrice,
    });
    if (quote && quote.discount.kind === "AUTO") {
      autoDiscount = {
        name: quote.discount.name,
        type: quote.discount.type as "PERCENT" | "FIXED",
        value: quote.discount.value,
        originalAmount: quote.originalAmount,
        discountAmount: quote.discountAmount,
        finalAmount: quote.finalAmount,
        endsAt: quote.discount.endsAt ? quote.discount.endsAt.toISOString() : null,
      };
    }
  }

  return (
    <PageContainer tier="reading">
      <PageHeader
        breadcrumbs={[
          { label: t("common.home"), href: "/" },
          { label: t("pricing.title"), href: "/pricing" },
          { label: t("upgrade.title") },
        ]}
        title={t("upgrade.title")}
        subtitle={targetPlan.name}
      />
      <UpgradeForm
        planKey={planKey}
        planName={targetPlan.name}
        amount={targetMonthlyPrice}
        autoDiscount={autoDiscount}
        prorationPreview={prorationPreview}
        currentExpiresAt={user.tierExpiresAt ? user.tierExpiresAt.toISOString() : null}
      />
    </PageContainer>
  );
}

export async function generateMetadata(...args: Parameters<typeof generateMetadata$inner>) {
  return runRequestTenant(() => generateMetadata$inner(...args));
}

export default async function UpgradePage(...args: Parameters<typeof UpgradePage$inner>) {
  return runRequestTenant(() => UpgradePage$inner(...args));
}
