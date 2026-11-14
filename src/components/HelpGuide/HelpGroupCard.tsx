"use client";

import { Box, Chip, Paper, Stack, Typography } from "@mui/material";
import { ArrowIcon } from "@/components/icons";
import Link from "next/link";
import { GROUP_ICONS } from "./groupIcons";
import { resolveLocale } from "@/utils/resolve-locale";
import { useTranslation } from "@/contexts/LocaleContext";
import type { HelpGroupMeta } from "@/lib/help-content";

interface HelpGroupCardProps {
  group: HelpGroupMeta;
}

export default function HelpGroupCard({ group }: HelpGroupCardProps) {
  const { t, locale } = useTranslation();
  const Icon = GROUP_ICONS[group.slug];

  return (
    <Paper
      component={Link}
      href={`/help/${group.slug}`}
      variant="outlined"
      sx={{
        display: "block",
        p: 3,
        borderRadius: 3,
        borderColor: "divider",
        bgcolor: "#ffffff",
        textDecoration: "none",
        color: "inherit",
        transition: "all 0.2s ease",
        boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
        "&:hover": {
          borderColor: "primary.main",
          transform: "translateY(-3px)",
          boxShadow: "0 8px 20px rgba(16,185,129,0.1)",
        },
      }}
    >
      <Stack
        direction="row"
        sx={{ alignItems: "flex-start", justifyContent: "space-between", gap: 1.5, mb: 2 }}
      >
        <Box
          sx={{
            width: 42,
            height: 42,
            borderRadius: 2,
            bgcolor: "primary.50",
            color: "primary.main",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {Icon ? <Icon size={22} /> : null}
        </Box>
        {group.status === "comingSoon" ? (
          <Chip
            size="small"
            label={t("help.comingSoon")}
            sx={{ fontSize: "var(--lh-text-2xs)", fontWeight: 700 }}
          />
        ) : null}
      </Stack>
      <Typography
        sx={{ fontFamily: "var(--font-display)", fontWeight: 800, fontSize: 17, mb: 0.75 }}
      >
        {resolveLocale(group.title, locale)}
      </Typography>
      <Typography sx={{ fontSize: 13.5, color: "text.secondary", mb: 2, lineHeight: 1.5 }}>
        {resolveLocale(group.description, locale)}
      </Typography>
      <Stack
        direction="row"
        sx={{
          alignItems: "center",
          gap: 0.5,
          fontSize: "var(--lh-text-sm)",
          fontWeight: 700,
          color: "primary.main",
        }}
      >
        {t("help.readGuide")}
        <ArrowIcon size={14} />
      </Stack>
    </Paper>
  );
}
