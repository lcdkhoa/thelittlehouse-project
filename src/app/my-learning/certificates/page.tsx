import type { Metadata } from "next";
import CertificatesSection from "@/components/Auth/CertificatesSection";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("myLearning.tabs.certificates");
}

/** My Learning → Certificates: earned certificates with download. Reuses the
 *  shared CertificatesSection (earned-only — the In Progress list lives on its
 *  own sub-route). */
export default async function MyLearningCertificatesPage() {
  const t = await getT();
  return (
    <PageContainer tier="wide">
      <PageHeader
        title={t("myLearning.tabs.certificates")}
        subtitle={t("myLearning.certificatesSubtitle")}
      />
      <CertificatesSection earnedOnly />
    </PageContainer>
  );
}
