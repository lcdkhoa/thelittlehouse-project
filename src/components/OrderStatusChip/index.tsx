"use client";

import { Chip } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Canonical order-status chip: one place for the status→color map (incl.
 * EXPIRED, which the admin table's old inline mapping missed) and the
 * translated label. Replaces the duplicated getStatusChipColor helpers on the
 * admin/orders, PaymentSection and payment/result surfaces (audit UI-M1).
 */
const STATUS_COLOR: Record<string, "success" | "warning" | "error" | "default"> = {
  PAID: "success",
  PENDING: "warning",
  CANCELED: "error",
  FAILED: "error",
  EXPIRED: "default",
};

export default function OrderStatusChip({ status }: { status: string }) {
  const { t } = useTranslation();
  const key = status.toLowerCase();
  return (
    <Chip
      label={t(`payment.statuses.${key}`)}
      size="small"
      color={STATUS_COLOR[status] ?? "default"}
      sx={{ fontWeight: 600, fontSize: "0.75rem", width: 92 }}
    />
  );
}
