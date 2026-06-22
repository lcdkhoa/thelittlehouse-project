"use client";

import VideocamOutlinedIcon from "@mui/icons-material/VideocamOutlined";
import { Box, Button, Chip, Stack } from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import { useEffect, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";

function detectSource(url: string): string | null {
  if (!url) return null;
  if (url.includes("youtube.com") || url.includes("youtu.be")) return "YouTube";
  if (url.includes("vimeo.com")) return "Vimeo";
  if (/\.(mp4|webm|ogg|mov)(\?.*)?$/.test(url)) return "Video trực tiếp";
  if (url.startsWith("http")) return "Embed URL";
  return null;
}

/**
 * Video URL dialog — paste a YouTube/Vimeo/MP4 URL (+ optional caption). MUI port
 * of the retired MDX video-insert (URL-only by design; no file upload). Rendered
 * by VideoEmbed.
 */
export default function VideoUrlDialog({
  open,
  onClose,
  onSelect,
  initialUrl = "",
  initialCaption = "",
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (video: { url: string; caption: string }) => void;
  initialUrl?: string;
  initialCaption?: string;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [caption, setCaption] = useState(initialCaption);

  useEffect(() => {
    if (open) {
      setUrl(initialUrl);
      setCaption(initialCaption);
    }
  }, [open, initialUrl, initialCaption]);

  const source = detectSource(url.trim());

  return (
    <ModernDialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      title="Chèn video"
      icon={<VideocamOutlinedIcon />}
      footer={
        <>
          <Button onClick={onClose}>Huỷ</Button>
          <Button
            variant="contained"
            disabled={!url.trim() || !source}
            onClick={() => {
              onSelect({ url: url.trim(), caption });
              onClose();
            }}
          >
            Chèn
          </Button>
        </>
      }
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        <ModernTextField
          label="URL video"
          placeholder="https://youtube.com/watch?v=… · vimeo.com/… · …mp4"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          fullWidth
          autoFocus
        />
        <Box sx={{ minHeight: 24 }}>
          {url.trim() ? (
            source ? (
              <Chip size="small" color="primary" variant="outlined" label={source} />
            ) : (
              <ModernAlert severity="warning">URL chưa hợp lệ.</ModernAlert>
            )
          ) : null}
        </Box>
        <ModernTextField
          label="Chú thích (tuỳ chọn)"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          fullWidth
          kind="textarea"
          minRows={2}
        />
      </Stack>
    </ModernDialog>
  );
}
