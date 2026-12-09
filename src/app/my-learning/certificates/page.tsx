import type { Metadata } from "next";
import ModernAppPage from "@/components/ModernAppPage";
import CertificatesSection from "@/components/Auth/CertificatesSection";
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
    <ModernAppPage
      title={t("myLearning.tabs.certificates")}
      description={t("myLearning.certificatesSubtitle")}
    >
      <CertificatesSection earnedOnly />
    </ModernAppPage>
  );
}
