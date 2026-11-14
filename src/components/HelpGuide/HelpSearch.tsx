"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Box, InputAdornment, Paper, TextField, Typography } from "@mui/material";
import { SearchIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { searchHelp, type HelpSearchResult } from "@/lib/help-search";
import type { HelpSearchEntry } from "@/lib/help-content";

interface HelpSearchProps {
  entries: HelpSearchEntry[];
  /** Called after a result is chosen — lets the mobile drawer close itself. */
  onNavigate?: () => void;
}

/** Emphasizes the matched range of a snippet without dangerouslySetInnerHTML. */
function Snippet({ result }: { result: HelpSearchResult }) {
  const { snippet, highlight } = result;
  if (!highlight) {
    return <>{snippet}</>;
  }

  const before = snippet.slice(0, highlight.start);
  const match = snippet.slice(highlight.start, highlight.start + highlight.length);
  const after = snippet.slice(highlight.start + highlight.length);

  return (
    <>
      {before}
      <Box component="mark" sx={{ bgcolor: "transparent", color: "primary.main", fontWeight: 700 }}>
        {match}
      </Box>
      {after}
    </>
  );
}

// Resolves its own `t`/`locale` via `useTranslation()` — a function can't cross
// the server→client prop boundary (see HelpSidebarNav.tsx).
export default function HelpSearch({ entries, onNavigate }: HelpSearchProps) {
  const { t, locale } = useTranslation();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);

  const results = useMemo(() => searchHelp(entries, query, locale), [entries, query, locale]);
  const isOpen = query.trim().length >= 2;

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      setQuery("");
      setActiveIndex(-1);
      return;
    }
    if (results.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % results.length);
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => (index <= 0 ? results.length - 1 : index - 1));
    }
    if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      document.getElementById(`help-search-option-${activeIndex}`)?.click();
    }
  };

  return (
    <Box sx={{ position: "relative", mb: 2 }}>
      <TextField
        size="small"
        fullWidth
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActiveIndex(-1);
        }}
        onKeyDown={handleKeyDown}
        placeholder={t("help.search.placeholder")}
        aria-label={t("help.search.placeholder")}
        slotProps={{
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon size={18} sx={{ color: "text.disabled" }} />
              </InputAdornment>
            ),
          },
          htmlInput: {
            role: "combobox",
            "aria-expanded": isOpen,
            "aria-controls": "help-search-results",
          },
        }}
      />

      {isOpen ? (
        <Paper
          variant="outlined"
          sx={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            right: 0,
            zIndex: (theme) => theme.zIndex.tooltip,
            borderColor: "divider",
            borderRadius: 2,
            maxHeight: 360,
            overflowY: "auto",
            p: 0.5,
          }}
        >
          {results.length === 0 ? (
            <Typography
              id="help-search-results"
              sx={{ fontSize: "var(--lh-text-sm)", color: "text.secondary", px: 1.5, py: 1.25 }}
            >
              {t("help.search.noResults")}
            </Typography>
          ) : (
            <Box id="help-search-results" role="listbox" aria-label={t("help.search.placeholder")}>
              {results.map((result, index) => (
                <Box
                  key={`${result.slug}-${result.sectionId}`}
                  id={`help-search-option-${index}`}
                  component={Link}
                  href={`/help/${result.slug}#${result.sectionId}`}
                  role="option"
                  aria-selected={index === activeIndex}
                  onClick={() => {
                    setQuery("");
                    onNavigate?.();
                  }}
                  sx={{
                    display: "block",
                    px: 1.5,
                    py: 1,
                    borderRadius: 1.5,
                    textDecoration: "none",
                    color: "inherit",
                    bgcolor: index === activeIndex ? "action.selected" : "transparent",
                    "&:hover": { bgcolor: "action.hover" },
                  }}
                >
                  <Typography
                    sx={{ fontSize: "var(--lh-text-2xs)", fontWeight: 700, color: "text.disabled" }}
                  >
                    {result.groupTitle}
                  </Typography>
                  <Typography sx={{ fontSize: 13.5, fontWeight: 700 }}>
                    {result.sectionTitle}
                  </Typography>
                  <Typography
                    sx={{
                      fontSize: "var(--lh-text-xs)",
                      color: "text.secondary",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    <Snippet result={result} />
                  </Typography>
                </Box>
              ))}
            </Box>
          )}
        </Paper>
      ) : null}
    </Box>
  );
}
