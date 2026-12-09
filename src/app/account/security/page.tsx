import type { Metadata } from "next";
import { Box } from "@mui/material";
import ChangePasswordSection from "@/components/Auth/ChangePasswordSection";
import DevicesSection from "@/components/Auth/DevicesSection";
import ModernPageContainer from "@/components/ModernPageContainer";
import ModernPageHeader from "@/components/ModernPageHeader";
import { getT } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("account.security.title");
}

export default async function AccountSecurityPage() {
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
    <ModernPageContainer tier="wide">
      <ModernPageHeader
        title={t("account.security.title")}
        subtitle={t("account.security.subtitle")}
      />
      <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
        <ChangePasswordSection hasPassword={hasPassword} />
        <DevicesSection />
      </Box>
    </ModernPageContainer>
  );
}
