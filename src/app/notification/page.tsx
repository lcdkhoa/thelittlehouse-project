import type { Metadata } from "next";
import NotificationInbox from "@/components/Notifications/NotificationInbox";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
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
    <PageContainer tier="wide">
      <PageHeader
        breadcrumbs={[{ label: t("common.home"), href: "/" }, { label: t("notifications.title") }]}
        title={t("notifications.title")}
        subtitle={t("notifications.subtitle")}
      />
      <NotificationInbox />
    </PageContainer>
  );
}
