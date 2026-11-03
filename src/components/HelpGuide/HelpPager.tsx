"use client";

import Link from "next/link";
import { Box, Paper, Stack, Typography } from "@mui/material";
import { ArrowIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { resolveLocale } from "@/utils/resolve-locale";
import type { HelpGroupMeta } from "@/lib/help-content";

interface HelpPagerProps {
  previous?: HelpGroupMeta;
  next?: HelpGroupMeta;
}

/** Read the guide end to end without going back to the rail. */
export default function HelpPager({ previous, next }: HelpPagerProps) {
  const { t, locale } = useTranslation();
  if (!previous && !next) return null;

  const card = {
    flex: 1,
    p: 2,
    borderRadius: 2.5,
    borderColor: "divider",
    textDecoration: "none",
    color: "inherit",
    transition: (theme: { transitions: { create: (p: string) => string } }) =>
      theme.transitions.create("border-color"),
    "&:hover": { borderColor: "primary.main" },
  } as const;

  return (
    <Stack
      direction={{ xs: "column", sm: "row" }}
      sx={{ gap: 2, mt: 6, pt: 3, borderTop: "1px solid", borderColor: "divider", width: "100%" }}
    >
      {previous ? (
        <Paper component={Link} href={`/help/${previous.slug}`} variant="outlined" sx={card}>
          <Stack
            direction="row"
            sx={{ alignItems: "center", gap: 0.5, color: "text.disabled", mb: 0.25 }}
          >
            <ArrowIcon size={14} sx={{ transform: "rotate(180deg)" }} />
            <Typography sx={{ fontSize: "var(--lh-text-2xs)", fontWeight: 700 }}>
              {t("help.pager.previous")}
            </Typography>
          </Stack>
          <Typography
            sx={{
              fontFamily: "var(--font-display)",
              fontWeight: 800,
              fontSize: "var(--lh-text-base)",
            }}
          >
            {resolveLocale(previous.title, locale)}
          </Typography>
        </Paper>
      ) : (
        <Box sx={{ flex: 1 }} />
      )}

      {next ? (
        <Paper
          component={Link}
          href={`/help/${next.slug}`}
          variant="outlined"
          sx={{ ...card, textAlign: "right" }}
        >
          <Stack
            direction="row"
            sx={{
              alignItems: "center",
              justifyContent: "flex-end",
              gap: 0.5,
              color: "text.disabled",
              mb: 0.25,
            }}
          >
            <Typography sx={{ fontSize: "var(--lh-text-2xs)", fontWeight: 700 }}>
              {t("help.pager.next")}
            </Typography>
            <ArrowIcon size={14} />
          </Stack>
          <Typography
            sx={{
              fontFamily: "var(--font-display)",
              fontWeight: 800,
              fontSize: "var(--lh-text-base)",
            }}
          >
            {resolveLocale(next.title, locale)}
          </Typography>
        </Paper>
      ) : (
        <Box sx={{ flex: 1 }} />
      )}
    </Stack>
  );
}
