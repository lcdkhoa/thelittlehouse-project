"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Box, Stack, Typography } from "@mui/material";
import { GROUP_ICONS } from "./groupIcons";
import { resolveLocale } from "@/utils/resolve-locale";
import type { HelpGroupMeta } from "@/lib/help-content";
import type { Locale } from "@/i18n/config";
import type { Translator } from "@/i18n";

interface HelpSidebarNavProps {
  groups: HelpGroupMeta[];
  locale: Locale;
  t: Translator;
}

/** Persistent left nav across every /help route. Hidden below `md`; `HelpMobileNav` covers small screens. */
export default function HelpSidebarNav({ groups, locale, t }: HelpSidebarNavProps) {
  const pathname = usePathname();

  return (
    <Box
      component="nav"
      aria-label={t("help.title")}
      sx={{
        display: { xs: "none", md: "block" },
        width: 272,
        flexShrink: 0,
        position: "sticky",
        top: 88,
        alignSelf: "flex-start",
        maxHeight: "calc(100vh - 88px)",
        overflowY: "auto",
      }}
    >
      <Stack component="ul" sx={{ listStyle: "none", m: 0, p: 0, gap: 0.25 }}>
        {groups.map((group) => {
          const href = `/help/${group.slug}`;
          const isActive = pathname === href;
          const Icon = GROUP_ICONS[group.slug];
          return (
            <Box component="li" key={group.slug}>
              <Stack
                component={Link}
                href={href}
                aria-current={isActive ? "page" : undefined}
                direction="row"
                sx={{
                  alignItems: "center",
                  gap: 1.25,
                  px: 1.5,
                  py: 1.125,
                  borderRadius: 1.5,
                  textDecoration: "none",
                  color: isActive ? "primary.main" : "text.primary",
                  fontSize: 13.5,
                  fontWeight: isActive ? 800 : 600,
                  bgcolor: isActive ? "action.selected" : "transparent",
                  "&:hover": { bgcolor: "action.hover" },
                }}
              >
                {Icon ? <Icon sx={{ fontSize: 18, opacity: 0.75 }} /> : null}
                <Typography component="span" sx={{ fontSize: "inherit", fontWeight: "inherit" }}>
                  {resolveLocale(group.title, locale)}
                </Typography>
              </Stack>
            </Box>
          );
        })}
      </Stack>
    </Box>
  );
}
