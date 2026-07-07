"use client";

import { useEffect, useState } from "react";
import { Button, Chip, FormControlLabel, MenuItem, Stack, Switch, Typography } from "@mui/material";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

export interface PlanOption {
  key: string;
  name: string;
}

export interface DiscountData {
  id: string;
  kind: "CODE" | "AUTO";
  code: string | null;
  name: string;
  type: "PERCENT" | "FIXED";
  value: number;
  maxDiscountAmount: number | null;
  minOrderAmount: number | null;
  planKeys: string[];
  intervals: string[];
  startsAt: string | null; // ISO
  endsAt: string | null;
  maxRedemptions: number | null;
  maxRedemptionsPerUser: number | null;
  redemptionCount: number;
  isActive: boolean;
  orderCount: number;
}

const EMPTY = {
  kind: "CODE" as "CODE" | "AUTO",
  code: "",
  name: "",
  type: "PERCENT" as "PERCENT" | "FIXED",
  value: "",
  maxDiscountAmount: "",
  minOrderAmount: "",
  planKeys: [] as string[],
  intervals: [] as string[],
  startsAt: "",
  endsAt: "",
  maxRedemptions: "",
  maxRedemptionsPerUser: "",
  isActive: true,
};

/** ISO → value for <input type="datetime-local"> in the admin's local time. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Create (initial=null) or edit (initial=row) a discount code (D-153). */
export default function DiscountFormDialog({
  open,
  initial,
  plans,
  onClose,
  onSaved,
}: {
  open: boolean;
  initial: DiscountData | null;
  plans: PlanOption[];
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
            kind: initial.kind,
            code: initial.code ?? "",
            name: initial.name,
            type: initial.type,
            value: String(initial.value),
            maxDiscountAmount:
              initial.maxDiscountAmount == null ? "" : String(initial.maxDiscountAmount),
            minOrderAmount: initial.minOrderAmount == null ? "" : String(initial.minOrderAmount),
            planKeys: initial.planKeys,
            intervals: initial.intervals,
            startsAt: toLocalInput(initial.startsAt),
            endsAt: toLocalInput(initial.endsAt),
            maxRedemptions: initial.maxRedemptions == null ? "" : String(initial.maxRedemptions),
            maxRedemptionsPerUser:
              initial.maxRedemptionsPerUser == null ? "" : String(initial.maxRedemptionsPerUser),
            isActive: initial.isActive,
          }
        : EMPTY,
    );
  }, [open, initial]);

  const toggle = (list: string[], item: string) =>
    list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

  async function save() {
    setBusy(true);
    try {
      const num = (s: string) => (s.trim() === "" ? null : Number(s));
      const payload = {
        kind: form.kind,
        // AUTO campaigns carry no code (D-160).
        ...(form.kind === "CODE" ? { code: form.code.trim().toUpperCase() } : {}),
        name: form.name.trim(),
        type: form.type,
        value: Number(form.value),
        maxDiscountAmount: form.type === "PERCENT" ? num(form.maxDiscountAmount) : null,
        minOrderAmount: num(form.minOrderAmount),
        planKeys: form.planKeys,
        intervals: form.intervals,
        startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
        endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
        maxRedemptions: num(form.maxRedemptions),
        maxRedemptionsPerUser: num(form.maxRedemptionsPerUser),
        isActive: form.isActive,
      };
      const res = await fetch(
        isEdit ? `/api/admin/discounts/${initial.id}` : "/api/admin/discounts",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      if (!res.ok) throw new Error("save failed");
      snackbar.success(t("admin.discounts.saved"));
      onSaved();
      onClose();
    } catch {
      snackbar.error(t("admin.discounts.saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  const valueNum = Number(form.value);
  const canSave =
    (form.kind === "AUTO" || form.code.trim().length >= 4) &&
    form.name.trim().length > 0 &&
    Number.isInteger(valueNum) &&
    valueNum >= 1 &&
    (form.type !== "PERCENT" || valueNum <= 99);

  return (
    <ModernDialog
      open={open}
      onClose={onClose}
      title={isEdit ? t("admin.discounts.editDiscount") : t("admin.discounts.newDiscount")}
      maxWidth="sm"
      footer={
        <>
          <Button onClick={onClose} color="inherit" disabled={busy}>
            {t("admin.plans.cancel")}
          </Button>
          <Button onClick={save} variant="contained" disabled={busy || !canSave}>
            {t("admin.plans.save")}
          </Button>
        </>
      }
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        {/* Kind: a typed CODE vs an auto-applied AUTO campaign (D-160). Only
            settable at creation — switching an existing discount's kind would
            churn its code/uniqueness, so lock it on edit. */}
        <ModernTextField
          select
          label={t("admin.discounts.fKind")}
          value={form.kind}
          helperText={t("admin.discounts.kindHint")}
          disabled={isEdit}
          onChange={(e) => setForm({ ...form, kind: e.target.value as "CODE" | "AUTO" })}
          fullWidth
        >
          <MenuItem value="CODE">{t("admin.discounts.kindCode")}</MenuItem>
          <MenuItem value="AUTO">{t("admin.discounts.kindAuto")}</MenuItem>
        </ModernTextField>
        {form.kind === "CODE" && (
          <ModernTextField
            label={t("admin.discounts.fCode")}
            value={form.code}
            helperText={t("admin.discounts.codeHint")}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            fullWidth
          />
        )}
        <ModernTextField
          label={t("admin.discounts.fName")}
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          fullWidth
        />
        <Stack direction="row" spacing={2}>
          <ModernTextField
            select
            label={t("admin.discounts.fType")}
            value={form.type}
            onChange={(e) => setForm({ ...form, type: e.target.value as "PERCENT" | "FIXED" })}
            sx={{ minWidth: 180 }}
          >
            <MenuItem value="PERCENT">{t("admin.discounts.typePercent")}</MenuItem>
            <MenuItem value="FIXED">{t("admin.discounts.typeFixed")}</MenuItem>
          </ModernTextField>
          <ModernTextField
            label={t("admin.discounts.fValue")}
            type="number"
            value={form.value}
            helperText={
              form.type === "PERCENT"
                ? t("admin.discounts.valuePercentHint")
                : t("admin.discounts.valueFixedHint")
            }
            onChange={(e) => setForm({ ...form, value: e.target.value })}
            fullWidth
          />
        </Stack>
        {form.type === "PERCENT" && (
          <ModernTextField
            label={t("admin.discounts.fMaxDiscount")}
            type="number"
            value={form.maxDiscountAmount}
            helperText={t("admin.discounts.optionalVnd")}
            onChange={(e) => setForm({ ...form, maxDiscountAmount: e.target.value })}
            fullWidth
          />
        )}
        <ModernTextField
          label={t("admin.discounts.fMinOrder")}
          type="number"
          value={form.minOrderAmount}
          helperText={t("admin.discounts.optionalVnd")}
          onChange={(e) => setForm({ ...form, minOrderAmount: e.target.value })}
          fullWidth
        />

        <Stack spacing={0.5}>
          <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 600 }}>
            {t("admin.discounts.fPlans")}
          </Typography>
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
            {plans.map((p) => (
              <Chip
                key={p.key}
                label={p.name}
                size="small"
                color={form.planKeys.includes(p.key) ? "primary" : "default"}
                variant={form.planKeys.includes(p.key) ? "filled" : "outlined"}
                onClick={() => setForm({ ...form, planKeys: toggle(form.planKeys, p.key) })}
              />
            ))}
          </Stack>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            {t("admin.discounts.scopeHint")}
          </Typography>
        </Stack>

        <Stack spacing={0.5}>
          <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 600 }}>
            {t("admin.discounts.fIntervals")}
          </Typography>
          <Stack direction="row" spacing={1}>
            {(["MONTH", "YEAR"] as const).map((i) => (
              <Chip
                key={i}
                label={t(`admin.discounts.interval${i === "MONTH" ? "Month" : "Year"}`)}
                size="small"
                color={form.intervals.includes(i) ? "primary" : "default"}
                variant={form.intervals.includes(i) ? "filled" : "outlined"}
                onClick={() => setForm({ ...form, intervals: toggle(form.intervals, i) })}
              />
            ))}
          </Stack>
        </Stack>

        <Stack direction="row" spacing={2}>
          <ModernTextField
            label={t("admin.discounts.fStartsAt")}
            type="datetime-local"
            value={form.startsAt}
            onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
            slotProps={{ inputLabel: { shrink: true } }}
            fullWidth
          />
          <ModernTextField
            label={t("admin.discounts.fEndsAt")}
            type="datetime-local"
            value={form.endsAt}
            onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
            slotProps={{ inputLabel: { shrink: true } }}
            fullWidth
          />
        </Stack>

        <Stack direction="row" spacing={2}>
          <ModernTextField
            label={t("admin.discounts.fMaxRedemptions")}
            type="number"
            value={form.maxRedemptions}
            helperText={t("admin.discounts.unlimitedHint")}
            onChange={(e) => setForm({ ...form, maxRedemptions: e.target.value })}
            fullWidth
          />
          <ModernTextField
            label={t("admin.discounts.fMaxPerUser")}
            type="number"
            value={form.maxRedemptionsPerUser}
            helperText={t("admin.discounts.unlimitedHint")}
            onChange={(e) => setForm({ ...form, maxRedemptionsPerUser: e.target.value })}
            fullWidth
          />
        </Stack>

        <FormControlLabel
          control={
            <Switch
              checked={form.isActive}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
            />
          }
          label={t("admin.discounts.active")}
        />
      </Stack>
    </ModernDialog>
  );
}
