"use client";

import { useState, Fragment, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Box,
  CircularProgress,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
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
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernTextField from "@/components/ModernTextField";
import ModernToggle from "@/components/ModernToggle";
import { PlusIcon, PencilIcon, TrashIcon } from "@/components/icons";
import ModernAppPage from "@/components/ModernAppPage";
import RowActionsMenu from "@/app/admin/components/RowActionsMenu";
import { adminTableSx } from "@/app/admin/components/table-sx";
import AdminEmptyState from "@/app/admin/components/AdminEmptyState";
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

  const matrixGroups = FEATURE_CATEGORY_ORDER.map((category) => ({
    category,
    rows: matrixData.filter((r) => r.category === category),
  })).filter((g) => g.rows.length > 0);

  const label = t("admin.plans.newPlan");
  return (
    <ModernAppPage
      title={t("admin.plans.title")}
      count={plans.length}
      description={t("admin.plans.subtitle")}
      actions={
        <ModernButton
          buttonVariant="primary"
          startIcon={<PlusIcon size={16} />}
          onClick={() => setPlanDialog({ open: true, initial: null })}
          aria-label={label}
        >
          <Box
            component="span"
            className="lh-admin-btn-label"
            sx={{ display: { xs: "none", sm: "inline" } }}
          >
            {label}
          </Box>
        </ModernButton>
      }
    >
      <Stack spacing={3}>
        {formError && (
          <ModernAlert severity="error" onClose={reset} {...formErrorProps}>
            {formError}
          </ModernAlert>
        )}

        {/* Plans management */}
        {plans.length === 0 ? (
          <AdminEmptyState message={t("admin.plans.emptyPlans")} />
        ) : (
          <Box
            sx={{
              border: "1px solid",
              borderColor: "divider",
              borderRadius: "var(--lh-radius-md)",
              overflow: "hidden",
              bgcolor: "background.paper",
            }}
          >
            <TableContainer>
              <Table size="small" sx={adminTableSx}>
                <TableHead>
                  <TableRow>
                    <TableCell
                      sx={{
                        fontWeight: 700,
                        fontSize: "var(--lh-text-2xs)",
                        color: "text.secondary",
                        bgcolor: "action.hover",
                        py: 1.25,
                      }}
                    >
                      {t("admin.plans.colName")}
                    </TableCell>
                    <TableCell
                      align="center"
                      sx={{
                        display: { xs: "none", sm: "table-cell" },
                        fontWeight: 700,
                        fontSize: "var(--lh-text-2xs)",
                        color: "text.secondary",
                        bgcolor: "action.hover",
                        py: 1.25,
                      }}
                    >
                      {t("admin.plans.colRank")}
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{
                        display: { xs: "none", sm: "table-cell" },
                        fontWeight: 700,
                        fontSize: "var(--lh-text-2xs)",
                        color: "text.secondary",
                        bgcolor: "action.hover",
                        py: 1.25,
                      }}
                    >
                      {t("admin.plans.colPrice")}
                    </TableCell>
                    <TableCell
                      align="center"
                      sx={{
                        fontWeight: 700,
                        fontSize: "var(--lh-text-2xs)",
                        color: "text.secondary",
                        bgcolor: "action.hover",
                        whiteSpace: "nowrap",
                        py: 1.25,
                      }}
                    >
                      {t("admin.plans.colStatus")}
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{
                        fontWeight: 700,
                        fontSize: "var(--lh-text-2xs)",
                        color: "text.secondary",
                        bgcolor: "action.hover",
                        py: 1.25,
                        width: "1%",
                      }}
                    />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {plans.map((p) => {
                    const rows = activePrices(p);
                    return (
                      <TableRow
                        key={p.id}
                        hover
                        sx={{
                          "&:hover": { bgcolor: "action.hover" },
                        }}
                      >
                        <TableCell>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            {p.name}
                          </Typography>
                          <Typography
                            variant="caption"
                            sx={{ color: "text.secondary", display: "block" }}
                          >
                            {p.key}
                          </Typography>
                        </TableCell>
                        <TableCell
                          align="center"
                          sx={{ display: { xs: "none", sm: "table-cell" } }}
                        >
                          {p.rank}
                        </TableCell>
                        <TableCell align="right" sx={{ display: { xs: "none", sm: "table-cell" } }}>
                          {rows.length === 0 ? (
                            t("admin.plans.freePrice")
                          ) : (
                            <Stack spacing={0.25}>
                              {rows.map((r) => (
                                <Typography key={r.interval} variant="body2">
                                  {formatVnd(r.amount, locale)}{" "}
                                  <Typography
                                    component="span"
                                    variant="caption"
                                    sx={{ color: "text.secondary" }}
                                  >
                                    {t(`pricing.per.${r.interval}`)}
                                  </Typography>
                                </Typography>
                              ))}
                            </Stack>
                          )}
                        </TableCell>
                        <TableCell align="center" sx={{ whiteSpace: "nowrap" }}>
                          {p.isActive ? (
                            <ModernChip tone="success" label={t("admin.plans.pActive")} />
                          ) : (
                            <ModernChip tone="warning" label={t("admin.plans.inactive")} />
                          )}
                        </TableCell>
                        <TableCell
                          align="right"
                          onClick={(e) => e.stopPropagation()}
                          sx={{ whiteSpace: "nowrap", width: "1%" }}
                        >
                          <RowActionsMenu
                            actions={[
                              {
                                key: "edit",
                                label: t("admin.plans.edit"),
                                icon: <PencilIcon size={16} />,
                                onSelect: () => setPlanDialog({ open: true, initial: p }),
                              },
                              {
                                key: "delete",
                                label: t("admin.plans.delete"),
                                icon: <TrashIcon size={16} />,
                                danger: true,
                                onSelect: () =>
                                  setConfirm({
                                    id: p.id,
                                    message: t("admin.plans.confirmDeletePlan"),
                                  }),
                              },
                            ]}
                            viewLabel={p.name}
                            rowLabel={p.name}
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          </Box>
        )}

        {/* Feature-plan value matrix */}
        <Box>
          <Box sx={{ mb: 1.5, display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: 1 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
              {t("admin.plans.matrix")}
            </Typography>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              {t("admin.plans.matrixHint")}
            </Typography>
          </Box>
          <Box
            sx={{
              border: "1px solid",
              borderColor: "divider",
              borderRadius: "var(--lh-radius-md)",
              overflow: "hidden",
              bgcolor: "background.paper",
            }}
          >
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell
                      sx={{
                        fontWeight: 700,
                        fontSize: "var(--lh-text-2xs)",
                        color: "text.secondary",
                        bgcolor: "action.hover",
                        py: 1.25,
                      }}
                    >
                      {t("admin.plans.feature")}
                    </TableCell>
                    {plans.map((p) => (
                      <TableCell
                        key={p.id}
                        align="center"
                        sx={{
                          fontWeight: 700,
                          fontSize: "var(--lh-text-2xs)",
                          color: "text.secondary",
                          bgcolor: "action.hover",
                          py: 1.25,
                        }}
                      >
                        {p.name}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {matrixGroups.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={plans.length + 1}>
                        <Typography
                          variant="body2"
                          sx={{ color: "text.secondary", py: 2, textAlign: "center" }}
                        >
                          {t("admin.plans.matrixHint")}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  ) : (
                    matrixGroups.map((group) => (
                      <Fragment key={`group-${group.category}`}>
                        <TableRow>
                          <TableCell
                            colSpan={plans.length + 1}
                            sx={{
                              bgcolor: "action.hover",
                              fontWeight: 700,
                              textTransform: "uppercase",
                              letterSpacing: 0.5,
                              fontSize: "var(--lh-text-2xs)",
                              color: "text.secondary",
                              py: 0.75,
                              borderBottom: "1px solid",
                              borderColor: "divider",
                            }}
                          >
                            {t(`features.category.${group.category}`)}
                          </TableCell>
                        </TableRow>
                        {group.rows.map((r) => (
                          <TableRow
                            key={r.feature.id}
                            hover
                            sx={{
                              "&:hover": { bgcolor: "action.hover" },
                            }}
                          >
                            <TableCell
                              sx={{
                                borderBottom: "1px solid",
                                borderColor: "divider",
                              }}
                            >
                              <Typography variant="body2">{featureName(r.def.key)}</Typography>
                              <Typography
                                variant="caption"
                                sx={{ color: "text.secondary", display: "block" }}
                              >
                                {r.def.key}
                              </Typography>
                            </TableCell>
                            {plans.map((p) => (
                              <TableCell
                                key={p.id}
                                align="center"
                                sx={{
                                  borderBottom: "1px solid",
                                  borderColor: "divider",
                                }}
                              >
                                {renderCell(p.id, r.feature, p.name, featureName(r.def.key))}
                              </TableCell>
                            ))}
                          </TableRow>
                        ))}
                      </Fragment>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Box>
        </Box>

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
    </ModernAppPage>
  );
}
