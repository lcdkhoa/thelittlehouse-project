import type { Metadata } from "next";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import PageContainer from "@/components/PageContainer";
import AdminPageHeader from "@/app/admin/components/AdminPageHeader";
import RevocationQueue from "./RevocationQueue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("admin.certificates.title");
}

export default async function AdminCertificatesPage() {
  const requests = await prisma.certRevocationRequest.findMany({
    where: { status: "pending" },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      reason: true,
      createdAt: true,
      requestedById: true,
      certificate: { select: { code: true, studentName: true, courseTitle: true } },
    },
  });

  const requestedByIds = Array.from(
    new Set(requests.map((r) => r.requestedById).filter((id): id is string => Boolean(id))),
  );
  const requesters = requestedByIds.length
    ? await prisma.user.findMany({
        where: { id: { in: requestedByIds } },
        select: { id: true, name: true, email: true },
      })
    : [];
  const requesterNameById = new Map(requesters.map((u) => [u.id, u.name ?? u.email ?? "—"]));

  const items = requests.map((r) => ({
    id: r.id,
    reason: r.reason,
    createdAt: r.createdAt.toISOString(),
    code: r.certificate.code,
    studentName: r.certificate.studentName,
    courseTitle: r.certificate.courseTitle,
    requesterName: requesterNameById.get(r.requestedById) ?? "—",
  }));

  const t = await getT();
  return (
    <PageContainer tier="wide">
      <AdminPageHeader
        title={t("admin.certificates.title")}
        count={items.length}
        description={t("admin.certificates.subtitle")}
      />
      <RevocationQueue items={items} />
    </PageContainer>
  );
}
