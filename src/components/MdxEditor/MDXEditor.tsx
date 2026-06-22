"use client";

import { useRef, useState, useCallback, useEffect, useMemo } from "react";
import { Box, Typography, CircularProgress } from "@mui/material";
import ModernSnackbar from "@/components/ModernSnackbar";
import { useSearchParams } from "next/navigation";
import EditorCanvas, { type EditorCanvasHandle } from "./EditorCanvas";
import EditorToolbar from "./EditorToolbar";
import EditorPreview from "./EditorPreview";
import EditorImageInsert from "./EditorImageInsert";
import EditorVideoInsert from "./EditorVideoInsert";
import EditorExport from "./EditorSave";
import EditorHeader from "./EditorHeader";
import MetadataDrawer from "./MetadataDrawer";
import { defaultMetadata, type ArticleMetadata } from "./EditorMetadata";
import { type ViewMode } from "./ViewModeToggle";
import { edt } from "./utils/editorTokens";
import { createContentStore } from "./stores/contentStore";
import { ContentStoreProvider } from "./contentStoreContext";
import type { MDXComponents } from "mdx/types";

// ─── Default Starter Content ──────────────────────────────────────────────────
const STARTER_CONTENT = `Bắt đầu viết nội dung MDX của bạn ở đây...

## Tiêu đề Section

Nội dung bài viết của bạn. Hỗ trợ **bold**, *italic*, \`inline code\`, và các component tuỳ chỉnh.

<Callout type="tip">
Đây là một callout tip. Bạn có thể dùng các loại: tip, info, warning, error.
</Callout>

<AlignCenter>
Đoạn văn này được căn giữa.
</AlignCenter>
`;

// ─── Props ───────────────────────────────────────────────────────────────────
export type MdxEditorType = "learning" | "blogs";
export type MdxEditorMode = "create" | "edit";

interface MDXEditorProps {
  /** Content domain — drives API endpoints and the R2 folder. */
  type: MdxEditorType;
  /** "edit" loads an existing post by ?id; "create" starts a blank draft. */
  mode?: MdxEditorMode;
  /** MDX component map used by the live preview (type-specific renderers). */
  previewComponents: MDXComponents;
  /** Endpoint for inline image uploads. */
  imageUploadEndpoint?: string;
  /** Initial MDX content (without frontmatter) */
  initialContent?: string;
  /** Initial metadata / frontmatter values */
  initialMetadata?: Partial<ArticleMetadata>;
}

// ─── Component ───────────────────────────────────────────────────────────────

/**
 * MDXEditor — shared MDX editor shell for Learning and Blogs.
 *
 * Layout:
 *   ┌─ EditorHeader (brand · stats · view-mode · metadata · save) ──┐
 *   ├─ EditorToolbar (clustered formatting + media) ────────────────┤
 *   ├─ Canvas / Split / Preview (driven by viewMode) ───────────────┤
 *   └───────────────────────────────────────────────────────────────┘
 *   + MetadataDrawer (right slide-over for frontmatter)
 */
export default function MDXEditor({
  type,
  mode = "edit",
  previewComponents,
  imageUploadEndpoint = "/api/learning/upload-image",
  initialContent = STARTER_CONTENT,
  initialMetadata = {},
}: MDXEditorProps) {
  const editorRef = useRef<EditorCanvasHandle>(null);
  const searchParams = useSearchParams();
  const id = searchParams.get("id");

  // The MDX text lives in an external store (+ CodeMirror's own doc), NOT in
  // render-driving state — so typing never re-renders this tree. One store per
  // editor instance.
  const store = useMemo(() => createContentStore(initialContent), [initialContent]);
  // `externalValue` syncs CodeMirror's doc on external loads only (mount / fetch);
  // it never changes on keystroke, so the editor stays referentially stable.
  const [externalValue, setExternalValue] = useState(initialContent);
  const [metadata, setMetadata] = useState<ArticleMetadata>({
    ...defaultMetadata,
    ...initialMetadata,
  });
  const [viewMode, setViewMode] = useState<ViewMode>("split");
  const [metadataOpen, setMetadataOpen] = useState(false);
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // ── Fetch Post Content (edit mode only) ─────────────────────────────────────
  useEffect(() => {
    if (mode !== "edit" || !id) return;

    const fetchPost = async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch(`/api/${type}/posts?id=${id}`);
        if (!res.ok) {
          const errText = await res.text();
          throw new Error(errText || "Không thể tải bài viết");
        }
        const data = await res.json();
        store.set(data.content);
        setExternalValue(data.content); // re-sync CodeMirror's doc
        setMetadata(data.metadata);
      } catch (err) {
        console.error("Error loading post:", err);
        setErrorMsg((err as Error).message || "Đã xảy ra lỗi khi tải bài viết");
      } finally {
        setLoading(false);
      }
    };

    fetchPost();
  }, [id, mode, type, store]);

  // Essentials missing → surface a dot on the metadata button.
  const metadataIncomplete = !metadata.title.trim() || !metadata.slug.trim();

  // ── Keyboard shortcuts ─────────────────────────────────────────────────────
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "p") {
        e.preventDefault();
        // Toggle the preview pane on/off without losing the editor.
        setViewMode((v) => (v === "editor" ? "split" : "editor"));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Stable handlers so the memoized toolbar / header children don't re-render
  // on the keystroke path.
  const openImageModal = useCallback(() => setImageModalOpen(true), []);
  const openVideoModal = useCallback(() => setVideoModalOpen(true), []);
  const toggleMetadata = useCallback(() => setMetadataOpen((v) => !v), []);

  const showEditor = viewMode !== "preview";
  const showPreview = viewMode !== "editor";

  // ── Loading state render ───────────────────────────────────────────────────
  if (loading) {
    return (
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          height: "100vh",
          gap: 2,
          background: (theme) => edt(theme).surface.page,
        }}
      >
        <CircularProgress
          size={40}
          thickness={4}
          sx={{ color: (theme) => edt(theme).accent.main }}
        />
        <Typography variant="body2" color="text.secondary">
          Đang tải bài viết...
        </Typography>
      </Box>
    );
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <ContentStoreProvider store={store}>
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          height: "100vh",
          overflow: "hidden",
          background: (theme) => edt(theme).surface.page,
        }}
      >
        {/* ── Header ── */}
        <EditorHeader
          type={type}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          onToggleMetadata={toggleMetadata}
          metadataOpen={metadataOpen}
          metadataIncomplete={metadataIncomplete}
          saveSlot={<EditorExport metadata={metadata} id={id} type={type} mode={mode} />}
        />

        {/* ── Toolbar ── */}
        <EditorToolbar
          editorRef={editorRef}
          onInsertImage={openImageModal}
          onInsertVideo={openVideoModal}
        />

        {/* ── Editor + Preview ── */}
        <Box
          sx={{
            flex: 1,
            display: "grid",
            gridTemplateColumns: viewMode === "split" ? "1fr 1fr" : "1fr",
            overflow: "hidden",
            minHeight: 0, // required for grid child to scroll properly
          }}
        >
          {/* Editor stays MOUNTED across view switches (hidden via CSS) so its
              doc / undo history / scroll survive toggling to preview-only. */}
          <Box
            sx={{
              display: showEditor ? "flex" : "none",
              flexDirection: "column",
              overflow: "hidden",
              borderRight: (theme) =>
                viewMode === "split" ? `1px solid ${edt(theme).accent.borderSoft}` : "none",
            }}
          >
            <EditorCanvas ref={editorRef} value={externalValue} onChange={store.set} />
          </Box>

          {showPreview && (
            <Box sx={{ overflow: "hidden" }}>
              <EditorPreview components={previewComponents} />
            </Box>
          )}
        </Box>

        {/* ── Metadata Drawer ── */}
        <MetadataDrawer
          open={metadataOpen}
          onClose={() => setMetadataOpen(false)}
          metadata={metadata}
          onChange={setMetadata}
          imageUploadEndpoint={imageUploadEndpoint}
        />

        {/* ── Modals ── */}
        <EditorImageInsert
          open={imageModalOpen}
          onClose={() => setImageModalOpen(false)}
          editorRef={editorRef}
          uploadEndpoint={imageUploadEndpoint}
        />
        <EditorVideoInsert
          open={videoModalOpen}
          onClose={() => setVideoModalOpen(false)}
          editorRef={editorRef}
        />

        <ModernSnackbar
          open={!!errorMsg}
          severity="error"
          message={errorMsg ?? ""}
          onClose={() => setErrorMsg(null)}
        />
      </Box>
    </ContentStoreProvider>
  );
}
