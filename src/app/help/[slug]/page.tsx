import "server-only";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Box } from "@mui/material";
import { getLocale, getT } from "@/i18n/server";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { getAllGroups, getGroupBySlug } from "@/lib/help-content";
import { resolveLocale } from "@/utils/resolve-locale";
import PageHeader from "@/components/PageHeader";
import HelpMDXContent from "@/components/HelpGuide/HelpMDXContent";
import HelpTableOfContents from "@/components/HelpGuide/HelpTableOfContents";

interface HelpGroupPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return getAllGroups().map((group) => ({ slug: group.slug }));
}

export async function generateMetadata({ params }: HelpGroupPageProps): Promise<Metadata> {
  const { slug } = await params;
  const group = getGroupBySlug(slug);
  if (!group) return pageTitleFromLabel("", "help.title");
  return pageTitleFromLabel(resolveLocale(group.title, "en"));
}

// Public teacher help guide, one page per group. No DB reads and no per-user
// data, so this page stays statically renderable — do not add runtime/dynamic
// exports here.
export default async function HelpGroupPage({ params }: HelpGroupPageProps) {
  const { slug } = await params;
  const group = getGroupBySlug(slug);
  if (!group) return notFound();

  const [t, locale] = await Promise.all([getT(), getLocale()]);

  return (
    <>
      <PageHeader
        breadcrumbs={[
          { label: t("common.home"), href: "/" },
          { label: t("help.title"), href: "/help" },
          { label: resolveLocale(group.title, locale) },
        ]}
        title={resolveLocale(group.title, locale)}
        subtitle={resolveLocale(group.description, locale)}
      />
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 260px" }, gap: 4, alignItems: "start" }}>
        <HelpMDXContent content={group.content} />
        <Box sx={{ display: { xs: "none", md: "block" } }}>
          <HelpTableOfContents t={t} />
        </Box>
      </Box>
    </>
  );
}
