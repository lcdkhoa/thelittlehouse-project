import "server-only";

import type { Metadata } from "next";
import { Box } from "@mui/material";
import { getRequestBrand } from "@/brands/server";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { getAllGroups } from "@/lib/help-content";
import ModernPageHeader from "@/components/ModernPageHeader";
import HelpOverviewGrid from "@/components/HelpGuide/HelpOverviewGrid";
import { HELP_BLOCK_MAX } from "@/components/HelpGuide/constants";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("help.title");
}

// Public help guide overview. Statically renderable for performance.
export default async function HelpPage() {
  const t = await getT();
  const brand = await getRequestBrand();
  const teacherGroups = getAllGroups("teacher");
  const studentGroups = getAllGroups("student");

  return (
    <Box sx={{ maxWidth: HELP_BLOCK_MAX, mx: "auto" }}>
      <ModernPageHeader
        breadcrumbs={[{ label: t("common.home"), href: "/" }, { label: t("help.title") }]}
        title={t("help.title")}
        subtitle={t("help.subtitle", { brand: brand.siteName })}
      />
      <HelpOverviewGrid teacherGroups={teacherGroups} studentGroups={studentGroups} />
    </Box>
  );
}
