"use client";

import { Stack, Typography } from "@mui/material";
import { useState } from "react";
import { useRouter } from "next/navigation";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";
import { formatDate } from "@/utils/format";

/**
 * Admin absolute seat grant (§3.6). seats: 0 = revoke. days + reason required
 * (server also enforces — D-184 style, no perpetual grants).
 */
export default function GrantSeatsDialog({
  open,
  onClose,
  userId,
  email,
  currentBonusSeats,
  currentExpiresAt,
}: {
  open: boolean;
  onClose: () => void;
  userId: string;
  email: string;
  currentBonusSeats: number;
  currentExpiresAt: string | null;
}) {
  const { t, locale } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [seats, setSeats] = useState(String(currentBonusSeats));
  const [days, setDays] = useState("30");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const {
    fieldProps,
    formError,
    fieldErrors,
    submit: submitForm,
    clearField,
    setFieldError,
    applyError,
  } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
  });

  const seatsN = Number(seats);
  const daysN = Number(days);

  const validateClient = () => {
    const fields: Record<string, string> = {};
    if (!Number.isInteger(seatsN) || seatsN < 0) fields.seats = "errors.field.invalidNumber";
    if (!Number.isInteger(daysN) || daysN < 1) fields.days = "errors.field.invalidNumber";
    if (!reason.trim()) fields.reason = "errors.field.seatReasonRequired";
    if (Object.keys(fields).length === 0) return true;
    applyError({ success: false, error: "errors.validation", fields }, 400);
    return false;
  };

  const submit = async () => {
    if (!validateClient()) return;
    setPending(true);
    try {
      const result = await submitForm(() =>
        apiFetch(`/api/admin/users/${userId}/seats`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ seats: seatsN, days: daysN, reason: reason.trim() }),
        }),
      );
      if (result.ok) {
        snackbar.success(t("admin.seats.saved"));
        onClose();
        router.refresh();
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <ModernDialog
      open={open}
      onClose={pending ? () => {} : onClose}
      title={t("admin.seats.title")}
      maxWidth="sm"
      footer={
        <>
          <ModernButton buttonVariant="ghost" disabled={pending} onClick={onClose}>
            {t("common.cancel")}
          </ModernButton>
          <ModernButton disabled={pending} onClick={submit}>
            {t("admin.seats.save")}
          </ModernButton>
        </>
      }
    >
      <Stack spacing={2}>
        {formError && <ModernAlert severity="error">{formError}</ModernAlert>}
        <Typography variant="body2" color="text.secondary">
          {email}
          {currentBonusSeats > 0 && currentExpiresAt
            ? ` — ${t("admin.seats.current", {
                count: currentBonusSeats,
                date: formatDate(currentExpiresAt, locale),
              })}`
            : ""}
        </Typography>
        <Typography variant="body2">{t("admin.seats.absoluteHelp")}</Typography>
        <Typography variant="caption" color="text.secondary">
          {t("admin.seats.expiryHelp")}
        </Typography>
        <ModernTextField
          label={t("admin.seats.seats")}
          type="number"
          value={seats}
          {...fieldProps("seats")}
          onChange={(e) => {
            const next = e.target.value;
            setSeats(next);
            if (fieldErrors.seats) {
              const value = Number(next);
              if (!Number.isInteger(value) || value < 0) {
                setFieldError("seats", "errors.field.invalidNumber");
              } else {
                clearField("seats");
              }
            }
          }}
          fullWidth
          disabled={pending}
        />
        <ModernTextField
          label={t("admin.seats.days")}
          type="number"
          value={days}
          {...fieldProps("days")}
          onChange={(e) => {
            const next = e.target.value;
            setDays(next);
            if (fieldErrors.days) {
              const value = Number(next);
              if (!Number.isInteger(value) || value < 1) {
                setFieldError("days", "errors.field.invalidNumber");
              } else {
                clearField("days");
              }
            }
          }}
          fullWidth
          required
          disabled={pending}
        />
        <ModernTextField
          label={t("admin.seats.reason")}
          value={reason}
          {...fieldProps("reason")}
          onChange={(e) => {
            const next = e.target.value;
            setReason(next);
            if (fieldErrors.reason) {
              if (!next.trim()) {
                setFieldError("reason", "errors.field.seatReasonRequired");
              } else {
                clearField("reason");
              }
            }
          }}
          fullWidth
          required
          kind="textarea"
          minRows={2}
          disabled={pending}
        />
      </Stack>
    </ModernDialog>
  );
}
