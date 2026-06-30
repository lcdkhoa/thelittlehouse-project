"use client";

import { useRouter } from "next/navigation";
import CheckIcon from "@mui/icons-material/Check";
import RemoveIcon from "@mui/icons-material/Remove";
import { Box, Button, Chip, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";

interface PlanCol {
  id: string; key: string; name: string; rank: number;
  priceAmount: number | null; badge: string | null; description: string | null;
}
interface FeatureRow {
  id: string; key: string; name: string; category: string | null;
  valueType: "boolean" | "number" | "enum"; unit: string | null;
}

export default function PricingTable({
  currentPlanKey,
  highlightKey,
  plans,
  features,
  enabledCells,
  cellValues,
}: {
  currentPlanKey: string;
  highlightKey: string | null;
  plans: PlanCol[];
  features: FeatureRow[];
  enabledCells: string[];
  cellValues: Record<string, string>;
}) {
  const { t, locale } = useTranslation();
  const router = useRouter();
  const cells = new Set(enabledCells);

  const bcp47 = locale === "en" ? "en-US" : "vi-VN";

  function priceLabel(p: PlanCol) {
    if (p.priceAmount == null || p.priceAmount === 0) return t("pricing.free");
    return `${p.priceAmount.toLocaleString(bcp47)}${t("pricing.currencySymbol")} ${t("pricing.perMonth")}`;
  }

  return (
    <Paper sx={{ p: 2, overflowX: "auto" }}>
      <Box sx={{ minWidth: 560 }}>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell />
              {plans.map((p) => (
                <TableCell
                  key={p.id}
                  align="center"
                  sx={
                    p.key === highlightKey
                      ? (theme) => ({
                          border: `2px solid ${theme.palette.primary.main}`,
                          borderBottom: 0,
                          borderRadius: `${tokens.radius.xs}px ${tokens.radius.xs}px 0 0`,
                          bgcolor: "primary.50",
                          ...theme.applyStyles("dark", { bgcolor: "primary.900" }),
                        })
                      : undefined
                  }
                >
                  <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                    {p.name}
                  </Typography>
                  {p.badge && <Chip label={p.badge} size="small" color="primary" sx={{ mt: 0.5 }} />}
                  <Typography variant="h6" sx={{ mt: 0.5 }}>
                    {priceLabel(p)}
                  </Typography>
                  {p.key === currentPlanKey ? (
                    <Chip label={t("pricing.current")} size="small" sx={{ mt: 1 }} />
                  ) : (
                    <Button
                      variant="contained"
                      size="small"
                      sx={{ mt: 1 }}
                      onClick={() => router.push(`/upgrade?plan=${p.key}`)}
                    >
                      {t("pricing.choose")}
                    </Button>
                  )}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {features.map((f) => (
              <TableRow key={f.id} hover>
                <TableCell>{f.name}</TableCell>
                {plans.map((p) => {
                  const cellKey = `${p.id}:${f.id}`;
                  return (
                    <TableCell key={p.id} align="center">
                      {f.valueType === "boolean" ? (
                        cells.has(cellKey) ? (
                          <CheckIcon color="success" fontSize="small" />
                        ) : (
                          <RemoveIcon color="disabled" fontSize="small" />
                        )
                      ) : (
                        <Typography variant="body2">
                          {cellValues[cellKey]
                            ? `${cellValues[cellKey]}${f.unit ? ` ${f.unit}` : ""}`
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
  );
}
