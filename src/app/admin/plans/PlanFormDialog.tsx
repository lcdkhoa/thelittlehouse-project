"use client";

import { useEffect, useState } from "react";
import { FormControlLabel, Stack } from "@mui/material";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import ModernToggle from "@/components/ModernToggle";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

export interface PlanData {
  id: string;
  key: string;
  name: string;
  rank: number;
  description: string | null;
  /** Active monthly PlanPrice amount (VND); null = no active price (free). */
  monthlyAmount: number | null;
  badge: string | null;
  order: number;
  isActive: boolean;
}

const EMPTY = {
  key: "",
  name: "",
  rank: 0,
  price: "",
  badge: "",
  description: "",
  order: 0,
  isActive: true,
};

/** Create (initial=null) or edit (initial=row) a Plan. key is read-only on edit. */
export default function PlanFormDialog({
  open,
  initial,
  onClose,
  onSaved,
}: {
  open: boolean;
  initial: PlanData | null;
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
            rank: initial.rank,
            price: initial.monthlyAmount == null ? "" : String(initial.monthlyAmount),
            badge: initial.badge ?? "",
            description: initial.description ?? "",
            order: initial.order,
            isActive: initial.isActive,
          }
        : EMPTY,
    );
  }, [open, initial]);

  async function save() {
    setBusy(true);
    try {
      const priceStr = String(form.price).trim();
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        rank: Number(form.rank) || 0,
        monthlyAmount: priceStr === "" ? null : Number(priceStr),
        badge: form.badge.trim() || null,
        description: form.description.trim() || null,
        order: Number(form.order) || 0,
        isActive: form.isActive,
      };
      if (!isEdit) payload.key = form.key.trim();
      const res = await fetch(isEdit ? `/api/admin/plans/${initial.id}` : "/api/admin/plans", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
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
    <ModernDialog
      open={open}
      onClose={onClose}
      title={isEdit ? t("admin.plans.editPlan") : t("admin.plans.newPlan")}
      maxWidth="sm"
      footer={
        <>
          <ModernButton buttonVariant="ghost" onClick={onClose} disabled={busy}>
            {t("admin.plans.cancel")}
          </ModernButton>
          <ModernButton buttonVariant="primary" onClick={save} disabled={busy || !canSave}>
            {t("admin.plans.save")}
          </ModernButton>
        </>
      }
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        <ModernTextField
          label={t("admin.plans.fKey")}
          value={form.key}
          disabled={isEdit}
          helperText={t("admin.plans.keyHint")}
          onChange={(e) => setForm({ ...form, key: e.target.value })}
          fullWidth
        />
        <ModernTextField
          label={t("admin.plans.fName")}
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          fullWidth
        />
        <ModernTextField
          label={t("admin.plans.pRank")}
          type="number"
          value={form.rank}
          onChange={(e) => setForm({ ...form, rank: Number(e.target.value) })}
          fullWidth
        />
        <ModernTextField
          label={t("admin.plans.pPrice")}
          type="number"
          value={form.price}
          onChange={(e) => setForm({ ...form, price: e.target.value })}
          fullWidth
        />
        <ModernTextField
          label={t("admin.plans.pBadge")}
          value={form.badge}
          onChange={(e) => setForm({ ...form, badge: e.target.value })}
          fullWidth
        />
        <ModernTextField
          label={t("admin.plans.fDescription")}
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          fullWidth
          multiline
        />
        <ModernTextField
          label={t("admin.plans.fOrder")}
          type="number"
          value={form.order}
          onChange={(e) => setForm({ ...form, order: Number(e.target.value) })}
          fullWidth
        />
        <FormControlLabel
          control={
            <ModernToggle
              checked={form.isActive}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
            />
          }
          label={t("admin.plans.pActive")}
        />
      </Stack>
    </ModernDialog>
  );
}
