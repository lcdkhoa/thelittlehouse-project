"use client";

import { Stack, Typography } from "@mui/material";
import { useState } from "react";
import { useRouter } from "next/navigation";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { resolveFieldError } from "@/lib/resolve-field-error";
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

  const seatsN = Number(seats);
  const daysN = Number(days);
  const canSubmit =
    Number.isInteger(seatsN) &&
    seatsN >= 0 &&
    Number.isInteger(daysN) &&
    daysN >= 1 &&
    reason.trim().length > 0 &&
    !pending;

  const submit = async () => {
    if (!canSubmit) return;
    setPending(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/seats`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seats: seatsN, days: daysN, reason: reason.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) {
        // Temporary until this form is retrofitted to useFormErrors (Phase 2+).
        // handleApiError now returns i18n keys — never show the raw key.
        snackbar.error(
          typeof json.error === "string"
            ? resolveFieldError(t, json.error)
            : t("admin.requestFailed"),
        );
        return;
      }
      snackbar.success(t("admin.seats.saved"));
      onClose();
      router.refresh();
    } catch {
      snackbar.error(t("admin.requestFailed"));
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
          <ModernButton disabled={!canSubmit} onClick={submit}>
            {t("admin.seats.save")}
          </ModernButton>
        </>
      }
    >
      <Stack spacing={2}>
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
          onChange={(e) => setSeats(e.target.value)}
          fullWidth
          disabled={pending}
        />
        <ModernTextField
          label={t("admin.seats.days")}
          type="number"
          value={days}
          onChange={(e) => setDays(e.target.value)}
          fullWidth
          required
          disabled={pending}
        />
        <ModernTextField
          label={t("admin.seats.reason")}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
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
