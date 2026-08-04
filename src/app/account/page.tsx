import type { Metadata } from "next";
import { Box } from "@mui/material";
import { redirect } from "next/navigation";
import ChangePasswordSection from "@/components/Auth/ChangePasswordSection";
import DevicesSection from "@/components/Auth/DevicesSection";
import ProfileSection from "@/components/Auth/ProfileSection";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { getT } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";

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

  // Tài khoản Google thuần không có hàng `credential` nào, nên không có mật khẩu
  // để đổi (D-326). `getCurrentUser` được `cache()` bọc và AuthGuard ở layout đã
  // gọi nó, nên đây không phải thêm một vòng session; `?? true` giữ nguyên hành
  // vi cũ trong trường hợp không có user (không thể xảy ra dưới AuthGuard).
  const user = await getCurrentUser();
  const hasPassword = user
    ? (await prisma.account.count({ where: { userId: user.id, providerId: "credential" } })) > 0
    : true;

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("account.profile.title")} subtitle={t("account.profile.subtitle")} />
      <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
        <ProfileSection />
        <ChangePasswordSection hasPassword={hasPassword} />
        <DevicesSection />
      </Box>
    </PageContainer>
  );
}
