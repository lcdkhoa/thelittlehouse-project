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
    formErrorProps,
    fieldErrors,
    submit: submitForm,
    clearField,
    setFieldError,
    applyError,
    reset,
  } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("admin.requestFailed"), system: t("admin.requestFailed") },
  });

  const seatsN = Number(seats);
  const daysN = Number(days);

  /**
   * `Number("")` is 0, so a blank box used to read as a valid zero — and `seats`
   * is an ABSOLUTE assignment where 0 means "revoke every bonus seat". Blank has
   * to be rejected on its own before the numeric range is considered. A
   * `type="number"` control also reports "" for a half-typed value like "-", so
   * this is what keeps a red box red while the admin is still typing.
   */
  const seatsError = (value: string) => {
    if (value.trim() === "") return "errors.field.required";
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0 || n > 10000) return "errors.field.seatsRange";
    return null;
  };

  const daysError = (value: string) => {
    if (value.trim() === "") return "errors.field.required";
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 3650) return "errors.field.daysRange";
    return null;
  };

  const validateClient = () => {
    const fields: Record<string, string> = {};
    const seatsMsg = seatsError(seats);
    const daysMsg = daysError(days);
    if (seatsMsg) fields.seats = seatsMsg;
    if (daysMsg) fields.days = daysMsg;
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
        {formError && (
          <ModernAlert severity="error" onClose={reset} {...formErrorProps}>
            {formError}
          </ModernAlert>
        )}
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
            if (!fieldErrors.seats) return;
            const message = seatsError(next);
            if (message) setFieldError("seats", message);
            else clearField("seats");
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
            if (!fieldErrors.days) return;
            const message = daysError(next);
            if (message) setFieldError("days", message);
            else clearField("days");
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
