"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Box, Collapse, IconButton, Stack, Typography } from "@mui/material";
import ExpandMoreOutlined from "@mui/icons-material/ExpandMoreOutlined";
import { GROUP_ICONS } from "./groupIcons";
import HelpSearch from "./HelpSearch";
import { useActiveHeading } from "@/hooks/useActiveHeading";
import { useTranslation } from "@/contexts/LocaleContext";
import { resolveLocale } from "@/utils/resolve-locale";
import type { HelpNavCategory, HelpSearchEntry } from "@/lib/help-content";

interface HelpNavListProps {
  categories: HelpNavCategory[];
  searchIndex: HelpSearchEntry[];
  /** Called after any link is followed — lets the mobile drawer close itself. */
  onNavigate?: () => void;
}

// Resolves its own `t`/`locale` via `useTranslation()`: this renders from a
// Server Component layout, and a function can't cross the server→client prop
// boundary.
export default function HelpNavList({ categories, searchIndex, onNavigate }: HelpNavListProps) {
  const pathname = usePathname();
  const { t, locale } = useTranslation();
  const [manualOpen, setManualOpen] = useState<Record<string, boolean>>({});

  const activeGroup = categories
    .flatMap((category) => category.groups)
    .find((group) => pathname === `/help/${group.slug}`);
  const activeSections = activeGroup ? activeGroup.sections[locale] : [];
  const activeSectionId = useActiveHeading(activeSections.map((section) => section.id));

  return (
    <>
      <HelpSearch entries={searchIndex} onNavigate={onNavigate} />

      <Stack sx={{ gap: 2.5 }}>
        {categories.map((category) => (
          <Box key={category.id}>
            <Typography
              sx={{
                px: 1.5,
                mb: 0.75,
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "text.disabled",
              }}
            >
              {t(`help.nav.${category.id}`)}
            </Typography>

            <Stack component="ul" sx={{ listStyle: "none", m: 0, p: 0, gap: 0.25 }}>
              {category.groups.map((group) => {
                const href = `/help/${group.slug}`;
                const isActive = pathname === href;
                const sections = group.sections[locale];
                const isOpen = manualOpen[group.slug] ?? isActive;
                const Icon = GROUP_ICONS[group.slug];

                return (
                  <Box component="li" key={group.slug}>
                    <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
                      <Stack
                        component={Link}
                        href={href}
                        onClick={onNavigate}
                        aria-current={isActive ? "page" : undefined}
                        direction="row"
                        sx={{
                          flex: 1,
                          minWidth: 0,
                          alignItems: "center",
                          gap: 1.25,
                          px: 1.5,
                          py: 1.125,
                          // Accent-line active language shared with SectionNav's
                          // underline and the section sub-items' left border
                          // (D-189) — a 2px pine bar, not a filled pill.
                          borderLeft: "2px solid",
                          borderColor: isActive ? "primary.main" : "transparent",
                          textDecoration: "none",
                          color: isActive ? "primary.main" : "text.primary",
                          fontSize: 13.5,
                          fontWeight: isActive ? 800 : 600,
                          "&:hover": {
                            bgcolor: "action.hover",
                            color: isActive ? "primary.main" : "text.primary",
                          },
                        }}
                      >
                        {Icon ? <Icon sx={{ fontSize: 18, opacity: 0.75 }} /> : null}
                        <Typography
                          component="span"
                          sx={{ fontSize: "inherit", fontWeight: "inherit" }}
                        >
                          {resolveLocale(group.title, locale)}
                        </Typography>
                      </Stack>

                      {sections.length > 0 ? (
                        <IconButton
                          size="small"
                          aria-label={resolveLocale(group.title, locale)}
                          aria-expanded={isOpen}
                          onClick={() =>
                            setManualOpen((open) => ({
                              ...open,
                              [group.slug]: !(open[group.slug] ?? isActive),
                            }))
                          }
                          sx={{
                            color: "text.disabled",
                            transform: isOpen ? "rotate(0deg)" : "rotate(-90deg)",
                            transition: (theme) => theme.transitions.create("transform"),
                          }}
                        >
                          <ExpandMoreOutlined sx={{ fontSize: 18 }} />
                        </IconButton>
                      ) : null}
                    </Stack>

                    {sections.length > 0 ? (
                      <Collapse in={isOpen} unmountOnExit>
                        <Stack
                          component="ul"
                          sx={{ listStyle: "none", m: 0, mt: 0.25, p: 0, ml: 2.75, gap: 0.125 }}
                        >
                          {sections.map((section) => {
                            const isCurrent = isActive && activeSectionId === section.id;
                            return (
                              <Box component="li" key={section.id}>
                                <Typography
                                  component={Link}
                                  href={`${href}#${section.id}`}
                                  onClick={onNavigate}
                                  sx={{
                                    display: "block",
                                    px: 1.5,
                                    py: 0.75,
                                    borderLeft: "2px solid",
                                    borderColor: isCurrent ? "primary.main" : "divider",
                                    textDecoration: "none",
                                    fontSize: 12.5,
                                    fontWeight: isCurrent ? 700 : 500,
                                    color: isCurrent ? "primary.main" : "text.secondary",
                                    "&:hover": { color: "primary.main" },
                                  }}
                                >
                                  {section.text}
                                </Typography>
                              </Box>
                            );
                          })}
                        </Stack>
                      </Collapse>
                    ) : null}
                  </Box>
                );
              })}
            </Stack>
          </Box>
        ))}
      </Stack>
    </>
  );
}
