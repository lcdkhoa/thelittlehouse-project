"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Box,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";
import { bcp47, formatVnd } from "@/utils/format";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import { PlusIcon, PencilIcon, TrashIcon } from "@/components/icons";
import AdminPageHeader from "@/app/admin/components/AdminPageHeader";
import TimeMargin, { timeMarginCellSx } from "@/app/admin/components/TimeMargin";
import { adminTableSx } from "@/app/admin/components/table-sx";
import RowActionsMenu, { type RowAction } from "@/app/admin/components/RowActionsMenu";
import AdminEmptyState from "@/app/admin/components/AdminEmptyState";
import ConfirmDialog from "../plans/ConfirmDialog";
import DiscountFormDialog, { type DiscountData, type PlanOption } from "./DiscountFormDialog";

export default function DiscountsManager({
  discounts,
  plans,
}: {
  discounts: DiscountData[];
  plans: PlanOption[];
}) {
  const { t, locale } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();

  const [dialog, setDialog] = useState<{ open: boolean; initial: DiscountData | null }>({
    open: false,
    initial: null,
  });
  const [confirm, setConfirm] = useState<DiscountData | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { formError, formErrorProps, submit, reset } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
  });

  const planName = (key: string) => plans.find((p) => p.key === key)?.name ?? key;
  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString(bcp47(locale), {
      year: "numeric",
      month: "short",
      day: "numeric",
    });

  async function doDelete() {
    if (!confirm) return;
    setDeleting(true);
    reset();
    try {
      const result = await submit(
        async () => {
          const res = await apiFetch(`/api/admin/discounts/${confirm.id}`, { method: "DELETE" });
          if (res.ok) return res;
          // Rebuilt as a REAL Response, not an `as Response` cast: the body can
          // only be read once, and a hand-rolled stand-in breaks the moment the
          // hook touches any member beyond ok/status/json.
          const json = (await res.json().catch(() => null)) as { error?: string } | null;
          return Response.json(
            // `DISCOUNT_IN_USE` is a machine token that must not reach the
            // screen, and it is the one refusal worth explaining precisely.
            // Everything else — 401/403/429 prose, 5xx — passes through so the
            // 3-tier model classifies it normally; an untranslatable code lands
            // on the contextual fallback below.
            json?.error === "DISCOUNT_IN_USE" ? { ...json, error: "admin.discounts.inUse" } : json,
            { status: res.status || 400 },
          );
        },
        {
          fallbacks: {
            form: t("admin.discounts.deleteFailed"),
            system: t("admin.discounts.deleteFailed"),
          },
        },
      );
      if (result.ok) {
        snackbar.success(t("admin.discounts.deleted"));
        setConfirm(null);
        router.refresh();
      }
    } finally {
      setDeleting(false);
    }
  }

  const label = t("admin.discounts.newDiscount");
  return (
    <Box>
      <AdminPageHeader
        title={t("admin.discounts.title")}
        count={discounts.length}
        description={t("admin.discounts.subtitle")}
        actions={
          <ModernButton
            buttonVariant="primary"
            startIcon={<PlusIcon size={16} />}
            onClick={() => setDialog({ open: true, initial: null })}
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
      />

      {formError && (
        <ModernAlert severity="error" sx={{ mb: 3 }} onClose={reset} {...formErrorProps}>
          {formError}
        </ModernAlert>
      )}

      {discounts.length === 0 ? (
        <AdminEmptyState message={t("admin.discounts.empty")} />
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
                      ...timeMarginCellSx,
                      display: { xs: "none", sm: "table-cell" },
                      fontWeight: 700,
                      fontSize: "var(--lh-text-2xs)",
                      color: "text.secondary",
                      bgcolor: "action.hover",
                      py: 1.25,
                    }}
                  >
                    {t("admin.discounts.colCreatedAt")}
                  </TableCell>
                  <TableCell
                    sx={{
                      fontWeight: 700,
                      fontSize: "var(--lh-text-2xs)",
                      color: "text.secondary",
                      bgcolor: "action.hover",
                      py: 1.25,
                    }}
                  >
                    {t("admin.discounts.colCode")}
                  </TableCell>
                  <TableCell
                    sx={{
                      display: { xs: "none", sm: "table-cell" },
                      fontWeight: 700,
                      fontSize: "var(--lh-text-2xs)",
                      color: "text.secondary",
                      bgcolor: "action.hover",
                      py: 1.25,
                    }}
                  >
                    {t("admin.discounts.colValue")}
                  </TableCell>
                  <TableCell
                    sx={{
                      display: { xs: "none", sm: "table-cell" },
                      fontWeight: 700,
                      fontSize: "var(--lh-text-2xs)",
                      color: "text.secondary",
                      bgcolor: "action.hover",
                      py: 1.25,
                    }}
                  >
                    {t("admin.discounts.colScope")}
                  </TableCell>
                  <TableCell
                    sx={{
                      display: { xs: "none", sm: "table-cell" },
                      fontWeight: 700,
                      fontSize: "var(--lh-text-2xs)",
                      color: "text.secondary",
                      bgcolor: "action.hover",
                      py: 1.25,
                    }}
                  >
                    {t("admin.discounts.colWindow")}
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
                    {t("admin.discounts.colRedemptions")}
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
                    {t("admin.discounts.colStatus")}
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
                {discounts.map((d) => {
                  const actions: RowAction[] = [
                    {
                      key: "edit",
                      label: t("admin.discounts.edit"),
                      icon: <PencilIcon size={16} />,
                      onSelect: () => setDialog({ open: true, initial: d }),
                    },
                  ];
                  if (d.orderCount === 0) {
                    actions.push({
                      key: "delete",
                      label: t("admin.discounts.delete"),
                      icon: <TrashIcon size={16} />,
                      danger: true,
                      onSelect: () => setConfirm(d),
                    });
                  }

                  return (
                    <TableRow
                      key={d.id}
                      hover
                      sx={{
                        "&:hover": { bgcolor: "action.hover" },
                      }}
                    >
                      <TableCell
                        sx={{ ...timeMarginCellSx, display: { xs: "none", sm: "table-cell" } }}
                      >
                        <TimeMargin at={d.createdAt ?? null} />
                      </TableCell>
                      <TableCell>
                        {d.kind === "AUTO" ? (
                          <ModernChip tone="son" label={t("admin.discounts.kindAuto")} />
                        ) : (
                          <Typography
                            variant="body2"
                            sx={{ fontFamily: "var(--font-mono)", fontWeight: 700 }}
                          >
                            {d.code}
                          </Typography>
                        )}
                        <Typography
                          variant="caption"
                          sx={{ color: "text.secondary", display: "block" }}
                        >
                          {d.name}
                        </Typography>
                        <Box
                          data-testid={`discount-secondary-${d.id}`}
                          sx={{
                            display: { xs: "block", sm: "none" },
                            color: "text.secondary",
                            fontSize: "var(--lh-text-xs)",
                            mt: 0.25,
                            "& span": { textAlign: "left" },
                          }}
                        >
                          <TimeMargin at={d.createdAt ?? null} />
                        </Box>
                      </TableCell>
                      <TableCell sx={{ display: { xs: "none", sm: "table-cell" } }}>
                        {d.type === "PERCENT" ? (
                          <>
                            <Typography variant="body2">−{d.value}%</Typography>
                            {d.maxDiscountAmount != null && (
                              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                                {t("admin.discounts.maxCut", {
                                  amount: formatVnd(d.maxDiscountAmount, locale),
                                })}
                              </Typography>
                            )}
                          </>
                        ) : (
                          <Typography variant="body2">−{formatVnd(d.value, locale)}</Typography>
                        )}
                      </TableCell>
                      <TableCell sx={{ display: { xs: "none", sm: "table-cell" } }}>
                        {d.planKeys.length === 0 && d.intervals.length === 0 ? (
                          <Typography variant="body2" sx={{ color: "text.secondary" }}>
                            {t("admin.discounts.allPlans")}
                          </Typography>
                        ) : (
                          <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap", gap: 0.5 }}>
                            {d.planKeys.map((k) => (
                              <ModernChip key={k} tone="neutral" label={planName(k)} />
                            ))}
                            {d.intervals.map((i) => (
                              <ModernChip
                                key={i}
                                tone="info"
                                label={t(
                                  `admin.discounts.interval${i === "MONTH" ? "Month" : "Year"}`,
                                )}
                              />
                            ))}
                          </Stack>
                        )}
                      </TableCell>
                      <TableCell sx={{ display: { xs: "none", sm: "table-cell" } }}>
                        {d.startsAt || d.endsAt ? (
                          <Typography variant="body2">
                            {d.startsAt ? formatDate(d.startsAt) : "…"} →{" "}
                            {d.endsAt ? formatDate(d.endsAt) : "…"}
                          </Typography>
                        ) : (
                          <Typography variant="body2" sx={{ color: "text.secondary" }}>
                            {t("admin.discounts.noWindow")}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="center" sx={{ display: { xs: "none", sm: "table-cell" } }}>
                        <Typography variant="body2">
                          {d.redemptionCount} / {d.maxRedemptions ?? "∞"}
                        </Typography>
                        {d.maxRedemptionsPerUser != null && (
                          <Typography variant="caption" sx={{ color: "text.secondary" }}>
                            {t("admin.discounts.perUserShort", { count: d.maxRedemptionsPerUser })}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="center" sx={{ whiteSpace: "nowrap" }}>
                        {d.isActive ? (
                          <ModernChip tone="success" label={t("admin.discounts.active")} />
                        ) : (
                          <ModernChip tone="warning" label={t("admin.discounts.inactive")} />
                        )}
                      </TableCell>
                      <TableCell
                        align="right"
                        onClick={(e) => e.stopPropagation()}
                        sx={{ whiteSpace: "nowrap", width: "1%" }}
                      >
                        <RowActionsMenu
                          actions={actions}
                          viewLabel={t("admin.discounts.colCode")}
                          rowLabel={d.code ?? d.name}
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

      <DiscountFormDialog
        open={dialog.open}
        initial={dialog.initial}
        plans={plans}
        onClose={() => setDialog({ open: false, initial: null })}
        onSaved={() => router.refresh()}
      />
      <ConfirmDialog
        open={confirm !== null}
        title={t("admin.discounts.delete")}
        message={t("admin.discounts.confirmDelete", {
          code: confirm?.code ?? confirm?.name ?? "",
        })}
        busy={deleting}
        onConfirm={doDelete}
        onCancel={() => setConfirm(null)}
      />
    </Box>
  );
}
