"use client";

import VideocamOutlinedIcon from "@mui/icons-material/VideocamOutlined";
import { Box, Button, Chip, Stack } from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import { useEffect, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";

type VideoSource = "youtube" | "vimeo" | "direct" | "embed";

function detectSource(url: string): VideoSource | null {
  if (!url) return null;
  if (url.includes("youtube.com") || url.includes("youtu.be")) return "youtube";
  if (url.includes("vimeo.com")) return "vimeo";
  if (/\.(mp4|webm|ogg|mov)(\?.*)?$/.test(url)) return "direct";
  if (url.startsWith("http")) return "embed";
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
  const { t } = useTranslation();
  const [url, setUrl] = useState(initialUrl);
  const [caption, setCaption] = useState(initialCaption);

  const sourceLabel: Record<VideoSource, string> = {
    youtube: "YouTube",
    vimeo: "Vimeo",
    direct: t("editor.video.sourceDirect"),
    embed: t("editor.video.sourceEmbed"),
  };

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
      title={t("editor.video.title")}
      icon={<VideocamOutlinedIcon />}
      footer={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button
            variant="contained"
            disabled={!url.trim() || !source}
            onClick={() => {
              onSelect({ url: url.trim(), caption });
              onClose();
            }}
          >
            {t("editor.video.insert")}
          </Button>
        </>
      }
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        <ModernTextField
          label={t("editor.video.urlLabel")}
          placeholder="https://youtube.com/watch?v=… · vimeo.com/… · …mp4"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          required
          fullWidth
          autoFocus
        />
        <Box sx={{ minHeight: 24 }}>
          {url.trim() ? (
            source ? (
              <Chip
                size="small"
                color="primary"
                variant="outlined"
                label={sourceLabel[source]}
              />
            ) : (
              <ModernAlert severity="warning">{t("editor.video.invalidUrl")}</ModernAlert>
            )
          ) : null}
        </Box>
        <ModernTextField
          label={t("editor.video.captionLabel")}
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
