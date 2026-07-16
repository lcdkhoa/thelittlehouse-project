"use client";

import VideoFileOutlinedIcon from "@mui/icons-material/VideoFileOutlined";
import { Box, Button, LinearProgress, Stack } from "@mui/material";
import { useEffect, useState } from "react";
import * as tus from "tus-js-client";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";

export interface VideoSourceResult {
  url: string;
  bunnyVideoId: string | null;
}

const VIDEO_ACCEPT = "video/mp4,video/quicktime,video/webm,video/x-matroska";

/** Probe a video file's pixel height (0 if it can't be read). */
function probeHeight(file: File): Promise<number> {
  return new Promise((resolve) => {
    const el = document.createElement("video");
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      resolve(el.videoHeight || 0);
      URL.revokeObjectURL(el.src);
    };
    el.onerror = () => resolve(0);
    el.src = URL.createObjectURL(file);
  });
}

/**
 * Video source dialog (D-193): upload a file to Bunny Stream (TUS resumable) or
 * paste a link (direct .mp4/.m3u8, or a YouTube/Vimeo embed). Uploaded videos
 * are transcoded asynchronously; the dialog polls until encoding finishes and
 * then hands back the HLS URL + Bunny video id. Mirrors AudioSourceDialog.
 */
export default function VideoSourceDialog({
  open,
  onClose,
  onSelect,
  initialUrl = "",
  courseId,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (result: VideoSourceResult) => void;
  initialUrl?: string;
  courseId?: string;
}) {
  const { t } = useTranslation();
  const [url, setUrl] = useState(initialUrl);
  const [phase, setPhase] = useState<"idle" | "uploading" | "processing">("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setUrl(initialUrl);
      setError(null);
      setPhase("idle");
      setProgress(0);
    }
  }, [open, initialUrl]);

  const busy = phase !== "idle";

  const handleFile = async (file: File) => {
    setError(null);
    setPhase("uploading");
    setProgress(0);
    try {
      const sourceHeight = await probeHeight(file);
      const res = await fetch("/api/media/video/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: file.name,
          size: file.size,
          sourceHeight,
          courseId: courseId ?? null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("editor.video.uploadError"));
      const { videoId, libraryId, signature, expiration, hlsUrl } = json.data;

      await new Promise<void>((resolve, reject) => {
        const upload = new tus.Upload(file, {
          endpoint: "https://video.bunnycdn.com/tusupload",
          retryDelays: [0, 3000, 5000, 10000],
          headers: {
            AuthorizationSignature: signature,
            AuthorizationExpire: String(expiration),
            VideoId: videoId,
            LibraryId: String(libraryId),
          },
          metadata: { filetype: file.type, title: file.name },
          onError: reject,
          onProgress: (sent, total) => setProgress(Math.round((sent / total) * 100)),
          onSuccess: () => resolve(),
        });
        upload.start();
      });

      setPhase("processing");
      // Poll encoding until finished / failed.
      for (;;) {
        await new Promise((r) => setTimeout(r, 3000));
        const s = await fetch(`/api/media/video/${videoId}/status`);
        const sj = await s.json();
        if (sj?.data?.finished) break;
        if (sj?.data?.failed) throw new Error(t("editor.video.processFailed"));
      }
      onSelect({ url: hlsUrl, bunnyVideoId: videoId });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("editor.video.uploadError"));
      setPhase("idle");
    }
  };

  return (
    <ModernDialog
      open={open}
      onClose={busy ? () => {} : onClose}
      maxWidth="sm"
      title={t("editor.video.title")}
      icon={<VideoFileOutlinedIcon />}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="contained"
            disabled={!url.trim() || busy}
            onClick={() => {
              onSelect({ url: url.trim(), bunnyVideoId: null });
              onClose();
            }}
          >
            {t("editor.video.insert")}
          </Button>
        </>
      }
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        <Button component="label" variant="outlined" disabled={busy}>
          {phase === "uploading"
            ? t("editor.video.uploading")
            : phase === "processing"
              ? t("editor.video.processing")
              : t("editor.video.uploadButton")}
          <input
            type="file"
            hidden
            accept={VIDEO_ACCEPT}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
            }}
          />
        </Button>
        {phase === "uploading" ? <LinearProgress variant="determinate" value={progress} /> : null}
        {phase === "processing" ? <LinearProgress /> : null}
        <ModernTextField
          label={t("editor.video.urlLabel")}
          placeholder="https://…/video.mp4  •  YouTube / Vimeo"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          fullWidth
          disabled={busy}
        />
        {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
        <Box sx={{ minHeight: 4 }} />
      </Stack>
    </ModernDialog>
  );
}
