import type { Metadata } from "next";
import { Box } from "@mui/material";
import { redirect } from "next/navigation";
// TEMP (remove later): AppearanceSection hidden while dark mode is disabled site-wide.
// import AppearanceSection from "@/components/Auth/AppearanceSection";
import ChangePasswordSection from "@/components/Auth/ChangePasswordSection";
import DevicesSection from "@/components/Auth/DevicesSection";
import ProfileSection from "@/components/Auth/ProfileSection";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("account.profile.title");
}

// Legacy ?tab= deep-links (cert notifications, old bookmarks) now map to the
// dedicated sub-routes; `account` / absent stays on this profile page.
const TAB_REDIRECT: Record<string, string> = {
  payment: "/account/subscription",
  subscription: "/account/subscription",
  communication: "/account/communications",
  communications: "/account/communications",
  notes: "/account/notes",
  // Certificates & notifications were consolidated into /my-learning and the
  // top-level /notification inbox; keep old deep-links working.
  certificates: "/my-learning/certificates",
  notifications: "/notification",
};

export default async function AccountProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  if (tab && TAB_REDIRECT[tab]) redirect(TAB_REDIRECT[tab]);

  const t = await getT();
  return (
    <PageContainer tier="wide">
      <PageHeader title={t("account.profile.title")} subtitle={t("account.profile.subtitle")} />
      <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
        <ProfileSection />
        {/* TEMP (remove later): dark mode disabled site-wide (owner decision,
            2026-07-06) — hide the light/dark appearance control. Restore
            <AppearanceSection /> to re-enable. */}
        {/* <AppearanceSection /> */}
        <ChangePasswordSection />
        <DevicesSection />
      </Box>
    </PageContainer>
  );
}
