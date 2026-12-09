import { getRequestBrand } from "@/brands/server";
import "server-only";

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import ModernPageContainer from "@/components/ModernPageContainer";
import ModernPageHeader from "@/components/ModernPageHeader";
import UpgradeForm from "./UpgradeForm";
import { getPlanContext } from "@/lib/subscription";
import {
  effectiveTier,
  subscriptionPhase,
  computeGrant,
  computeDowngrade,
  TERM_DAYS,
} from "@/lib/subscription-core";
import { resolveCheckoutDiscount } from "@/lib/discounts";
import { BILLING_INTERVALS } from "@/lib/validation";

type BillingInterval = (typeof BILLING_INTERVALS)[number];

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("upgrade.title");
}

export default async function UpgradePage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; interval?: string }>;
}) {
  // Billing surfaces are hidden on white-label brands (D-154, brand hygiene).
  if (!(await getRequestBrand()).flags.billing) redirect("/courses");

  const t = await getT();
  const { plan: planKey, interval: rawInterval } = await searchParams;

  if (!planKey) {
    redirect("/pricing");
  }

  // Billing term (D-272). Anything unrecognised falls back to MONTH rather than
  // erroring — a stale/hand-edited link must not 500 the purchase funnel.
  const interval: BillingInterval = (BILLING_INTERVALS as readonly string[]).includes(
    rawInterval ?? "",
  )
    ? (rawInterval as BillingInterval)
    : "MONTH";

  const user = await getCurrentUser();
  if (!user) {
    const next = `/upgrade?plan=${planKey}&interval=${interval}`;
    redirect(`/login?next=${encodeURIComponent(next)}`);
  }

  const targetPlan = await prisma.plan.findUnique({
    where: { key: planKey, isActive: true },
    include: { prices: { where: { isActive: true } } },
  });

  if (!targetPlan) {
    redirect("/pricing");
  }

  const { ranks } = await getPlanContext();
  const now = new Date();
  const phase = subscriptionPhase(user.tier, user.tierExpiresAt, now);
  const curTier = effectiveTier(user.tier, user.tierExpiresAt, now);
  const userRank = ranks[curTier] ?? 0;
  const targetRank = ranks[planKey] ?? 0;

  const isDowngrade = targetRank < userRank && phase !== "grace";

  let prorationPreview = null;

  // Two different prices, deliberately:
  //  · targetMonthlyPrice — the MONTH row, the canonical unit ALL proration math
  //    is expressed in (see subscription-core: the /30 daily rate cancels in the
  //    ratio). Never substitute the term price here or bonus days come out wrong.
  //  · chargeAmount — what the buyer actually pays for the chosen term.
  const targetMonthlyPrice = targetPlan.prices.find((pr) => pr.interval === "MONTH")?.amount ?? 0;
  const chargeAmount =
    targetPlan.prices.find((pr) => pr.interval === interval)?.amount ?? targetMonthlyPrice;

  // Never render a 0-VND checkout form (e.g. clicking Free from /pricing while in grace).
  if (!isDowngrade && (planKey === "free" || chargeAmount <= 0)) {
    redirect("/pricing");
  }

  if (isDowngrade) {
    // Downgrade calculations
    const currentPlan = await prisma.plan.findUnique({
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
    const currentPlan = await prisma.plan.findUnique({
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
      interval,
      ranks,
    });

    // Calculate new expiry and bonus days (if any)
    const diffMs = preview.expiresAt.getTime() - now.getTime();
    const totalDays = diffMs <= 0 ? 0 : Math.floor(diffMs / 86400000);
    const purchasedDays = TERM_DAYS[interval] ?? 30;
    const bonusDays = Math.max(0, totalDays - purchasedDays);

    const renewFromExpiry = phase === "grace" && planKey === curTier && user.tierExpiresAt != null;
    prorationPreview = {
      isDowngrade: false,
      currentPlanName: currentPlan?.name ?? curTier,
      targetPlanName: targetPlan.name,
      bonusDays,
      newExpiresAt: preview.expiresAt.toISOString(),
      ...(renewFromExpiry
        ? { renewFromExpiry: true, fromDate: user.tierExpiresAt!.toISOString() }
        : {}),
    };
  }

  // Best auto-applied campaign for this plan (D-160). Shown pre-applied on the
  // form; checkout re-resolves best-for-buyer, so this is display-only. Skipped
  // for downgrades (no purchase). User-aware, so per-user caps are honored here.
  let autoDiscount = null;
  if (!isDowngrade && chargeAmount > 0) {
    const quote = await resolveCheckoutDiscount({
      userId: user.id,
      planKey,
      interval,
      amount: chargeAmount,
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
    <ModernPageContainer tier="reading">
      <ModernPageHeader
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
        interval={interval}
        amount={chargeAmount}
        autoDiscount={autoDiscount}
        prorationPreview={prorationPreview}
        currentExpiresAt={user.tierExpiresAt ? user.tierExpiresAt.toISOString() : null}
      />
    </ModernPageContainer>
  );
}
