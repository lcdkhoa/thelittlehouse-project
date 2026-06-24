"use client";

import { Box, Button, CircularProgress, Tab, Tabs, Typography } from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useEffect, useState } from "react";
import AppearanceSection from "@/components/Auth/AppearanceSection";
import ChangePasswordSection from "@/components/Auth/ChangePasswordSection";
import CourseCommunicationsSection from "@/components/Auth/CourseCommunicationsSection";
import DevicesSection from "@/components/Auth/DevicesSection";
import NotificationPreferencesSection from "@/components/Auth/NotificationPreferencesSection";
import NotesSection from "@/components/Auth/NotesSection";
import PaymentSection from "@/components/Auth/PaymentSection";
import ProfileSection from "@/components/Auth/ProfileSection";
import { AUTH, HOME } from "@/configs/constants";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";

interface TabPanelProps {
  children?: React.ReactNode;
  index: number;
  value: number;
}

function CustomTabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props;

  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`account-tabpanel-${index}`}
      aria-labelledby={`account-tab-${index}`}
      {...other}
    >
      {value === index && <Box sx={{ py: 3 }}>{children}</Box>}
    </div>
  );
}

export default function AccountPage() {
  const router = useRouter();
  const { t } = useTranslation();
  const { isLoading, isAuthenticated } = useAuth();
  const [activeTab, setActiveTab] = useState(0);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace(AUTH.routes.signIn);
  }, [isLoading, isAuthenticated, router]);

  const handleTabChange = (event: React.SyntheticEvent, newValue: number) => {
    setActiveTab(newValue);
  };

  if (isLoading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 10 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ maxWidth: 720, mx: "auto", px: 2, py: 6 }}>
      {/* Back button */}
      <Box sx={{ mb: 2 }}>
        <Button
          component={Link}
          href={HOME}
          startIcon={<ArrowBackIcon />}
          sx={{ color: "text.secondary", ml: -1, textTransform: "none" }}
        >
          {t("common.backToHome")}
        </Button>
      </Box>

      {/* Page Title */}
      <Typography variant="h3" sx={{ mb: 4, fontWeight: 800 }}>
        {t("account.title")}
      </Typography>

      {/* Tabs */}
      <Box sx={{ borderBottom: 1, borderColor: "divider", mb: 2 }}>
        <Tabs
          value={activeTab}
          onChange={handleTabChange}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          aria-label="account settings tabs"
          sx={{
            "& .MuiTabs-indicator": {
              height: 3,
              borderRadius: "3px 3px 0 0",
              backgroundColor: "primary.main",
            },
            "& .MuiTab-root": {
              textTransform: "none",
              fontWeight: 500,
              fontSize: "1rem",
              minWidth: "auto",
              px: { xs: 1.5, sm: 2.5 },
              color: "text.secondary",
              "&.Mui-selected": {
                color: "text.primary",
                fontWeight: 700,
              },
            },
          }}
        >
          <Tab label={t("account.tabs.account")} id="account-tab-0" aria-controls="account-tabpanel-0" />
          <Tab label={t("account.tabs.payment")} id="account-tab-1" aria-controls="account-tabpanel-1" />
          <Tab label={t("account.tabs.communication")} id="account-tab-2" aria-controls="account-tabpanel-2" />
          <Tab label={t("account.tabs.notes")} id="account-tab-3" aria-controls="account-tabpanel-3" />
        </Tabs>
      </Box>

      {/* Tab Panels */}
      {/* 1. Account Settings */}
      <CustomTabPanel value={activeTab} index={0}>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <ProfileSection />
          <AppearanceSection />
          <ChangePasswordSection />
          <DevicesSection />
        </Box>
      </CustomTabPanel>

      {/* 2. Payment */}
      <CustomTabPanel value={activeTab} index={1}>
        <PaymentSection />
      </CustomTabPanel>

      {/* 3. Communication Preferences */}
      <CustomTabPanel value={activeTab} index={2}>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <NotificationPreferencesSection />
          <CourseCommunicationsSection />
        </Box>
      </CustomTabPanel>

      {/* 4. Notes & Highlights */}
      <CustomTabPanel value={activeTab} index={3}>
        <NotesSection />
      </CustomTabPanel>
    </Box>
  );
}
