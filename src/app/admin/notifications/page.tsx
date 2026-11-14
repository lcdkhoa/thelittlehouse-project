import type { Metadata } from "next";
import { Box } from "@mui/material";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import PageContainer from "@/components/PageContainer";
import AdminPageHeader from "../components/AdminPageHeader";
import BroadcastForm from "./BroadcastForm";
import BroadcastList from "./BroadcastList";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("admin.notifications.title");
}

// Admin broadcast console: compose a campaign / announcement (audience = ALL) and
// review recent broadcasts. Page is guarded by the admin layout's AuthGuard; the
// POST endpoint re-checks `requireAdmin`.
export default async function AdminNotificationsPage() {
  const t = await getT();
  const recent = await prisma.notification.findMany({
    where: { audience: "ALL" },
    orderBy: [{ publishAt: "desc" }],
    take: 20,
    select: {
      id: true,
      type: true,
      title: true,
      publishAt: true,
      expiresAt: true,
    },
  });

  return (
    <PageContainer tier="wide">
      <AdminPageHeader
        title={t("admin.notifications.title")}
        description={t("admin.notifications.subtitle")}
      />
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1fr) minmax(0, 1fr)" },
          gap: 2.5,
          alignItems: "start",
        }}
      >
        <BroadcastForm />
        <BroadcastList
          items={recent.map((n) => ({
            id: n.id,
            type: n.type,
            title: n.title,
            publishAt: n.publishAt.toISOString(),
            expiresAt: n.expiresAt ? n.expiresAt.toISOString() : null,
          }))}
        />
      </Box>
    </PageContainer>
  );
}
