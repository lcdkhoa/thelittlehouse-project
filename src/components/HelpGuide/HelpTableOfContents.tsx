"use client";

import { Box, Stack, Typography } from "@mui/material";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";

interface TocItem {
  id: string;
  text: string;
  level: number;
}

interface HelpTableOfContentsProps {
  articleSelector?: string;
}

// Resolves its own `t` via `useTranslation()` rather than taking it as a prop:
// this component is rendered from a Server Component page, and a function
// (unlike plain data) can't cross the server→client prop boundary.
export default function HelpTableOfContents({ articleSelector = ".help-prose" }: HelpTableOfContentsProps) {
  const { t } = useTranslation();
  const [toc, setToc] = useState<TocItem[]>([]);
  const [activeId, setActiveId] = useState("");
  const observerRef = useRef<IntersectionObserver | null>(null);

  useEffect(() => {
    const article = document.querySelector(articleSelector);
    if (!article) return;

    const headingEls = Array.from(article.querySelectorAll<HTMLElement>("h2, h3"));
    const items = headingEls
      .map((el) => ({ id: el.id, text: el.textContent ?? "", level: Number(el.tagName[1]) }))
      .filter((item) => item.id);

    setToc(items);
  }, [articleSelector]);

  useEffect(() => {
    if (toc.length === 0) return;

    observerRef.current?.disconnect();
    observerRef.current = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) setActiveId(visible[0].target.id);
      },
      { rootMargin: "-90px 0px -60% 0px", threshold: 0 },
    );

    toc.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) observerRef.current?.observe(el);
    });

    return () => observerRef.current?.disconnect();
  }, [toc]);

  if (toc.length === 0) return null;

  const handleClick = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 90;
    window.scrollTo({ top, behavior: "smooth" });
  };

  return (
    <Box
      component="nav"
      aria-label={t("help.onThisPage")}
      sx={{
        position: "sticky",
        top: 88,
        maxHeight: "calc(100vh - 120px)",
        overflowY: "auto",
        borderRadius: 2.25,
        border: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
        p: 2,
      }}
    >
      <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1.5 }}>
        <MenuBookOutlined sx={{ fontSize: 16, color: "primary.main", opacity: 0.8 }} />
        <Typography
          variant="caption"
          sx={{ fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "text.secondary" }}
        >
          {t("help.onThisPage")}
        </Typography>
      </Stack>
      <Box component="ol" sx={{ m: 0, p: 0, listStyle: "none" }}>
        {toc.map((item) => {
          const isActive = activeId === item.id;
          return (
            <Box key={item.id} component="li" sx={{ pl: item.level === 3 ? 2 : 0, mb: 0.25 }}>
              <Box
                component="button"
                type="button"
                onClick={() => handleClick(item.id)}
                sx={{
                  all: "unset",
                  cursor: "pointer",
                  display: "block",
                  width: "100%",
                  px: 1.25,
                  py: 0.625,
                  borderRadius: 1.5,
                  fontSize: 12.5,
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
