import { redirect } from "next/navigation";
import { getRequestBrand } from "@/brands/server";
import "server-only";

import type { Metadata } from "next";
import { getT } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import ModernPageContainer from "@/components/ModernPageContainer";
import ModernPageHeader from "@/components/ModernPageHeader";
import PricingTable from "./PricingTable";

import { effectiveTier, graceEndsAt, subscriptionPhase } from "@/lib/subscription-core";
import { resolveCheckoutDiscount } from "@/lib/discounts";
import { featureDef } from "@/configs/features";
import { BILLING_INTERVALS } from "@/lib/validation";

export interface PricingPromo {
  name: string;
  type: "PERCENT" | "FIXED";
  value: number;
  discountAmount: number;
  finalAmount: number;
  endsAt: string | null;
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("pricing.title");
}

// Public pricing/comparison page. Reads the same catalog the admin edits and
// renders an Azota-style matrix. Marks the signed-in user's current plan.
export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ highlight?: string; feature?: string }>;
}) {
  // Billing surfaces are hidden on white-label brands (D-154, brand hygiene).
  if (!(await getRequestBrand()).flags.billing) redirect("/courses");

  const t = await getT();
  const { highlight } = await searchParams;
  const user = await getCurrentUser();
  const [plans, features, dbUser] = await Promise.all([
    prisma.plan.findMany({
      where: { isActive: true },
      orderBy: { order: "asc" },
      include: {
        features: true,
        prices: { where: { isActive: true } },
      },
    }),
    prisma.feature.findMany({ where: { enabled: true }, orderBy: { order: "asc" } }),
    user
      ? prisma.user.findUnique({ where: { id: user.id }, select: { isDemo: true } })
      : Promise.resolve(null),
  ]);

  // (planId,featureId) → enabled, plus per-cell values for number/enum features.
  const enabled = new Set<string>();
  const cellValues: Record<string, string> = {};
  for (const p of plans)
    for (const pf of p.features) {
      if (pf.enabled) enabled.add(`${p.id}:${pf.featureId}`);
      if (pf.value != null) cellValues[`${p.id}:${pf.featureId}`] = pf.value;
    }

  const now = new Date();
  const currentPhase = user ? subscriptionPhase(user.tier, user.tierExpiresAt, now) : "free";
  const currentPlanKey = user ? effectiveTier(user.tier, user.tierExpiresAt, now) : "free";
  const graceEnd =
    currentPhase === "grace" && user?.tierExpiresAt && !dbUser?.isDemo
      ? graceEndsAt(user.tierExpiresAt)
      : null;

  // Best auto-applied campaign per plan PER INTERVAL (D-160/D-272). Resolved for
  // every purchasable term, not just MONTH: a campaign may be scoped to certain
  // intervals (Discount.intervals), so reusing the monthly quote on the yearly
  // card would advertise a discount checkout then refuses to honour. Keyed
  // `planKey:interval`. User-aware when signed in (per-user caps honored);
  // anonymous visitors see the headline promo. Paid plans only.
  const promos: Record<string, PricingPromo> = {};
  await Promise.all(
    plans.flatMap((p) =>
      BILLING_INTERVALS.map(async (interval) => {
        const amount = p.prices.find((pr) => pr.interval === interval)?.amount ?? 0;
        if (amount <= 0) return;
        const quote = await resolveCheckoutDiscount({
          userId: user?.id ?? null,
          planKey: p.key,
          interval,
          amount,
        });
        if (quote && quote.discount.kind === "AUTO") {
          promos[`${p.key}:${interval}`] = {
            name: quote.discount.name,
            type: quote.discount.type as "PERCENT" | "FIXED",
            value: quote.discount.value,
            discountAmount: quote.discountAmount,
            finalAmount: quote.finalAmount,
            endsAt: quote.discount.endsAt ? quote.discount.endsAt.toISOString() : null,
          };
        }
      }),
    ),
  );

  return (
    <ModernPageContainer tier="wide">
      <ModernPageHeader title={t("pricing.title")} subtitle={t("pricing.subtitle")} />
      <PricingTable
        isAuthenticated={!!user}
        currentPlanKey={currentPlanKey}
        currentPhase={currentPhase}
        graceEndsAt={graceEnd ? graceEnd.toISOString() : null}
        currentExpiresAt={
          user && currentPlanKey !== "free" && user.tierExpiresAt
            ? user.tierExpiresAt.toISOString()
            : null
        }
        highlightKey={highlight ?? null}
        plans={plans.map((p) => ({
          id: p.id,
          key: p.key,
          name: p.name,
          rank: p.rank,
          badge: p.badge,
          description: p.description,
          prices: p.prices.map((pr) => ({
            interval: pr.interval,
            amount: pr.amount,
            // Saving badge, admin-controlled per term (D-284): null savingPct
            // means "derive it from the monthly price".
            savingPct: pr.savingPct,
            showSaving: pr.showSaving,
          })),
        }))}
        features={features.map((f) => ({
          id: f.id,
          key: f.key,
          name: f.name,
          // Same reason as `unit` below: `Feature.category` holds legacy display
          // text (Vietnamese, e.g. "Giảng dạy") while the registry holds the
          // stable key ("teaching") that `features.category.*` is keyed on.
          // Reading the DB column would look up a translation whose key is
          // itself already-translated text, and miss. Verified: all 32 seeded
          // feature keys exist in FEATURE_REGISTRY, so nothing loses its group.
          category: featureDef(f.key)?.category ?? f.category,
          valueType: f.valueType as "boolean" | "number" | "enum",
          // The unit comes from the code registry, NOT the DB column: `Feature.unit`
          // holds legacy display text (Vietnamese, e.g. "thiết bị") while the
          // registry holds the stable key ("device") that `features.units.*` is
          // keyed on. Reading the DB column here would look up a translation whose
          // key is itself already-translated text, and miss.
          unit: featureDef(f.key)?.unit ?? null,
        }))}
        enabledCells={[...enabled]}
        cellValues={cellValues}
        promos={promos}
        showYourPlan={user?.role === "teacher"}
      />
    </ModernPageContainer>
  );
}
