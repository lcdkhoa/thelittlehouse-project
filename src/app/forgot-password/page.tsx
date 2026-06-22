"use client";

import { Box, Button, Link as MuiLink, Stack } from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import ModernAlert from "@/components/ModernAlert";
import Link from "next/link";
import { useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import { AUTH } from "@/configs/constants";
import { authClient } from "@/lib/auth-client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const { error } = await authClient.requestPasswordReset({
        email,
        redirectTo: "/reset-password",
      });
      if (error) throw new Error(error.message ?? "Không gửi được email đặt lại mật khẩu.");
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Có lỗi xảy ra.");
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthShell
      title="Quên mật khẩu"
      subtitle="Nhập email của bạn, chúng tôi sẽ gửi liên kết đặt lại mật khẩu."
      footer={
        <MuiLink component={Link} href={AUTH.routes.signIn}>
          Quay lại đăng nhập
        </MuiLink>
      }
    >
      {sent ? (
        <ModernAlert severity="success">
          Nếu email tồn tại, một liên kết đặt lại mật khẩu đã được gửi tới <b>{email}</b>.
        </ModernAlert>
      ) : (
        <Box component="form" onSubmit={submit}>
          <Stack spacing={2}>
            {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
            <ModernTextField
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              fullWidth
            />
            <Button type="submit" variant="contained" size="large" disabled={pending} fullWidth>
              {pending ? "Đang gửi…" : "Gửi liên kết đặt lại"}
            </Button>
          </Stack>
        </Box>
      )}
    </AuthShell>
  );
}
