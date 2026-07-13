import { Box, Chip, Paper, Stack, Typography } from "@mui/material";
import ArrowForwardOutlined from "@mui/icons-material/ArrowForwardOutlined";
import Link from "next/link";
import { GROUP_ICONS } from "./groupIcons";
import { resolveLocale } from "@/utils/resolve-locale";
import type { HelpGroupMeta } from "@/lib/help-content";
import type { Locale } from "@/i18n/config";
import type { Translator } from "@/i18n";

interface HelpGroupCardProps {
  group: HelpGroupMeta;
  locale: Locale;
  t: Translator;
}

export default function HelpGroupCard({ group, locale, t }: HelpGroupCardProps) {
  const Icon = GROUP_ICONS[group.slug];

  return (
    <Paper
      component={Link}
      href={`/help/${group.slug}`}
      variant="outlined"
      sx={{
        display: "block",
        p: 2.5,
        borderRadius: 2.25,
        borderColor: "divider",
        textDecoration: "none",
        color: "inherit",
        transition: "border-color 0.15s ease, transform 0.15s ease",
        "&:hover": { borderColor: "primary.main", transform: "translateY(-2px)" },
      }}
    >
      <Stack direction="row" sx={{ alignItems: "flex-start", justifyContent: "space-between", gap: 1.5, mb: 1.5 }}>
        <Box
          sx={{
            width: 38,
            height: 38,
            borderRadius: 1.5,
            bgcolor: "primary.light",
            color: "primary.dark",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {Icon ? <Icon sx={{ fontSize: 20 }} /> : null}
        </Box>
        {group.status === "comingSoon" ? (
          <Chip size="small" label={t("help.comingSoon")} sx={{ fontSize: 11, fontWeight: 700 }} />
        ) : null}
      </Stack>
      <Typography sx={{ fontFamily: "var(--font-display)", fontWeight: 800, fontSize: 16.5, mb: 0.5 }}>
        {resolveLocale(group.title, locale)}
      </Typography>
      <Typography sx={{ fontSize: 13.5, color: "text.secondary", mb: 1.5 }}>
        {resolveLocale(group.description, locale)}
      </Typography>
      <Stack
        direction="row"
        sx={{ alignItems: "center", gap: 0.5, fontSize: 12.5, fontWeight: 700, color: "primary.main" }}
      >
        {t("help.readGuide")}
        <ArrowForwardOutlined sx={{ fontSize: 14 }} />
      </Stack>
    </Paper>
  );
}
