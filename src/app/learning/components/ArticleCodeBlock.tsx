"use client";

import CheckIcon from "@mui/icons-material/Check";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import { Box, Chip, IconButton, Tooltip } from "@mui/material";
import { useState, type ReactNode } from "react";
import { GA4Event } from "@/components/Analytic/types";
import { logGA4Event } from "@/components/Analytic/utils";

interface ArticleCodeBlockProps {
  children: ReactNode;
  className?: string; // "language-tsx", "language-bash" etc. — set by rehype
}

/**
 * Enhanced code block with language badge + copy button.
 * This wraps the <pre> element rendered by rehype-highlight / shiki.
 */
export default function ArticleCodeBlock({ children, className }: ArticleCodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const lang = className?.replace("language-", "") ?? "code";

  const handleCopy = async () => {
    const pre = document.querySelector(".article-code-block-active pre");
    const text = pre?.textContent ?? "";
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    logGA4Event(GA4Event.CODE_COPY, { language: lang });
  };

  return (
    <Box
      className="article-code-block-active"
      sx={{
        my: 3,
        borderRadius: 2,
        overflow: "hidden",
        border: (theme) => `1px solid ${theme.palette.mode === "light" ? "#DDE4F5" : "#30363D"}`,
        "& pre": {
          m: 0,
          p: "1.25rem",
          overflowX: "auto",
          fontSize: "0.875rem",
          lineHeight: 1.7,
          fontFamily: "'Fira Code', 'Cascadia Code', 'JetBrains Mono', 'Consolas', monospace",
        },
        "& code": {
          fontFamily: "inherit",
          fontSize: "inherit",
        },
      }}
    >
      {/* ── header bar ── */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          px: 2,
          py: 0.75,
          borderBottom: (theme) =>
            `1px solid ${theme.palette.mode === "light" ? "#DDE4F5" : "#30363D"}`,
          background: (theme) => (theme.palette.mode === "light" ? "#F0F4FF" : "#161B22"),
        }}
      >
        <Chip
          label={lang}
          size="small"
          sx={{
            height: 20,
            fontSize: "0.65rem",
            fontWeight: 700,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            fontFamily: "monospace",
          }}
        />
        <Tooltip title={copied ? "Copied!" : "Copy"}>
          <IconButton
            size="small"
            onClick={handleCopy}
            sx={{ opacity: 0.6, "&:hover": { opacity: 1 } }}
          >
            {copied ? (
              <CheckIcon sx={{ fontSize: 16, color: "success.main" }} />
            ) : (
              <ContentCopyIcon sx={{ fontSize: 16 }} />
            )}
          </IconButton>
        </Tooltip>
      </Box>

      {/* ── code content ── */}
      {children}
    </Box>
  );
}
