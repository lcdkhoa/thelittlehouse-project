"use client";

import { LockOutlined } from "@mui/icons-material";
import { Box, Button, Stack, Typography } from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import { useRouter } from "next/navigation";
import { useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import { useSnackbar } from "@/contexts/SnackbarContext";

/**
 * Password unlock for a gated module. On success records the unlock server-side
 * and refreshes so the now-accessible content renders.
 */
export default function UnlockForm({ moduleId }: { moduleId: string }) {
  const router = useRouter();
  const snackbar = useSnackbar();
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const res = await fetch(`/api/modules/${moduleId}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "Mở khoá thất bại.");
      snackbar.success("Đã mở khoá mô-đun.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Có lỗi xảy ra.");
    } finally {
      setPending(false);
    }
  };

  return (
    <Box component="form" onSubmit={submit} sx={{ maxWidth: 360 }}>
      <Stack spacing={2} sx={{ alignItems: "flex-start" }}>
        <LockOutlined sx={{ fontSize: 40, color: "text.secondary" }} />
        <Typography variant="h5">Mô-đun được bảo vệ</Typography>
        <Typography variant="body2" color="text.secondary">
          Nhập mật khẩu để mở khoá nội dung của mô-đun này.
        </Typography>
        {error ? (
          <ModernAlert severity="error" sx={{ width: "100%" }}>
            {error}
          </ModernAlert>
        ) : null}
        <ModernTextField
          label="Mật khẩu"
          kind="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          fullWidth
          autoComplete="off"
        />
        <Button type="submit" variant="contained" disabled={pending}>
          {pending ? "Đang mở khoá…" : "Mở khoá"}
        </Button>
      </Stack>
    </Box>
  );
}
