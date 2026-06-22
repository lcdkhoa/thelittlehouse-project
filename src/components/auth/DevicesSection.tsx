"use client";

import { DevicesOutlined, LogoutOutlined } from "@mui/icons-material";
import { Box, Button, Chip, CircularProgress, Paper, Stack, Typography } from "@mui/material";
import { format } from "date-fns";
import { useCallback, useEffect, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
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
  const snackbar = useSnackbar();
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { data, error } = await authClient.listSessions();
      if (error) throw new Error(error.message ?? "Không tải được danh sách thiết bị.");
      setSessions((data ?? []) as SessionRow[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Có lỗi xảy ra.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const revoke = async (token: string) => {
    setBusy(token);
    setError(null);
    try {
      await authClient.revokeSession({ token });
      await load();
      snackbar.success("Đã đăng xuất thiết bị.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thu hồi được.");
    } finally {
      setBusy(null);
    }
  };

  const currentToken = current?.session?.token;

  return (
    <Box sx={{ mt: 4 }}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1.5 }}>
        <DevicesOutlined />
        <Typography variant="h5">Thiết bị đang đăng nhập</Typography>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Khi vượt quá số thiết bị cho phép theo gói, thiết bị cũ nhất sẽ tự đăng xuất.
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
                        {shortUa(s.userAgent)}
                      </Typography>
                      {isCurrent ? (
                        <Chip size="small" color="success" label="Thiết bị này" />
                      ) : null}
                    </Stack>
                    <Typography variant="caption" color="text.secondary">
                      {s.ipAddress ? `${s.ipAddress} · ` : ""}
                      {s.updatedAt
                        ? `hoạt động ${format(new Date(s.updatedAt), "HH:mm dd/MM/yyyy")}`
                        : ""}
                    </Typography>
                  </Box>
                  {!isCurrent ? (
                    <Button
                      size="small"
                      color="error"
                      startIcon={<LogoutOutlined />}
                      disabled={busy === s.token}
                      onClick={() => revoke(s.token)}
                    >
                      Đăng xuất
                    </Button>
                  ) : null}
                </Stack>
              </Paper>
            );
          })}
          {sessions.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              Không có phiên nào.
            </Typography>
          ) : null}
        </Stack>
      )}

      {error ? (
        <ModernAlert severity="error" sx={{ mt: 1 }}>
          {error}
        </ModernAlert>
      ) : null}
    </Box>
  );
}

function shortUa(ua?: string | null): string {
  if (!ua) return "Thiết bị không xác định";
  const browser = /Edg/.test(ua)
    ? "Edge"
    : /Chrome/.test(ua)
      ? "Chrome"
      : /Firefox/.test(ua)
        ? "Firefox"
        : /Safari/.test(ua)
          ? "Safari"
          : "Trình duyệt";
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
