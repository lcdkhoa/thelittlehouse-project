"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import AddIcon from "@mui/icons-material/Add";
import EditIcon from "@mui/icons-material/Edit";
import DeleteIcon from "@mui/icons-material/DeleteOutlined";
import { Box, Button, Chip, IconButton, Paper, Stack, Tooltip, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { bcp47, formatVnd } from "@/utils/format";
import ModernTable, { type ModernTableColumn } from "@/components/ModernTable";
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
    try {
      const res = await fetch(`/api/admin/discounts/${confirm.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error === "DISCOUNT_IN_USE" ? t("admin.discounts.inUse") : "failed");
      }
      snackbar.success(t("admin.discounts.deleted"));
      setConfirm(null);
      router.refresh();
    } catch (err) {
      snackbar.error(
        err instanceof Error && err.message !== "failed"
          ? err.message
          : t("admin.discounts.deleteFailed"),
      );
    } finally {
      setDeleting(false);
    }
  }

  const columns: ModernTableColumn<DiscountData>[] = [
    {
      key: "code",
      title: t("admin.discounts.colCode"),
      renderFn: (d) => (
        <>
          {d.kind === "AUTO" ? (
            <Chip
              size="small"
              color="secondary"
              variant="outlined"
              label={t("admin.discounts.kindAuto")}
              sx={{ fontWeight: 700 }}
            />
          ) : (
            <Typography variant="body2" sx={{ fontFamily: "var(--font-mono)", fontWeight: 700 }}>
              {d.code}
            </Typography>
          )}
          <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>
            {d.name}
          </Typography>
        </>
      ),
    },
    {
      key: "value",
      title: t("admin.discounts.colValue"),
      renderFn: (d) =>
        d.type === "PERCENT" ? (
          <>
            <Typography variant="body2">−{d.value}%</Typography>
            {d.maxDiscountAmount != null && (
              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                {t("admin.discounts.maxCut", { amount: formatVnd(d.maxDiscountAmount, locale) })}
              </Typography>
            )}
          </>
        ) : (
          <Typography variant="body2">−{formatVnd(d.value, locale)}</Typography>
        ),
    },
    {
      key: "scope",
      title: t("admin.discounts.colScope"),
      renderFn: (d) =>
        d.planKeys.length === 0 && d.intervals.length === 0 ? (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {t("admin.discounts.allPlans")}
          </Typography>
        ) : (
          <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap", gap: 0.5 }}>
            {d.planKeys.map((k) => (
              <Chip key={k} size="small" variant="outlined" label={planName(k)} />
            ))}
            {d.intervals.map((i) => (
              <Chip
                key={i}
                size="small"
                variant="outlined"
                color="info"
                label={t(`admin.discounts.interval${i === "MONTH" ? "Month" : "Year"}`)}
              />
            ))}
          </Stack>
        ),
    },
    {
      key: "window",
      title: t("admin.discounts.colWindow"),
      renderFn: (d) =>
        d.startsAt || d.endsAt ? (
          <Typography variant="body2">
            {d.startsAt ? formatDate(d.startsAt) : "…"} → {d.endsAt ? formatDate(d.endsAt) : "…"}
          </Typography>
        ) : (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {t("admin.discounts.noWindow")}
          </Typography>
        ),
    },
    {
      key: "redemptions",
      title: t("admin.discounts.colRedemptions"),
      align: "center",
      renderFn: (d) => (
        <>
          <Typography variant="body2">
            {d.redemptionCount} / {d.maxRedemptions ?? "∞"}
          </Typography>
          {d.maxRedemptionsPerUser != null && (
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              {t("admin.discounts.perUserShort", { count: d.maxRedemptionsPerUser })}
            </Typography>
          )}
        </>
      ),
    },
    {
      key: "status",
      title: t("admin.discounts.colStatus"),
      align: "center",
      renderFn: (d) =>
        d.isActive ? (
          <Chip
            size="small"
            variant="outlined"
            color="success"
            label={t("admin.discounts.active")}
          />
        ) : (
          <Chip size="small" color="warning" label={t("admin.discounts.inactive")} />
        ),
    },
    {
      key: "actions",
      title: t("admin.discounts.colActions"),
      align: "right",
      renderFn: (d) => (
        <>
          <IconButton
            size="small"
            aria-label={t("admin.discounts.edit")}
            onClick={() => setDialog({ open: true, initial: d })}
          >
            <EditIcon fontSize="small" />
          </IconButton>
          <Tooltip title={d.orderCount > 0 ? t("admin.discounts.inUse") : ""}>
            <span>
              <IconButton
                size="small"
                aria-label={t("admin.discounts.delete")}
                disabled={d.orderCount > 0}
                onClick={() => setConfirm(d)}
              >
                <DeleteIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
        </>
      ),
    },
  ];

  return (
    <Stack spacing={3}>
      <Paper sx={{ p: 2 }}>
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
          <Typography variant="h6">{t("admin.discounts.listTitle")}</Typography>
          <Button startIcon={<AddIcon />} onClick={() => setDialog({ open: true, initial: null })}>
            {t("admin.discounts.newDiscount")}
          </Button>
        </Box>
        <ModernTable<DiscountData>
          columns={columns}
          data={discounts}
          rowKey={(d) => d.id}
          paginated={false}
          emptyMessage={t("admin.discounts.empty")}
        />
      </Paper>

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
        message={t("admin.discounts.confirmDelete", { code: confirm?.code ?? confirm?.name ?? "" })}
        busy={deleting}
        onConfirm={doDelete}
        onCancel={() => setConfirm(null)}
      />
    </Stack>
  );
}
