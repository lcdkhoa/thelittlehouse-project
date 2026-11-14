import "server-only";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Box, Typography } from "@mui/material";
import { getLocale, getT } from "@/i18n/server";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { getAllGroups, getGroupBySlug, STUDENT_HELP_GROUP_ORDER } from "@/lib/help-content";
import { resolveLocale } from "@/utils/resolve-locale";
import ModernBreadcrumb from "@/components/ModernBreadcrumb";
import HelpHTMLContent from "@/components/HelpGuide/HelpHTMLContent";
import HelpTableOfContents from "@/components/HelpGuide/HelpTableOfContents";
import HelpTocDrawer from "@/components/HelpGuide/HelpTocDrawer";
import HelpPager from "@/components/HelpGuide/HelpPager";
import { HELP_BLOCK_MAX, HELP_CONTENT_MAX, HELP_TOC_WIDTH } from "@/components/HelpGuide/constants";
import { HEADER_HEIGHT } from "@/components/Header/visibility";

interface HelpGroupPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  const teacherSlugs = getAllGroups("teacher").map((group) => ({ slug: group.slug }));
  const studentSlugs = getAllGroups("student").map((group) => ({ slug: group.slug }));
  return [...teacherSlugs, ...studentSlugs];
}

export async function generateMetadata({ params }: HelpGroupPageProps): Promise<Metadata> {
  const { slug } = await params;
  const group = getGroupBySlug(slug);
  if (!group) return pageTitleFromLabel("", "help.title");
  return pageTitleFromLabel(resolveLocale(group.title, "en"));
}

// Public help guide, one page per group. Statically renderable.
export default async function HelpGroupPage({ params }: HelpGroupPageProps) {
  const { slug } = await params;
  const group = getGroupBySlug(slug);
  if (!group) return notFound();

  const [t, locale] = await Promise.all([getT(), getLocale()]);

  const isStudentGroup = (STUDENT_HELP_GROUP_ORDER as readonly string[]).includes(slug);
  const role = isStudentGroup ? "student" : "teacher";
  const groups = getAllGroups(role);

  const groupSlugs = groups.map((g) => g.slug);
  const index = groupSlugs.indexOf(slug);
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
        gap: 5,
        alignItems: "start",
        maxWidth: HELP_BLOCK_MAX,
        mx: "auto",
      }}
    >
      <Box component="article" sx={{ minWidth: 0 }}>
        <ModernBreadcrumb
          items={[
            { label: t("common.home"), href: "/" },
            { label: t("help.title"), href: "/help" },
            { label: resolveLocale(group.title, locale) },
          ]}
          sx={{ mb: 2.5 }}
        />
        <Typography
          component="h1"
          sx={{
            fontFamily: "var(--font-display)",
            fontWeight: 800,
            fontSize: { xs: 28, md: 36 },
            letterSpacing: "-0.02em",
            mb: 1.5,
            color: "text.primary",
          }}
        >
          {resolveLocale(group.title, locale)}
        </Typography>
        <Typography
          sx={{ fontSize: "var(--lh-text-lg)", color: "text.secondary", mb: 4, lineHeight: 1.6 }}
        >
          {resolveLocale(group.description, locale)}
        </Typography>

        <HelpTocDrawer />
        <HelpHTMLContent content={group.content} />
        <HelpPager previous={previous} next={next} />
      </Box>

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
