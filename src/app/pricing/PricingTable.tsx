"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, MinusIcon } from "@/components/icons";
import PlanIcon from "@/components/PlanIcon";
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
import { formatVnd } from "@/utils/format";
import CampaignBadge from "@/components/CampaignBadge";
import { resolveSavingPct, TERM_MONTHS } from "@/lib/subscription-core";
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

export default function PricingTable({
  isAuthenticated,
  currentPlanKey,
  highlightKey,
  plans,
  features,
  enabledCells,
  cellValues,
  promos,
}: {
  isAuthenticated: boolean;
  currentPlanKey: string;
  highlightKey: string | null;
  plans: PlanCol[];
  features: FeatureRow[];
  enabledCells: string[];
  cellValues: Record<string, string>;
  promos: Record<string, PricingPromo>;
}) {
  const { t, locale } = useTranslation();
  const router = useRouter();
  const cells = new Set(enabledCells);
  const currentRank = plans.find((p) => p.key === currentPlanKey)?.rank ?? 0;
  const [interval, setInterval] = useState<BillingInterval>("MONTH");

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

  return (
    <Box sx={{ width: "100%", mx: "auto" }}>
      {availableIntervals.length > 1 && (
        <Box sx={{ display: "flex", justifyContent: "center", mb: 4 }}>
          <ToggleButtonGroup
            exclusive
            value={interval}
            onChange={(_e, v: BillingInterval | null) => v && setInterval(v)}
            aria-label={t("pricing.billingTerm")}
            sx={{
              borderRadius: `${tokens.radius.sm}px`,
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
      {/* 3 cards side-by-side */}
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
          // Price for the selected term. A paid plan missing this term's row
          // falls back to its monthly price rather than rendering "Free".
          const termPrice =
            p.prices.find((pr) => pr.interval === interval)?.amount ??
            p.prices.find((pr) => pr.interval === "MONTH")?.amount ??
            null;
          const targetRank = p.rank;
          // Auto-applied campaign for this plan AND term (D-160/D-272).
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
                borderRadius: isHighlighted ? "10px" : `${tokens.radius.md}px`,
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
                {/* Top: Name & Icon */}
                <Box
                  sx={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    mb: 2,
                  }}
                >
                  <Box>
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
                    {p.badge && (
                      <Chip
                        label={p.badge}
                        size="small"
                        color={isHighlighted ? "primary" : "default"}
                        sx={{ mt: 0.5, fontWeight: 600, borderRadius: `${tokens.radius.xs}px` }}
                      />
                    )}
                  </Box>
                  <Box
                    sx={{
                      p: 1,
                      borderRadius: `${tokens.radius.sm}px`,
                      bgcolor: isHighlighted ? "primary.100" : "neutral.100",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <PlanIcon tier={p.key} size={28} />
                  </Box>
                </Box>

                {/* Description */}
                <Typography variant="body2" sx={{ color: "text.secondary", minHeight: 40, mb: 3 }}>
                  {p.description || ""}
                </Typography>

                {/* Price */}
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
                      {/* Per-month equivalent — the comparable number across
                          terms. Rounded, so it is labelled "≈". */}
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
                          {/* This plan's own saving — the term switch can only
                              show one number for the whole catalog (D-284). */}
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

              {/* Action Button */}
              <Box>
                {!isAuthenticated && p.key === "free" ? (
                  // Anonymous visitor: the free column is a signup CTA, not a
                  // disabled "current plan" state.
                  <Button
                    variant="outlined"
                    fullWidth
                    onClick={() => router.push("/signup")}
                    sx={{
                      borderRadius: `${tokens.radius.sm}px`,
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
                    sx={{
                      borderRadius: `${tokens.radius.sm}px`,
                      py: 1.2,
                      fontWeight: 600,
                      textTransform: "none",
                    }}
                  >
                    {t("pricing.currentFree")}
                  </Button>
                ) : (
                  <Button
                    variant={isHighlighted ? "contained" : "outlined"}
                    fullWidth
                    onClick={() => router.push(`/upgrade?plan=${p.key}&interval=${interval}`)}
                    sx={{
                      borderRadius: `${tokens.radius.sm}px`,
                      py: 1.2,
                      fontWeight: 600,
                      textTransform: "none",
                    }}
                  >
                    {p.key === currentPlanKey
                      ? t("pricing.renew")
                      : targetRank > currentRank
                        ? t("pricing.upgrade")
                        : t("pricing.downgrade")}
                  </Button>
                )}
              </Box>
            </Paper>
          );
        })}
      </Box>

      {/* Comparison Table */}
      <Paper
        elevation={0}
        sx={{
          p: 3,
          borderRadius: `${tokens.radius.md}px`,
          border: `1px solid`,
          borderColor: "divider",
          overflowX: "auto",
        }}
      >
        <Box sx={{ minWidth: 640 }}>
          <Table sx={{ borderCollapse: "separate", borderSpacing: 0 }}>
            <TableHead>
              <TableRow>
                <TableCell
                  sx={{
                    fontWeight: 700,
                    color: "text.secondary",
                    borderBottom: `1px solid`,
                    borderColor: "divider",
                  }}
                >
                  {t("pricing.features")}
                </TableCell>
                {plans.map((p) => {
                  const isHighlighted = p.key === highlightKey;
                  return (
                    <TableCell
                      key={p.id}
                      align="center"
                      sx={
                        isHighlighted
                          ? (theme) => ({
                              borderLeft: `2px solid ${theme.palette.primary.main}`,
                              borderRight: `2px solid ${theme.palette.primary.main}`,
                              borderTop: `2px solid ${theme.palette.primary.main}`,
                              borderRadius: `10px 10px 0 0`,
                              bgcolor: "primary.50",
                              fontWeight: 700,
                              color: "primary.main",
                              borderBottom: `2px solid ${theme.palette.primary.main}`,
                            })
                          : {
                              fontWeight: 700,
                              color: "text.primary",
                              borderBottom: `1px solid`,
                              borderColor: "divider",
                            }
                      }
                    >
                      {p.name}
                    </TableCell>
                  );
                })}
              </TableRow>
            </TableHead>
            <TableBody>
              {features.map((f, fIdx) => (
                <TableRow key={f.id} hover>
                  <TableCell
                    sx={{
                      fontWeight: 500,
                      color: "text.primary",
                      borderBottom: `1px solid`,
                      borderColor: "divider",
                    }}
                  >
                    {f.name}
                  </TableCell>
                  {plans.map((p) => {
                    const cellKey = `${p.id}:${f.id}`;
                    const isHighlighted = p.key === highlightKey;
                    const isLastRow = fIdx === features.length - 1;
                    return (
                      <TableCell
                        key={p.id}
                        align="center"
                        sx={
                          isHighlighted
                            ? (theme) => ({
                                borderLeft: `2px solid ${theme.palette.primary.main}`,
                                borderRight: `2px solid ${theme.palette.primary.main}`,
                                bgcolor: "primary.50",
                                borderBottom: isLastRow
                                  ? `2px solid ${theme.palette.primary.main}`
                                  : `1px solid ${theme.palette.divider}`,
                                ...(isLastRow
                                  ? {
                                      borderRadius: `0 0 10px 10px`,
                                    }
                                  : {}),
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
                                  // `unit` is an English registry key, not display
                                  // text — localize it (same as PlanBenefits).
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
            </TableBody>
          </Table>
        </Box>
      </Paper>
    </Box>
  );
}
