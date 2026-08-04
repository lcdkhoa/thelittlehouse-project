"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { IconButton, Stack, Tooltip, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";
import { bcp47, formatVnd } from "@/utils/format";
import ModernAlert from "@/components/ModernAlert";
import ModernTable, { type ModernTableColumn } from "@/components/ModernTable";
import ModernPanel from "@/components/ModernPanel";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import { PlusIcon, PencilIcon, TrashIcon } from "@/components/icons";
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

  const columns: ModernTableColumn<DiscountData>[] = [
    {
      key: "code",
      title: t("admin.discounts.colCode"),
      renderFn: (d) => (
        <>
          {d.kind === "AUTO" ? (
            <ModernChip tone="son" label={t("admin.discounts.kindAuto")} />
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
              <ModernChip key={k} tone="neutral" label={planName(k)} />
            ))}
            {d.intervals.map((i) => (
              <ModernChip
                key={i}
                tone="info"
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
          <ModernChip tone="success" label={t("admin.discounts.active")} />
        ) : (
          <ModernChip tone="warning" label={t("admin.discounts.inactive")} />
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
            <PencilIcon size={16} />
          </IconButton>
          <Tooltip title={d.orderCount > 0 ? t("admin.discounts.inUse") : ""}>
            <span>
              <IconButton
                size="small"
                aria-label={t("admin.discounts.delete")}
                disabled={d.orderCount > 0}
                onClick={() => setConfirm(d)}
              >
                <TrashIcon size={16} />
              </IconButton>
            </span>
          </Tooltip>
        </>
      ),
    },
  ];

  return (
    <Stack spacing={3}>
      {formError && (
        <ModernAlert severity="error" onClose={reset} {...formErrorProps}>
          {formError}
        </ModernAlert>
      )}
      <ModernPanel
        title={t("admin.discounts.listTitle")}
        count={discounts.length}
        action={
          <ModernButton
            buttonVariant="primary"
            startIcon={<PlusIcon size={16} />}
            onClick={() => setDialog({ open: true, initial: null })}
          >
            {t("admin.discounts.newDiscount")}
          </ModernButton>
        }
        bodyPadding={false}
      >
        <ModernTable<DiscountData>
          columns={columns}
          data={discounts}
          rowKey={(d) => d.id}
          paginated={false}
          flush
          emptyMessage={t("admin.discounts.empty")}
        />
      </ModernPanel>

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
