"use client";

import { Box, Button, Chip, CircularProgress, Paper, Stack, Typography } from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useEffect } from "react";
import DevicesSection from "@/components/Auth/DevicesSection";
import NotificationPreferencesSection from "@/components/Auth/NotificationPreferencesSection";
import { AUTH, HOME } from "@/configs/constants";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";

export default function AccountPage() {
  const router = useRouter();
  const { t } = useTranslation();
  const { user, isLoading, isAuthenticated, signOut } = useAuth();

  const ROLE_LABEL: Record<string, string> = {
    admin: t("account.role.admin"),
    teacher: t("account.role.teacher"),
    student: t("account.role.student"),
  };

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
    router.push(HOME);
    router.refresh();
  };

  return (
    <Box sx={{ maxWidth: 560, mx: "auto", px: 2, py: 6 }}>
      <Box sx={{ mb: 2 }}>
        <Button
          component={Link}
          href={HOME}
          startIcon={<ArrowBackIcon />}
          sx={{ color: "text.secondary", ml: -1 }}
        >
          {t("common.backToHome")}
        </Button>
      </Box>
      <Typography variant="h3" sx={{ mb: 3 }}>
        {t("account.title")}
      </Typography>
      <Paper
        elevation={1}
        sx={{ p: 3, borderRadius: "16px", border: "1px solid", borderColor: "divider" }}
      >
        <Stack spacing={2.5}>
          <Field label={t("common.name")} value={user.name || "—"} />
          <Field label={t("common.email")} value={user.email} />
          <Box>
            <Typography variant="caption" component="div" color="text.secondary" sx={{ mb: 0.5 }}>
              {t("account.role.label")}
            </Typography>
            <Chip label={ROLE_LABEL[user.role] ?? user.role} color="primary" variant="outlined" />
          </Box>
          <Box>
            <Button variant="outlined" color="error" onClick={handleSignOut}>
              {t("common.signOut")}
            </Button>
          </Box>
        </Stack>
      </Paper>

      <NotificationPreferencesSection />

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
