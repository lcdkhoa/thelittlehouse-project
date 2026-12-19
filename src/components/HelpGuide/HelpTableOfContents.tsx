"use client";

import { Box, Stack, Typography } from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import { useActiveHeading } from "@/hooks/useActiveHeading";
import { useTranslation } from "@/contexts/LocaleContext";
import { HEADER_HEIGHT } from "@/components/Header/visibility";
import { HELP_LOCALE_CHANGED } from "./HelpHTMLContent";

interface TocItem {
  id: string;
  text: string;
  level: number;
}

interface HelpTableOfContentsProps {
  articleSelector?: string;
}

const SCROLL_OFFSET = HEADER_HEIGHT + 24;

/**
 * Scrolls an element into view inside its scrollable container (e.g. ClientWrapper)
 * or falls back to window.scrollTo.
 */
export function scrollToElement(el: HTMLElement, offset = SCROLL_OFFSET) {
  let container: HTMLElement | null = el.parentElement;

  while (container && container !== document.body && container !== document.documentElement) {
    const style = window.getComputedStyle(container);
    const overflow = style.overflowY || style.overflow;
    if (
      (overflow === "auto" || overflow === "scroll") &&
      container.scrollHeight > container.clientHeight
    ) {
      break;
    }
    container = container.parentElement;
  }

  if (container && container !== document.body && container !== document.documentElement) {
    const containerRect = container.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const targetTop = container.scrollTop + (elRect.top - containerRect.top) - offset;
    if (typeof container.scrollTo === "function") {
      container.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
    } else {
      container.scrollTop = Math.max(0, targetTop);
    }
  } else {
    const top = el.getBoundingClientRect().top + window.scrollY - offset;
    if (typeof window.scrollTo === "function") {
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }
  }
}

export default function HelpTableOfContents({
  articleSelector = ".help-prose",
}: HelpTableOfContentsProps) {
  const { t, locale } = useTranslation();
  const [toc, setToc] = useState<TocItem[]>([]);

  const scanHeadings = useMemo(
    () => () => {
      const article = document.querySelector(articleSelector);
      if (!article) return;

      // Scan headings (h2-h6) and step items (.help-step) inside visible locale sections
      const elements = Array.from(
        article.querySelectorAll<HTMLElement>("h2, h3, h4, h5, h6, .help-step"),
      );

      let stepCounter = 0;
      const items: TocItem[] = [];

      elements.forEach((el) => {
        // Exclude hidden elements (inside display:none sections)
        const hiddenParent = el.closest('[style*="display: none"], [style*="display:none"]');
        if (hiddenParent) return;

        const tagName = el.tagName.toLowerCase();

        if (tagName.startsWith("h") && tagName.length === 2) {
          if (!el.id) return;
          const text = el.textContent?.replace(/^#\s*/, "").trim() ?? "";
          if (!text) return;
          items.push({
            id: el.id,
            text,
            level: Number(tagName[1]),
          });
        } else if (el.classList.contains("help-step")) {
          stepCounter++;
          if (!el.id) {
            el.id = `help-step-${stepCounter}`;
          }
          const num = el.querySelector(".help-step-number")?.textContent?.trim();
          const title =
            el.querySelector(".help-step-title")?.textContent?.trim() ||
            el.querySelector("strong")?.textContent?.trim();

          if (!title && !num) return;

          const text = num ? `${num}. ${title || ""}` : title || "";
          items.push({
            id: el.id,
            text: text.trim(),
            level: 3, // Step level indented under H2
          });
        }
      });

      setToc(items);
    },
    [articleSelector],
  );

  // Re-scan when locale changes
  useEffect(() => {
    scanHeadings();
  }, [locale, scanHeadings]);

  useEffect(() => {
    window.addEventListener(HELP_LOCALE_CHANGED, scanHeadings);
    return () => window.removeEventListener(HELP_LOCALE_CHANGED, scanHeadings);
  }, [scanHeadings]);

  const ids = useMemo(() => toc.map((item) => item.id), [toc]);
  const activeId = useActiveHeading(ids);

  if (toc.length === 0) return null;

  const handleClick = (id: string) => {
    const decodedId = decodeURIComponent(id);
    const el = document.getElementById(id) || document.getElementById(decodedId);
    if (!el) return;

    scrollToElement(el, SCROLL_OFFSET);

    if (window.history.pushState) {
      window.history.pushState(null, "", `#${id}`);
    }
    window.dispatchEvent(new Event("hashchange"));
  };

  return (
    <Box
      component="nav"
      aria-label={t("help.onThisPage")}
      sx={{
        maxHeight: `calc(100vh - ${HEADER_HEIGHT + 56}px)`,
        overflowY: "auto",
        borderRadius: 1,
        border: "1px solid",
        borderColor: "divider",
        bgcolor: "#ffffff",
        p: 2.5,
        boxShadow: "0 1px 3px rgba(0,0,0,0.02)",
      }}
    >
      <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1.5 }}>
        <Box sx={{ width: 3, height: 16, borderRadius: 1, bgcolor: "primary.main" }} />
        <Typography
          variant="caption"
          sx={{
            fontWeight: 800,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "text.secondary",
            fontSize: "var(--lh-text-2xs)",
          }}
        >
          {t("help.onThisPage")}
        </Typography>
      </Stack>

      <Box component="ol" sx={{ m: 0, p: 0, listStyle: "none" }}>
        {toc.map((item) => {
          const isActive =
            activeId === item.id ||
            activeId === decodeURIComponent(item.id) ||
            decodeURIComponent(activeId) === item.id ||
            decodeURIComponent(activeId) === decodeURIComponent(item.id);

          const indentLevel = Math.max(0, item.level - 2);

          return (
            <Box
              key={item.id}
              component="li"
              data-level={item.level}
              sx={{ pl: indentLevel * 1.5, mb: 0.25 }}
            >
              <Box
                component="button"
                type="button"
                onClick={() => handleClick(item.id)}
                sx={{
                  all: "unset",
                  cursor: "pointer",
                  display: "block",
                  width: "100%",
                  boxSizing: "border-box",
                  px: 1.25,
                  py: 0.625,
                  borderRadius: "var(--lh-radius-xs)",
                  fontSize: item.level === 2 ? 13 : 12,
                  fontWeight: isActive ? 700 : item.level === 2 ? 600 : 500,
                  color: isActive
                    ? "primary.main"
                    : item.level === 2
                      ? "text.primary"
                      : "text.secondary",
                  bgcolor: isActive ? "primary.50" : "transparent",
                  transition: "all 0.15s ease",
                  "&:hover": { bgcolor: "action.hover", color: "primary.main" },
                }}
              >
                {item.text}
              </Box>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}
