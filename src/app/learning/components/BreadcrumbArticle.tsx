"use client";

import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import HomeIcon from "@mui/icons-material/Home";
import { Box, Typography } from "@mui/material";
import Link from "next/link";
import { GA4Event } from "@/components/Analytic/types";
import { logGA4Event } from "@/components/Analytic/utils";
import { useLocale } from "@/contexts/LocaleContext";
import { resolveLocale } from "@/utils/resolve-locale";
import type { LearningPost } from "@/utils/get-learning-post";

interface BreadcrumbArticleProps {
  post: LearningPost;
}

interface Crumb {
  label: string;
  href?: string;
}

export default function BreadcrumbArticle({ post }: BreadcrumbArticleProps) {
  const { locale } = useLocale();
  const title = resolveLocale(post.title, locale);

  const crumbs: Crumb[] = [
    { label: "Learning", href: "/learning" },
    ...(post.category
      ? [
          {
            label: post.category,
            href: `/learning?category=${encodeURIComponent(post.category)}`,
          },
        ]
      : []),
    { label: title.length > 42 ? title.slice(0, 42) + "…" : title },
  ];

  return (
    <Box
      aria-label="breadcrumb"
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.5,
        py: 1.5,
        px: { xs: 2, md: 0 },
        flexWrap: "wrap",
      }}
    >
      {/* Home icon */}
      <Box
        component={Link}
        href="/"
        aria-label="Home"
        onClick={() =>
          logGA4Event(GA4Event.BREADCRUMB_CLICK, { page: "learning_article", crumb: "home" })
        }
        sx={{
          display: "flex",
          alignItems: "center",
          color: "text.secondary",
          transition: "color 0.15s",
          "&:hover": { color: "primary.main" },
        }}
      >
        <HomeIcon sx={{ fontSize: 15 }} />
      </Box>

      {crumbs.map((crumb, idx) => (
        <Box key={idx} sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
          <ChevronRightIcon sx={{ fontSize: 14, color: "text.secondary", opacity: 0.5 }} />

          {crumb.href ? (
            <Typography
              component={Link}
              href={crumb.href}
              variant="caption"
              onClick={() =>
                logGA4Event(GA4Event.BREADCRUMB_CLICK, {
                  page: "learning_article",
                  crumb: crumb.label.toLowerCase(),
                })
              }
              sx={{
                color: "text.secondary",
                textDecoration: "none",
                transition: "color 0.15s",
                "&:hover": { color: "primary.main" },
                fontWeight: 500,
              }}
            >
              {crumb.label}
            </Typography>
          ) : (
            <Typography
              variant="caption"
              sx={{
                color: "text.primary",
                fontWeight: 600,
                maxWidth: { xs: 180, md: 320 },
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {crumb.label}
            </Typography>
          )}
        </Box>
      ))}
    </Box>
  );
}
