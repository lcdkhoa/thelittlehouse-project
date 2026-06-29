"use client";

import { useState } from "react";
import { Box, Checkbox, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

interface PlanRow { id: string; key: string; name: string; rank: number }
interface FeatureRow { id: string; key: string; name: string; category: string | null }

export default function PlansManager({
  plans,
  features,
  enabledCells,
}: {
  plans: PlanRow[];
  features: FeatureRow[];
  enabledCells: string[];
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [cells, setCells] = useState<Set<string>>(new Set(enabledCells));
  const [saving, setSaving] = useState<Set<string>>(new Set());

  async function toggle(planId: string, featureId: string, next: boolean) {
    const cellKey = `${planId}:${featureId}`;
    setSaving((prev) => new Set(prev).add(cellKey));
    // Optimistic update.
    setCells((prev) => {
      const copy = new Set(prev);
      if (next) copy.add(cellKey);
      else copy.delete(cellKey);
      return copy;
    });
    try {
      const res = await fetch("/api/admin/plan-features", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, featureId, enabled: next }),
      });
      if (!res.ok) throw new Error("save failed");
      snackbar.success(t("admin.plans.saved"));
    } catch {
      // Roll back on failure.
      setCells((prev) => {
        const copy = new Set(prev);
        if (next) copy.delete(cellKey);
        else copy.add(cellKey);
        return copy;
      });
      snackbar.error(t("admin.plans.saveFailed"));
    } finally {
      setSaving((prev) => {
        const copy = new Set(prev);
        copy.delete(cellKey);
        return copy;
      });
    }
  }

  return (
    <Paper sx={{ p: 2, overflowX: "auto" }}>
      <Typography variant="h6" sx={{ mb: 2 }}>
        {t("admin.plans.matrix")}
      </Typography>
      <Box sx={{ minWidth: 480 }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>{t("admin.plans.feature")}</TableCell>
              {plans.map((p) => (
                <TableCell key={p.id} align="center">
                  {p.name}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {features.map((f) => (
              <TableRow key={f.id} hover>
                <TableCell>
                  <Typography variant="body2">{f.name}</Typography>
                  {f.category && (
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      {f.category}
                    </Typography>
                  )}
                </TableCell>
                {plans.map((p) => {
                  const cellKey = `${p.id}:${f.id}`;
                  return (
                    <TableCell key={p.id} align="center">
                      <Checkbox
                        checked={cells.has(cellKey)}
                        disabled={saving.has(cellKey)}
                        onChange={(e) => toggle(p.id, f.id, e.target.checked)}
                      />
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
