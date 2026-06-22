"use client";

import { Button, Link as MuiLink, Stack, Typography } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import { AUTH, DEFAULT_ROUTE } from "@/configs/constants";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { authClient } from "@/lib/auth-client";

function VerifyEmailInner() {
  const email = useSearchParams().get("email") ?? "";
  const snackbar = useSnackbar();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resend = async () => {
    if (!email) return;
    setError(null);
    setPending(true);
    try {
      const { error } = await authClient.sendVerificationEmail({
        email,
        callbackURL: DEFAULT_ROUTE,
      });
      if (error) throw new Error(error.message ?? "Không gửi lại được email.");
      snackbar.success("Đã gửi lại email xác minh.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Có lỗi xảy ra.");
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthShell
      title="Xác minh email"
      subtitle={
        email
          ? undefined
          : "Chúng tôi đã gửi một liên kết xác minh. Mở email và nhấn vào liên kết để kích hoạt tài khoản."
      }
      footer={
        <MuiLink component={Link} href={AUTH.routes.signIn}>
          Quay lại đăng nhập
        </MuiLink>
      }
    >
      <Stack spacing={2}>
        {email ? (
          <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center" }}>
            Đã gửi liên kết xác minh tới <b>{email}</b>. Mở email và nhấn vào liên kết để kích hoạt
            tài khoản. (Ở môi trường dev, liên kết được in ra terminal.)
          </Typography>
        ) : null}
        {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
        {email ? (
          <Button variant="outlined" onClick={resend} disabled={pending} fullWidth>
            {pending ? "Đang gửi…" : "Gửi lại email xác minh"}
          </Button>
        ) : null}
      </Stack>
    </AuthShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <VerifyEmailInner />
    </Suspense>
  );
}
