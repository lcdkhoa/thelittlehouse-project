import { redirect } from "next/navigation";
import { getRequestBrand } from "@/brands/server";
import "server-only";

import type { Metadata } from "next";
import { Paper, Stack, Typography } from "@mui/material";
import PaymentSection from "@/components/Auth/PaymentSection";
import type { PlanBenefit } from "@/components/Auth/PlanBenefits";
import ModernButton from "@/components/ModernButton";
import ModernText from "@/components/ModernText";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { GraduationCapIcon } from "@/components/icons";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { getCurrentUser } from "@/lib/auth";
import { getTenantDb } from "@/lib/tenant/db";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
import { tokens } from "@/styles/color";

import { effectiveTier } from "@/lib/subscription-core";
import { FEATURE_REGISTRY, type FeatureDef } from "@/configs/features";
import { getCatalog } from "@/lib/entitlements";
import { resolveValue } from "@/lib/entitlements-core";

export const dynamic = "force-dynamic";

async function generateMetadata$inner(): Promise<Metadata> {
  return pageTitleFromKey("account.tabs.payment");
}

async function AccountSubscriptionPage$inner() {
  // Billing surfaces are hidden on white-label brands (D-154, brand hygiene).
  if (!(await getRequestBrand()).flags.billing) redirect("/courses");

  const t = await getT();
  const user = await getCurrentUser();

  // Subscription tiers gate teacher/authoring capabilities; a student only
  // learns, so there is nothing for them to subscribe to. Show a friendly
  // notice pointing them back to their teacher/courses instead of the plan +
  // transaction view.
  if (user?.role === "student") {
    return (
      <PageContainer tier="wide">
        <PageHeader
          title={t("account.tabs.payment")}
          subtitle={t("account.payment.studentSubtitle")}
        />
        <Paper
          variant="outlined"
          sx={{ p: 6, borderRadius: `${tokens.radius.md}px`, textAlign: "center" }}
        >
          <Stack spacing={2} sx={{ alignItems: "center" }}>
            <GraduationCapIcon size={48} sx={{ color: "text.secondary" }} />
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              {t("account.payment.studentTitle")}
            </Typography>
            <ModernText variant="body1" color="text.secondary" sx={{ maxWidth: 460 }}>
              {t("account.payment.studentBody")}
            </ModernText>
            <ModernButton
              buttonVariant="primary"
              href="/courses"
              sx={{ mt: 1, py: 1.2, px: 3, borderRadius: `${tokens.radius.sm}px` }}
            >
              {t("account.payment.browseCourses")}
            </ModernButton>
          </Stack>
        </Paper>
      </PageContainer>
    );
  }

  // Fetch user order history
  const orders = user
    ? await getTenantDb().order.findMany({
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
      })
    : [];

  // The Better Auth session carries `tier`/`tierExpiresAt` but not `tierStartedAt`
  // (adding it there would mean a session-schema change + a Redis cache refresh),
  // so read the subscription period straight from the row.
  const period = user
    ? await getTenantDb().user.findUnique({
        where: { id: user.id },
        select: { tierStartedAt: true, tierExpiresAt: true },
      })
    : null;

  const now = new Date();
  const userTier = user ? effectiveTier(user.tier, period?.tierExpiresAt ?? null, now) : "free";

  // Resolve the whole registry on the user's PLAN — note isAdmin: false even for
  // an admin: this card describes what the plan grants, not the viewer's bypass.
  const { catalog } = await getCatalog();
  const benefits: PlanBenefit[] = (Object.values(FEATURE_REGISTRY) as FeatureDef[]).map((def) => ({
    key: def.key,
    category: def.category,
    valueType: def.type,
    unit: def.unit ?? null,
    value: resolveValue(catalog, def.key, { planKey: userTier, isAdmin: false }),
  }));

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("account.tabs.payment")} subtitle={t("account.payment.subtitle")} />
      <PaymentSection
        userTier={userTier}
        tierStartedAt={period?.tierStartedAt?.toISOString() ?? null}
        tierExpiresAt={period?.tierExpiresAt?.toISOString() ?? null}
        benefits={benefits}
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

export async function generateMetadata(...args: Parameters<typeof generateMetadata$inner>) {
  return runRequestTenant(() => generateMetadata$inner(...args));
}

export default async function AccountSubscriptionPage(
  ...args: Parameters<typeof AccountSubscriptionPage$inner>
) {
  return runRequestTenant(() => AccountSubscriptionPage$inner(...args));
}
