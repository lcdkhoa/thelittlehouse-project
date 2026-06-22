"use client";

import { Box, Button, Chip, CircularProgress, Paper, Stack, Typography } from "@mui/material";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import DevicesSection from "@/components/Auth/DevicesSection";
import { AUTH, DEFAULT_ROUTE } from "@/configs/constants";
import { useAuth } from "@/contexts/AuthContext";

const ROLE_LABEL: Record<string, string> = {
  admin: "Quản trị viên",
  teacher: "Giáo viên",
  student: "Học sinh",
};

export default function AccountPage() {
  const router = useRouter();
  const { user, isLoading, isAuthenticated, signOut } = useAuth();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace(AUTH.routes.signIn);
  }, [isLoading, isAuthenticated, router]);

  if (isLoading || !user) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 10 }}>
        <CircularProgress />
      </Box>
    );
  }

  const handleSignOut = async () => {
    await signOut();
    router.push(DEFAULT_ROUTE);
    router.refresh();
  };

  return (
    <Box sx={{ maxWidth: 560, mx: "auto", px: 2, py: 6 }}>
      <Typography variant="h3" sx={{ mb: 3 }}>
        Tài khoản
      </Typography>
      <Paper
        elevation={1}
        sx={{ p: 3, borderRadius: "16px", border: "1px solid", borderColor: "divider" }}
      >
        <Stack spacing={2.5}>
          <Field label="Họ tên" value={user.name || "—"} />
          <Field label="Email" value={user.email} />
          <Box>
            <Typography variant="caption" component="div" color="text.secondary" sx={{ mb: 0.5 }}>
              Vai trò
            </Typography>
            <Chip label={ROLE_LABEL[user.role] ?? user.role} color="primary" variant="outlined" />
          </Box>
          <Box>
            <Button variant="outlined" color="error" onClick={handleSignOut}>
              Đăng xuất
            </Button>
          </Box>
        </Stack>
      </Paper>

      <DevicesSection />
    </Box>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <Box>
      <Typography variant="caption" component="div" color="text.secondary" sx={{ mb: 0.5 }}>
        {label}
      </Typography>
      <Typography variant="body1">{value}</Typography>
    </Box>
  );
}
