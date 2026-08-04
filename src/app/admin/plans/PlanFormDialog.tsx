"use client";

import { useEffect, useState } from "react";
import { Box, MenuItem, Stack, Typography } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import ModernToggle from "@/components/ModernToggle";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";
import { autoSavingPct } from "@/lib/subscription-core";
import { BILLING_INTERVALS } from "@/lib/validation";
import { formatVnd } from "@/utils/format";

type BillingInterval = (typeof BILLING_INTERVALS)[number];

/** One PlanPrice row as the admin page loads it. */
export interface PlanPriceRow {
  interval: string;
  amount: number;
  isActive: boolean;
  savingPct: number | null;
  showSaving: boolean;
}

export interface PlanData {
  id: string;
  key: string;
  name: string;
  rank: number;
  description: string | null;
  /** Every PlanPrice row of the plan, active or not (D-284). */
  prices: PlanPriceRow[];
  badge: string | null;
  order: number;
  isActive: boolean;
}

/** Editable state of one term. `amount: ""` = the plan does not sell that term. */
interface PriceForm {
  amount: string;
  showSaving: boolean;
  /** auto = derive the badge from the monthly price as the admin types. */
  savingMode: "auto" | "manual";
  savingPct: string;
}

const EMPTY_PRICE: PriceForm = { amount: "", showSaving: true, savingMode: "auto", savingPct: "" };

function emptyPrices(): Record<BillingInterval, PriceForm> {
  return Object.fromEntries(BILLING_INTERVALS.map((iv) => [iv, { ...EMPTY_PRICE }])) as Record<
    BillingInterval,
    PriceForm
  >;
}

/**
 * DB rows → editable per-term state. An inactive term shows as "not sold".
 *
 * Every field is coerced to a defined value, never passed through raw: these
 * feed CONTROLLED inputs, so one `undefined` arriving from the server makes React
 * treat the field as uncontrolled on first render and then warn the moment the
 * admin touches it ("changing an uncontrolled input to be controlled"). That is
 * not hypothetical — a dev server still holding a Prisma client generated before
 * the savingPct/showSaving columns existed serves exactly that shape.
 */
function pricesFromRows(rows: PlanPriceRow[]): Record<BillingInterval, PriceForm> {
  const form = emptyPrices();
  for (const iv of BILLING_INTERVALS) {
    const row = rows.find((r) => r.interval === iv);
    if (!row) continue;
    form[iv] = {
      amount: row.isActive ? String(row.amount) : "",
      // `?? true` mirrors the column default, so a row missing the field reads
      // as "badge on" rather than silently switching the input's control mode.
      showSaving: row.showSaving ?? true,
      savingMode: row.savingPct == null ? "auto" : "manual",
      savingPct: row.savingPct == null ? "" : String(row.savingPct),
    };
  }
  return form;
}

const EMPTY = {
  key: "",
  name: "",
  rank: 0,
  prices: emptyPrices(),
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
  const { t, locale } = useTranslation();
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
            key: initial.key,
            name: initial.name,
            rank: initial.rank,
            prices: pricesFromRows(initial.prices),
            badge: initial.badge ?? "",
            description: initial.description ?? "",
            order: initial.order,
            isActive: initial.isActive,
          }
        : EMPTY,
    );
  }, [open, initial, reset]);

  /** Monthly price as currently typed — the basis every auto badge is derived from. */
  const monthlyTyped = Number(form.prices.MONTH.amount.trim()) || 0;

  function setPrice(iv: BillingInterval, patch: Partial<PriceForm>) {
    setForm((prev) => ({
      ...prev,
      prices: { ...prev.prices, [iv]: { ...prev.prices[iv], ...patch } },
    }));
    clearField(`prices.${iv}.amount`);
  }

  function validateClient(): boolean {
    const fields: Record<string, string> = {};
    if (!isEdit && !form.key.trim()) fields.key = "errors.field.planKeyRequired";
    if (!form.name.trim()) fields.name = "errors.field.planNameRequired";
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
      // One entry per term. MONTH carries no badge fields — there is nothing to
      // save against, so the columns stay at their defaults for that row.
      const prices = Object.fromEntries(
        BILLING_INTERVALS.map((iv) => {
          const p = form.prices[iv];
          const amountStr = p.amount.trim();
          const amount = amountStr === "" ? null : Number(amountStr);
          if (iv === "MONTH") return [iv, { amount }];
          return [
            iv,
            {
              amount,
              showSaving: p.showSaving,
              savingPct: p.savingMode === "auto" ? null : Number(p.savingPct.trim()) || 0,
            },
          ];
        }),
      );
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        rank: Number(form.rank) || 0,
        prices,
        badge: form.badge.trim() || null,
        description: form.description.trim() || null,
        order: Number(form.order) || 0,
        isActive: form.isActive,
      };
      if (!isEdit) payload.key = form.key.trim();
      const result = await submit(async () =>
        apiFetch(isEdit ? `/api/admin/plans/${initial.id}` : "/api/admin/plans", {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
      );
      if (result.ok) {
        snackbar.success(t("admin.plans.saved"));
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
      title={isEdit ? t("admin.plans.editPlan") : t("admin.plans.newPlan")}
      maxWidth="md"
      footer={
        <>
          <ModernButton buttonVariant="ghost" onClick={onClose} disabled={busy}>
            {t("admin.plans.cancel")}
          </ModernButton>
          <ModernButton buttonVariant="primary" onClick={save} disabled={busy}>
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
        <ModernTextField
          label={t("admin.plans.fKey")}
          value={form.key}
          disabled={isEdit}
          {...fieldProps("key", t("admin.plans.keyHint"))}
          onChange={(e) => {
            setForm({ ...form, key: e.target.value });
            clearField("key");
          }}
          fullWidth
        />
        <ModernTextField
          label={t("admin.plans.fName")}
          value={form.name}
          {...fieldProps("name")}
          onChange={(e) => {
            setForm({ ...form, name: e.target.value });
            clearField("name");
          }}
          fullWidth
        />
        <ModernTextField
          label={t("admin.plans.pRank")}
          type="number"
          value={form.rank}
          {...fieldProps("rank")}
          onChange={(e) => {
            setForm({ ...form, rank: Number(e.target.value) });
            clearField("rank");
          }}
          fullWidth
        />
        {/* Prices, one block per purchasable term (D-284). The term list is
            BILLING_INTERVALS, so a new interval shows up here on its own. */}
        <Box>
          <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
            {t("admin.plans.pPricing")}
          </Typography>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            {t("admin.plans.pPricingHint")}
          </Typography>
          <Stack spacing={1.5} sx={{ mt: 1.5 }}>
            {BILLING_INTERVALS.map((iv) => {
              const p = form.prices[iv];
              const lastRow = initial?.prices.find((r) => r.interval === iv);
              const autoPct = autoSavingPct(monthlyTyped, Number(p.amount.trim()) || 0, iv);
              const shownPct = p.savingMode === "auto" ? autoPct : Number(p.savingPct.trim()) || 0;
              const amountHint =
                p.amount.trim() === "" && lastRow
                  ? t("admin.plans.pLastPrice", { price: formatVnd(lastRow.amount, locale) })
                  : undefined;
              return (
                <Box
                  key={iv}
                  sx={(theme) => ({
                    p: 1.5,
                    borderRadius: 1.5,
                    border: `1px solid ${theme.palette.divider}`,
                  })}
                >
                  <ModernTextField
                    label={`${t(`pricing.interval.${iv}`)} — ${t("admin.plans.pPrice")}`}
                    type="number"
                    value={p.amount}
                    onChange={(e) => setPrice(iv, { amount: e.target.value })}
                    {...fieldProps(`prices.${iv}.amount`, amountHint)}
                    fullWidth
                  />
                  {/* MONTH is the baseline every other term is compared against,
                      so it has no saving badge of its own. */}
                  {iv !== "MONTH" && p.amount.trim() !== "" && (
                    <Stack
                      direction={{ xs: "column", sm: "row" }}
                      spacing={1.5}
                      sx={{ mt: 1.5, alignItems: { sm: "center" } }}
                    >
                      <ModernToggle
                        checked={p.showSaving}
                        onChange={(e) => setPrice(iv, { showSaving: e.target.checked })}
                        label={t("admin.plans.pSavingBadge")}
                      />
                      {p.showSaving && (
                        <>
                          <ModernTextField
                            select
                            size="small"
                            label={t("admin.plans.pSavingMode")}
                            value={p.savingMode}
                            onChange={(e) =>
                              setPrice(iv, { savingMode: e.target.value as "auto" | "manual" })
                            }
                            sx={{ minWidth: 140 }}
                          >
                            <MenuItem value="auto">{t("admin.plans.pSavingAuto")}</MenuItem>
                            <MenuItem value="manual">{t("admin.plans.pSavingManual")}</MenuItem>
                          </ModernTextField>
                          {p.savingMode === "auto" ? (
                            <Typography variant="caption" sx={{ color: "text.secondary" }}>
                              {autoPct > 0
                                ? t("admin.plans.pSavingAutoHint", { pct: String(autoPct) })
                                : t("admin.plans.pSavingNone")}
                            </Typography>
                          ) : (
                            <ModernTextField
                              size="small"
                              type="number"
                              label={t("admin.plans.pSavingPct")}
                              value={p.savingPct}
                              onChange={(e) => setPrice(iv, { savingPct: e.target.value })}
                              sx={{ width: 120 }}
                            />
                          )}
                        </>
                      )}
                      {p.showSaving && shownPct > 0 && (
                        <Typography variant="caption" sx={{ fontWeight: 700 }}>
                          −{shownPct}%
                        </Typography>
                      )}
                    </Stack>
                  )}
                </Box>
              );
            })}
          </Stack>
        </Box>
        <ModernTextField
          label={t("admin.plans.pBadge")}
          value={form.badge}
          {...fieldProps("badge")}
          onChange={(e) => {
            setForm({ ...form, badge: e.target.value });
            clearField("badge");
          }}
          fullWidth
        />
        <ModernTextField
          label={t("admin.plans.fDescription")}
          value={form.description}
          {...fieldProps("description")}
          onChange={(e) => {
            setForm({ ...form, description: e.target.value });
            clearField("description");
          }}
          fullWidth
          multiline
        />
        <ModernTextField
          label={t("admin.plans.fOrder")}
          type="number"
          value={form.order}
          {...fieldProps("order")}
          onChange={(e) => {
            setForm({ ...form, order: Number(e.target.value) });
            clearField("order");
          }}
          fullWidth
        />
        <ModernToggle
          checked={form.isActive}
          onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
          label={t("admin.plans.pActive")}
        />
      </Stack>
    </ModernDialog>
  );
}
