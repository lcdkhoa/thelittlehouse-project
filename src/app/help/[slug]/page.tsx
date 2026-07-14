import "server-only";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Box, Paper, Typography } from "@mui/material";
import { getLocale, getT } from "@/i18n/server";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { getAllGroups, getGroupBySlug, HELP_GROUP_ORDER } from "@/lib/help-content";
import { resolveLocale } from "@/utils/resolve-locale";
import ModernBreadcrumb from "@/components/ModernBreadcrumb";
import HelpMDXContent from "@/components/HelpGuide/HelpMDXContent";
import HelpTableOfContents from "@/components/HelpGuide/HelpTableOfContents";
import HelpTocDrawer from "@/components/HelpGuide/HelpTocDrawer";
import HelpPager from "@/components/HelpGuide/HelpPager";
import { HELP_BLOCK_MAX, HELP_CONTENT_MAX, HELP_TOC_WIDTH } from "@/components/HelpGuide/constants";
import { HEADER_HEIGHT } from "@/components/Header/visibility";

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

  const groups = getAllGroups();
  const index = HELP_GROUP_ORDER.indexOf(slug as (typeof HELP_GROUP_ORDER)[number]);
  const previous = index > 0 ? groups[index - 1] : undefined;
  const next = index >= 0 && index < groups.length - 1 ? groups[index + 1] : undefined;

  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: {
          xs: "1fr",
          lg: `minmax(0, ${HELP_CONTENT_MAX}px) ${HELP_TOC_WIDTH}px`,
        },
        gap: 4,
        alignItems: "start",
        maxWidth: HELP_BLOCK_MAX,
        mx: "auto",
      }}
    >
      <Paper
        variant="outlined"
        sx={{ minWidth: 0, p: { xs: 2.5, md: 5 }, borderRadius: 3, borderColor: "divider" }}
      >
        <ModernBreadcrumb
          items={[
            { label: t("common.home"), href: "/" },
            { label: t("help.title"), href: "/help" },
            { label: resolveLocale(group.title, locale) },
          ]}
          sx={{ mb: 2 }}
        />
        <Typography
          component="h1"
          sx={{
            fontFamily: "var(--font-display)",
            fontWeight: 800,
            fontSize: { xs: 26, md: 34 },
            mb: 1,
          }}
        >
          {resolveLocale(group.title, locale)}
        </Typography>
        <Typography sx={{ fontSize: 15, color: "text.secondary", mb: 3 }}>
          {resolveLocale(group.description, locale)}
        </Typography>

        <HelpTocDrawer />
        <HelpMDXContent content={group.content} />
        <HelpPager previous={previous} next={next} />
      </Paper>

      <Box
        sx={{
          display: { xs: "none", lg: "block" },
          position: "sticky",
          top: `${HEADER_HEIGHT + 24}px`,
        }}
      >
        <HelpTableOfContents />
      </Box>
    </Box>
  );
}
