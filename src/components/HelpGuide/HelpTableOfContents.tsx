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

const SCROLL_OFFSET = HEADER_HEIGHT + 26;

// Resolves its own `t` via `useTranslation()` — a function can't cross the
// server→client prop boundary.
export default function HelpTableOfContents({
  articleSelector = ".help-prose",
}: HelpTableOfContentsProps) {
  const { t } = useTranslation();
  const [toc, setToc] = useState<TocItem[]>([]);

  useEffect(() => {
    const article = document.querySelector(articleSelector);
    if (!article) return;

    const items = Array.from(article.querySelectorAll<HTMLElement>("h2, h3"))
      .map((el) => ({ id: el.id, text: el.textContent ?? "", level: Number(el.tagName[1]) }))
      .filter((item) => item.id);

    setToc(items);
  }, [articleSelector]);

  const ids = useMemo(() => toc.map((item) => item.id), [toc]);
  const activeId = useActiveHeading(ids);

  if (toc.length === 0) return null;

  const handleClick = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - SCROLL_OFFSET;
    window.scrollTo({ top, behavior: "smooth" });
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
        bgcolor: "background.paper",
        p: 2,
      }}
    >
      <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1.5 }}>
        <Box sx={{ width: 3, height: 16, borderRadius: 1, bgcolor: "primary.main" }} />
        <Typography
          variant="caption"
          sx={{
            fontWeight: 700,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            color: "text.secondary",
          }}
        >
          {t("help.onThisPage")}
        </Typography>
      </Stack>

      <Box component="ol" sx={{ m: 0, p: 0, listStyle: "none" }}>
        {toc.map((item) => {
          const isActive = activeId === item.id;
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
                  fontSize: item.level === 3 ? 12 : 12.5,
                  fontWeight: isActive ? 700 : 500,
                  color: isActive ? "primary.main" : "text.secondary",
                  bgcolor: isActive ? "action.selected" : "transparent",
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
