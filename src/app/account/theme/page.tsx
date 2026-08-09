import type { Metadata } from "next";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import ThemeGallery from "./ThemeGallery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("themes.page.title");
}

/**
 * Trang chọn giao diện (D-364) — thay danh sách 9 dòng radio từng nằm trong menu
 * tài khoản. Không có cổng tier: theme app mở cho mọi gói từ D-356 A1, nên trang
 * này chỉ cần `AuthGuard` của layout khu /account.
 */
export default async function AccountThemePage() {
  const t = await getT();
  return (
    <PageContainer tier="wide">
      <PageHeader title={t("themes.page.title")} subtitle={t("themes.page.subtitle")} />
      <ThemeGallery />
    </PageContainer>
  );
}
