"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import AddIcon from "@mui/icons-material/Add";
import EditIcon from "@mui/icons-material/Edit";
import DeleteIcon from "@mui/icons-material/DeleteOutlined";
import {
  Box,
  Button,
  Checkbox,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import ConfirmDialog from "./ConfirmDialog";
import FeatureFormDialog, { type FeatureData } from "./FeatureFormDialog";
import PlanFormDialog, { type PlanData } from "./PlanFormDialog";

export default function PlansManager({
  plans,
  features,
  enabledCells,
}: {
  plans: PlanData[];
  features: FeatureData[];
  enabledCells: string[];
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [cells, setCells] = useState<Set<string>>(new Set(enabledCells));
  const [saving, setSaving] = useState<Set<string>>(new Set());

  const [featureDialog, setFeatureDialog] = useState<{ open: boolean; initial: FeatureData | null }>({ open: false, initial: null });
  const [planDialog, setPlanDialog] = useState<{ open: boolean; initial: PlanData | null }>({ open: false, initial: null });
  const [confirm, setConfirm] = useState<
    | { kind: "feature" | "plan"; id: string; message: string }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  async function doDelete() {
    if (!confirm) return;
    setDeleting(true);
    try {
      const url =
        confirm.kind === "feature"
          ? `/api/admin/features/${confirm.id}`
          : `/api/admin/plans/${confirm.id}`;
      const res = await fetch(url, { method: "DELETE" });
      if (!res.ok) throw new Error("delete failed");
      snackbar.success(t("admin.plans.deleted"));
      setConfirm(null);
      router.refresh();
    } catch {
      snackbar.error(t("admin.plans.deleteFailed"));
    } finally {
      setDeleting(false);
    }
  }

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
    <Stack spacing={3}>
      {/* Plans management */}
      <Paper sx={{ p: 2 }}>
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
          <Typography variant="h6">{t("admin.plans.plans")}</Typography>
          <Button startIcon={<AddIcon />} onClick={() => setPlanDialog({ open: true, initial: null })}>
            {t("admin.plans.newPlan")}
          </Button>
        </Box>
        <List dense>
          {plans.map((p) => (
            <ListItem
              key={p.id}
              secondaryAction={
                <>
                  <IconButton aria-label={t("admin.plans.edit")} onClick={() => setPlanDialog({ open: true, initial: p })}>
                    <EditIcon />
                  </IconButton>
                  <IconButton
                    aria-label={t("admin.plans.delete")}
                    onClick={() => setConfirm({ kind: "plan", id: p.id, message: t("admin.plans.confirmDeletePlan") })}
                  >
                    <DeleteIcon />
                  </IconButton>
                </>
              }
            >
              <ListItemText primary={`${p.name} (${p.key})`} secondary={t("admin.plans.rankLabel", { rank: p.rank })} />
            </ListItem>
          ))}
        </List>
      </Paper>

      {/* Features management */}
      <Paper sx={{ p: 2 }}>
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
          <Typography variant="h6">{t("admin.plans.features")}</Typography>
          <Button startIcon={<AddIcon />} onClick={() => setFeatureDialog({ open: true, initial: null })}>
            {t("admin.plans.newFeature")}
          </Button>
        </Box>
        <List dense>
          {features.map((f) => (
            <ListItem
              key={f.id}
              secondaryAction={
                <>
                  <IconButton aria-label={t("admin.plans.edit")} onClick={() => setFeatureDialog({ open: true, initial: f })}>
                    <EditIcon />
                  </IconButton>
                  <IconButton
                    aria-label={t("admin.plans.delete")}
                    onClick={() => setConfirm({ kind: "feature", id: f.id, message: t("admin.plans.confirmDeleteFeature") })}
                  >
                    <DeleteIcon />
                  </IconButton>
                </>
              }
            >
              <ListItemText primary={`${f.name} (${f.key})`} secondary={f.category ?? undefined} />
            </ListItem>
          ))}
        </List>
      </Paper>

      {/* Feature-plan matrix */}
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

      <PlanFormDialog
        open={planDialog.open}
        initial={planDialog.initial}
        onClose={() => setPlanDialog({ open: false, initial: null })}
        onSaved={() => router.refresh()}
      />
      <FeatureFormDialog
        open={featureDialog.open}
        initial={featureDialog.initial}
        onClose={() => setFeatureDialog({ open: false, initial: null })}
        onSaved={() => router.refresh()}
      />
      <ConfirmDialog
        open={confirm !== null}
        title={t("admin.plans.delete")}
        message={confirm?.message ?? ""}
        busy={deleting}
        onConfirm={doDelete}
        onCancel={() => setConfirm(null)}
      />
    </Stack>
  );
}
