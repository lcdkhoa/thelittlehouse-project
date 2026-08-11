"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Box, Collapse, IconButton, Stack, Typography } from "@mui/material";
import { ChevronIcon } from "@/components/icons";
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
                          borderLeft: "2px solid",
                          borderColor: isActive ? "primary.main" : "transparent",
                          textDecoration: "none",
                          color: isActive ? "primary.main" : "text.primary",
                          fontSize: 13.5,
                          fontWeight: isActive ? 800 : 600,
                          borderRadius: "0 6px 6px 0",
                          transition: "all 0.15s ease",
                          "&:hover": {
                            bgcolor: "action.hover",
                            color: isActive ? "primary.main" : "text.primary",
                          },
                        }}
                      >
                        {Icon ? <Icon size={18} sx={{ opacity: 0.8 }} /> : null}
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
                          <ChevronIcon size={18} />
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
                            const isCurrent =
                              isActive &&
                              (activeSectionId === section.id ||
                                activeSectionId === decodeURIComponent(section.id) ||
                                decodeURIComponent(activeSectionId) === section.id ||
                                decodeURIComponent(activeSectionId) ===
                                  decodeURIComponent(section.id));

                            return (
                              <Box component="li" key={section.id}>
                                <Typography
                                  component={Link}
                                  href={`${href}#${section.id}`}
                                  onClick={(e) => {
                                    onNavigate?.();
                                    if (isActive) {
                                      const decodedId = decodeURIComponent(section.id);
                                      const el =
                                        document.getElementById(section.id) ||
                                        document.getElementById(decodedId);
                                      if (el) {
                                        e.preventDefault();
                                        const top =
                                          el.getBoundingClientRect().top + window.scrollY - 84;
                                        window.scrollTo({ top, behavior: "smooth" });
                                        if (window.history.pushState) {
                                          window.history.pushState(null, "", `${href}#${section.id}`);
                                        }
                                        window.dispatchEvent(new Event("hashchange"));
                                      }
                                    }
                                  }}
                                  sx={{
                                    display: "block",
                                    px: 1.5,
                                    py: 0.75,
                                    borderLeft: "2px solid",
                                    borderColor: isCurrent ? "primary.main" : "divider",
                                    bgcolor: isCurrent ? "primary.50" : "transparent",
                                    textDecoration: "none",
                                    fontSize: 12.5,
                                    fontWeight: isCurrent ? 700 : 500,
                                    color: isCurrent ? "primary.main" : "text.secondary",
                                    transition: "all 0.15s ease",
                                    "&:hover": { color: "primary.main", bgcolor: "action.hover" },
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
