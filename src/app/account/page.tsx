"use client";

import { Box, Button, CircularProgress } from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useEffect } from "react";
import ChangePasswordSection from "@/components/Auth/ChangePasswordSection";
import DevicesSection from "@/components/Auth/DevicesSection";
import NotificationPreferencesSection from "@/components/Auth/NotificationPreferencesSection";
import ProfileSection from "@/components/Auth/ProfileSection";
import { AUTH, HOME } from "@/configs/constants";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";

export default function AccountPage() {
  const router = useRouter();
  const { t } = useTranslation();
  const { isLoading, isAuthenticated } = useAuth();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace(AUTH.routes.signIn);
  }, [isLoading, isAuthenticated, router]);

  if (isLoading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 10 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ maxWidth: 720, mx: "auto", px: 2, py: 6 }}>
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

      {/* Editable profile: avatar, name, username, DOB, phone, gender */}
      <ProfileSection />

      {/* Change password */}
      <ChangePasswordSection />

      {/* Notification preferences */}
      <NotificationPreferencesSection />

      {/* Signed-in devices */}
      <DevicesSection />
    </Box>
  );
}
