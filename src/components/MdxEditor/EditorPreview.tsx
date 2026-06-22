"use client";

import { Component, useEffect, useState, useRef, type ReactNode } from "react";
import { MDXRemote, type MDXRemoteSerializeResult } from "next-mdx-remote";
import { Box, Typography, CircularProgress } from "@mui/material";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import ModernAlert from "@/components/ModernAlert";
import type { MDXComponents } from "mdx/types";
import { edt } from "./utils/editorTokens";
import { useContentStore } from "./contentStoreContext";
import { useDebouncedContent } from "./hooks/useContent";

// ─── Render error boundary ────────────────────────────────────────────────────
// MDX render errors (e.g. an unknown/misspelled component) throw during render.
// Catch them so the preview shows an inline message instead of crashing the page.
class PreviewErrorBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state: { error: string | null } = { error: null };

  static getDerivedStateFromError(err: Error) {
    return { error: err.message };
  }

  render() {
    if (this.state.error) {
      return (
        <ModernAlert severity="warning" sx={{ fontSize: "0.8rem", fontFamily: "monospace" }}>
          Preview lỗi: {this.state.error}
        </ModernAlert>
      );
    }
    return this.props.children;
  }
}

// ─── Props ───────────────────────────────────────────────────────────────────
interface EditorPreviewProps {
  /** Type-specific MDX renderers (provided by the consuming page). */
  components: MDXComponents;
}

// ─── Component ───────────────────────────────────────────────────────────────

/**
 * EditorPreview — live MDX preview panel.
 *
 * Reads the content from the store via a debounced subscription (so typing never
 * triggers a serialize), POSTs to `/api/mdx/preview`, and renders the result with
 * MDXRemote using the component map passed in by the consumer. Identical content
 * is skipped so re-mounts / no-op changes don't re-fetch.
 */
export default function EditorPreview({ components }: EditorPreviewProps) {
  const store = useContentStore();
  const content = useDebouncedContent(store, 450);

  const [mdxSource, setMdxSource] = useState<MDXRemoteSerializeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const lastSerializedRef = useRef<string | null>(null);

  useEffect(() => {
    // Skip when the (debounced) content is unchanged from the last serialize.
    if (content === lastSerializedRef.current) return;

    // Cancel any previous in-flight request.
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    (async () => {
      try {
        const res = await fetch("/api/mdx/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content }),
          signal: controller.signal,
        });

        const data = await res.json();

        if (!res.ok || data.error) {
          setError(data.error ?? "Failed to render preview");
          setLoading(false);
          return;
        }

        lastSerializedRef.current = content;
        setMdxSource(data.mdxSource);
      } catch (err) {
        if ((err as Error).name === "AbortError") return; // cancelled, ignore
        setError(String(err));
      } finally {
        setLoading(false);
      }
    })();

    return () => controller.abort();
  }, [content]);

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <Box
      sx={{
        height: "100%",
        overflowY: "auto",
        position: "relative",
        background: (theme) => edt(theme).surface.panel,
      }}
    >
      {/* ── Sticky status bar ── */}
      <Box
        sx={{
          position: "sticky",
          top: 0,
          zIndex: 2,
          display: "flex",
          alignItems: "center",
          gap: 1,
          px: { xs: 2, md: 4 },
          py: 1.25,
          borderBottom: (theme) => `1px solid ${edt(theme).accent.borderSoft}`,
          background: (theme) => edt(theme).surface.chrome,
          backdropFilter: "blur(10px)",
        }}
      >
        <Typography
          variant="caption"
          sx={{
            fontWeight: 800,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: "text.disabled",
            fontSize: "0.62rem",
          }}
        >
          Live Preview
        </Typography>
        <Box sx={{ flex: 1 }} />
        {loading && (
          <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.6 }}>
            <CircularProgress
              size={12}
              thickness={5}
              sx={{ color: (theme) => edt(theme).accent.main }}
            />
            <Typography variant="caption" sx={{ color: "text.disabled", fontSize: "0.66rem" }}>
              Đang dựng…
            </Typography>
          </Box>
        )}
        {!loading && mdxSource && !error && (
          <Box
            sx={{
              display: "inline-flex",
              alignItems: "center",
              gap: 0.5,
              color: "success.main",
              fontSize: "0.66rem",
              fontWeight: 700,
              "& svg": { fontSize: 14 },
            }}
          >
            <CheckCircleRoundedIcon fontSize="inherit" /> Đã đồng bộ
          </Box>
        )}
      </Box>

      {/* ── Reading column ── */}
      <Box sx={{ px: { xs: 2, md: 4 }, py: 4 }}>
        <Box sx={{ maxWidth: 720, mx: "auto" }}>
          {/* ── Error State ── */}
          {error && (
            <ModernAlert
              severity="error"
              sx={{ mb: 2, fontSize: "0.8rem", fontFamily: "monospace" }}
            >
              {error}
            </ModernAlert>
          )}

          {/* ── Empty State ── */}
          {!mdxSource && !loading && !error && (
            <Box
              sx={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                minHeight: 200,
                opacity: 0.4,
              }}
            >
              <Typography variant="body2" color="text.disabled">
                Bắt đầu gõ để xem preview...
              </Typography>
            </Box>
          )}

          {/* ── Rendered MDX ── */}
          {mdxSource && (
            <Box className="article-prose">
              {/* key on content remounts the boundary so fixing the MDX clears the error */}
              <PreviewErrorBoundary key={content}>
                <MDXRemote {...mdxSource} components={components} />
              </PreviewErrorBoundary>
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  );
}
