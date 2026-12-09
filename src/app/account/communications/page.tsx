import type { Metadata } from "next";
import { Box } from "@mui/material";
import NotificationPreferencesSection from "@/components/Auth/NotificationPreferencesSection";
import ModernPageContainer from "@/components/ModernPageContainer";
import ModernPageHeader from "@/components/ModernPageHeader";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("account.tabs.communication");
}

export default async function AccountCommunicationsPage() {
  const t = await getT();
  return (
    <ModernPageContainer tier="wide">
      <ModernPageHeader
        title={t("account.tabs.communication")}
        subtitle={t("account.communication.subtitle")}
      />
      <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
        <NotificationPreferencesSection />
      </Box>
    </ModernPageContainer>
  );
}
