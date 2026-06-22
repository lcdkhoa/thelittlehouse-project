"use client";

import MenuBookIcon from "@mui/icons-material/MenuBook";
import { Box, Typography } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import { GA4Event } from "@/components/Analytic/types";
import { logGA4Event } from "@/components/Analytic/utils";

interface TocItem {
  id: string;
  text: string;
  level: number;
}

interface TableOfContentsProps {
  /** Article container selector to scope heading queries */
  articleSelector?: string;
}

export default function TableOfContents({
  articleSelector = ".article-prose",
}: TableOfContentsProps) {
  const [toc, setToc] = useState<TocItem[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [progress, setProgress] = useState(0);
  const observerRef = useRef<IntersectionObserver | null>(null);

  // ── Build TOC from rendered DOM headings ────────────────────────────────────
  useEffect(() => {
    const article = document.querySelector(articleSelector);
    if (!article) return;

    const headingEls = Array.from(article.querySelectorAll<HTMLElement>("h1, h2, h3"));

    const items: TocItem[] = headingEls.map((el) => ({
      id: el.id || el.textContent?.toLowerCase().replace(/\s+/g, "-") || "",
      text: el.textContent ?? "",
      level: parseInt(el.tagName[1]),
    }));

    setToc(items.filter((i) => i.id));
  }, [articleSelector]);

  // ── IntersectionObserver for active heading ──────────────────────────────────
  useEffect(() => {
    if (toc.length === 0) return;

    observerRef.current?.disconnect();

    observerRef.current = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          setActiveId(visible[0].target.id);
        }
      },
      {
        rootMargin: "-80px 0px -60% 0px",
        threshold: 0,
      },
    );

    toc.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) observerRef.current!.observe(el);
    });

    return () => observerRef.current?.disconnect();
  }, [toc]);

  // ── Reading progress ─────────────────────────────────────────────────────────
  useEffect(() => {
    const handleScroll = () => {
      const scrolled = window.scrollY;
      const total = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(total > 0 ? Math.min((scrolled / total) * 100, 100) : 0);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  if (toc.length === 0) return null;

  const handleClick = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const offset = 90; // header height
    const top = el.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top, behavior: "smooth" });
    logGA4Event(GA4Event.TOC_CLICK, { heading_id: id });
  };

  return (
    <Box
      component="nav"
      aria-label="Table of contents"
      sx={{
        position: "sticky",
        top: 90,
        maxHeight: "calc(100vh - 120px)",
        overflowY: "auto",
        borderRadius: 2.5,
        border: (theme) => `1px solid ${theme.palette.mode === "light" ? "#DDE4F5" : "#30363D"}`,
        background: (theme) =>
          theme.palette.mode === "light" ? "rgba(240,244,255,0.7)" : "rgba(22,27,34,0.7)",
        backdropFilter: "blur(12px)",
        p: 2.5,
        // hide scrollbar
        "&::-webkit-scrollbar": { width: 4 },
        "&::-webkit-scrollbar-thumb": {
          borderRadius: 2,
          background: "rgba(79,70,229,0.3)",
        },
      }}
    >
      {/* ── Header ── */}
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 2 }}>
        <MenuBookIcon sx={{ fontSize: 16, color: (theme) => (theme.palette.mode === "light" ? "#4F46E5" : "#A5B4FC"), opacity: 0.8 }} />
        <Typography
          variant="caption"
          sx={{
            fontWeight: 700,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "text.secondary",
          }}
        >
          Contents
        </Typography>
        {/* Progress pill */}
        <Box
          sx={{
            ml: "auto",
            px: 1,
            py: 0.25,
            borderRadius: "999px",
            background: "rgba(79,70,229,0.12)",
            color: (theme) => (theme.palette.mode === "light" ? "#4F46E5" : "#A5B4FC"),
            fontSize: "0.6rem",
            fontWeight: 700,
            fontFamily: "monospace",
            minWidth: 32,
            textAlign: "center",
          }}
        >
          {Math.round(progress)}%
        </Box>
      </Box>

      {/* ── Progress bar ── */}
      <Box
        sx={{
          height: 2,
          borderRadius: 1,
          mb: 2.5,
          background: (theme) => (theme.palette.mode === "light" ? "#DDE4F5" : "#30363D"),
          overflow: "hidden",
        }}
      >
        <Box
          sx={{
            height: "100%",
            width: `${progress}%`,
            background: "linear-gradient(90deg, #4F46E5, #4338CA)",
            borderRadius: 1,
            transition: "width 0.15s ease",
          }}
        />
      </Box>

      {/* ── TOC items ── */}
      <Box component="ol" sx={{ m: 0, p: 0, listStyle: "none" }}>
        {toc.map((item) => {
          const isActive = activeId === item.id;
          return (
            <Box
              key={item.id}
              component="li"
              sx={{
                pl: item.level === 1 ? 0 : item.level === 2 ? 0 : 2,
                mb: 0.25,
              }}
            >
              <Box
                component="button"
                onClick={() => handleClick(item.id)}
                sx={{
                  all: "unset",
                  cursor: "pointer",
                  display: "block",
                  width: "100%",
                  px: 1.25,
                  py: 0.625,
                  borderRadius: 1.5,
                  fontSize: item.level === 2 ? "0.78rem" : "0.72rem",
                  fontWeight: isActive ? 700 : 400,
                  lineHeight: 1.4,
                  color: (theme) =>
                    isActive
                      ? theme.palette.mode === "light"
                        ? "#4F46E5"
                        : "#A5B4FC"
                      : "text.secondary",
                  background: (theme) =>
                    isActive
                      ? theme.palette.mode === "light"
                        ? "rgba(79,70,229,0.1)"
                        : "rgba(165,180,252,0.15)"
                      : "transparent",
                  borderLeft: isActive ? "2px solid" : "2px solid transparent",
                  borderLeftColor: (theme) =>
                    isActive
                      ? theme.palette.mode === "light"
                        ? "#4F46E5"
                        : "#A5B4FC"
                      : "transparent",
                  transition: "all 0.15s ease",
                  textAlign: "left",
                  "&:hover": {
                    color: (theme) => (theme.palette.mode === "light" ? "#4F46E5" : "#A5B4FC"),
                    background: (theme) =>
                      theme.palette.mode === "light"
                        ? "rgba(79,70,229,0.06)"
                        : "rgba(165,180,252,0.08)",
                  },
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
