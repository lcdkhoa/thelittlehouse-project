"use client";

import { Box, Button, CircularProgress, Stack, Typography } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import { AUTH } from "@/configs/constants";
import { useAuth } from "@/contexts/AuthContext";
import { authClient } from "@/lib/auth-client";

type Phase = "loading" | "ready" | "approving" | "done" | "error";

function LinkDeviceInner() {
  const req = useSearchParams().get("req");
  const { isAuthenticated, isLoading } = useAuth();
  const [userAgent, setUserAgent] = useState<string | null>(null);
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
        if (!res.ok || !json.success) throw new Error(json.error ?? "Không tìm thấy yêu cầu.");
        setUserAgent(json.data.userAgent ?? null);
        if (json.data.status === "PENDING") setPhase("ready");
        else {
          setError("Yêu cầu đã được xử lý hoặc đã hết hạn.");
          setPhase("error");
        }
      } catch (e) {
        if (active) {
          setError(e instanceof Error ? e.message : "Có lỗi xảy ra.");
          setPhase("error");
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [req, isLoading, isAuthenticated]);

  const approve = useCallback(async () => {
    if (!req) return;
    setPhase("approving");
    setError(null);
    try {
      const { data, error } = await authClient.oneTimeToken.generate();
      const token = (data as { token?: string } | null)?.token;
      if (error || !token) throw new Error(error?.message ?? "Không tạo được mã đăng nhập.");
      const res = await fetch(`/api/device-link/${req}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "Phê duyệt thất bại.");
      setPhase("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Có lỗi xảy ra.");
      setPhase("error");
    }
  }, [req]);

  if (!req) {
    return (
      <AuthShell title="Liên kết không hợp lệ">
        <ModernAlert severity="error">Thiếu mã yêu cầu.</ModernAlert>
      </AuthShell>
    );
  }

  if (isLoading) {
    return (
      <AuthShell title="Đang tải…">
        <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
          <CircularProgress />
        </Box>
      </AuthShell>
    );
  }

  if (!isAuthenticated) {
    return (
      <AuthShell
        title="Phê duyệt đăng nhập"
        subtitle="Đăng nhập trên thiết bị này trước, sau đó mở lại liên kết để phê duyệt."
      >
        <Button component={Link} href={AUTH.routes.signIn} variant="contained" fullWidth>
          Đăng nhập
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Phê duyệt đăng nhập"
      subtitle="Một thiết bị đang yêu cầu đăng nhập vào tài khoản của bạn."
    >
      <Stack spacing={2}>
        {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
        {userAgent ? (
          <Typography variant="body2" color="text.secondary">
            Thiết bị yêu cầu: {userAgent}
          </Typography>
        ) : null}
        {phase === "done" ? (
          <ModernAlert severity="success">
            Đã phê duyệt. Thiết bị kia sẽ được đăng nhập.
          </ModernAlert>
        ) : (
          <Stack direction="row" spacing={1.5}>
            <Button
              variant="contained"
              onClick={approve}
              disabled={phase === "approving" || phase === "error"}
            >
              {phase === "approving" ? "Đang phê duyệt…" : "Phê duyệt"}
            </Button>
            <Button component={Link} href={AUTH.routes.account} disabled={phase === "approving"}>
              Huỷ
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
