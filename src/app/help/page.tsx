import "server-only";

import type { Metadata } from "next";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import HelpGuideView from "@/components/HelpGuide/HelpGuideView";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("help.title");
}

// Public teacher help guide. No DB reads and no per-user data, so this page
// stays statically renderable — do not add runtime/dynamic exports here.
export default async function HelpPage() {
  const t = await getT();

  return (
    <PageContainer tier="wide">
      <PageHeader
        breadcrumbs={[{ label: t("common.home"), href: "/" }, { label: t("help.title") }]}
        title={t("help.title")}
        subtitle={t("help.subtitle")}
      />
      <HelpGuideView />
    </PageContainer>
  );
}
