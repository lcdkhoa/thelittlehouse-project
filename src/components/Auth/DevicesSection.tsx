"use client";

import { Box, Button, CircularProgress, Typography } from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import ModernMarginRow from "@/components/ModernMarginRow";
import ModernAlert from "@/components/ModernAlert";
import ModernChip from "@/components/ModernChip";
import ModernPanel from "@/components/ModernPanel";
import { LogOutIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { authClient } from "@/lib/auth-client";
import { formatLastActive, maskIp } from "@/lib/device-display";

interface SessionRow {
  id: string;
  token: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  updatedAt?: string | Date;
  createdAt?: string | Date;
}

/** Active devices (sessions) for the current user, with revoke. (Phase 6) */
export default function DevicesSection() {
  const { data: current } = authClient.useSession();
  const { t, locale } = useTranslation();
  const snackbar = useSnackbar();
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
  }, []);

  const load = useCallback(async () => {
    try {
      const { data, error } = await authClient.listSessions();
      if (error) throw new Error(error.message ?? t("auth.devices.loadFailed"));
      setSessions((data ?? []) as SessionRow[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("errors.generic"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const revoke = async (token: string) => {
    setBusy(token);
    setError(null);
    try {
      await authClient.revokeSession({ token });
      await load();
      snackbar.success(t("auth.devices.revoked"));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("auth.devices.revokeFailed"));
    } finally {
      setBusy(null);
    }
  };

  const currentToken = current?.session?.token;

  return (
    <ModernPanel title={t("auth.devices.title")} description={t("auth.devices.description")}>
      {loading ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
          <CircularProgress />
        </Box>
      ) : sessions.length === 0 ? (
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {t("auth.devices.empty")}
        </Typography>
      ) : (
        <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
          {sessions.map((s) => {
            const isCurrent = s.token === currentToken;
            const ip = maskIp(s.ipAddress);
            return (
              <ModernMarginRow
                key={s.id}
                component="li"
                margin={
                  s.updatedAt && now
                    ? formatLastActive(new Date(s.updatedAt), now, locale === "vi" ? "vi" : "en")
                    : "—"
                }
                action={
                  isCurrent ? undefined : (
                    <Button
                      size="small"
                      color="error"
                      startIcon={
                        busy === s.token ? (
                          <CircularProgress size={16} color="inherit" />
                        ) : (
                          <LogOutIcon size={18} />
                        )
                      }
                      disabled={busy === s.token}
                      onClick={() => revoke(s.token)}
                    >
                      {t("common.signOut")}
                    </Button>
                  )
                }
              >
                <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {shortUa(s.userAgent, t)}
                  </Typography>
                  {isCurrent ? (
                    <ModernChip tone="brand" label={t("auth.devices.thisDevice")} />
                  ) : null}
                </Box>
                {ip ? (
                  <Typography variant="caption" sx={{ display: "block", color: "text.secondary" }}>
                    {ip}
                  </Typography>
                ) : null}
              </ModernMarginRow>
            );
          })}
        </Box>
      )}

      {error ? (
        <ModernAlert severity="error" sx={{ mt: 2 }}>
          {error}
        </ModernAlert>
      ) : null}
    </ModernPanel>
  );
}

function shortUa(ua: string | null | undefined, t: (key: string) => string): string {
  if (!ua) return t("auth.devices.unknownDevice");
  const browser = /Edg/.test(ua)
    ? "Edge"
    : /Chrome/.test(ua)
      ? "Chrome"
      : /Firefox/.test(ua)
        ? "Firefox"
        : /Safari/.test(ua)
          ? "Safari"
          : t("auth.devices.browser");
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad|iOS/.test(ua)
        ? "iOS"
        : /Mac/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return os ? `${browser} · ${os}` : browser;
}
