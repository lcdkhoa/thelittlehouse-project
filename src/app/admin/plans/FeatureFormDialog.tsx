"use client";

import { useEffect, useState } from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
} from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

export interface FeatureData {
  id: string;
  key: string;
  name: string;
  description: string | null;
  icon: string | null;
  category: string | null;
  order: number;
  enabled: boolean;
}

const EMPTY = { key: "", name: "", description: "", icon: "", category: "", order: 0, enabled: true };

/** Create (initial=null) or edit (initial=row) a Feature. key is read-only on edit. */
export default function FeatureFormDialog({
  open,
  initial,
  onClose,
  onSaved,
}: {
  open: boolean;
  initial: FeatureData | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const isEdit = initial !== null;
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(
      initial
        ? {
            key: initial.key,
            name: initial.name,
            description: initial.description ?? "",
            icon: initial.icon ?? "",
            category: initial.category ?? "",
            order: initial.order,
            enabled: initial.enabled,
          }
        : EMPTY,
    );
  }, [open, initial]);

  async function save() {
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        icon: form.icon.trim() || null,
        category: form.category.trim() || null,
        order: Number(form.order) || 0,
        enabled: form.enabled,
      };
      if (!isEdit) payload.key = form.key.trim();
      const res = await fetch(
        isEdit ? `/api/admin/features/${initial.id}` : "/api/admin/features",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      if (!res.ok) throw new Error("save failed");
      snackbar.success(t("admin.plans.saved"));
      onSaved();
      onClose();
    } catch {
      snackbar.error(t("admin.plans.saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  const canSave = form.name.trim().length > 0 && (isEdit || form.key.trim().length > 0);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{isEdit ? t("admin.plans.editFeature") : t("admin.plans.newFeature")}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            label={t("admin.plans.fKey")}
            value={form.key}
            disabled={isEdit}
            helperText={t("admin.plans.keyHint")}
            onChange={(e) => setForm({ ...form, key: e.target.value })}
            fullWidth
          />
          <TextField
            label={t("admin.plans.fName")}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            fullWidth
          />
          <TextField
            label={t("admin.plans.fDescription")}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            fullWidth
            multiline
          />
          <TextField
            label={t("admin.plans.fIcon")}
            value={form.icon}
            onChange={(e) => setForm({ ...form, icon: e.target.value })}
            fullWidth
          />
          <TextField
            label={t("admin.plans.fCategory")}
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            fullWidth
          />
          <TextField
            label={t("admin.plans.fOrder")}
            type="number"
            value={form.order}
            onChange={(e) => setForm({ ...form, order: Number(e.target.value) })}
            fullWidth
          />
          <FormControlLabel
            control={
              <Switch
                checked={form.enabled}
                onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
              />
            }
            label={t("admin.plans.fEnabled")}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit" disabled={busy}>
          {t("admin.plans.cancel")}
        </Button>
        <Button onClick={save} variant="contained" disabled={busy || !canSave}>
          {t("admin.plans.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
