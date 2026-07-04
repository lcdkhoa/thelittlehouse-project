import type { Metadata } from "next";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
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
      certificate: { select: { code: true, studentName: true, courseTitle: true } },
    },
  });

  const items = requests.map((r) => ({
    id: r.id,
    reason: r.reason,
    createdAt: r.createdAt.toISOString(),
    code: r.certificate.code,
    studentName: r.certificate.studentName,
    courseTitle: r.certificate.courseTitle,
  }));

  const t = await getT();
  return (
    <RevocationQueue
      items={items}
      title={t("admin.certificates.title")}
      subtitle={t("admin.certificates.subtitle")}
    />
  );
}
