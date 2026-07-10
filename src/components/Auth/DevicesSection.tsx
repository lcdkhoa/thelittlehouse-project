"use client";

import { Box, Button, CircularProgress, Paper, Stack, Typography } from "@mui/material";
import { format } from "date-fns";
import { useCallback, useEffect, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernChip from "@/components/ModernChip";
import { MonitorIcon, LogOutIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { authClient } from "@/lib/auth-client";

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
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    <Paper
      elevation={1}
      sx={{ p: 3, borderRadius: "16px", border: "1px solid", borderColor: "divider" }}
    >
      <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1.5 }}>
        <MonitorIcon size={22} sx={{ color: "text.primary" }} />
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          {t("auth.devices.title")}
        </Typography>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t("auth.devices.description")}
      </Typography>

      {loading ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
          <CircularProgress />
        </Box>
      ) : (
        <Stack spacing={1.5}>
          {sessions.map((s) => {
            const isCurrent = s.token === currentToken;
            return (
              <Paper key={s.id} variant="outlined" sx={{ p: 2, borderRadius: "12px" }}>
                <Stack direction="row" sx={{ alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {shortUa(s.userAgent, t)}
                      </Typography>
                      {isCurrent ? (
                        <ModernChip tone="brand" label={t("auth.devices.thisDevice")} />
                      ) : null}
                    </Stack>
                    <Typography variant="caption" color="text.secondary">
                      {s.ipAddress ? `${s.ipAddress} · ` : ""}
                      {s.updatedAt
                        ? `${t("auth.devices.activePrefix")} ${format(new Date(s.updatedAt), "HH:mm dd/MM/yyyy")}`
                        : ""}
                    </Typography>
                  </Box>
                  {!isCurrent ? (
                    <Button
                      size="small"
                      color="error"
                      startIcon={<LogOutIcon size={18} />}
                      disabled={busy === s.token}
                      onClick={() => revoke(s.token)}
                    >
                      {t("common.signOut")}
                    </Button>
                  ) : null}
                </Stack>
              </Paper>
            );
          })}
          {sessions.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              {t("auth.devices.empty")}
            </Typography>
          ) : null}
        </Stack>
      )}

      {error ? (
        <ModernAlert severity="error" sx={{ mt: 2 }}>
          {error}
        </ModernAlert>
      ) : null}
    </Paper>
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
