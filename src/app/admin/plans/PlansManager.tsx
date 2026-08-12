"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CircularProgress, IconButton, MenuItem, Stack, Typography } from "@mui/material";
import {
  FEATURE_CATEGORY_ORDER,
  FEATURE_REGISTRY,
  type FeatureCategory,
  type FeatureDef,
} from "@/configs/features";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";
import { BILLING_INTERVALS } from "@/lib/validation";
import { formatVnd } from "@/utils/format";
import ModernTable, { type ModernTableColumn } from "@/components/ModernTable";
import ModernAlert from "@/components/ModernAlert";
import ModernPanel from "@/components/ModernPanel";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernTextField from "@/components/ModernTextField";
import ModernToggle from "@/components/ModernToggle";
import { PlusIcon, PencilIcon, TrashIcon } from "@/components/icons";
import ConfirmDialog from "./ConfirmDialog";
import PlanFormDialog, { type PlanData } from "./PlanFormDialog";

// Minimal per-feature DB row the matrix needs: the id (matrix cells are keyed by
// featureId) plus enum options for enum features. Everything else — which
// features exist, their type, grouping and display name — is code-owned
// (FEATURE_REGISTRY + i18n), so this admin screen only edits per-plan VALUES.
export interface FeatureRow {
  id: string;
  key: string;
  valueType: "boolean" | "number" | "enum";
  enumOptions: string[];
  unit: string | null;
}

// One matrix row = a code-defined feature (def + i18n) paired with its DB row.
interface MatrixRow {
  def: FeatureDef;
  feature: FeatureRow;
  category: FeatureCategory;
}

export default function PlansManager({
  plans,
  features,
  enabledCells,
  cellValues,
}: {
  plans: PlanData[];
  features: FeatureRow[];
  enabledCells: string[];
  cellValues: Record<string, string>;
}) {
  const { t, locale } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [cells, setCells] = useState<Set<string>>(new Set(enabledCells));
  const [values, setValues] = useState<Record<string, string>>(cellValues);
  const [saving, setSaving] = useState<Set<string>>(new Set());

  const [planDialog, setPlanDialog] = useState<{ open: boolean; initial: PlanData | null }>({
    open: false,
    initial: null,
  });
  const [confirm, setConfirm] = useState<{ id: string; message: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  // Saving is the common action, so it owns the hook-level fallback; `doDelete`
  // overrides it per call (one hook, two very different failures).
  const { formError, formErrorProps, submit, reset } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("admin.plans.saveFailed"), system: t("admin.plans.saveFailed") },
  });
  const deleteFallbacks = {
    form: t("admin.plans.deleteFailed"),
    system: t("admin.plans.deleteFailed"),
  };

  // Registry is the source of truth for which features exist and how they group.
  // Match each registry entry to its DB row (by key) to get the id used by the
  // value matrix; features not yet seeded are skipped (run `npm run db:seed`).
  const dbByKey = new Map(features.map((f) => [f.key, f]));
  // Flat, category-ordered list — ModernTable draws the per-category section
  // headers via `groupBy`. Registry features not yet seeded (no DB row) are
  // skipped (run `npm run db:seed`).
  const matrixData: MatrixRow[] = FEATURE_CATEGORY_ORDER.flatMap((category) =>
    (Object.values(FEATURE_REGISTRY) as FeatureDef[])
      .filter((def) => def.category === category)
      .map((def) => ({ def, feature: dbByKey.get(def.key), category }))
      .filter((r): r is MatrixRow => r.feature !== undefined),
  );

  const featureName = (key: string) => t(`features.names.${key}`);

  async function doDelete() {
    /* v8 ignore next -- defensive guard: doDelete is only wired to the confirm
       dialog's own Confirm button, which is unrenderable/unclickable while
       `confirm` is null (the dialog's `open` is `confirm !== null`). */
    if (!confirm) return;
    setDeleting(true);
    reset();
    try {
      const result = await submit(
        () => apiFetch(`/api/admin/plans/${confirm.id}`, { method: "DELETE" }),
        { fallbacks: deleteFallbacks },
      );
      if (result.ok) {
        snackbar.success(t("admin.plans.deleted"));
        setConfirm(null);
        router.refresh();
      }
    } finally {
      setDeleting(false);
    }
  }

  async function toggle(planId: string, featureId: string, next: boolean) {
    const cellKey = `${planId}:${featureId}`;
    reset();
    setSaving((prev) => new Set(prev).add(cellKey));
    // Optimistic update.
    setCells((prev) => {
      const copy = new Set(prev);
      if (next) copy.add(cellKey);
      else copy.delete(cellKey);
      return copy;
    });
    try {
      const result = await submit(() =>
        apiFetch("/api/admin/plan-features", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ planId, featureId, enabled: next }),
        }),
      );
      if (result.ok) {
        snackbar.success(t("admin.plans.saved"));
      } else {
        // Roll back on failure.
        setCells((prev) => {
          const copy = new Set(prev);
          if (next) copy.delete(cellKey);
          else copy.add(cellKey);
          return copy;
        });
      }
    } finally {
      setSaving((prev) => {
        const copy = new Set(prev);
        copy.delete(cellKey);
        return copy;
      });
    }
  }

  // Update a number/enum cell's value locally (no network) — smooth typing.
  function setLocalValue(cellKey: string, value: string) {
    setValues((prev) => ({ ...prev, [cellKey]: value }));
  }

  // Persist a number/enum cell value. Empty value clears the override (inherit default).
  async function setValue(planId: string, featureId: string, value: string) {
    const cellKey = `${planId}:${featureId}`;
    const trimmed = value.trim();
    reset();
    setSaving((prev) => new Set(prev).add(cellKey));
    try {
      const result = await submit(() =>
        apiFetch("/api/admin/plan-features", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            planId,
            featureId,
            enabled: trimmed !== "",
            value: trimmed || null,
          }),
        }),
      );
      if (result.ok) {
        setLocalValue(cellKey, trimmed);
        snackbar.success(t("admin.plans.saved"));
      }
    } finally {
      setSaving((prev) => {
        const copy = new Set(prev);
        copy.delete(cellKey);
        return copy;
      });
    }
  }

  /**
   * Đ-7: `cellLabel` đặt tên cho ô theo CẢ tính năng và gói. Không có nó thì mọi
   * ô trong ma trận đều đọc là "Inherit" (placeholder) — screen reader không
   * biết đang ở tính năng nào, gói nào. Vì vậy `renderCell` cần thêm tên hiển
   * thị của tính năng và của gói, không chỉ id.
   */
  function renderCell(planId: string, f: FeatureRow, planName: string, featureLabel: string) {
    const cellKey = `${planId}:${f.id}`;
    const isSaving = saving.has(cellKey);
    const cellLabel = t("admin.plans.cellLabel", { feature: featureLabel, plan: planName });
    let control: ReactNode;
    if (f.valueType === "boolean") {
      control = (
        <ModernToggle
          width={88}
          aria-label={cellLabel}
          checked={cells.has(cellKey)}
          disabled={isSaving}
          onChange={(e) => toggle(planId, f.id, e.target.checked)}
        />
      );
    } else if (f.valueType === "number") {
      control = (
        <ModernTextField
          type="number"
          size="small"
          aria-label={cellLabel}
          sx={{ width: 88 }}
          value={values[cellKey] ?? ""}
          disabled={isSaving}
          placeholder={t("admin.plans.inherit")}
          onChange={(e) => setLocalValue(cellKey, e.target.value)}
          onBlur={(e) => setValue(planId, f.id, e.target.value)}
        />
      );
    } else {
      control = (
        <ModernTextField
          select
          size="small"
          aria-label={cellLabel}
          sx={{ minWidth: 100 }}
          value={values[cellKey] ?? ""}
          disabled={isSaving}
          onChange={(e) => setValue(planId, f.id, e.target.value)}
        >
          <MenuItem value="">{t("admin.plans.inherit")}</MenuItem>
          {f.enumOptions.map((o) => (
            <MenuItem key={o} value={o}>
              {o}
            </MenuItem>
          ))}
        </ModernTextField>
      );
    }
    return (
      <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", justifyContent: "center" }}>
        {control}
        {isSaving ? <CircularProgress size={14} /> : null}
      </Stack>
    );
  }

  // Every term the plan actually sells, monthly first. Terms with no active
  // PlanPrice row are simply absent — that is how "not sold" reads here (D-284).
  function activePrices(p: PlanData) {
    return BILLING_INTERVALS.map((iv) => p.prices.find((r) => r.interval === iv && r.isActive))
      .filter((r) => r !== undefined)
      .filter((r) => r.amount > 0);
  }

  // Plans list columns: name/key, rank, live prices (PlanPrice), status, actions.
  const planColumns: ModernTableColumn<PlanData>[] = [
    {
      key: "name",
      title: t("admin.plans.colName"),
      renderFn: (p) => (
        <>
          <Typography variant="body2">{p.name}</Typography>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            {p.key}
          </Typography>
        </>
      ),
    },
    { key: "rank", title: t("admin.plans.colRank"), align: "center" },
    {
      key: "price",
      title: t("admin.plans.colPrice"),
      align: "right",
      renderFn: (p) => {
        const rows = activePrices(p);
        if (rows.length === 0) return t("admin.plans.freePrice");
        return (
          <Stack spacing={0.25}>
            {rows.map((r) => (
              <Typography key={r.interval} variant="body2">
                {formatVnd(r.amount, locale)}{" "}
                <Typography component="span" variant="caption" sx={{ color: "text.secondary" }}>
                  {t(`pricing.per.${r.interval}`)}
                </Typography>
              </Typography>
            ))}
          </Stack>
        );
      },
    },
    {
      key: "status",
      title: t("admin.plans.colStatus"),
      align: "center",
      renderFn: (p) =>
        p.isActive ? (
          <ModernChip tone="success" label={t("admin.plans.pActive")} />
        ) : (
          <ModernChip tone="warning" label={t("admin.plans.inactive")} />
        ),
    },
    {
      key: "actions",
      title: t("admin.plans.colActions"),
      align: "right",
      renderFn: (p) => (
        <>
          <IconButton
            size="small"
            aria-label={t("admin.plans.edit")}
            onClick={() => setPlanDialog({ open: true, initial: p })}
          >
            <PencilIcon size={16} />
          </IconButton>
          <IconButton
            size="small"
            aria-label={t("admin.plans.delete")}
            onClick={() => setConfirm({ id: p.id, message: t("admin.plans.confirmDeletePlan") })}
          >
            <TrashIcon size={16} />
          </IconButton>
        </>
      ),
    },
  ];

  // Feature-name column + one value column per plan (columns are data-driven).
  const matrixColumns: ModernTableColumn<MatrixRow>[] = [
    {
      key: "feature",
      title: t("admin.plans.feature"),
      renderFn: (r) => (
        <>
          <Typography variant="body2">{featureName(r.def.key)}</Typography>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            {r.def.key}
          </Typography>
        </>
      ),
    },
    ...plans.map((p) => ({
      key: p.id,
      title: p.name,
      align: "center" as const,
      renderFn: (r: MatrixRow) => renderCell(p.id, r.feature, p.name, featureName(r.def.key)),
    })),
  ];

  return (
    <Stack spacing={3}>
      {formError && (
        <ModernAlert severity="error" onClose={reset} {...formErrorProps}>
          {formError}
        </ModernAlert>
      )}
      {/* Plans management */}
      <ModernPanel
        title={t("admin.plans.plans")}
        count={plans.length}
        action={
          <ModernButton
            buttonVariant="primary"
            startIcon={<PlusIcon size={16} />}
            onClick={() => setPlanDialog({ open: true, initial: null })}
          >
            {t("admin.plans.newPlan")}
          </ModernButton>
        }
        bodyPadding={false}
      >
        <ModernTable<PlanData>
          columns={planColumns}
          data={plans}
          rowKey={(p) => p.id}
          paginated={false}
          flush
          emptyMessage={t("admin.plans.emptyPlans")}
        />
      </ModernPanel>

      {/* Feature-plan value matrix. Features come from code (FEATURE_REGISTRY),
          grouped by category; this screen only edits the per-plan values. */}
      <ModernPanel
        title={t("admin.plans.matrix")}
        description={t("admin.plans.matrixHint")}
        bodyPadding={false}
      >
        <ModernTable<MatrixRow>
          columns={matrixColumns}
          data={matrixData}
          rowKey={(r) => r.feature.id}
          paginated={false}
          flush
          groupBy={(r) => r.category}
          renderGroupHeader={(cat) => t(`features.category.${cat}`)}
          emptyMessage={t("admin.plans.matrixHint")}
        />
      </ModernPanel>

      <PlanFormDialog
        open={planDialog.open}
        initial={planDialog.initial}
        onClose={() => setPlanDialog({ open: false, initial: null })}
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
