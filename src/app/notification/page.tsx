import type { Metadata } from "next";
import NotificationInbox from "@/components/Notifications/NotificationInbox";
import ModernPageContainer from "@/components/ModernPageContainer";
import ModernPageHeader from "@/components/ModernPageHeader";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("notifications.title");
}

export default async function NotificationPage() {
  const t = await getT();
  return (
    <ModernPageContainer tier="wide">
      <ModernPageHeader
        breadcrumbs={[{ label: t("common.home"), href: "/" }, { label: t("notifications.title") }]}
        title={t("notifications.title")}
        subtitle={t("notifications.subtitle")}
      />
      <NotificationInbox />
    </ModernPageContainer>
  );
}
