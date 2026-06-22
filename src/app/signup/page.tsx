"use client";

import {
  Box,
  Button,
  FormControlLabel,
  Link as MuiLink,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import ModernAlert from "@/components/ModernAlert";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import SocialButtons from "@/components/Auth/SocialButtons";
import { AUTH, DEFAULT_ROUTE } from "@/configs/constants";
import { authClient } from "@/lib/auth-client";

type SignupRole = "student" | "teacher";

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<SignupRole>("student");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const { error } = await authClient.signUp.email({
        name,
        email,
        password,
        // Mapped to `role` server-side in a create hook and clamped (admin not
        // allowed). Sent as `intendedRole` because the admin plugin rejects a
        // literal `role` signup input.
        intendedRole: role,
        callbackURL: DEFAULT_ROUTE,
      } as Parameters<typeof authClient.signUp.email>[0]);
      if (error) throw new Error(error.message ?? "Đăng ký thất bại.");
      // Email verification is required → no session yet. Guide the user to verify.
      router.push(`${AUTH.routes.verify}?email=${encodeURIComponent(email)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Có lỗi xảy ra.");
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthShell
      title="Tạo tài khoản"
      subtitle="Tham gia nền tảng học tập. Chọn vai trò để bắt đầu."
      footer={
        <>
          Đã có tài khoản?{" "}
          <MuiLink component={Link} href={AUTH.routes.signIn}>
            Đăng nhập
          </MuiLink>
        </>
      }
    >
      <SocialButtons disabled={pending} />
      {error ? (
        <ModernAlert severity="error" sx={{ mb: 2 }}>
          {error}
        </ModernAlert>
      ) : null}
      <Box component="form" onSubmit={submit}>
        <Stack spacing={2}>
          <ModernTextField
            label="Họ tên"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoComplete="name"
            fullWidth
          />
          <ModernTextField
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            fullWidth
          />
          <ModernTextField
            label="Mật khẩu"
            kind="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="new-password"
            helperText="Tối thiểu 8 ký tự."
            fullWidth
          />

          <Box>
            <Typography variant="caption" component="div" sx={{ mb: 1 }}>
              Bạn là
            </Typography>
            <RadioGroup
              row
              value={role}
              onChange={(e) => setRole(e.target.value as SignupRole)}
              sx={{ gap: 1 }}
            >
              <FormControlLabel value="student" control={<Radio />} label="Học sinh" />
              <FormControlLabel value="teacher" control={<Radio />} label="Giáo viên" />
            </RadioGroup>
          </Box>

          <Button type="submit" variant="contained" size="large" disabled={pending} fullWidth>
            {pending ? "Đang tạo tài khoản…" : "Đăng ký"}
          </Button>
        </Stack>
      </Box>
    </AuthShell>
  );
}
