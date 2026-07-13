import "server-only";

import type { Metadata } from "next";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { getAllGroups } from "@/lib/help-content";
import PageHeader from "@/components/PageHeader";
import HelpOverviewGrid from "@/components/HelpGuide/HelpOverviewGrid";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("help.title");
}

// Public teacher help guide overview. No DB reads and no per-user data, so this
// page stays statically renderable — do not add runtime/dynamic exports here.
export default async function HelpPage() {
  const t = await getT();
  const groups = getAllGroups();

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: t("common.home"), href: "/" }, { label: t("help.title") }]}
        title={t("help.title")}
        subtitle={t("help.subtitle")}
      />
      <HelpOverviewGrid groups={groups} />
    </>
  );
}
