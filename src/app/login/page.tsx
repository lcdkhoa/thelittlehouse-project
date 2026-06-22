"use client";

import { Box, Button, Link as MuiLink, Stack } from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import QrLogin from "@/components/Auth/QrLogin";
import SocialButtons from "@/components/Auth/SocialButtons";
import ModernAlert from "@/components/ModernAlert";
import { AUTH, DEFAULT_ROUTE } from "@/configs/constants";
import { authClient } from "@/lib/auth-client";

/**
 * Post-login destination: honor a `?next=` set by the auth gate, but only for
 * safe in-app paths (avoid open redirects). Falls back to the course list.
 */
function nextTarget(): string {
  if (typeof window === "undefined") return DEFAULT_ROUTE;
  const next = new URLSearchParams(window.location.search).get("next");
  if (next && next.startsWith("/") && !next.startsWith("//")) return next;
  return DEFAULT_ROUTE;
}

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"password" | "magic" | "qr">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [magicSent, setMagicSent] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    const next = nextTarget();
    try {
      if (mode === "magic") {
        const { error } = await authClient.signIn.magicLink({ email, callbackURL: next });
        if (error) throw new Error(error.message ?? "Không gửi được liên kết đăng nhập.");
        setMagicSent(true);
        return;
      }
      const { error } = await authClient.signIn.email({
        email,
        password,
        callbackURL: next,
      });
      if (error) {
        if (error.code === "EMAIL_NOT_VERIFIED") {
          router.push(`${AUTH.routes.verify}?email=${encodeURIComponent(email)}`);
          return;
        }
        throw new Error(error.message ?? "Đăng nhập thất bại.");
      }
      router.push(next);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Có lỗi xảy ra.");
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthShell
      title="Đăng nhập"
      subtitle="Chào mừng trở lại. Tiếp tục hành trình học của bạn."
      footer={
        <>
          Chưa có tài khoản?{" "}
          <MuiLink component={Link} href={AUTH.routes.signUp}>
            Đăng ký
          </MuiLink>
        </>
      }
    >
      {mode === "qr" ? (
        <Stack spacing={2}>
          <QrLogin />
          <MuiLink
            component="button"
            type="button"
            variant="body2"
            onClick={() => setMode("password")}
            sx={{ alignSelf: "center" }}
          >
            Quay lại đăng nhập
          </MuiLink>
        </Stack>
      ) : magicSent ? (
        <ModernAlert severity="success">
          Đã gửi liên kết đăng nhập tới <b>{email}</b>. Kiểm tra hộp thư và nhấn vào liên kết để
          vào.
        </ModernAlert>
      ) : (
        <>
          <SocialButtons disabled={pending} />
          {error ? (
            <ModernAlert severity="error" sx={{ mb: 2 }}>
              {error}
            </ModernAlert>
          ) : null}
          <Box component="form" onSubmit={submit}>
            <Stack spacing={2}>
              <ModernTextField
                label="Email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                fullWidth
              />
              {mode === "password" ? (
                <ModernTextField
                  label="Mật khẩu"
                  kind="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  fullWidth
                />
              ) : null}
              <Button type="submit" variant="contained" size="large" disabled={pending} fullWidth>
                {pending
                  ? "Đang xử lý…"
                  : mode === "password"
                    ? "Đăng nhập"
                    : "Gửi liên kết đăng nhập"}
              </Button>
            </Stack>
          </Box>

          <Stack
            direction="row"
            sx={{ mt: 2, justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}
          >
            <MuiLink
              component="button"
              type="button"
              variant="body2"
              onClick={() => {
                setMode(mode === "password" ? "magic" : "password");
                setError(null);
              }}
            >
              {mode === "password" ? "Đăng nhập bằng liên kết email" : "Đăng nhập bằng mật khẩu"}
            </MuiLink>
            <MuiLink component={Link} href="/forgot-password" variant="body2">
              Quên mật khẩu?
            </MuiLink>
          </Stack>

          <Box sx={{ mt: 1.5, textAlign: "center" }}>
            <MuiLink
              component="button"
              type="button"
              variant="body2"
              onClick={() => {
                setMode("qr");
                setError(null);
              }}
            >
              Đăng nhập bằng mã QR
            </MuiLink>
          </Box>
        </>
      )}
    </AuthShell>
  );
}
