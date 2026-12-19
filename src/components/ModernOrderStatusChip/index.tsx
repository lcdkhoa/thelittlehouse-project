"use client";

import type { ReactNode } from "react";
import ModernChip, { type ChipTone } from "@/components/ModernChip";
import { CheckCircleIcon, XIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Canonical order-status chip: one place for the status→tone map (incl.
 * EXPIRED, which the admin table's old inline mapping missed) and the
 * translated label. Shared by admin/orders, PaymentSection, and payment/result
 * (audit UI-M1) — recompose here fixes all three at once.
 */
const STATUS_TONE: Record<string, ChipTone> = {
  PAID: "success",
  PENDING: "warning",
  CANCELED: "error",
  FAILED: "error",
  EXPIRED: "neutral",
};

const STATUS_ICON: Partial<Record<string, ReactNode>> = {
  PAID: <CheckCircleIcon size={14} />,
  CANCELED: <XIcon size={14} />,
  FAILED: <XIcon size={14} />,
};

export default function ModernOrderStatusChip({ status }: { status: string }) {
  const { t } = useTranslation();
  const key = status.toLowerCase();
  return (
    <ModernChip
      tone={STATUS_TONE[status] ?? "neutral"}
      icon={STATUS_ICON[status]}
      label={t(`payment.statuses.${key}`)}
      sx={{ minWidth: 92 }}
    />
  );
}
