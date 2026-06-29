import type { Metadata } from "next";
import { Box } from "@mui/material";
import CourseCommunicationsSection from "@/components/Auth/CourseCommunicationsSection";
import NotificationPreferencesSection from "@/components/Auth/NotificationPreferencesSection";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("account.tabs.communication");
}

export default async function AccountCommunicationsPage() {
  const t = await getT();
  return (
    <PageContainer tier="wide">
      <PageHeader
        title={t("account.tabs.communication")}
        subtitle={t("account.communication.subtitle")}
      />
      <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
        <NotificationPreferencesSection />
        <CourseCommunicationsSection />
      </Box>
    </PageContainer>
  );
}
