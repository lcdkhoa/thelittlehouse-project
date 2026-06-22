"use client";

import { Box, Button, Link as MuiLink, Stack } from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import ModernAlert from "@/components/ModernAlert";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import { AUTH } from "@/configs/constants";
import { authClient } from "@/lib/auth-client";

function ResetPasswordInner() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token");
  const tokenError = params.get("error");

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError("Mật khẩu nhập lại không khớp.");
      return;
    }
    if (!token) {
      setError("Liên kết không hợp lệ hoặc đã hết hạn.");
      return;
    }
    setPending(true);
    try {
      const { error } = await authClient.resetPassword({ newPassword: password, token });
      if (error) throw new Error(error.message ?? "Đặt lại mật khẩu thất bại.");
      router.push(`${AUTH.routes.signIn}?reset=1`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Có lỗi xảy ra.");
    } finally {
      setPending(false);
    }
  };

  if (tokenError || !token) {
    return (
      <AuthShell
        title="Liên kết không hợp lệ"
        footer={
          <MuiLink component={Link} href="/forgot-password">
            Yêu cầu liên kết mới
          </MuiLink>
        }
      >
        <ModernAlert severity="error">
          Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.
        </ModernAlert>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Đặt lại mật khẩu" subtitle="Chọn mật khẩu mới cho tài khoản của bạn.">
      <Box component="form" onSubmit={submit}>
        <Stack spacing={2}>
          {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
          <ModernTextField
            label="Mật khẩu mới"
            kind="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="new-password"
            helperText="Tối thiểu 8 ký tự."
            fullWidth
          />
          <ModernTextField
            label="Nhập lại mật khẩu"
            kind="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
            autoComplete="new-password"
            fullWidth
          />
          <Button type="submit" variant="contained" size="large" disabled={pending} fullWidth>
            {pending ? "Đang lưu…" : "Đặt lại mật khẩu"}
          </Button>
        </Stack>
      </Box>
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordInner />
    </Suspense>
  );
}
