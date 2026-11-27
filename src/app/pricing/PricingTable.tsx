"use client";

import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowIcon,
  CheckIcon,
  MinusIcon,
  RotateRightIcon,
  TrendingUpIcon,
} from "@/components/icons";
import PlanIcon from "@/components/PlanIcon";
import ModernSearchBar from "@/components/ModernSearchBar";
import ModernToggle from "@/components/ModernToggle";
import CampaignBadge from "@/components/CampaignBadge";
import {
  Box,
  Button,
  Chip,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import { formatDate, formatVnd } from "@/utils/format";
import { FEATURE_CATEGORY_ORDER } from "@/configs/features";
import { resolveSavingPct, TERM_MONTHS, type SubscriptionPhase } from "@/lib/subscription-core";
import { BILLING_INTERVALS } from "@/lib/validation";
import type { PricingPromo } from "./page";

type BillingInterval = (typeof BILLING_INTERVALS)[number];

interface PlanCol {
  id: string;
  key: string;
  name: string;
  rank: number;
  badge: string | null;
  description: string | null;
  prices: {
    interval: string;
    amount: number;
    savingPct: number | null;
    showSaving: boolean;
  }[];
}
interface FeatureRow {
  id: string;
  key: string;
  name: string;
  category: string | null;
  valueType: "boolean" | "number" | "enum";
  unit: string | null;
}

function normalizeDiacritics(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

export default function PricingTable({
  isAuthenticated,
  currentPlanKey,
  currentExpiresAt = null,
  currentPhase = currentPlanKey === "free" ? "free" : "active",
  graceEndsAt = null,
  highlightKey,
  plans,
  features,
  enabledCells,
  cellValues,
  promos,
  showYourPlan = true,
}: {
  isAuthenticated: boolean;
  currentPlanKey: string;
  currentExpiresAt?: string | null;
  currentPhase?: SubscriptionPhase;
  graceEndsAt?: string | null;
  highlightKey: string | null;
  plans: PlanCol[];
  features: FeatureRow[];
  enabledCells: string[];
  cellValues: Record<string, string>;
  promos: Record<string, PricingPromo>;
  showYourPlan?: boolean;
}) {
  const { t, locale } = useTranslation();
  const router = useRouter();
  const cells = new Set(enabledCells);
  const currentRank = plans.find((p) => p.key === currentPlanKey)?.rank ?? 0;
  const [interval, setInterval] = useState<BillingInterval>("MONTH");
  const [searchTerm, setSearchTerm] = useState("");
  const [diffsOnly, setDiffsOnly] = useState(false);

  // Spec §5.2: under 720px the 3-column matrix does not fit (measured: it wants
  // 362px inside a 332px container even with every min-width cleared), and since
  // the header sticks to the page scroller the table no longer has a horizontal
  // scrollport of its own. So a narrow screen compares exactly two plans.
  // Default = the visitor's current plan and the next tier up, falling back to
  // the top two when they are already on the highest tier.
  const defaultPair = (): string[] => {
    const byRank = [...plans].sort((a, b) => a.rank - b.rank);
    const currentIdx = byRank.findIndex((p) => p.key === currentPlanKey);
    const pair = byRank.slice(Math.max(0, currentIdx), Math.max(0, currentIdx) + 2);
    return (pair.length === 2 ? pair : byRank.slice(-2)).map((p) => p.id);
  };
  const [comparePair, setComparePair] = useState<string[]>(defaultPair);

  // Never fewer than two: clicking a selected plan is a no-op, clicking a third
  // evicts the older of the pair (FIFO) so the picker cannot reach an empty or
  // single-column state.
  function toggleCompare(planId: string) {
    setComparePair((prev) => (prev.includes(planId) ? prev : [prev[1], planId]));
  }

  const hiddenPlanIds = plans.filter((p) => !comparePair.includes(p.id)).map((p) => p.id);

  const bcp47 = locale === "en" ? "en-US" : "vi-VN";

  // Only offer terms that actually have a price row on some paid plan — a term
  // seeded for one plan but not another must not render an empty card.
  const availableIntervals = BILLING_INTERVALS.filter((iv) =>
    plans.some((p) => p.prices.some((pr) => pr.interval === iv && pr.amount > 0)),
  );

  /** Saving badge for one plan+term, as the admin configured it (D-284). */
  function savingFor(p: PlanCol, iv: string): number {
    const price = p.prices.find((pr) => pr.interval === iv);
    if (!price || price.amount <= 0) return 0;
    const monthly = p.prices.find((pr) => pr.interval === "MONTH")?.amount ?? 0;
    return resolveSavingPct(price, monthly);
  }

  // The term switch carries ONE badge for a set of plans that may each save a
  // different amount, so it advertises the best one — and says "up to" whenever
  // the plans disagree, rather than promising every plan that number.
  function termSaving(iv: string): { pct: number; upTo: boolean } {
    const pcts = plans.map((p) => savingFor(p, iv)).filter((n) => n > 0);
    if (pcts.length === 0) return { pct: 0, upTo: false };
    const max = Math.max(...pcts);
    const sellers = plans.filter(
      (p) => (p.prices.find((pr) => pr.interval === iv)?.amount ?? 0) > 0,
    ).length;
    return { pct: max, upTo: pcts.length !== sellers || new Set(pcts).size > 1 };
  }

  function isFeatureIdenticalAcrossPlans(f: FeatureRow): boolean {
    if (plans.length <= 1) return true;
    if (f.valueType === "boolean") {
      const firstVal = cells.has(`${plans[0].id}:${f.id}`);
      return plans.every((p) => cells.has(`${p.id}:${f.id}`) === firstVal);
    } else {
      const firstVal = cellValues[`${plans[0].id}:${f.id}`] ?? "";
      return plans.every((p) => (cellValues[`${p.id}:${f.id}`] ?? "") === firstVal);
    }
  }

  const normalizedSearch = normalizeDiacritics(searchTerm.trim());

  const filteredFeatures = features.filter((f) => {
    if (normalizedSearch) {
      const featureName = normalizeDiacritics(f.name);
      if (!featureName.includes(normalizedSearch)) return false;
    }
    if (diffsOnly && isFeatureIdenticalAcrossPlans(f)) {
      return false;
    }
    return true;
  });

  // `page.tsx` resolves the category from FEATURE_REGISTRY, so `catKey` is a
  // canonical key ("teaching"), not the DB's Vietnamese display text. The raw
  // fallback still matters: `translate()` returns the key itself when a message
  // is missing (src/i18n/index.ts:44), and a leaked "features.category.X" on the
  // page is worse than showing the value as authored.
  const getCategoryLabel = (catKey: string): string => {
    const i18nKey = `features.category.${catKey}`;
    const translated = t(i18nKey);
    return translated !== i18nKey ? translated : catKey;
  };

  interface CategoryGroup {
    categoryKey: string | null;
    categoryLabel: string;
    features: FeatureRow[];
  }

  const categoryGroups: CategoryGroup[] = [];
  const groupMap = new Map<string | null, FeatureRow[]>();

  filteredFeatures.forEach((f) => {
    const cat = f.category ?? null;
    if (!groupMap.has(cat)) {
      groupMap.set(cat, []);
    }
    groupMap.get(cat)!.push(f);
  });

  groupMap.forEach((groupFeatures, catKey) => {
    if (groupFeatures.length > 0) {
      const categoryLabel = catKey ? getCategoryLabel(catKey) : "";
      categoryGroups.push({
        categoryKey: catKey,
        categoryLabel,
        features: groupFeatures,
      });
    }
  });

  const categoryOrderMap = new Map<string, number>(
    FEATURE_CATEGORY_ORDER.map((cat, idx) => [cat, idx]),
  );

  categoryGroups.sort((a, b) => {
    const orderA = a.categoryKey ? (categoryOrderMap.get(a.categoryKey) ?? 99) : 99;
    const orderB = b.categoryKey ? (categoryOrderMap.get(b.categoryKey) ?? 99) : 99;
    return orderA - orderB;
  });

  return (
    <Box sx={{ width: "100%", mx: "auto" }}>
      {availableIntervals.length > 1 && (
        <Box sx={{ display: "flex", justifyContent: "center", mb: 4 }}>
          <ToggleButtonGroup
            value={interval}
            exclusive
            onChange={(_e, v: BillingInterval | null) => v && setInterval(v)}
            aria-label={t("pricing.billingTerm")}
            sx={{
              borderRadius: "var(--lh-radius-sm)",
              "& .MuiToggleButton-root": {
                textTransform: "none",
                fontWeight: 600,
                px: 2.5,
                py: 1,
              },
            }}
          >
            {availableIntervals.map((iv) => {
              const saving = termSaving(iv);
              return (
                <ToggleButton key={iv} value={iv} aria-label={t(`pricing.interval.${iv}`)}>
                  {t(`pricing.interval.${iv}`)}
                  {saving.pct > 0 && (
                    <Chip
                      component="span"
                      size="small"
                      label={
                        saving.upTo
                          ? t("pricing.saveUpTo", { pct: String(saving.pct) })
                          : `−${saving.pct}%`
                      }
                      color="success"
                      sx={{ ml: 1, height: 20, fontWeight: 700, pointerEvents: "none" }}
                    />
                  )}
                </ToggleButton>
              );
            })}
          </ToggleButtonGroup>
        </Box>
      )}

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: `repeat(${plans.length}, 1fr)` },
          gap: 3,
          mb: 6,
        }}
      >
        {plans.map((p) => {
          const isHighlighted = p.key === highlightKey;
          const termPrice =
            p.prices.find((pr) => pr.interval === interval)?.amount ??
            p.prices.find((pr) => pr.interval === "MONTH")?.amount ??
            null;
          const targetRank = p.rank;
          const promo = termPrice ? promos[`${p.key}:${interval}`] : undefined;
          const promoLabel = promo
            ? promo.type === "PERCENT"
              ? `−${promo.value}%`
              : `−${formatVnd(promo.discountAmount, locale)}`
            : "";

          return (
            <Paper
              key={p.id}
              elevation={isHighlighted ? 2 : 0}
              sx={(theme) => ({
                p: 3,
                borderRadius: isHighlighted ? "10px" : "var(--lh-radius-md)",
                border: isHighlighted
                  ? `2px solid ${theme.palette.primary.main}`
                  : `1px solid ${theme.palette.divider}`,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                bgcolor: isHighlighted ? "primary.50" : "background.paper",
                transition: `all ${tokens.motion.fast} ${tokens.motion.ease}`,
                "&:hover": {
                  transform: "translateY(-4px)",
                  boxShadow: theme.shadows[4],
                },
              })}
            >
              <Box>
                <Box
                  sx={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    mb: 2,
                  }}
                >
                  <Box>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                      <Typography
                        variant="h6"
                        sx={{
                          fontWeight: 700,
                          fontFamily: "var(--font-display)",
                          color: "text.primary",
                        }}
                      >
                        {p.name}
                      </Typography>
                      {isAuthenticated && showYourPlan && p.key === currentPlanKey && (
                        <Chip
                          label={t("pricing.yourPlan")}
                          size="small"
                          color="primary"
                          sx={{ fontWeight: 600, borderRadius: "var(--lh-radius-xs)" }}
                        />
                      )}
                    </Box>
                    {p.badge && (
                      <Chip
                        label={p.badge}
                        size="small"
                        color={isHighlighted ? "primary" : "default"}
                        sx={{ mt: 0.5, fontWeight: 600, borderRadius: "var(--lh-radius-xs)" }}
                      />
                    )}
                  </Box>
                  <Box
                    sx={{
                      p: 1,
                      borderRadius: "var(--lh-radius-sm)",
                      bgcolor: isHighlighted ? "primary.100" : "neutral.100",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <PlanIcon tier={p.key} size={28} />
                  </Box>
                </Box>

                <Typography variant="body2" sx={{ color: "text.secondary", minHeight: 40, mb: 3 }}>
                  {p.description || ""}
                </Typography>

                <Box sx={{ mb: 4 }}>
                  {termPrice == null || termPrice === 0 ? (
                    <Box sx={{ display: "flex", alignItems: "baseline", gap: 0.5 }}>
                      <Typography
                        variant="h3"
                        sx={{
                          fontWeight: 800,
                          fontFamily: "var(--font-display)",
                          color: "text.primary",
                        }}
                      >
                        {t("pricing.free")}
                      </Typography>
                    </Box>
                  ) : (
                    <Box>
                      <Box sx={{ display: "flex", alignItems: "baseline", gap: 0.5 }}>
                        {promo && (
                          <Typography
                            variant="h6"
                            sx={{
                              color: "text.secondary",
                              fontWeight: 500,
                              textDecoration: "line-through",
                              fontFamily: "var(--font-body)",
                            }}
                          >
                            {termPrice.toLocaleString(bcp47)}
                          </Typography>
                        )}
                        <Typography
                          variant="h3"
                          sx={{
                            fontWeight: 800,
                            fontFamily: "var(--font-display)",
                            color: "text.primary",
                          }}
                        >
                          {(promo ? promo.finalAmount : termPrice).toLocaleString(bcp47)}
                        </Typography>
                        <Typography
                          variant="body1"
                          sx={{
                            color: "text.secondary",
                            fontWeight: 500,
                            fontFamily: "var(--font-body)",
                          }}
                        >
                          {t("pricing.currencySymbol")} {t(`pricing.per.${interval}`)}
                        </Typography>
                      </Box>
                      {interval !== "MONTH" && (
                        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                          <Typography variant="caption" sx={{ color: "text.secondary" }}>
                            {t("pricing.perMonthEquivalent", {
                              amount: Math.round(
                                (promo ? promo.finalAmount : termPrice) /
                                  (TERM_MONTHS[interval] || 1),
                              ).toLocaleString(bcp47),
                            })}
                          </Typography>
                          {savingFor(p, interval) > 0 && (
                            <Chip
                              size="small"
                              label={`−${savingFor(p, interval)}%`}
                              color="success"
                              sx={{ height: 20, fontWeight: 700, pointerEvents: "none" }}
                            />
                          )}
                        </Box>
                      )}
                      {promo && (
                        <CampaignBadge
                          name={promo.name}
                          label={promoLabel}
                          endsAt={promo.endsAt}
                          sx={{ mt: 1.5 }}
                        />
                      )}
                    </Box>
                  )}
                </Box>
              </Box>

              <Box>
                {!isAuthenticated && p.key === "free" ? (
                  <Button
                    variant="outlined"
                    fullWidth
                    startIcon={<ArrowIcon size={16} />}
                    onClick={() => router.push("/signup")}
                    sx={{
                      borderRadius: "var(--lh-radius-sm)",
                      py: 1.2,
                      fontWeight: 600,
                      textTransform: "none",
                    }}
                  >
                    {t("pricing.startFree")}
                  </Button>
                ) : p.key === currentPlanKey && p.key === "free" ? (
                  <Button
                    variant="outlined"
                    fullWidth
                    disabled
                    startIcon={<CheckIcon size={16} />}
                    sx={{
                      borderRadius: "var(--lh-radius-sm)",
                      py: 1.2,
                      fontWeight: 600,
                      textTransform: "none",
                    }}
                  >
                    {t("pricing.currentFree")}
                  </Button>
                ) : p.key === "free" && currentPhase === "grace" ? (
                  <Button
                    variant="outlined"
                    fullWidth
                    disabled
                    startIcon={<CheckIcon size={16} />}
                    sx={{
                      borderRadius: "var(--lh-radius-sm)",
                      py: 1.2,
                      fontWeight: 600,
                      textTransform: "none",
                    }}
                  >
                    {graceEndsAt
                      ? t("pricing.autoFreeAfter", {
                          date: formatDate(new Date(graceEndsAt), locale),
                        })
                      : currentExpiresAt
                        ? t("account.payment.graceExpiredSoon", {
                            date: formatDate(new Date(currentExpiresAt), locale),
                          })
                        : t("pricing.currentFree")}
                  </Button>
                ) : (
                  <Button
                    variant={isHighlighted ? "contained" : "outlined"}
                    fullWidth
                    startIcon={
                      p.key === currentPlanKey ? (
                        <RotateRightIcon size={16} />
                      ) : targetRank > currentRank ? (
                        <TrendingUpIcon size={16} />
                      ) : (
                        <Box
                          component="span"
                          sx={{ display: "inline-flex", transform: "rotate(90deg)" }}
                        >
                          <ArrowIcon size={16} />
                        </Box>
                      )
                    }
                    onClick={() => router.push(`/upgrade?plan=${p.key}&interval=${interval}`)}
                    sx={{
                      borderRadius: "var(--lh-radius-sm)",
                      py: 1.2,
                      fontWeight: 600,
                      textTransform: "none",
                    }}
                  >
                    {p.key === currentPlanKey
                      ? currentPhase === "grace"
                        ? graceEndsAt
                          ? t("pricing.renewGraceUntil", {
                              date: formatDate(new Date(graceEndsAt), locale),
                            })
                          : currentExpiresAt
                            ? t("account.payment.graceExpiredSoon", {
                                date: formatDate(new Date(currentExpiresAt), locale),
                              })
                            : t("pricing.renew")
                        : currentExpiresAt
                          ? t("pricing.renewUntil", {
                              date: formatDate(new Date(currentExpiresAt), locale),
                            })
                          : t("pricing.renew")
                      : targetRank > currentRank
                        ? t("pricing.upgrade")
                        : currentPhase === "grace"
                          ? t("pricing.switchToPlan")
                          : t("pricing.downgrade")}
                  </Button>
                )}
              </Box>
            </Paper>
          );
        })}
      </Box>

      <Paper
        elevation={0}
        sx={{
          borderRadius: "var(--lh-radius-lg)",
          border: "1px solid",
          borderColor: "divider",
          // `clip`, NOT `hidden`: both clip the rounded corners, but `hidden`
          // makes this box a scrollport and steals `position: sticky` from the
          // page scroller — measured, the header then stops pinning entirely.
          overflow: "clip",
        }}
      >
        <Box
          sx={{
            p: 2.5,
            bgcolor: "background.paper",
            borderBottom: "1px solid",
            borderColor: "divider",
            display: "flex",
            flexDirection: { xs: "column", sm: "row" },
            alignItems: { xs: "stretch", sm: "center" },
            justifyContent: "space-between",
            gap: 2,
          }}
        >
          <ModernSearchBar
            id="pricing-search"
            aria-label={t("pricing.searchPlaceholder")}
            placeholder={t("pricing.searchPlaceholder")}
            value={searchTerm}
            onChange={setSearchTerm}
            onClear={() => setSearchTerm("")}
          />
          {/* With a single plan every feature is trivially "identical", so the
              toggle would empty the entire table and read as a broken page. */}
          {plans.length > 1 && (
            <ModernToggle
              checked={diffsOnly}
              onChange={(e) => setDiffsOnly(e.target.checked)}
              label={t("pricing.showDiffsOnly")}
              size="small"
            />
          )}
        </Box>

        {plans.length > 2 && (
          <Box
            sx={(theme) => ({
              px: 2.5,
              pb: 2.5,
              // Narrow-only control. Gated by CSS rather than `useMediaQuery`,
              // which returns false on the first render and would flash the
              // desktop layout on a phone (HeaderMobileNav.tsx:15-17).
              [theme.breakpoints.up(720)]: { display: "none" },
            })}
          >
            <ToggleButtonGroup
              value={comparePair}
              aria-label={t("pricing.comparePlans")}
              size="small"
              fullWidth
              sx={{ "& .MuiToggleButton-root": { textTransform: "none", fontWeight: 600 } }}
            >
              {plans.map((p) => (
                <ToggleButton
                  key={p.id}
                  value={p.id}
                  selected={comparePair.includes(p.id)}
                  onClick={() => toggleCompare(p.id)}
                >
                  {p.name}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Box>
        )}

        <Box
          sx={{
            bgcolor: "background.paper",
          }}
        >
          <Table
            sx={(theme) => ({
              borderCollapse: "separate",
              borderSpacing: 0,
              width: "100%",
              // Phone gutters. MUI's default 16px per side costs 96px across
              // three columns — more than a 320px screen can spare once the two
              // value columns claim their ~76px each.
              "& th, & td": { px: { xs: 1, sm: 2 } },
              // Under 720px only the two chosen plans are compared. Hidden with
              // CSS rather than unmounted so the >=720px layout still renders
              // all three columns from the same DOM.
              ...(hiddenPlanIds.length
                ? {
                    [theme.breakpoints.down(720)]: {
                      [hiddenPlanIds.map((id) => `& [data-plan="${id}"]`).join(", ")]: {
                        display: "none",
                      },
                    },
                  }
                : {}),
            })}
          >
            <TableHead>
              <TableRow>
                <TableCell
                  sx={{
                    fontWeight: 700,
                    color: "text.secondary",
                    // top: 0 — NOT HEADER_HEIGHT. ClientWrapper reserves the 64px
                    // header with `pt`, so 0 lands flush under it; 64 would leave
                    // a 64px gap (measured).
                    position: "sticky",
                    top: 0,
                    left: 0,
                    zIndex: 14,
                    bgcolor: "background.paper",
                    // 120 is not cosmetic: measured, 120 + 8px cell padding is
                    // exactly what makes the two-plan table fit a 320px phone
                    // with zero overflow. 150 still overflowed every phone size.
                    minWidth: { xs: 120, sm: 235 },
                    py: 1.5,
                    // Quiet separator (1px divider), a deliberate divergence from
                    // mockup line 468's `2px solid primary` — owner toned this
                    // down in 1e4f5d5f and that stands. It cannot be absent
                    // though: the row floats over scrolling content, and MUI's
                    // default measures rgb(252,251,250) on a white cell.
                    borderBottom: "1px solid",
                    borderBottomColor: "divider",
                    borderRight: "1px solid",
                    borderRightColor: "divider",
                  }}
                >
                  {t("pricing.features")}
                </TableCell>
                {plans.map((p) => {
                  const isHighlighted = p.key === highlightKey;
                  return (
                    <TableCell
                      key={p.id}
                      data-plan={p.id}
                      align="center"
                      sx={(theme) => ({
                        position: "sticky",
                        top: 0,
                        zIndex: 12,
                        bgcolor: isHighlighted ? "primary.50" : "background.paper",
                        fontWeight: 700,
                        color: isHighlighted ? "primary.main" : "text.primary",
                        py: 1.5,
                        borderBottom: `1px solid ${theme.palette.divider}`,
                        ...(isHighlighted
                          ? {
                              borderLeft: `2px solid ${theme.palette.primary.main}`,
                              borderRight: `2px solid ${theme.palette.primary.main}`,
                            }
                          : {}),
                      })}
                    >
                      {p.name}
                    </TableCell>
                  );
                })}
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredFeatures.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={plans.length + 1} align="center" sx={{ py: 6 }}>
                    <Typography color="text.secondary" variant="body1">
                      {t("pricing.noMatchingFeatures")}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                categoryGroups.map((group) => {
                  return (
                    <Fragment key={`group-${group.categoryKey ?? "uncategorized"}`}>
                      {group.categoryLabel && (
                        <TableRow>
                          <TableCell
                            colSpan={plans.length + 1}
                            sx={{
                              bgcolor: "neutral.100",
                              fontWeight: 700,
                              fontSize: "var(--lh-text-xs)",
                              color: "text.secondary",
                              letterSpacing: "0.08em",
                              textTransform: "uppercase",
                              py: 1,
                              px: 2,
                              borderBottom: "1px solid",
                              borderColor: "divider",
                              position: "sticky",
                              left: 0,
                              zIndex: 10,
                            }}
                          >
                            {group.categoryLabel}
                          </TableCell>
                        </TableRow>
                      )}
                      {group.features.map((f) => (
                        <TableRow
                          key={f.id}
                          hover
                          // The frozen cell paints its own opaque background, and
                          // cell backgrounds always paint above row backgrounds —
                          // so MUI's row hover alone stops dead at the first
                          // column (mockup line 477).
                          sx={{ "&:hover td": { bgcolor: "primary.50" } }}
                        >
                          <TableCell
                            sx={{
                              fontWeight: 500,
                              color: "text.primary",
                              borderBottom: `1px solid`,
                              borderColor: "divider",
                              borderRight: "1px solid",
                              borderRightColor: "divider",
                              position: "sticky",
                              left: 0,
                              zIndex: 11,
                              bgcolor: "background.paper",
                              minWidth: { xs: 120, sm: 235 },
                            }}
                          >
                            {f.name}
                          </TableCell>
                          {plans.map((p) => {
                            const cellKey = `${p.id}:${f.id}`;
                            const isHighlighted = p.key === highlightKey;
                            return (
                              <TableCell
                                key={p.id}
                                data-plan={p.id}
                                align="center"
                                sx={
                                  isHighlighted
                                    ? (theme) => ({
                                        borderLeft: `2px solid ${theme.palette.primary.main}`,
                                        borderRight: `2px solid ${theme.palette.primary.main}`,
                                        bgcolor: "primary.50",
                                        borderBottom: `1px solid ${theme.palette.divider}`,
                                      })
                                    : {
                                        borderBottom: `1px solid`,
                                        borderColor: "divider",
                                      }
                                }
                              >
                                {f.valueType === "boolean" ? (
                                  cells.has(cellKey) ? (
                                    <CheckIcon
                                      size={20}
                                      data-testid="check-icon"
                                      sx={{ color: "success.main" }}
                                    />
                                  ) : (
                                    <MinusIcon
                                      size={20}
                                      data-testid="minus-icon"
                                      sx={{ color: "text.disabled" }}
                                    />
                                  )
                                ) : (
                                  <Typography variant="body2" sx={{ fontWeight: 500 }}>
                                    {cellValues[cellKey]
                                      ? (() => {
                                          const val = cellValues[cellKey];
                                          const num = Number(val);
                                          if (!isNaN(num) && num >= 999999) {
                                            return t("pricing.unlimited");
                                          }
                                          const unit = f.unit ? t(`features.units.${f.unit}`) : "";
                                          return `${val}${unit ? ` ${unit}` : ""}`;
                                        })()
                                      : "—"}
                                  </Typography>
                                )}
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      ))}
                    </Fragment>
                  );
                })
              )}
            </TableBody>
          </Table>
        </Box>
      </Paper>
    </Box>
  );
}
