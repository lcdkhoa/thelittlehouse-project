import "server-only";

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Box, Typography } from "@mui/material";
import { getRequestBrand } from "@/brands/server";
import PlanBenefits, { type PlanBenefit } from "@/components/Auth/PlanBenefits";
import PlanSummaryStrip, { type PlanSummary } from "@/app/account/components/PlanSummaryStrip";
import PlanTicket from "@/app/account/components/PlanTicket";
import PaymentSection from "@/components/Auth/PaymentSection";
import ModernButton from "@/components/ModernButton";
import ModernText from "@/components/ModernText";
import ModernPageContainer from "@/components/ModernPageContainer";
import ModernPageHeader from "@/components/ModernPageHeader";
import ModernStubCard from "@/components/ModernStubCard";
import { BookOpenIcon } from "@/components/icons";
import { FEATURE_REGISTRY, type FeatureDef } from "@/configs/features";
import { getT } from "@/i18n/server";
import { getAccountTicketData } from "@/lib/account-ticket";
import { getCurrentUser } from "@/lib/auth";
import { getCatalog } from "@/lib/entitlements";
import { resolveValue } from "@/lib/entitlements-core";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("account.tabs.payment");
}

export default async function AccountSubscriptionPage() {
  // Billing surfaces are hidden on white-label brands (D-154, brand hygiene).
  const brand = await getRequestBrand();
  if (!brand.flags.billing) redirect("/courses");

  const t = await getT();
  const user = await getCurrentUser();

  if (!user) {
    return (
      <ModernPageContainer tier="wide">
        <ModernPageHeader
          title={t("account.tabs.payment")}
          subtitle={t("account.payment.subtitle")}
        />
      </ModernPageContainer>
    );
  }

  // Subscription tiers gate teacher/authoring capabilities; a student only
  // learns, so there is nothing for them to subscribe to. Show a friendly
  // notice pointing them back to their teacher/courses instead of the plan +
  // transaction view.
  if (user.role === "student") {
    return (
      <ModernPageContainer tier="wide">
        <ModernPageHeader
          title={t("account.tabs.payment")}
          subtitle={t("account.payment.studentSubtitle")}
        />
        <ModernStubCard
          tone="plain"
          aria-label={t("account.payment.studentTitle")}
          stub={
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              {t("account.ticket.studentFree")}
            </Typography>
          }
        >
          <Box
            sx={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 2,
              textAlign: "center",
            }}
          >
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              {t("account.payment.studentTitle")}
            </Typography>
            <ModernText variant="body1" sx={{ color: "text.secondary", maxWidth: 460 }}>
              {t("account.payment.studentBody")}
            </ModernText>
            <ModernButton
              buttonVariant="primary"
              href="/courses"
              startIcon={<BookOpenIcon size={16} />}
              sx={{ mt: 1, py: 1.2, px: 3, borderRadius: "var(--lh-radius-sm)" }}
            >
              {t("account.payment.browseCourses")}
            </ModernButton>
          </Box>
        </ModernStubCard>
      </ModernPageContainer>
    );
  }

  const [data, plans, { catalog }, orders] = await Promise.all([
    getAccountTicketData(user.id, brand.flags.billing),
    prisma.plan.findMany({
      where: { isActive: true },
      orderBy: { order: "asc" },
      select: {
        key: true,
        name: true,
        prices: {
          where: { isActive: true, interval: "MONTH" },
          select: { amount: true },
        },
      },
    }),
    getCatalog(),
    prisma.order.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      // Project only what PaymentSection renders; skip the rawPayload blob.
      select: {
        id: true,
        orderCode: true,
        planKey: true,
        interval: true,
        amount: true,
        provider: true,
        status: true,
        createdAt: true,
      },
    }),
  ]);

  const summaries: PlanSummary[] = plans.map((p) => {
    const v = resolveValue(catalog, "max_active_students", { planKey: p.key, isAdmin: false });
    const cap = typeof v === "number" ? v : Number(v);
    return {
      key: p.key,
      name: p.name,
      seatCap: Number.isFinite(cap) && cap > 0 ? cap : null,
      monthly: p.prices[0]?.amount ?? null,
    };
  });

  // Resolve the whole registry on the user's PLAN — note isAdmin: false even for
  // an admin: this card describes what the plan grants, not the viewer's bypass.
  const benefits: PlanBenefit[] = (Object.values(FEATURE_REGISTRY) as FeatureDef[]).map((def) => ({
    key: def.key,
    category: def.category,
    valueType: def.type,
    unit: def.unit ?? null,
    value: resolveValue(catalog, def.key, { planKey: data.planKey, isAdmin: false }),
  }));

  const current = summaries.find((p) => p.key === data.planKey);

  return (
    <ModernPageContainer tier="wide">
      <ModernPageHeader
        title={t("account.tabs.payment")}
        subtitle={t("account.payment.subtitle")}
      />
      <Box sx={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <PlanTicket
          data={data}
          planName={current?.name ?? data.planKey}
          monthlyPrice={current?.monthly ?? null}
        />
        {user.role !== "admin" ? (
          <PlanBenefits tier={data.planKey} benefits={benefits} seatsUsed={data.seats?.used} />
        ) : null}
        <PlanSummaryStrip
          plans={summaries}
          currentKey={user.role === "admin" ? "" : data.planKey}
        />
        <PaymentSection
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
      </Box>
    </ModernPageContainer>
  );
}
