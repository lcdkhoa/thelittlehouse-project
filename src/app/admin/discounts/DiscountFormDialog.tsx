"use client";

import { useEffect, useState } from "react";
import { MenuItem, Stack } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernDateTimePicker from "@/components/ModernDateTimePicker";
import ModernDialog from "@/components/ModernDialog";
import ModernField from "@/components/ModernField";
import ModernTextField from "@/components/ModernTextField";
import ModernToggle from "@/components/ModernToggle";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";
import { optionalAmountOrNull, isInvalidOptionalAmount } from "@/lib/optional-amount";
import { BILLING_INTERVALS } from "@/lib/validation";

/** Interval → the i18n suffix under `admin.discounts.interval*`. */
const INTERVAL_LABEL_KEY: Record<(typeof BILLING_INTERVALS)[number], string> = {
  MONTH: "Month",
  QUARTER: "Quarter",
  YEAR: "Year",
};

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
  createdAt?: string | null;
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
  startsAt: null as Date | null,
  endsAt: null as Date | null,
  maxRedemptions: "",
  maxRedemptionsPerUser: "",
  isActive: true,
};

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
  const { fieldProps, formError, submit, clearField, reset, applyError } = useFormErrors({
    t,
    onSystemError: (msg) => snackbar.error(msg),
  });

  useEffect(() => {
    if (!open) return;
    reset();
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
            startsAt: initial.startsAt ? new Date(initial.startsAt) : null,
            endsAt: initial.endsAt ? new Date(initial.endsAt) : null,
            maxRedemptions: initial.maxRedemptions == null ? "" : String(initial.maxRedemptions),
            maxRedemptionsPerUser:
              initial.maxRedemptionsPerUser == null ? "" : String(initial.maxRedemptionsPerUser),
            isActive: initial.isActive,
          }
        : EMPTY,
    );
  }, [open, initial, reset]);

  const toggle = (list: string[], item: string) =>
    list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

  /** Client rules — paint fields on submit; Save stays clickable (D-317). */
  function validateClient(): boolean {
    const fields: Record<string, string> = {};
    if (form.kind === "CODE" && form.code.trim().length < 4) {
      fields.code = "errors.field.discountCodeMin";
    }
    if (!form.name.trim()) fields.name = "errors.field.required";
    const valueNum = Number(form.value);
    if (!Number.isInteger(valueNum) || valueNum < 1) {
      fields.value = "errors.field.discountValueMin";
    } else if (form.type === "PERCENT" && valueNum > 99) {
      fields.value = "errors.field.discountValuePercent";
    }
    // Optional "blank/0 = unlimited" amounts: refuse NaN garbage before JSON
    // would silently turn it into null.
    const optionalChecks: Array<[string, string]> = [
      ["minOrderAmount", form.minOrderAmount],
      ["maxRedemptions", form.maxRedemptions],
      ["maxRedemptionsPerUser", form.maxRedemptionsPerUser],
    ];
    if (form.type === "PERCENT") {
      optionalChecks.push(["maxDiscountAmount", form.maxDiscountAmount]);
    }
    for (const [name, raw] of optionalChecks) {
      if (isInvalidOptionalAmount(optionalAmountOrNull(raw))) {
        fields[name] = "errors.field.invalidNumber";
      }
    }
    if (Object.keys(fields).length > 0) {
      applyError({ success: false, error: "errors.validation", fields }, 400);
      return false;
    }
    return true;
  }

  async function save() {
    if (!validateClient()) return;
    setBusy(true);
    try {
      const payload = {
        kind: form.kind,
        // AUTO campaigns carry no code (D-160).
        ...(form.kind === "CODE" ? { code: form.code.trim().toUpperCase() } : {}),
        name: form.name.trim(),
        type: form.type,
        value: Number(form.value),
        // All four "leave blank = unlimited" fields share optionalAmountOrNull
        // (0 and blank → null; NaN blocked in validateClient).
        maxDiscountAmount:
          form.type === "PERCENT" ? optionalAmountOrNull(form.maxDiscountAmount) : null,
        minOrderAmount: optionalAmountOrNull(form.minOrderAmount),
        planKeys: form.planKeys,
        intervals: form.intervals,
        startsAt: form.startsAt ? form.startsAt.toISOString() : null,
        endsAt: form.endsAt ? form.endsAt.toISOString() : null,
        maxRedemptions: optionalAmountOrNull(form.maxRedemptions),
        maxRedemptionsPerUser: optionalAmountOrNull(form.maxRedemptionsPerUser),
        isActive: form.isActive,
      };
      const result = await submit(async () =>
        apiFetch(isEdit ? `/api/admin/discounts/${initial.id}` : "/api/admin/discounts", {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
      );
      if (result.ok) {
        snackbar.success(t("admin.discounts.saved"));
        onSaved();
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModernDialog
      open={open}
      onClose={onClose}
      title={isEdit ? t("admin.discounts.editDiscount") : t("admin.discounts.newDiscount")}
      maxWidth="sm"
      footer={
        <>
          <ModernButton buttonVariant="ghost" onClick={onClose} disabled={busy}>
            {t("admin.plans.cancel")}
          </ModernButton>
          <ModernButton buttonVariant="primary" onClick={save} loading={busy}>
            {t("admin.plans.save")}
          </ModernButton>
        </>
      }
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        {formError && (
          <ModernAlert severity="error" sx={{ mb: 0 }}>
            {formError}
          </ModernAlert>
        )}
        {/* Kind: a typed CODE vs an auto-applied AUTO campaign (D-160). Only
            settable at creation — switching an existing discount's kind would
            churn its code/uniqueness, so lock it on edit. */}
        <ModernTextField
          select
          label={t("admin.discounts.fKind")}
          value={form.kind}
          {...fieldProps("kind", t("admin.discounts.kindHint"))}
          disabled={isEdit}
          onChange={(e) => {
            setForm({ ...form, kind: e.target.value as "CODE" | "AUTO" });
            clearField("kind");
          }}
          fullWidth
        >
          <MenuItem value="CODE">{t("admin.discounts.kindCode")}</MenuItem>
          <MenuItem value="AUTO">{t("admin.discounts.kindAuto")}</MenuItem>
        </ModernTextField>
        {form.kind === "CODE" && (
          <ModernTextField
            label={t("admin.discounts.fCode")}
            value={form.code}
            {...fieldProps("code", t("admin.discounts.codeHint"))}
            onChange={(e) => {
              setForm({ ...form, code: e.target.value.toUpperCase() });
              clearField("code");
            }}
            fullWidth
          />
        )}
        <ModernTextField
          label={t("admin.discounts.fName")}
          value={form.name}
          {...fieldProps("name")}
          onChange={(e) => {
            setForm({ ...form, name: e.target.value });
            clearField("name");
          }}
          fullWidth
        />
        <Stack direction="row" spacing={2}>
          <ModernTextField
            select
            label={t("admin.discounts.fType")}
            value={form.type}
            {...fieldProps("type")}
            onChange={(e) => {
              setForm({ ...form, type: e.target.value as "PERCENT" | "FIXED" });
              clearField("type");
              clearField("value");
            }}
            sx={{ minWidth: 180 }}
          >
            <MenuItem value="PERCENT">{t("admin.discounts.typePercent")}</MenuItem>
            <MenuItem value="FIXED">{t("admin.discounts.typeFixed")}</MenuItem>
          </ModernTextField>
          <ModernTextField
            label={t("admin.discounts.fValue")}
            type="number"
            value={form.value}
            {...fieldProps(
              "value",
              form.type === "PERCENT"
                ? t("admin.discounts.valuePercentHint")
                : t("admin.discounts.valueFixedHint"),
            )}
            onChange={(e) => {
              setForm({ ...form, value: e.target.value });
              clearField("value");
            }}
            fullWidth
          />
        </Stack>
        {form.type === "PERCENT" && (
          <ModernTextField
            label={t("admin.discounts.fMaxDiscount")}
            type="number"
            value={form.maxDiscountAmount}
            {...fieldProps("maxDiscountAmount", t("admin.discounts.optionalVnd"))}
            onChange={(e) => {
              setForm({ ...form, maxDiscountAmount: e.target.value });
              clearField("maxDiscountAmount");
            }}
            fullWidth
          />
        )}
        <ModernTextField
          label={t("admin.discounts.fMinOrder")}
          type="number"
          value={form.minOrderAmount}
          {...fieldProps("minOrderAmount", t("admin.discounts.optionalVnd"))}
          onChange={(e) => {
            setForm({ ...form, minOrderAmount: e.target.value });
            clearField("minOrderAmount");
          }}
          fullWidth
        />

        <ModernField
          label={t("admin.discounts.fPlans")}
          {...fieldProps("planKeys", t("admin.discounts.scopeHint"))}
        >
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
            {plans.map((p) => (
              <ModernChip
                key={p.key}
                label={p.name}
                tone={form.planKeys.includes(p.key) ? "brand" : "neutral"}
                onClick={() => {
                  setForm({ ...form, planKeys: toggle(form.planKeys, p.key) });
                  clearField("planKeys");
                }}
              />
            ))}
          </Stack>
        </ModernField>

        <ModernField label={t("admin.discounts.fIntervals")} {...fieldProps("intervals")}>
          <Stack direction="row" spacing={1}>
            {BILLING_INTERVALS.map((i) => (
              <ModernChip
                key={i}
                label={t(`admin.discounts.interval${INTERVAL_LABEL_KEY[i]}`)}
                tone={form.intervals.includes(i) ? "brand" : "neutral"}
                onClick={() => {
                  setForm({ ...form, intervals: toggle(form.intervals, i) });
                  clearField("intervals");
                }}
              />
            ))}
          </Stack>
        </ModernField>

        <Stack direction="row" spacing={2}>
          <ModernDateTimePicker
            mode="datetime"
            label={t("admin.discounts.fStartsAt")}
            value={form.startsAt}
            {...fieldProps("startsAt")}
            onChange={(v) => {
              setForm({ ...form, startsAt: (v as Date | null) ?? null });
              clearField("startsAt");
            }}
            fullWidth
          />
          <ModernDateTimePicker
            mode="datetime"
            label={t("admin.discounts.fEndsAt")}
            value={form.endsAt}
            {...fieldProps("endsAt")}
            onChange={(v) => {
              setForm({ ...form, endsAt: (v as Date | null) ?? null });
              clearField("endsAt");
            }}
            minDateTime={form.startsAt ?? undefined}
            fullWidth
          />
        </Stack>

        <Stack direction="row" spacing={2}>
          <ModernTextField
            label={t("admin.discounts.fMaxRedemptions")}
            type="number"
            value={form.maxRedemptions}
            {...fieldProps("maxRedemptions", t("admin.discounts.unlimitedHint"))}
            onChange={(e) => {
              setForm({ ...form, maxRedemptions: e.target.value });
              clearField("maxRedemptions");
            }}
            fullWidth
          />
          <ModernTextField
            label={t("admin.discounts.fMaxPerUser")}
            type="number"
            value={form.maxRedemptionsPerUser}
            {...fieldProps("maxRedemptionsPerUser", t("admin.discounts.unlimitedHint"))}
            onChange={(e) => {
              setForm({ ...form, maxRedemptionsPerUser: e.target.value });
              clearField("maxRedemptionsPerUser");
            }}
            fullWidth
          />
        </Stack>

        <ModernToggle
          checked={form.isActive}
          onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
          label={t("admin.discounts.active")}
        />
      </Stack>
    </ModernDialog>
  );
}
