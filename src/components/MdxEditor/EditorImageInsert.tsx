"use client";

import { useState, useRef, type RefObject } from "react";
import {
  Box,
  TextField,
  Tab,
  Tabs,
  Typography,
  LinearProgress,
  IconButton,
  CircularProgress,
} from "@mui/material";
import CloudUploadIcon from "@mui/icons-material/CloudUpload";
import LinkIcon from "@mui/icons-material/Link";
import CloseIcon from "@mui/icons-material/Close";
import ModernDialog from "@/components/ModernDialog";
import ModernAlert from "@/components/ModernAlert";
import ActionButton from "@/components/Buttons/ActionButton";
import type { EditorCanvasHandle } from "./EditorCanvas";

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileExtension(name: string): string {
  const ext = name.includes(".") ? name.split(".").pop() : "";
  return (ext || "IMG").toUpperCase();
}

// ─── Props ───────────────────────────────────────────────────────────────────
interface EditorImageInsertProps {
  open: boolean;
  onClose: () => void;
  /** Required to insert a <BlogImage> snippet into the canvas (insert mode). */
  editorRef?: RefObject<EditorCanvasHandle | null>;
  /** Endpoint that accepts a `file` form field and returns { url }. */
  uploadEndpoint: string;
  /**
   * When provided, the dialog acts as an image picker: confirming calls
   * onSelect(url) with the chosen image URL instead of inserting MDX. Used for
   * the cover image field.
   */
  onSelect?: (url: string) => void;
}

// ─── Component ───────────────────────────────────────────────────────────────

/**
 * EditorImageInsert — modal for inserting images into the MDX editor.
 *
 * Tab 1 — Upload: select/drop a file → upload happens on confirm (no separate
 *                 Upload button); on success the image is inserted and the
 *                 dialog closes.
 * Tab 2 — URL: paste a direct image URL.
 *
 * After confirming, inserts a <BlogImage> MDX snippet at the cursor.
 */
export default function EditorImageInsert({
  open,
  onClose,
  editorRef,
  uploadEndpoint,
  onSelect,
}: EditorImageInsertProps) {
  const [tab, setTab] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [directUrl, setDirectUrl] = useState("");
  const [alt, setAlt] = useState("");
  const [quote, setQuote] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewSrc, setPreviewSrc] = useState("");
  const [dragOver, setDragOver] = useState(false);

  // Confirm is enabled once there's something to insert in the active tab.
  const canSubmit = tab === 0 ? !!selectedFile : !!directUrl.trim();

  // ── Reset state when closed ────────────────────────────────────────────────
  const handleClose = () => {
    setTab(0);
    setUploadError("");
    setDirectUrl("");
    setAlt("");
    setQuote("");
    setSelectedFile(null);
    setPreviewSrc("");
    onClose();
  };

  // ── File selection ─────────────────────────────────────────────────────────
  // Stores the file and builds a local preview (shared by the picker + drop).
  const processFile = (file: File) => {
    setSelectedFile(file);
    setUploadError("");
    const reader = new FileReader();
    reader.onload = (ev) => setPreviewSrc(ev.target?.result as string);
    reader.readAsDataURL(file);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  };

  // ── Drag & drop ──────────────────────────────────────────────────────────────
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!dragOver) setDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/")) {
      processFile(file);
    } else if (file) {
      setUploadError("Tệp không hợp lệ — vui lòng chọn ảnh.");
    }
  };

  // ── Clear the picked file ────────────────────────────────────────────────────
  const clearFile = () => {
    setSelectedFile(null);
    setPreviewSrc("");
    setUploadError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // ── Cloudinary Upload ──────────────────────────────────────────────────────
  // Uploads the selected file and resolves to its URL (null on failure).
  const uploadFile = async (): Promise<string | null> => {
    if (!selectedFile) return null;
    setUploading(true);
    setUploadError("");
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      const res = await fetch(uploadEndpoint, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setUploadError(data.error ?? "Upload thất bại");
        return null;
      }
      return data.url as string;
    } catch {
      setUploadError("Upload thất bại — kiểm tra kết nối mạng");
      return null;
    } finally {
      setUploading(false);
    }
  };

  // ── URL preview ────────────────────────────────────────────────────────────
  const handleDirectUrlChange = (url: string) => {
    setDirectUrl(url);
    setPreviewSrc(url);
  };

  // ── Confirm: upload-then-insert (Upload tab) or use the pasted URL ───────────
  const handleInsert = async () => {
    // Upload tab uploads on confirm; URL tab already has the final URL.
    const url = tab === 0 ? await uploadFile() : directUrl.trim();
    if (!url) return; // upload failed (error shown) or empty URL

    // Picker mode: hand the URL back to the caller (e.g. cover image field).
    if (onSelect) {
      onSelect(url);
      handleClose();
      return;
    }

    const altAttr = alt ? ` alt="${alt}"` : ' alt="Image"';
    const quoteAttr = quote ? `\n  quote="${quote}"` : "";
    const snippet = `\n<BlogImage\n  src="${url}"${altAttr}${quoteAttr}\n/>\n`;

    editorRef?.current?.insertText(snippet);
    handleClose();
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <ModernDialog
      open={open}
      onClose={handleClose}
      maxWidth="sm"
      title="Chèn hình ảnh"
      icon={<CloudUploadIcon />}
      footer={
        <>
          <ActionButton
            buttonVariant="secondary"
            onClick={handleClose}
            disabled={uploading}
            id="image-insert-cancel"
          >
            Huỷ
          </ActionButton>
          <ActionButton
            buttonVariant="primary"
            onClick={handleInsert}
            disabled={!canSubmit || uploading}
            startIcon={uploading ? <CircularProgress size={16} color="inherit" /> : undefined}
            id="image-insert-confirm"
          >
            {uploading ? "Đang upload..." : onSelect ? "Chọn ảnh này" : "Chèn vào bài"}
          </ActionButton>
        </>
      }
    >
      <Box>
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v)}
          sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}
        >
          <Tab label="Upload" id="tab-upload" />
          <Tab label="Nhập URL" id="tab-url" />
        </Tabs>

        {/* ── Tab 0: Upload ── */}
        {tab === 0 && (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {/* Hidden picker — shared by click + drag/drop */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={handleFileSelect}
              id="image-file-input"
            />

            {/* Dropzone (shown until a file is picked) */}
            {!selectedFile ? (
              <Box
                onClick={() => fileInputRef.current?.click()}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                sx={{
                  border: (theme) =>
                    `2px dashed ${
                      dragOver
                        ? theme.palette.mode === "light"
                          ? "#4F46E5"
                          : "#A5B4FC"
                        : theme.palette.mode === "light"
                          ? "rgba(79,70,229,0.3)"
                          : "rgba(165,180,252,0.3)"
                    }`,
                  borderRadius: 2,
                  p: 3,
                  textAlign: "center",
                  cursor: "pointer",
                  transition: "all 0.2s",
                  background: (theme) =>
                    dragOver
                      ? theme.palette.mode === "light"
                        ? "rgba(79,70,229,0.06)"
                        : "rgba(165,180,252,0.06)"
                      : "transparent",
                  "&:hover": {
                    borderColor: (theme) =>
                      theme.palette.mode === "light" ? "#4F46E5" : "#A5B4FC",
                    background: (theme) =>
                      theme.palette.mode === "light"
                        ? "rgba(79,70,229,0.04)"
                        : "rgba(165,180,252,0.04)",
                  },
                }}
              >
                <CloudUploadIcon sx={{ fontSize: 40, color: "text.disabled", mb: 1 }} />
                <Typography variant="body2" color="text.secondary">
                  Click để chọn ảnh hoặc kéo thả vào đây
                </Typography>
                <Typography variant="caption" color="text.disabled">
                  PNG, JPG, WEBP, GIF — tối đa 10MB
                </Typography>
              </Box>
            ) : (
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1.5,
                  p: 1.25,
                  borderRadius: 2,
                  border: (theme) =>
                    `2px dashed ${
                      dragOver
                        ? theme.palette.mode === "light"
                          ? "#4F46E5"
                          : "#A5B4FC"
                        : theme.palette.mode === "light"
                          ? "rgba(79,70,229,0.3)"
                          : "rgba(165,180,252,0.3)"
                    }`,
                  background: (theme) =>
                    theme.palette.mode === "light"
                      ? "rgba(79,70,229,0.04)"
                      : "rgba(165,180,252,0.04)",
                }}
                id="image-file-info"
              >
                {/* Extension badge */}
                <Box
                  sx={{
                    width: 44,
                    height: 44,
                    flexShrink: 0,
                    borderRadius: 1.5,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "0.6rem",
                    fontWeight: 700,
                    letterSpacing: "0.04em",
                    color: (theme) => (theme.palette.mode === "light" ? "#4F46E5" : "#A5B4FC"),
                    background: (theme) =>
                      theme.palette.mode === "light"
                        ? "rgba(79,70,229,0.1)"
                        : "rgba(165,180,252,0.1)",
                  }}
                >
                  {getFileExtension(selectedFile.name)}
                </Box>

                {/* Name + meta */}
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    variant="body2"
                    noWrap
                    title={selectedFile.name}
                    sx={{ fontWeight: 600 }}
                  >
                    {selectedFile.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {getFileExtension(selectedFile.name)} · {formatFileSize(selectedFile.size)}
                  </Typography>
                </Box>

                {/* Clear */}
                <IconButton
                  size="small"
                  onClick={clearFile}
                  disabled={uploading}
                  sx={{ color: "text.secondary" }}
                  id="image-file-clear"
                  aria-label="Bỏ chọn ảnh"
                >
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Box>
            )}

            {uploading && <LinearProgress sx={{ borderRadius: 1 }} />}
            {uploadError && <ModernAlert severity="error">{uploadError}</ModernAlert>}
          </Box>
        )}

        {/* ── Tab 1: Direct URL ── */}
        {tab === 1 && (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <TextField
              label="URL ảnh"
              placeholder="https://res.cloudinary.com/..."
              value={directUrl}
              onChange={(e) => handleDirectUrlChange(e.target.value)}
              fullWidth
              size="small"
              slotProps={{
                input: {
                  startAdornment: <LinkIcon sx={{ mr: 1, color: "text.disabled", fontSize: 18 }} />,
                },
              }}
              id="image-direct-url"
            />
          </Box>
        )}

        {/* ── Preview ── */}
        {previewSrc && (
          <Box
            sx={{
              mt: 2,
              borderRadius: 2,
              overflow: "hidden",
              border: "1px solid",
              borderColor: "divider",
              maxHeight: 200,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: (theme) => (theme.palette.mode === "light" ? "#f8f9ff" : "#1a1a2e"),
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewSrc}
              alt="Preview"
              style={{ maxHeight: 200, maxWidth: "100%", objectFit: "contain" }}
            />
          </Box>
        )}

        {/* ── Metadata Fields (insert mode only) ── */}
        {!onSelect && (
          <Box sx={{ mt: 3, display: "flex", flexDirection: "column", gap: 1.5 }}>
            <TextField
              label="Alt text (mô tả ảnh)"
              placeholder="Mô tả ngắn về ảnh này..."
              value={alt}
              onChange={(e) => setAlt(e.target.value)}
              fullWidth
              size="small"
              id="image-alt"
            />
            <TextField
              label="Caption (chú thích - tuỳ chọn)"
              placeholder="Chú thích hiển thị bên dưới ảnh..."
              value={quote}
              onChange={(e) => setQuote(e.target.value)}
              fullWidth
              size="small"
              multiline
              rows={2}
              id="image-caption"
            />
          </Box>
        )}
      </Box>
    </ModernDialog>
  );
}
