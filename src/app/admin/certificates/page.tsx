import type { Metadata } from "next";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { getTenantDb } from "@/lib/tenant/db";
import RevocationQueue from "./RevocationQueue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function generateMetadata$inner(): Promise<Metadata> {
  return pageTitleFromKey("admin.certificates.title");
}

async function AdminCertificatesPage$inner() {
  const requests = await getTenantDb().certRevocationRequest.findMany({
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

export async function generateMetadata(...args: Parameters<typeof generateMetadata$inner>) {
  return runRequestTenant(() => generateMetadata$inner(...args));
}

export default async function AdminCertificatesPage(
  ...args: Parameters<typeof AdminCertificatesPage$inner>
) {
  return runRequestTenant(() => AdminCertificatesPage$inner(...args));
}
