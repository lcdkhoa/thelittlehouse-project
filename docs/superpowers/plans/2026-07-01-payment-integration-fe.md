# Front-End Payment Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Integrate MoMo + VNPay billing flows into the Front-End, replacing mock pricing/upgrade/payment settings tabs with functional checkout, proration preview, downgrade, and transaction history components.

**Architecture:**

- pricing page query includes plan prices. `PricingTable` detects current user rank and renders relative action buttons ("Gia hạn", "Nâng cấp", "Hạ cấp") redirecting to `/upgrade?plan=key`.
- `/upgrade/page.tsx` acts as server transaction coordinator, performing proration math (`computeGrant` / `computeDowngrade`) on the server and passing previews to client-side `UpgradeForm.tsx`.
- `/account/payment/page.tsx` retrieves active subscription expiry stats and the last 10 database orders, rendering real-time tier metrics and a status history list.

**Tech Stack:** Next.js 16 (App Router), React 19, MUI 9, Prisma 7, TypeScript.

## Global Constraints

- Monthly billing interval only. Defers yearly billing to future backlog.
- Multi-language support (vi / en) for all user-facing copy via `useTranslation()`.
- Server files use `"server-only"` imports.
- Page design standard: `PageContainer tier="wide"` -> `PageHeader` -> `Paper` layouts.
- Lint and build must remain green (`npm run lint && npm run build`).

---

### Task 1: Pricing page & PricingTable updates

**Files:**

- Modify: `src/app/pricing/page.tsx`
- Modify: `src/app/pricing/PricingTable.tsx`

**Interfaces:**

- Consumes: `getCurrentUser()` from `@/lib/auth`, prisma plan price database structure.
- Produces: Updated pricing table showing comparative action buttons leading to `/upgrade?plan=<key>`.

- [ ] **Step 1: Update page.tsx query to include plan prices**
      In `src/app/pricing/page.tsx`, replace the plans query:

  ```ts
  // Replace around lines 27-30:
  const [plans, features] = await Promise.all([
    prisma.plan.findMany({
      where: { isActive: true },
      orderBy: { order: "asc" },
      include: {
        features: true,
        prices: { where: { isActive: true } },
      },
    }),
    prisma.feature.findMany({ where: { enabled: true }, orderBy: { order: "asc" } }),
  ]);
  ```

  Pass the `prices` and user's current tier (with fallback to "free") down to `PricingTable`:

  ```ts
  // Replace around lines 44-66:
  <PricingTable
    currentPlanKey={user?.tier ?? "free"}
    plans={plans.map((p) => ({
      id: p.id,
      key: p.key,
      name: p.name,
      rank: p.rank,
      badge: p.badge,
      description: p.description,
      // Pass prices:
      prices: p.prices.map((pr) => ({
        interval: pr.interval,
        amount: pr.amount,
      })),
    }))}
    // ... rest of features, enabledCells, cellValues
  />
  ```

- [ ] **Step 2: Update PricingTable.tsx to display prices from prices catalog and render dynamic button labels**
      In `src/app/pricing/PricingTable.tsx`, update interface `PlanCol`:

  ```ts
  interface PlanCol {
    id: string;
    key: string;
    name: string;
    rank: number;
    badge: string | null;
    description: string | null;
    prices: { interval: string; amount: number }[];
  }
  ```

  Extract price from monthly price row in `PricingTable.tsx`:

  ```ts
  // Inside plans.map((p) => { ...
  const monthlyPrice = p.prices.find((pr) => pr.interval === "MONTH")?.amount ?? null;
  ```

  Format and display `monthlyPrice` in the price section of each plan card:

  ```ts
  // Update around lines 168-205:
  {monthlyPrice == null || monthlyPrice === 0 ? (
    // ... render free text
  ) : (
    // ... render monthlyPrice.toLocaleString(bcp47) + perMonth translation
  )}
  ```

  Render buttons based on comparison ranks:
  - Let `currentRank` be resolved by finding the current plan's rank from `plans` props (or fallback to `0` for free).
  - Let `targetRank` be `p.rank`.
  - Let `buttonText` and `buttonHref` be determined as:
    - If `p.key === currentPlanKey`:
      - If `p.key === "free"`: text = `pricing.currentFree` (disabled).
      - Else: text = `pricing.renew`, href = `/upgrade?plan=${p.key}`.
    - If `targetRank > currentRank`: text = `pricing.upgrade`, href = `/upgrade?plan=${p.key}`.
    - If `targetRank < currentRank`: text = `pricing.downgrade`, href = `/upgrade?plan=${p.key}`.
      Update the button area:

  ```ts
  // Update around lines 210-240:
  <Box>
    {p.key === currentPlanKey && p.key === "free" ? (
      <Button variant="outlined" fullWidth disabled>
        {t("pricing.currentFree")}
      </Button>
    ) : (
      <Button
        variant={p.key === highlightKey ? "contained" : "outlined"}
        fullWidth
        onClick={() => router.push(`/upgrade?plan=${p.key}`)}
      >
        {p.key === currentPlanKey
          ? t("pricing.renew")
          : targetRank > currentRank
            ? t("pricing.upgrade")
            : t("pricing.downgrade")}
      </Button>
    )}
  </Box>
  ```

- [ ] **Step 3: Run linter to verify syntactical correctness**
      Run: `npm run lint`
      Expected: Clean execution (0 errors).

- [ ] **Step 4: Commit**
  ```bash
  git add src/app/pricing/page.tsx src/app/pricing/PricingTable.tsx
  git commit -m "feat(subs): update /pricing and PricingTable to display active prices and comparative actions"
  ```

---

### Task 2: Upgrade Server Component `/upgrade/page.tsx`

**Files:**

- Modify: `src/app/upgrade/page.tsx`

**Interfaces:**

- Consumes: `computeGrant`, `computeDowngrade`, `effectiveTier` from `@/lib/subscription-core`, `getCurrentUser()` from `@/lib/auth`.
- Produces: Server page executing proration math and rendering client-side `UpgradeForm.tsx`.

- [ ] **Step 1: Re-implement /upgrade/page.tsx**
      Replace the whole content of `src/app/upgrade/page.tsx`:

  ```ts
  import type { Metadata } from "next";
  import { redirect } from "next/navigation";
  import { prisma } from "@/lib/prisma";
  import { getCurrentUser } from "@/lib/auth";
  import { getT } from "@/i18n/server";
  import { pageTitleFromKey } from "@/lib/page-metadata";
  import PageContainer from "@/components/PageContainer";
  import PageHeader from "@/components/PageHeader";
  import UpgradeForm from "./UpgradeForm";
  import { getPlanContext } from "@/lib/subscription";
  import { effectiveTier, computeGrant, computeDowngrade } from "@/lib/subscription-core";

  export const runtime = "nodejs";
  export const dynamic = "force-dynamic";

  export async function generateMetadata(): Promise<Metadata> {
    return pageTitleFromKey("upgrade.title");
  }

  export default async function UpgradePage({
    searchParams,
  }: {
    searchParams: Promise<{ plan?: string }>;
  }) {
    const t = await getT();
    const { plan: planKey } = await searchParams;
    const user = await getCurrentUser();
    if (!user) {
      redirect(`/login?returnTo=/upgrade?plan=${planKey ?? ""}`);
    }

    if (!planKey) {
      redirect("/pricing");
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
    const curTier = effectiveTier(user.tier, user.tierExpiresAt, now);
    const userRank = ranks[curTier] ?? 0;
    const targetRank = ranks[planKey] ?? 0;

    const isDowngrade = targetRank < userRank;

    let prorationPreview = null;

    const targetMonthlyPrice = targetPlan.prices.find((pr) => pr.interval === "MONTH")?.amount ?? 0;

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
        const convertedDays = diffMs <= 0 ? 0 : Math.floor(diffMs / (86400000));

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
        interval: "MONTH",
        ranks,
      });

      // Calculate new expiry and bonus days (if any)
      const diffMs = preview.expiresAt.getTime() - now.getTime();
      const totalDays = diffMs <= 0 ? 0 : Math.floor(diffMs / (86400000));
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

    return (
      <PageContainer tier="reading">
        <PageHeader title={t("upgrade.title")} subtitle={targetPlan.name} />
        <UpgradeForm
          planKey={planKey}
          planName={targetPlan.name}
          amount={targetMonthlyPrice}
          prorationPreview={prorationPreview}
          currentExpiresAt={user.tierExpiresAt?.toISOString() ?? null}
        />
      </PageContainer>
    );
  }
  ```

- [ ] **Step 2: Commit**
  ```bash
  git add src/app/upgrade/page.tsx
  git commit -m "feat(subs): implement server-side proration calculations on /upgrade page"
  ```

---

### Task 3: Upgrade Client Form Component `UpgradeForm.tsx`

**Files:**

- Create: `src/app/upgrade/UpgradeForm.tsx`

**Interfaces:**

- Consumes: `apiFetch` from `@/lib/api-fetch`, UI tokens.
- Produces: UpgradeForm component managing checkout post requests and downgrade confirmation dialogs.

- [ ] **Step 1: Create `src/app/upgrade/UpgradeForm.tsx`**
      Write the client component:

  ```ts
  "use client";

  import { useState } from "react";
  import { useRouter } from "next/navigation";
  import {
    Box,
    Button,
    Card,
    CardContent,
    FormControl,
    FormControlLabel,
    Radio,
    RadioGroup,
    Stack,
    Typography,
    Alert,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogContentText,
    DialogActions,
  } from "@mui/material";
  import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
  import CheckCircleIcon from "@mui/icons-material/CheckCircle";
  import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
  import { useTranslation } from "@/contexts/LocaleContext";
  import { apiFetch } from "@/lib/api-fetch";
  import { tokens } from "@/styles/color";

  interface ProrationPreview {
    isDowngrade: boolean;
    currentPlanName: string;
    targetPlanName: string;
    bonusDays?: number;
    convertedDays?: number;
    newExpiresAt: string;
  }

  interface UpgradeFormProps {
    planKey: string;
    planName: string;
    amount: number;
    prorationPreview: ProrationPreview | null;
    currentExpiresAt: string | null;
  }

  export default function UpgradeForm({
    planKey,
    planName,
    amount,
    prorationPreview,
    currentExpiresAt,
  }: UpgradeFormProps) {
    const { t, locale } = useTranslation();
    const router = useRouter();
    const bcp47 = locale === "en" ? "en-US" : "vi-VN";

    const [provider, setProvider] = useState<"VNPAY" | "MOMO">("VNPAY");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [confirmOpen, setConfirmOpen] = useState(false);

    const isDowngrade = prorationPreview?.isDowngrade === true;

    const handleCheckout = async () => {
      setSubmitting(true);
      setError(null);
      try {
        const res = await apiFetch("/api/payments/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            planKey,
            interval: "MONTH",
            provider,
          }),
        });

        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.error ?? t("upgrade.checkoutError"));
        }

        window.location.href = json.data.redirectUrl;
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : t("teach.common.genericError"));
        setSubmitting(false);
      }
    };

    const handleDowngrade = async () => {
      setSubmitting(true);
      setError(null);
      setConfirmOpen(false);
      try {
        const res = await apiFetch("/api/payments/downgrade", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ planKey }),
        });

        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.error ?? t("upgrade.downgradeError"));
        }

        router.push("/account/payment?success=1");
        router.refresh();
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : t("teach.common.genericError"));
        setSubmitting(false);
      }
    };

    const formatDate = (isoString: string) => {
      return new Date(isoString).toLocaleDateString(bcp47, {
        year: "numeric",
        month: "long",
        day: "numeric",
      });
    };

    return (
      <Stack spacing={4}>
        {error && <Alert severity="error">{error}</Alert>}

        <Card variant="outlined" sx={{ borderRadius: `${tokens.radius.md}px` }}>
          <CardContent sx={{ p: 4 }}>
            {isDowngrade ? (
              <Stack spacing={3}>
                <Typography variant="h5" sx={{ fontWeight: 700, fontFamily: "var(--font-display)" }}>
                  {t("upgrade.downgradeTitle")}
                </Typography>
                <Typography variant="body1">
                  {t("upgrade.downgradeIntro", { plan: planName })}
                </Typography>

                {prorationPreview && (
                  <Alert severity="info" icon={<InfoOutlinedIcon />} sx={{ borderRadius: `${tokens.radius.sm}px` }}>
                    <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
                      {t("upgrade.prorationTitle")}
                    </Typography>
                    <Typography variant="body2">
                      {t("upgrade.downgradeProrationInfo", {
                        currentPlan: prorationPreview.currentPlanName,
                        days: prorationPreview.convertedDays,
                        targetPlan: prorationPreview.targetPlanName,
                        date: formatDate(prorationPreview.newExpiresAt),
                      })}
                    </Typography>
                  </Alert>
                )}

                <Button
                  variant="contained"
                  color="warning"
                  onClick={() => setConfirmOpen(true)}
                  disabled={submitting}
                  sx={{ py: 1.5, borderRadius: `${tokens.radius.sm}px`, fontWeight: 600 }}
                >
                  {submitting ? t("upgrade.processing") : t("upgrade.confirmDowngradeButton")}
                </Button>
              </Stack>
            ) : (
              <Stack spacing={4}>
                <Box>
                  <Typography variant="subtitle2" color="text.secondary" sx={{ textTransform: "uppercase", fontWeight: 700 }}>
                    {t("upgrade.billingPlan")}
                  </Typography>
                  <Typography variant="h4" sx={{ fontWeight: 800, fontFamily: "var(--font-display)", color: "primary.main", mt: 0.5 }}>
                    {planName}
                  </Typography>
                  <Typography variant="h5" sx={{ fontWeight: 700, mt: 1 }}>
                    {amount.toLocaleString(bcp47)} ₫ / {t("pricing.perMonth").toLowerCase()}
                  </Typography>
                </Box>

                {prorationPreview && (
                  <Alert severity="success" icon={<CheckCircleIcon />} sx={{ borderRadius: `${tokens.radius.sm}px` }}>
                    <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
                      {t("upgrade.newExpiryTitle")}
                    </Typography>
                    <Typography variant="body2" sx={{ mb: prorationPreview.bonusDays ? 0.5 : 0 }}>
                      {t("upgrade.expiryDateChange", { date: formatDate(prorationPreview.newExpiresAt) })}
                    </Typography>
                    {prorationPreview.bonusDays && prorationPreview.bonusDays > 0 ? (
                      <Typography variant="body2" sx={{ fontWeight: 500 }}>
                        {t("upgrade.bonusDaysInfo", {
                          days: prorationPreview.bonusDays,
                          currentPlan: prorationPreview.currentPlanName,
                        })}
                      </Typography>
                    ) : null}
                  </Alert>
                )}

                <Box>
                  <Typography variant="subtitle2" color="text.secondary" sx={{ textTransform: "uppercase", fontWeight: 700, mb: 2 }}>
                    {t("upgrade.selectProvider")}
                  </Typography>

                  <FormControl component="fieldset" sx={{ width: "100%" }}>
                    <RadioGroup value={provider} onChange={(e) => setProvider(e.target.value as "VNPAY" | "MOMO")}>
                      <Stack spacing={2}>
                        <FormControlLabel
                          value="VNPAY"
                          control={<Radio />}
                          label={
                            <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                              <Box
                                component="img"
                                src="https://sandbox.vnpayment.vn/paymentv2/Images/about/logo-vnpay.png"
                                alt="VNPay Logo"
                                sx={{ height: 24, objectFit: "contain" }}
                              />
                              <Typography variant="body2" sx={{ fontWeight: 600 }}>VNPay Gateway (ATM / QR)</Typography>
                            </Stack>
                          }
                          sx={{
                            border: "1px solid",
                            borderColor: provider === "VNPAY" ? "primary.main" : "divider",
                            borderRadius: `${tokens.radius.sm}px`,
                            p: 2,
                            width: "100%",
                            m: 0,
                            backgroundColor: provider === "VNPAY" ? "primary.50" : "transparent",
                          }}
                        />

                        <FormControlLabel
                          value="MOMO"
                          control={<Radio />}
                          label={
                            <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                              <Box
                                component="img"
                                src="https://upload.wikimedia.org/wikipedia/vi/f/fe/MoMo_Logo.png"
                                alt="MoMo Logo"
                                sx={{ height: 24, objectFit: "contain" }}
                              />
                              <Typography variant="body2" sx={{ fontWeight: 600 }}>MoMo Wallet</Typography>
                            </Stack>
                          }
                          sx={{
                            border: "1px solid",
                            borderColor: provider === "MOMO" ? "primary.main" : "divider",
                            borderRadius: `${tokens.radius.sm}px`,
                            p: 2,
                            width: "100%",
                            m: 0,
                            backgroundColor: provider === "MOMO" ? "primary.50" : "transparent",
                          }}
                        />
                      </Stack>
                    </RadioGroup>
                  </FormControl>
                </Box>

                <Button
                  variant="contained"
                  onClick={handleCheckout}
                  disabled={submitting}
                  endIcon={<ArrowForwardIcon />}
                  sx={{ py: 1.5, borderRadius: `${tokens.radius.sm}px`, fontWeight: 600 }}
                >
                  {submitting ? t("upgrade.processing") : t("upgrade.checkoutButton")}
                </Button>
              </Stack>
            )}
          </CardContent>
        </Card>

        {/* Confirmation Dialog for Downgrade */}
        <Dialog
          open={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          sx={{ "& .MuiPaper-root": { borderRadius: `${tokens.radius.md}px` } }}
        >
          <DialogTitle sx={{ fontWeight: 700 }}>
            {t("upgrade.confirmDowngradeTitle")}
          </DialogTitle>
          <DialogContent>
            <DialogContentText>
              {t("upgrade.confirmDowngradeBody", { plan: planName })}
            </DialogContentText>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 3 }}>
            <Button onClick={() => setConfirmOpen(false)} disabled={submitting}>
              {t("common.cancel")}
            </Button>
            <Button onClick={handleDowngrade} variant="contained" color="warning" disabled={submitting} autoFocus>
              {t("upgrade.confirmDowngradeButton")}
            </Button>
          </DialogActions>
        </Dialog>
      </Stack>
    );
  }
  ```

- [ ] **Step 2: Run linter to verify syntactical correctness**
      Run: `npm run lint`
      Expected: Clean execution.

- [ ] **Step 3: Commit**
  ```bash
  git add src/app/upgrade/UpgradeForm.tsx
  git commit -m "feat(subs): create client-side UpgradeForm component to handle payment provider selection and downgrade confirmation"
  ```

---

### Task 4: Revamp `/account/payment` & `PaymentSection.tsx`

**Files:**

- Modify: `src/app/account/payment/page.tsx`
- Modify: `src/components/Auth/PaymentSection.tsx`

**Interfaces:**

- Consumes: Database order rows, `remainingDays` utility, translation context.
- Produces: Updated payment tab showing current tier status details and transactional history list.

- [ ] **Step 1: Update account/payment/page.tsx to fetch real subscription details & order history**
      Replace `src/app/account/payment/page.tsx`:

  ```ts
  import type { Metadata } from "next";
  import { Paper } from "@mui/material";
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
  ```

- [ ] **Step 2: Update PaymentSection.tsx to show real UI**
      Replace `src/components/Auth/PaymentSection.tsx`:

  ```ts
  "use client";

  import CreditCardOutlinedIcon from "@mui/icons-material/CreditCardOutlined";
  import AutoAwesomeOutlinedIcon from "@mui/icons-material/AutoAwesomeOutlined";
  import DiamondOutlinedIcon from "@mui/icons-material/DiamondOutlined";
  import SchoolOutlinedIcon from "@mui/icons-material/SchoolOutlined";
  import {
    Box,
    Button,
    Card,
    CardContent,
    Paper,
    Stack,
    Typography,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    Chip,
  } from "@mui/material";
  import { useTranslation } from "@/contexts/LocaleContext";
  import { tokens } from "@/styles/color";

  interface OrderData {
    id: string;
    orderCode: string;
    planKey: string;
    interval: string;
    amount: number;
    provider: string;
    status: string;
    createdAt: string;
  }

  interface PaymentSectionProps {
    userTier: string;
    tierExpiresAt: string | null;
    orders: OrderData[];
  }

  export default function PaymentSection({ userTier, tierExpiresAt, orders }: PaymentSectionProps) {
    const { t, locale } = useTranslation();
    const bcp47 = locale === "en" ? "en-US" : "vi-VN";

    const getPlanIcon = (tier: string) => {
      switch (tier) {
        case "free":
          return <SchoolOutlinedIcon sx={{ fontSize: 40, color: "text.secondary" }} />;
        case "premium":
          return <AutoAwesomeOutlinedIcon sx={{ fontSize: 40, color: "primary.main" }} />;
        case "ultra":
          return <DiamondOutlinedIcon sx={{ fontSize: 40, color: "secondary.main" }} />;
        default:
          return <SchoolOutlinedIcon sx={{ fontSize: 40, color: "text.secondary" }} />;
      }
    };

    const remainingDays = () => {
      if (!tierExpiresAt) return 0;
      const ms = new Date(tierExpiresAt).getTime() - Date.now();
      return ms <= 0 ? 0 : Math.floor(ms / (86400000));
    };

    const formatOrderDate = (isoString: string) => {
      return new Date(isoString).toLocaleDateString(bcp47, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    };

    const getStatusChipColor = (status: string) => {
      switch (status) {
        case "PAID":
          return "success";
        case "PENDING":
          return "warning";
        case "FAILED":
        case "EXPIRED":
        case "CANCELED":
          return "error";
        default:
          return "default";
      }
    };

    const daysLeft = remainingDays();

    return (
      <Stack spacing={4}>
        {/* Tier status card */}
        <Card variant="outlined" sx={{ borderRadius: `${tokens.radius.md}px` }}>
          <CardContent sx={{ p: 4 }}>
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={3}
              sx={{ justifyContent: "space-between", alignItems: "center" }}
            >
              <Stack direction="row" spacing={2.5} sx={{ alignItems: "center" }}>
                <Box
                  sx={{
                    p: 2,
                    borderRadius: `${tokens.radius.sm}px`,
                    bgcolor: "neutral.50",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {getPlanIcon(userTier)}
                </Box>
                <Stack spacing={0.5}>
                  <Typography variant="body2" color="text.secondary" sx={{ textTransform: "uppercase", fontWeight: 700 }}>
                    {t("account.payment.title")}
                  </Typography>
                  <Typography variant="h5" sx={{ fontWeight: 800, fontFamily: "var(--font-display)" }}>
                    {userTier.toUpperCase()}
                  </Typography>
                  {userTier !== "free" && tierExpiresAt && (
                    <Typography variant="body2" color="text.secondary">
                      {t("account.payment.expiresOn", { date: new Date(tierExpiresAt).toLocaleDateString(bcp47) })}{" "}
                      ({t("account.payment.daysLeft", { n: daysLeft })})
                    </Typography>
                  )}
                </Stack>
              </Stack>
              <Button
                variant="contained"
                href="/pricing"
                sx={{ py: 1.2, px: 3, borderRadius: `${tokens.radius.sm}px`, fontWeight: 600 }}
              >
                {userTier === "free" ? t("account.payment.upgradeNow") : t("account.payment.changePlan")}
              </Button>
            </Stack>
          </CardContent>
        </Card>

        {/* History table */}
        <Typography variant="h6" sx={{ fontWeight: 700, mb: -2 }}>
          {t("account.payment.historyTitle")}
        </Typography>

        {orders.length === 0 ? (
          <Paper
            variant="outlined"
            sx={{
              p: 6,
              borderRadius: `${tokens.radius.md}px`,
              textAlign: "center",
            }}
          >
            <Stack spacing={2} sx={{ alignItems: "center" }}>
              <CreditCardOutlinedIcon sx={{ fontSize: 48, color: "text.secondary" }} />
              <Typography variant="body1" color="text.secondary" sx={{ fontWeight: 500 }}>
                {t("account.payment.noOrders")}
              </Typography>
            </Stack>
          </Paper>
        ) : (
          <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: `${tokens.radius.md}px` }}>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700 }}>{t("account.payment.colDate")}</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{t("account.payment.colCode")}</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{t("account.payment.colPlan")}</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="right">{t("account.payment.colAmount")}</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{t("account.payment.colProvider")}</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{t("account.payment.colStatus")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {orders.map((o) => (
                  <TableRow key={o.id} hover>
                    <TableCell variant="body">{formatOrderDate(o.createdAt)}</TableCell>
                    <TableCell variant="body" sx={{ fontFamily: "var(--font-mono)", fontSize: "0.85rem" }}>
                      {o.orderCode}
                    </TableCell>
                    <TableCell variant="body" sx={{ fontWeight: 600 }}>
                      {o.planKey.toUpperCase()}
                    </TableCell>
                    <TableCell variant="body" align="right" sx={{ fontWeight: 600 }}>
                      {o.amount.toLocaleString(bcp47)} ₫
                    </TableCell>
                    <TableCell variant="body">{o.provider}</TableCell>
                    <TableCell variant="body">
                      <Chip
                        label={o.status}
                        size="small"
                        color={getStatusChipColor(o.status)}
                        sx={{ fontWeight: 600, borderRadius: `${tokens.radius.xs}px` }}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Stack>
    );
  }
  ```

- [ ] **Step 3: Run linter to verify syntactical correctness**
      Run: `npm run lint`
      Expected: Clean execution.

- [ ] **Step 4: Commit**
  ```bash
  git add src/app/account/payment/page.tsx src/components/Auth/PaymentSection.tsx
  git commit -m "feat(subs): update /account/payment and PaymentSection to render active tier details and order logs"
  ```

---

### Task 5: i18n sweeps & Final validation

**Files:**

- Modify: `src/i18n/messages/vi.ts`
- Modify: `src/i18n/messages/en.ts`

**Interfaces:**

- Consumes: None.
- Produces: Updated localized dictionary files.

- [ ] **Step 1: Add billing translations to `en.ts`**
      In `src/i18n/messages/en.ts`, locate the `pricing` block and add keys:

  ```ts
  // Under pricing:
  pricing: {
    // ... existing keys
    renew: "Renew Plan",
    upgrade: "Upgrade",
    downgrade: "Downgrade",
    currentFree: "Current Plan",
  }
  ```

  Locate `upgrade` block and replace/extend:

  ```ts
  upgrade: {
    title: "Change Subscription Plan",
    comingSoon: "Select Payment Method",
    checkoutError: "Payment checkout request failed. Please try again.",
    downgradeError: "Downgrade request failed. Please try again.",
    downgradeTitle: "Confirm Downgrade",
    downgradeIntro: "You are about to downgrade your subscription plan to {plan}.",
    prorationTitle: "Proration conversion preview",
    downgradeProrationInfo: "Your remaining {currentPlan} days will be converted to {days} days of the {targetPlan} plan. Your new expiration date will be {date}.",
    confirmDowngradeButton: "Confirm Downgrade",
    confirmDowngradeTitle: "Confirm Plan Downgrade",
    confirmDowngradeBody: "Are you sure you want to downgrade to {plan}? Your tier benefits will be updated immediately, and your remaining value will be prorated as days.",
    billingPlan: "Billing Plan",
    newExpiryTitle: "Subscription expiry date update preview",
    expiryDateChange: "Your new expiration date will be {date}.",
    bonusDaysInfo: "You will receive {days} additional days on this plan converted from your leftover {currentPlan} plan credit.",
    selectProvider: "Select Payment Provider",
    processing: "Processing...",
    checkoutButton: "Proceed to Payment",
    backToPricing: "Back to pricing",
    currentPlan: "Current plan: {plan}",
    contactGeneric: "Please contact an administrator to change your plan.",
  }
  ```

  Add `account` payment details under `account`:

  ```ts
  account: {
    // ...
    payment: {
      subtitle: "Review your active plan details and transaction logs.",
      title: "Current plan",
      expiresOn: "Expires on {date}",
      daysLeft: "{n} days remaining",
      upgradeNow: "Upgrade Now",
      changePlan: "Change Plan",
      historyTitle: "Transaction History",
      noOrders: "No transactions found on this account.",
      colDate: "Date",
      colCode: "Order Code",
      colPlan: "Plan",
      colAmount: "Amount",
      colProvider: "Gateway",
      colStatus: "Status",
    }
  }
  ```

- [ ] **Step 2: Add billing translations to `vi.ts`**
      In `src/i18n/messages/vi.ts`, locate the `pricing` block and add keys:

  ```ts
  pricing: {
    // ... existing keys
    renew: "Gia hạn gói",
    upgrade: "Nâng cấp gói",
    downgrade: "Hạ cấp gói",
    currentFree: "Đang sử dụng",
  }
  ```

  Locate `upgrade` block and replace/extend:

  ```ts
  upgrade: {
    title: "Thay đổi gói dịch vụ",
    comingSoon: "Chọn phương thức thanh toán",
    checkoutError: "Khởi tạo thanh toán thất bại. Vui lòng thử lại.",
    downgradeError: "Yêu cầu hạ cấp gói thất bại. Vui lòng thử lại.",
    downgradeTitle: "Xác nhận hạ cấp",
    downgradeIntro: "Bạn đang thực hiện hạ cấp tài khoản xuống gói {plan}.",
    prorationTitle: "Xem trước quy đổi ngày sử dụng",
    downgradeProrationInfo: "Số ngày còn lại của gói {currentPlan} sẽ được quy đổi thành {days} ngày của gói {targetPlan}. Hạn dùng mới sau quy đổi: {date}.",
    confirmDowngradeButton: "Xác nhận hạ cấp gói",
    confirmDowngradeTitle: "Xác nhận hạ cấp gói dịch vụ",
    confirmDowngradeBody: "Bạn có chắc chắn muốn hạ cấp xuống gói {plan}? Quyền lợi tài khoản của bạn sẽ cập nhật ngay lập tức và số ngày sử dụng còn lại được quy đổi theo tỷ lệ.",
    billingPlan: "Gói dịch vụ đã chọn",
    newExpiryTitle: "Xem trước cập nhật hạn sử dụng",
    expiryDateChange: "Hạn sử dụng mới của bạn sẽ là {date}.",
    bonusDaysInfo: "Bạn được cộng thêm {days} ngày sử dụng do quy đổi giá trị còn dư từ gói {currentPlan} cũ.",
    selectProvider: "Chọn cổng thanh toán",
    processing: "Đang xử lý...",
    checkoutButton: "Thanh toán ngay",
    backToPricing: "Quay lại bảng giá",
    currentPlan: "Gói hiện tại: {plan}",
    contactGeneric: "Vui lòng liên hệ quản trị viên để thay đổi gói.",
  }
  ```

  Add `account` payment details under `account` in `vi.ts`:

  ```ts
  account: {
    // ...
    payment: {
      subtitle: "Xem thông tin chi tiết gói dịch vụ đang hoạt động và nhật ký giao dịch của bạn.",
      title: "Gói đang sử dụng",
      expiresOn: "Hết hạn vào {date}",
      daysLeft: "Còn lại {n} ngày",
      upgradeNow: "Nâng cấp ngay",
      changePlan: "Thay đổi gói",
      historyTitle: "Lịch sử giao dịch",
      noOrders: "Bạn chưa thực hiện giao dịch nào trên hệ thống.",
      colDate: "Thời gian",
      colCode: "Mã giao dịch",
      colPlan: "Gói đăng ký",
      colAmount: "Số tiền",
      colProvider: "Cổng thanh toán",
      colStatus: "Trạng thái",
    }
  }
  ```

- [ ] **Step 3: Run the check-i18n script to verify translations match**
      Run: `npx tsx scripts/check-i18n.ts`
      Expected: "✓ All keys resolve to a string in BOTH vi and en."

- [ ] **Step 4: Run project linter & production build to verify full type safety**
      Run: `npm run lint && npm run build`
      Expected: Clean typescript verification and page generation.

- [ ] **Step 5: Commit**
  ```bash
  git add src/i18n/messages/vi.ts src/i18n/messages/en.ts
  git commit -m "feat(subs): localize all front-end billing copy and verify the project compile"
  ```
