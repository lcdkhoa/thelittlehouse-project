import type { Metadata } from "next";
import { Box } from "@mui/material";
import { redirect } from "next/navigation";
import ModernPageContainer from "@/components/ModernPageContainer";
import ModernPageHeader from "@/components/ModernPageHeader";
import { getRequestBrand } from "@/brands/server";
import { getT } from "@/i18n/server";
import { getAccountTicketData } from "@/lib/account-ticket";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromKey } from "@/lib/page-metadata";
import ProfileTicket from "./components/ProfileTicket";
import ProfileDetails from "./components/ProfileDetails";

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
  security: "/account/security",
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

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const brand = await getRequestBrand();
  const data = await getAccountTicketData(user.id, brand.flags.billing);
  const t = await getT();

  return (
    <ModernPageContainer tier="wide">
      <ModernPageHeader
        title={t("account.profile.title")}
        subtitle={t("account.profile.subtitle")}
      />
      <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
        <ProfileTicket data={data} />
        <ProfileDetails data={data} />
      </Box>
    </ModernPageContainer>
  );
}
