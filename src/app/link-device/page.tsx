"use client";

import { Box, Button, CircularProgress, Stack, Typography } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import { AUTH } from "@/configs/constants";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { serverErrorMessage } from "@/lib/resolve-field-error";

type Phase = "loading" | "ready" | "approving" | "done" | "error";

function LinkDeviceInner() {
  const req = useSearchParams().get("req");
  const { isAuthenticated, isLoading } = useAuth();
  const { t } = useTranslation();
  const [userAgent, setUserAgent] = useState<string | null>(null);
  const [ipAddress, setIpAddress] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!req || isLoading || !isAuthenticated) return;
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/device-link/${req}`);
        const json = await res.json();
        if (!active) return;
        if (!res.ok || !json.success) {
          setError(json.error ?? t("auth.link.requestNotFound"));
          setPhase("error");
          return;
        }
        const data = json.data as {
          status: string;
          userAgent: string | null;
          ipAddress: string | null;
        };
        if (data.status === "PENDING") {
          setUserAgent(data.userAgent);
          setIpAddress(data.ipAddress);
          setPhase("ready");
        } else {
          setError(t("auth.link.alreadyHandled"));
          setPhase("error");
        }
      } catch (e) {
        if (active) {
          setError(serverErrorMessage(t, e, t("errors.generic")));
          setPhase("error");
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [req, isLoading, isAuthenticated, t]);

  const approve = useCallback(async () => {
    if (!req) return;
    setPhase("approving");
    setError(null);
    try {
      const res = await fetch(`/api/device-link/${req}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("auth.link.approveFailed"));
      setPhase("done");
    } catch (e) {
      setError(serverErrorMessage(t, e, t("errors.generic")));
      setPhase("error");
    }
  }, [req, t]);

  if (!req) {
    return (
      <AuthShell panel="link" title={t("auth.link.invalidTitle")}>
        <ModernAlert severity="error">{t("auth.link.missingReq")}</ModernAlert>
      </AuthShell>
    );
  }

  if (isLoading) {
    return (
      <AuthShell panel="link" title={t("common.loading")}>
        <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
          <CircularProgress />
        </Box>
      </AuthShell>
    );
  }

  if (!isAuthenticated) {
    return (
      <AuthShell
        panel="link"
        title={t("auth.link.approveTitle")}
        subtitle={t("auth.link.signInFirst")}
      >
        <Button component={Link} href={AUTH.routes.signIn} variant="contained" fullWidth>
          {t("common.signIn")}
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      panel="link"
      title={t("auth.link.approveTitle")}
      subtitle={t("auth.link.approveSubtitle")}
    >
      <Stack spacing={2}>
        {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
        {userAgent ? (
          <Typography variant="body2" color="text.secondary">
            {t("auth.link.requestingDevice")}: {userAgent}
          </Typography>
        ) : null}
        {ipAddress ? (
          <Typography variant="body2" color="text.secondary">
            {t("auth.link.requestingIp")}: {ipAddress}
          </Typography>
        ) : null}
        <ModernAlert severity="warning">{t("auth.link.approveWarning")}</ModernAlert>
        {phase === "done" ? (
          <Stack spacing={1}>
            <ModernAlert severity="success">{t("auth.link.approved")}</ModernAlert>
            <Typography variant="body2" color="text.secondary">
              {t("auth.link.approvedMaySignOut")}
            </Typography>
          </Stack>
        ) : (
          <Stack direction="row" spacing={1.5}>
            <Button
              variant="contained"
              onClick={approve}
              disabled={phase === "approving" || phase === "error"}
            >
              {phase === "approving" ? t("auth.link.approving") : t("auth.link.approve")}
            </Button>
            <Button component={Link} href={AUTH.routes.account} disabled={phase === "approving"}>
              {t("common.cancel")}
            </Button>
          </Stack>
        )}
      </Stack>
    </AuthShell>
  );
}

export default function LinkDevicePage() {
  return (
    <Suspense fallback={null}>
      <LinkDeviceInner />
    </Suspense>
  );
}
