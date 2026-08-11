"use client";

import { Box, Stack, Typography } from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import { useActiveHeading } from "@/hooks/useActiveHeading";
import { useTranslation } from "@/contexts/LocaleContext";
import { HEADER_HEIGHT } from "@/components/Header/visibility";

interface TocItem {
  id: string;
  text: string;
  level: number;
}

interface HelpTableOfContentsProps {
  articleSelector?: string;
}

const SCROLL_OFFSET = HEADER_HEIGHT + 24;

export default function HelpTableOfContents({
  articleSelector = ".help-prose",
}: HelpTableOfContentsProps) {
  const { t } = useTranslation();
  const [toc, setToc] = useState<TocItem[]>([]);

  useEffect(() => {
    const article = document.querySelector(articleSelector);
    if (!article) return;

    // Filter only VISIBLE headings (excludes hidden locale content blocks)
    const items = Array.from(article.querySelectorAll<HTMLElement>("h2, h3"))
      .filter((el) => {
        if (!el.id) return false;
        const hiddenParent = el.closest('[style*="display: none"], [style*="display:none"]');
        if (hiddenParent) return false;
        return true;
      })
      .map((el) => ({
        id: el.id,
        text: el.textContent?.replace(/^#\s*/, "").trim() ?? "",
        level: Number(el.tagName[1]),
      }));

    setToc(items);
  }, [articleSelector]);

  const ids = useMemo(() => toc.map((item) => item.id), [toc]);
  const activeId = useActiveHeading(ids);

  if (toc.length === 0) return null;

  const handleClick = (id: string) => {
    const decodedId = decodeURIComponent(id);
    const el = document.getElementById(id) || document.getElementById(decodedId);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - SCROLL_OFFSET;
    window.scrollTo({ top, behavior: "smooth" });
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
        borderRadius: 2.5,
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
            fontSize: 11,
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

          return (
            <Box
              key={item.id}
              component="li"
              data-level={item.level}
              sx={{ pl: item.level === 3 ? 1.5 : 0, mb: 0.25 }}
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
                  borderLeft: "2px solid",
                  borderColor: isActive ? "primary.main" : "transparent",
                  borderRadius: "0 6px 6px 0",
                  fontSize: item.level === 3 ? 12 : 13,
                  fontWeight: isActive ? 700 : 500,
                  color: isActive ? "primary.main" : "text.secondary",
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
