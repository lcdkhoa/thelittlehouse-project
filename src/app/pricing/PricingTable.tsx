"use client";

import { useRouter } from "next/navigation";
import CheckIcon from "@mui/icons-material/Check";
import RemoveIcon from "@mui/icons-material/Remove";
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
  Typography,
} from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import { formatVnd } from "@/utils/format";
import CampaignBadge from "@/components/CampaignBadge";
import type { PricingPromo } from "./page";

interface PlanCol {
  id: string;
  key: string;
  name: string;
  rank: number;
  badge: string | null;
  description: string | null;
  prices: { interval: string; amount: number }[];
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

  const bcp47 = locale === "en" ? "en-US" : "vi-VN";

  return (
    <Box sx={{ width: "100%", mx: "auto" }}>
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
          const monthlyPrice = p.prices.find((pr) => pr.interval === "MONTH")?.amount ?? null;
          const targetRank = p.rank;
          // Auto-applied campaign for this plan (D-160): struck original +
          // discounted price + a campaign badge.
          const promo = monthlyPrice ? promos[p.key] : undefined;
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
                  {monthlyPrice == null || monthlyPrice === 0 ? (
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
                            {monthlyPrice.toLocaleString(bcp47)}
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
                          {(promo ? promo.finalAmount : monthlyPrice).toLocaleString(bcp47)}
                        </Typography>
                        <Typography
                          variant="body1"
                          sx={{
                            color: "text.secondary",
                            fontWeight: 500,
                            fontFamily: "var(--font-body)",
                          }}
                        >
                          {t("pricing.currencySymbol")} {t("pricing.perMonth")}
                        </Typography>
                      </Box>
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
                    onClick={() => router.push(`/upgrade?plan=${p.key}`)}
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
                            <CheckIcon color="success" fontSize="small" />
                          ) : (
                            <RemoveIcon color="disabled" fontSize="small" />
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
