"use client";

import {
  Box,
  TextField,
  Typography,
  Chip,
  IconButton,
  Button,
  InputAdornment,
} from "@mui/material";
import type { Theme } from "@mui/material/styles";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import CloseIcon from "@mui/icons-material/Close";
import ImageRoundedIcon from "@mui/icons-material/ImageRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import ScheduleRoundedIcon from "@mui/icons-material/ScheduleRounded";
import {
  useDeferredValue,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import EditorImageInsert from "./EditorImageInsert";
import { edt } from "./utils/editorTokens";
import { useContentStore } from "./contentStoreContext";
import { useContentSnapshot } from "./hooks/useContent";
import { calculateReadTime } from "./utils/readingTime";

// ─── Metadata Shape ───────────────────────────────────────────────────────────
export interface ArticleMetadata {
  title: string;
  excerpt: string;
  date: string;
  author: string;
  tags: string[];
  category: string;
  coverImage: string;
  slug: string;
  readTime: number;
  featured: boolean;
}

export const defaultMetadata: ArticleMetadata = {
  title: "",
  excerpt: "",
  date: new Date().toISOString().split("T")[0],
  author: "Dang Khoa",
  tags: [],
  category: "",
  coverImage: "",
  slug: "",
  readTime: 5,
  featured: false,
};

// ─── Props ───────────────────────────────────────────────────────────────────
interface EditorMetadataProps {
  metadata: ArticleMetadata;
  onChange: Dispatch<SetStateAction<ArticleMetadata>>;
  /** Endpoint used by the cover image picker for uploads. */
  imageUploadEndpoint: string;
}

// ─── Section heading ──────────────────────────────────────────────────────────
function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <Typography
      variant="caption"
      sx={{
        fontWeight: 800,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
        color: "text.disabled",
        fontSize: "0.62rem",
        display: "block",
        mb: 1.25,
      }}
    >
      {children}
    </Typography>
  );
}

/**
 * AutoReadTimeField — read-only "Phút đọc" display, auto-computed from the live
 * content (text + images) instead of being typed in. It's a tiny leaf that
 * subscribes to the content store directly (with a deferred snapshot), so only
 * this field updates while typing — never the whole metadata form.
 */
function AutoReadTimeField({ sx }: { sx: object }) {
  const store = useContentStore();
  const content = useContentSnapshot(store);
  const deferred = useDeferredValue(content);
  const readTime = useMemo(() => calculateReadTime(deferred), [deferred]);

  return (
    <TextField
      size="small"
      label="Phút đọc"
      value={readTime}
      slotProps={{
        input: {
          readOnly: true,
          startAdornment: (
            <InputAdornment position="start">
              <ScheduleRoundedIcon sx={{ fontSize: 16, opacity: 0.7 }} />
            </InputAdornment>
          ),
        },
      }}
      sx={sx}
      id="meta-readtime"
    />
  );
}

/**
 * EditorMetadata — single-column frontmatter form designed for the metadata
 * drawer. Fields are grouped into Cơ bản / Xuất bản / Ảnh bìa / Tags sections.
 */
export default function EditorMetadata({
  metadata,
  onChange,
  imageUploadEndpoint,
}: EditorMetadataProps) {
  const [tagInput, setTagInput] = useState("");
  const [coverDialogOpen, setCoverDialogOpen] = useState(false);

  const set = <K extends keyof ArticleMetadata>(key: K, value: ArticleMetadata[K]) =>
    onChange((prev) => ({ ...prev, [key]: value }));

  const addTag = () => {
    const tag = tagInput.trim().toLowerCase();
    if (!tag || metadata.tags.includes(tag)) return;
    set("tags", [...metadata.tags, tag]);
    setTagInput("");
  };

  const removeTag = (tag: string) =>
    set(
      "tags",
      metadata.tags.filter((t) => t !== tag),
    );

  // Shared field styling — compact, theme-aware, rounded.
  const fieldSx = {
    "& .MuiInputLabel-root": { fontSize: "0.8rem" },
    "& .MuiInputBase-input": { fontSize: "0.85rem" },
    "& .MuiOutlinedInput-root": {
      borderRadius: "10px",
      background: (theme: Theme) => edt(theme).surface.panel,
      "& fieldset": { borderColor: (theme: Theme) => edt(theme).surface.border },
      "&:hover fieldset": { borderColor: (theme: Theme) => edt(theme).accent.main },
      "&.Mui-focused fieldset": {
        borderColor: (theme: Theme) => edt(theme).accent.main,
        borderWidth: "1.5px",
      },
    },
  } as const;

  return (
    <Box sx={{ px: 2.5, py: 2.5 }}>
      {/* ── Section: Cơ bản ── */}
      <SectionLabel>Cơ bản</SectionLabel>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, mb: 3 }}>
        <TextField
          fullWidth
          size="small"
          label="Tiêu đề"
          value={metadata.title}
          onChange={(e) => {
            set("title", e.target.value);
            // Auto-generate slug while it's still untouched.
            if (!metadata.slug) {
              set(
                "slug",
                e.target.value
                  .toLowerCase()
                  .replace(/\s+/g, "-")
                  .replace(/[^a-z0-9-]/g, ""),
              );
            }
          }}
          sx={fieldSx}
          id="meta-title"
        />
        <TextField
          fullWidth
          size="small"
          label="Slug (URL)"
          value={metadata.slug}
          onChange={(e) => set("slug", e.target.value)}
          sx={fieldSx}
          id="meta-slug"
        />
        <TextField
          fullWidth
          size="small"
          label="Excerpt (tóm tắt)"
          value={metadata.excerpt}
          onChange={(e) => set("excerpt", e.target.value)}
          multiline
          rows={3}
          sx={fieldSx}
          id="meta-excerpt"
        />
      </Box>

      {/* ── Section: Xuất bản ── */}
      <SectionLabel>Xuất bản</SectionLabel>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, mb: 3 }}>
        <Box sx={{ display: "grid", gridTemplateColumns: "1fr 130px", gap: 1.5 }}>
          <TextField
            fullWidth
            size="small"
            label="Ngày đăng"
            type="date"
            value={metadata.date}
            onChange={(e) => set("date", e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
            sx={fieldSx}
            id="meta-date"
          />
          <AutoReadTimeField sx={fieldSx} />
        </Box>
        <TextField
          fullWidth
          size="small"
          label="Tác giả"
          value={metadata.author}
          onChange={(e) => set("author", e.target.value)}
          sx={fieldSx}
          id="meta-author"
        />
        <TextField
          fullWidth
          size="small"
          label="Category"
          value={metadata.category}
          onChange={(e) => set("category", e.target.value)}
          sx={fieldSx}
          id="meta-category"
        />
      </Box>

      {/* ── Section: Ảnh bìa ── */}
      <SectionLabel>Ảnh bìa</SectionLabel>
      <Box sx={{ mb: 3 }}>
        <Box
          sx={{
            position: "relative",
            width: "100%",
            aspectRatio: "16 / 9",
            borderRadius: "12px",
            overflow: "hidden",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            border: (theme) =>
              metadata.coverImage
                ? `1px solid ${edt(theme).surface.border}`
                : `1.5px dashed ${edt(theme).accent.border}`,
            background: (theme) => edt(theme).surface.raised,
            transition: "border-color 0.18s ease",
            "&:hover": { borderColor: (theme) => edt(theme).accent.main },
            "&:hover .cover-overlay": { opacity: 1 },
          }}
          onClick={() => setCoverDialogOpen(true)}
          id="meta-cover-pick"
        >
          {metadata.coverImage ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={metadata.coverImage}
                alt="Cover preview"
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
              <Box
                className="cover-overlay"
                sx={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 1,
                  color: "#fff",
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  background: "rgba(13,17,23,0.55)",
                  opacity: 0,
                  transition: "opacity 0.18s ease",
                }}
              >
                <ImageRoundedIcon fontSize="small" /> Đổi ảnh bìa
              </Box>
            </>
          ) : (
            <Box sx={{ textAlign: "center", color: "text.disabled" }}>
              <ImageRoundedIcon sx={{ fontSize: 28, mb: 0.5 }} />
              <Typography variant="caption" sx={{ display: "block", fontSize: "0.72rem" }}>
                Chọn ảnh bìa
              </Typography>
            </Box>
          )}
        </Box>
        {metadata.coverImage && (
          <Button
            size="small"
            color="error"
            startIcon={<DeleteOutlineRoundedIcon fontSize="small" />}
            onClick={() => set("coverImage", "")}
            sx={{ mt: 1, borderRadius: "8px", textTransform: "none", fontSize: "0.75rem" }}
            id="meta-cover-clear"
          >
            Xóa ảnh bìa
          </Button>
        )}
      </Box>

      {/* Cover picker — reuses the editor's image insert dialog */}
      <EditorImageInsert
        open={coverDialogOpen}
        onClose={() => setCoverDialogOpen(false)}
        uploadEndpoint={imageUploadEndpoint}
        onSelect={(url) => set("coverImage", url)}
      />

      {/* ── Section: Tags ── */}
      <SectionLabel>Tags</SectionLabel>
      <Box sx={{ display: "flex", gap: 1, mb: 1 }}>
        <TextField
          fullWidth
          size="small"
          placeholder="Thêm tag rồi nhấn Enter…"
          value={tagInput}
          onChange={(e) => setTagInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addTag();
            }
          }}
          sx={fieldSx}
          id="meta-tag-input"
        />
        <IconButton
          onClick={addTag}
          id="meta-tag-add"
          sx={{
            borderRadius: "10px",
            flexShrink: 0,
            color: (theme) => edt(theme).accent.main,
            border: (theme) => `1px solid ${edt(theme).accent.border}`,
            background: (theme) => edt(theme).accent.soft,
            "&:hover": { background: (theme) => edt(theme).accent.soft },
          }}
        >
          <AddRoundedIcon fontSize="small" />
        </IconButton>
      </Box>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.6 }}>
        {metadata.tags.map((tag) => (
          <Chip
            key={tag}
            label={tag}
            size="small"
            onDelete={() => removeTag(tag)}
            deleteIcon={<CloseIcon style={{ fontSize: 13 }} />}
            sx={{
              fontSize: "0.72rem",
              height: 24,
              borderRadius: "7px",
              fontWeight: 600,
              color: (theme) => edt(theme).accent.main,
              background: (theme) => edt(theme).accent.soft,
              "& .MuiChip-deleteIcon": {
                color: (theme) => edt(theme).accent.main,
                opacity: 0.7,
                "&:hover": { opacity: 1 },
              },
            }}
          />
        ))}
        {metadata.tags.length === 0 && (
          <Typography variant="caption" sx={{ color: "text.disabled", fontSize: "0.72rem" }}>
            Chưa có tag nào.
          </Typography>
        )}
      </Box>
    </Box>
  );
}
