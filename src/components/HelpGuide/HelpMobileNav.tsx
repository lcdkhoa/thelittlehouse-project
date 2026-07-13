"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Box, Chip } from "@mui/material";
import { resolveLocale } from "@/utils/resolve-locale";
import type { HelpGroupMeta } from "@/lib/help-content";
import type { Locale } from "@/i18n/config";
import type { Translator } from "@/i18n";

interface HelpMobileNavProps {
  groups: HelpGroupMeta[];
  locale: Locale;
  t: Translator;
}

export default function HelpMobileNav({ groups, locale, t }: HelpMobileNavProps) {
  const pathname = usePathname();

  return (
    <Box
      aria-label={t("help.title")}
      sx={{
        display: { xs: "flex", md: "none" },
        gap: 1,
        overflowX: "auto",
        pb: 2,
        mb: 3,
        "&::-webkit-scrollbar": { display: "none" },
      }}
    >
      {groups.map((group) => {
        const href = `/help/${group.slug}`;
        const isActive = pathname === href;
        return (
          <Chip
            key={group.slug}
            component={Link}
            href={href}
            aria-current={isActive ? "page" : undefined}
            clickable
            label={resolveLocale(group.title, locale)}
            color={isActive ? "primary" : "default"}
            sx={{
              flexShrink: 0,
              bgcolor: isActive ? undefined : "background.paper",
              border: "1px solid",
              borderColor: isActive ? "primary.main" : "divider",
            }}
          />
        );
      })}
    </Box>
  );
}
