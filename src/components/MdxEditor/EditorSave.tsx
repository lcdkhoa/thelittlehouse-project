"use client";

import { memo, useState } from "react";
import { useRouter } from "next/navigation";
import { CircularProgress, Tooltip } from "@mui/material";
import SaveIcon from "@mui/icons-material/Save";
import ActionButton from "@/components/Buttons/ActionButton";
import ModernSnackbar from "@/components/ModernSnackbar";
import type { ArticleMetadata } from "./EditorMetadata";
import type { MdxEditorMode, MdxEditorType } from "./MDXEditor";
import { useContentStore } from "./contentStoreContext";
import { calculateReadTime } from "./utils/readingTime";

// ─── Props ───────────────────────────────────────────────────────────────────
interface EditorExportProps {
  metadata: ArticleMetadata;
  /** Content id (from ?id=...). Null in create mode. */
  id: string | null;
  type: MdxEditorType;
  mode: MdxEditorMode;
}

// ─── Frontmatter Generator ────────────────────────────────────────────────────
// `readTime` is auto-computed from the content at save time, not stored on meta.
function buildFrontmatter(meta: ArticleMetadata, readTime: number): string {
  const tagsYaml =
    meta.tags.length > 0 ? `tags:\n${meta.tags.map((t) => `  - ${t}`).join("\n")}` : "tags: []";

  return [
    "---",
    `title: "${meta.title.replace(/"/g, '\\"')}"`,
    `excerpt: "${meta.excerpt.replace(/"/g, '\\"')}"`,
    `date: "${meta.date}"`,
    `author: "${meta.author}"`,
    tagsYaml,
    `category: "${meta.category}"`,
    `featured: ${meta.featured}`,
    `readTime: ${readTime}`,
    `coverImage: "${meta.coverImage}"`,
    "---",
    "",
  ].join("\n");
}

// ─── Card payload ─────────────────────────────────────────────────────────────
// Maps editor metadata to the /api/<type> body. Empty optional fields are
// omitted so they don't trip the (min-length) validation schema. Slug is stored
// as the full "/<type>/<slug>" path.
function buildCardPayload(
  meta: ArticleMetadata,
  type: MdxEditorType,
  readTime: number,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    tags: meta.tags,
    featured: meta.featured,
  };

  const cleanSlug = meta.slug
    .trim()
    .replace(new RegExp(`^/${type}/`), "")
    .replace(/^\/+/, "");
  if (cleanSlug) payload.slug = `/${type}/${cleanSlug}`;

  if (meta.title.trim()) payload.title = meta.title.trim();
  if (meta.excerpt.trim()) payload.excerpt = meta.excerpt.trim();
  if (meta.coverImage.trim()) payload.coverImage = meta.coverImage.trim();
  if (meta.date.trim()) payload.date = meta.date.trim();
  if (meta.author.trim()) payload.author = meta.author.trim();
  if (meta.category.trim()) payload.category = meta.category.trim();
  if (readTime > 0) payload.readTime = readTime;

  return payload;
}

// ─── Component ───────────────────────────────────────────────────────────────

/**
 * EditorExport — saves a Learning/Blog article.
 *
 * Edit mode (id present): uploads the .mdx to R2 (`<type>/<id>.mdx`) and PATCHes
 * the card metadata to `/api/<type>/<id>` — in parallel.
 *
 * Create mode: POSTs the card to `/api/<type>` to mint a record + id, then
 * uploads `<type>/<id>.mdx` to R2, then redirects to the new article.
 */
function EditorExport({ metadata, id, type, mode }: EditorExportProps) {
  const router = useRouter();
  const store = useContentStore();
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    severity: "success" | "error";
    message: string;
  } | null>(null);

  // Upload the full MDX file to R2 under <type>/<id>.mdx.
  const uploadMdx = async (fileName: string): Promise<string> => {
    const content = store.get();
    const fullContent = buildFrontmatter(metadata, calculateReadTime(content)) + content;
    const file = new File([fullContent], `${fileName}.mdx`, { type: "text/markdown" });

    const formData = new FormData();
    formData.append("folder", type);
    formData.append("file", file);

    const res = await fetch("/api/files/upload", { method: "POST", body: formData });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || data.error || "Lưu nội dung thất bại");
    }
    return `R2 (${data.key})`;
  };

  // Sync card metadata to the DB (edit mode).
  const patchMetadata = async (rowId: string): Promise<string> => {
    const res = await fetch(`/api/${type}/${rowId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildCardPayload(metadata, type, calculateReadTime(store.get()))),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || "Cập nhật metadata thất bại");
    }
    return "metadata DB";
  };

  // ── Edit: R2 upload + metadata PATCH in parallel ────────────────────────────
  const handleEditSave = async (rowId: string) => {
    const results = await Promise.allSettled([uploadMdx(rowId), patchMetadata(rowId)]);

    const done = results
      .filter((r): r is PromiseFulfilledResult<string> => r.status === "fulfilled")
      .map((r) => r.value);
    const failed = results
      .filter((r): r is PromiseRejectedResult => r.status === "rejected")
      .map((r) => (r.reason as Error).message);

    if (failed.length === 0) {
      setFeedback({ severity: "success", message: `Đã lưu: ${done.join(" · ")}` });
    } else {
      const okPart = done.length ? `OK: ${done.join(" · ")}. ` : "";
      setFeedback({ severity: "error", message: `${okPart}Lỗi: ${failed.join(" · ")}` });
    }
  };

  // ── Create: POST record (get id) → upload R2 → redirect ─────────────────────
  const handleCreate = async () => {
    // 1. Create the DB record to mint an id + validate the card metadata.
    const res = await fetch(`/api/${type}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildCardPayload(metadata, type, calculateReadTime(store.get()))),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || "Tạo bài viết thất bại");
    }

    const created = data.data as { id: string; slug: string };

    // 2. Upload the MDX content keyed by the new id.
    await uploadMdx(created.id);

    // 3. Redirect to the freshly created article.
    const cleanSlug = created.slug.replace(new RegExp(`^/${type}/`), "");
    setFeedback({ severity: "success", message: "Đã tạo bài viết — đang chuyển hướng..." });
    router.push(`/${type}/${cleanSlug}`);
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      if (mode === "create") {
        await handleCreate();
      } else {
        if (!id) {
          throw new Error("Thiếu id bài viết — không thể lưu.");
        }
        await handleEditSave(id);
      }
    } catch (err) {
      setFeedback({
        severity: "error",
        message: (err as Error).message || "Đã xảy ra lỗi khi lưu bài viết",
      });
    } finally {
      setSaving(false);
    }
  };

  const isCreate = mode === "create";
  const label = saving ? (isCreate ? "Đang tạo..." : "Đang lưu...") : isCreate ? "Create" : "Save";

  return (
    <>
      <Tooltip title={isCreate ? "Tạo bài viết" : "Lưu bài viết"}>
        <span>
          <ActionButton
            buttonVariant="primary"
            size="small"
            startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <SaveIcon />}
            onClick={handleSave}
            disabled={saving}
            sx={{ fontSize: "0.8rem", px: 2 }}
            id="btn-save-mdx"
          >
            {label}
          </ActionButton>
        </span>
      </Tooltip>

      <ModernSnackbar
        open={!!feedback}
        severity={feedback?.severity ?? "info"}
        message={feedback?.message ?? ""}
        onClose={() => setFeedback(null)}
      />
    </>
  );
}

// Memoized: with a stable `getContent` getter + stable metadata, this button
// never re-renders while the user types in the editor.
export default memo(EditorExport);
