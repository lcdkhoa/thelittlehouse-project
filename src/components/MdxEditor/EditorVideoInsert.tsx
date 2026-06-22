"use client";

import { useState, type RefObject } from "react";
import { Box, TextField, Typography } from "@mui/material";
import VideocamIcon from "@mui/icons-material/Videocam";
import ModernDialog from "@/components/ModernDialog";
import ModernAlert from "@/components/ModernAlert";
import ActionButton from "@/components/Buttons/ActionButton";
import type { EditorCanvasHandle } from "./EditorCanvas";

// ─── Props ───────────────────────────────────────────────────────────────────
interface EditorVideoInsertProps {
  open: boolean;
  onClose: () => void;
  editorRef: RefObject<EditorCanvasHandle | null>;
}

// ─── URL Validator ────────────────────────────────────────────────────────────
function detectVideoSource(url: string): string | null {
  if (!url) return null;
  if (url.includes("youtube.com") || url.includes("youtu.be"))
    return "YouTube";
  if (url.includes("vimeo.com")) return "Vimeo";
  if (/\.(mp4|webm|ogg|mov)(\?.*)?$/.test(url)) return "Direct Video";
  if (url.startsWith("http")) return "Embed URL";
  return null;
}

// ─── Component ───────────────────────────────────────────────────────────────

/**
 * EditorVideoInsert — modal for inserting video embeds into the MDX editor.
 *
 * Input: any video URL (YouTube, Vimeo, MP4, etc.)
 * Output: <VideoPlayer url="..." title="..." caption="..." /> MDX snippet
 */
export default function EditorVideoInsert({
  open,
  onClose,
  editorRef,
}: EditorVideoInsertProps) {
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");

  const videoSource = detectVideoSource(url);

  // ── Reset ──────────────────────────────────────────────────────────────────
  const handleClose = () => {
    setUrl("");
    setTitle("");
    setCaption("");
    onClose();
  };

  // ── Insert ─────────────────────────────────────────────────────────────────
  const handleInsert = () => {
    if (!url) return;

    const titleAttr = title ? `\n  title="${title}"` : "";
    const captionAttr = caption ? `\n  caption="${caption}"` : "";
    const snippet = `\n<VideoPlayer\n  url="${url}"${titleAttr}${captionAttr}\n/>\n`;

    editorRef.current?.insertText(snippet);
    handleClose();
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <ModernDialog
      open={open}
      onClose={handleClose}
      maxWidth="sm"
      title="Chèn Video"
      icon={<VideocamIcon />}
      footer={
        <>
          <ActionButton
            buttonVariant="secondary"
            onClick={handleClose}
            id="video-insert-cancel"
          >
            Huỷ
          </ActionButton>
          <ActionButton
            buttonVariant="primary"
            onClick={handleInsert}
            disabled={!url}
            id="video-insert-confirm"
          >
            Chèn vào bài
          </ActionButton>
        </>
      }
    >
      <Box sx={{ display: "flex", flexDirection: "column", gap: 2.5 }}>
          {/* ── URL Input ── */}
          <Box>
            <TextField
              label="Link video"
              placeholder="https://www.youtube.com/watch?v=... hoặc Vimeo, MP4..."
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              fullWidth
              size="small"
              helperText="Hỗ trợ: YouTube, Vimeo, link MP4/WebM trực tiếp"
              id="video-url-input"
            />
            {url && !videoSource && (
              <ModernAlert severity="warning" sx={{ mt: 1, fontSize: "0.8rem" }}>
                URL không nhận diện được — sẽ dùng làm direct embed.
              </ModernAlert>
            )}
            {url && videoSource && (
              <ModernAlert severity="success" sx={{ mt: 1, fontSize: "0.8rem" }}>
                Nhận diện: <strong>{videoSource}</strong>
              </ModernAlert>
            )}
          </Box>

          {/* ── Preview ── */}
          {url && videoSource && (
            <Box>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ mb: 1, display: "block" }}
              >
                Xem trước (preview)
              </Typography>
              <Box
                sx={{
                  position: "relative",
                  width: "100%",
                  paddingBottom: "56.25%",
                  borderRadius: 2,
                  overflow: "hidden",
                  border: "1px solid",
                  borderColor: "divider",
                  background: "#000",
                }}
              >
                <Box
                  component="iframe"
                  src={getEmbedUrl(url)}
                  title="Video preview"
                  allowFullScreen
                  sx={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    height: "100%",
                    border: "none",
                  }}
                />
              </Box>
            </Box>
          )}

          {/* ── Metadata ── */}
          <TextField
            label="Tiêu đề video (tuỳ chọn)"
            placeholder="Tên video..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            fullWidth
            size="small"
            id="video-title"
          />
          <TextField
            label="Caption (chú thích - tuỳ chọn)"
            placeholder="Chú thích hiển thị bên dưới video..."
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            fullWidth
            size="small"
            multiline
            rows={2}
            id="video-caption"
          />

          {/* ── MDX Snippet Preview ── */}
          {url && (
            <Box
              sx={{
                background: (theme) =>
                  theme.palette.mode === "light" ? "#1e1e2e" : "#0f0f1a",
                borderRadius: 2,
                p: 1.5,
                fontFamily: "monospace",
                fontSize: "0.75rem",
                color: "#a5b4fc",
                overflowX: "auto",
              }}
            >
              <pre style={{ margin: 0 }}>
                {`<VideoPlayer\n  url="${url}"${title ? `\n  title="${title}"` : ""}${caption ? `\n  caption="${caption}"` : ""}\n/>`}
              </pre>
            </Box>
          )}
        </Box>
    </ModernDialog>
  );
}

// ─── Helper: build embed URL for inline preview ───────────────────────────────
function getEmbedUrl(url: string): string {
  const ytMatch = url.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&?/\s]+)/
  );
  if (ytMatch)
    return `https://www.youtube-nocookie.com/embed/${ytMatch[1]}?rel=0`;

  const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch) return `https://player.vimeo.com/video/${vimeoMatch[1]}`;

  return url;
}
