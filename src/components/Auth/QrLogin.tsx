"use client";

import { Box, CircularProgress, Stack, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useState } from "react";
import { HOME } from "@/configs/constants";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import { useTranslation } from "@/contexts/LocaleContext";
import { serverErrorMessage } from "@/lib/resolve-field-error";

type Phase = "loading" | "waiting" | "approved" | "expired" | "error";

/**
 * QR scan-to-approve sign-in. Creates a device-link request, shows its QR, and
 * polls until an authenticated device approves — then claims a new session via
 * POST /api/auth/device-link/claim. See docs (Phase 6 / H1).
 */
export default function QrLogin() {
  const router = useRouter();
  const { t } = useTranslation();
  const [requestId, setRequestId] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [error, setError] = useState<string | null>(null);
  /* v8 ignore next -- defensive: this is a "use client" component, window is
   * always defined once it mounts (and in the jsdom test environment) */
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  const create = useCallback(async () => {
    setPhase("loading");
    setError(null);
    try {
      const res = await fetch("/api/device-link", { method: "POST" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("auth.qr.createFailed"));
      setRequestId(json.data.requestId);
      setPhase("waiting");
    } catch (e) {
      setError(serverErrorMessage(t, e, t("errors.generic")));
      setPhase("error");
    }
  }, [t]);

  useEffect(() => {
    create();
  }, [create]);

  useEffect(() => {
    if (phase !== "waiting" || !requestId) return;
    let active = true;
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/device-link/${requestId}`);
        const json = await res.json();
        if (!active || !json.success) return;
        const { status } = json.data as { status: string };
        if (status === "EXPIRED") {
          clearInterval(interval);
          setPhase("expired");
        } else if (status === "APPROVED") {
          clearInterval(interval);
          setPhase("approved");
          const claimRes = await fetch("/api/auth/device-link/claim", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ requestId }),
            credentials: "same-origin",
          });
          if (!claimRes.ok) throw new Error(t("auth.login.signInFailed"));
          router.push(HOME);
          router.refresh();
        }
      } catch (e) {
        if (active) {
          clearInterval(interval);
          setError(serverErrorMessage(t, e, t("errors.generic")));
          setPhase("error");
        }
      }
    }, 2000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [phase, requestId, router, t]);

  const linkUrl = requestId ? `${origin}/link-device?req=${requestId}` : "";

  return (
    <Stack spacing={2} sx={{ alignItems: "center" }}>
      {error ? (
        <ModernAlert severity="error" sx={{ width: "100%" }}>
          {error}
        </ModernAlert>
      ) : null}

      {phase === "loading" ? <CircularProgress /> : null}

      {phase === "waiting" && linkUrl ? (
        <>
          <Box
            sx={{
              p: 2,
              bgcolor: "#fff",
              borderRadius: 2,
              border: "1px solid",
              borderColor: "divider",
            }}
          >
            <QRCodeSVG value={linkUrl} size={200} />
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center" }}>
            {t("auth.qr.instruction")}
          </Typography>
        </>
      ) : null}

      {phase === "approved" ? (
        <Stack sx={{ alignItems: "center" }} spacing={1}>
          <CircularProgress />
          <Typography variant="body2">{t("auth.qr.approvedSigningIn")}</Typography>
        </Stack>
      ) : null}

      {phase === "expired" ? (
        <ModernButton buttonVariant="secondary" onClick={create}>
          {t("auth.qr.expiredRetry")}
        </ModernButton>
      ) : null}

      {phase === "error" ? (
        <ModernButton buttonVariant="secondary" onClick={create}>
          {t("auth.qr.retry")}
        </ModernButton>
      ) : null}
    </Stack>
  );
}
