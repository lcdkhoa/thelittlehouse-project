"use client";

import AudiotrackOutlinedIcon from "@mui/icons-material/AudiotrackOutlined";
import CloudUploadOutlined from "@mui/icons-material/CloudUploadOutlined";
import LinkOutlined from "@mui/icons-material/LinkOutlined";
import VideoFileOutlinedIcon from "@mui/icons-material/VideoFileOutlined";
import VideoLibraryOutlined from "@mui/icons-material/VideoLibraryOutlined";
import { Box, Button, LinearProgress, Stack } from "@mui/material";
import { useEffect, useState } from "react";
import * as tus from "tus-js-client";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import ModernTabs from "@/components/ModernTabs";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { probeVideoHeight } from "@/utils/probe-video-height";
import VideoLibraryPicker from "./VideoLibraryPicker";

export interface MediaSourceResult {
  url: string;
  bunnyVideoId: string | null;
  durationSec?: number | null;
  /** The MediaAsset id for a freshly-uploaded file (D-198), used by the replace
   *  flow. Absent for a pasted link or a reused library video. */
  assetId?: string | null;
}

const VIDEO_ACCEPT = "video/mp4,video/quicktime,video/webm,video/x-matroska";
const AUDIO_ACCEPT = "audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/ogg";
const AUDIO_EXT = /\.(mp3|m4a|wav|ogg)(\?.*)?$/i;

/**
 * A pasted link must at least be an http(s) URL — the API's zod `.url()` would
 * otherwise bounce it back as a generic 400 toast, with nothing marked (D-199).
 */
function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

// Encoding poll bounds. Bunny reports progress through our status route; a route
// that keeps failing (expired session, 500) or a video stuck mid-encode used to
// spin this loop forever behind a dialog with no way out (D-199).
const POLL_INTERVAL_MS = 3000;
const POLL_DEADLINE_MS = 10 * 60 * 1000;
const POLL_MAX_CONSECUTIVE_ERRORS = 3;

/** Bunny reported the encode itself failed — terminal, never retried. */
class EncodeFailedError extends Error {}

type TabKey = "upload" | "link" | "library";

/**
 * One tabbed dialog for both video and audio (D-195). Upload and Insert-link are
 * split into tabs (they were a confusing single screen). Video adds a "Your
 * uploads" tab to reuse an already-uploaded Bunny video. Replaces the separate
 * VideoSourceDialog + AudioSourceDialog.
 */
export default function MediaSourceDialog({
  open,
  onClose,
  onSelect,
  mediaType,
  initialUrl = "",
  courseId,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (result: MediaSourceResult) => void;
  mediaType: "video" | "audio";
  initialUrl?: string;
  courseId?: string;
}) {
  const { t } = useTranslation();
  const isVideo = mediaType === "video";
  const ns = isVideo ? "editor.video" : "editor.audio";

  const [tab, setTab] = useState<TabKey>("upload");
  const [url, setUrl] = useState(initialUrl);
  const [phase, setPhase] = useState<"idle" | "uploading" | "processing">("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      // Open on the tab that shows the current source: a pasted external link
      // (YouTube/Vimeo/direct file) lands on the Link tab so its value is
      // visible; an uploaded video (HLS .m3u8) or a fresh lesson lands on Upload.
      const looksLikeLink = !!initialUrl.trim() && !/\.m3u8(\?.*)?$/i.test(initialUrl);
      setTab(looksLikeLink ? "link" : "upload");
      setUrl(initialUrl);
      setError(null);
      setPhase("idle");
      setProgress(0);
    }
  }, [open, initialUrl]);

  const busy = phase !== "idle";
  const linkValid = isVideo ? isHttpUrl(url) : isHttpUrl(url) && AUDIO_EXT.test(url.trim());

  /**
   * Poll Bunny's encoding status until the video is ready, resolving its encoded
   * length. Throws on a failed encode, a short run of failed status calls, or the
   * deadline — it must always terminate, since the dialog is locked while it runs.
   */
  const pollUntilEncoded = async (videoId: string): Promise<number | null> => {
    const deadline = Date.now() + POLL_DEADLINE_MS;
    let consecutiveErrors = 0;
    for (;;) {
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      try {
        const s = await fetch(`/api/media/video/${videoId}/status`);
        const sj = await s.json();
        if (!s.ok || !sj?.success) throw new Error(sj?.error ?? "status request failed");
        consecutiveErrors = 0;
        if (sj.data?.failed) throw new EncodeFailedError(t("editor.video.processFailed"));
        if (sj.data?.finished) {
          return typeof sj.data.durationSec === "number" ? sj.data.durationSec : null;
        }
      } catch (e) {
        if (e instanceof EncodeFailedError) throw e;
        // A failed status *call* is transient until it isn't.
        if (++consecutiveErrors >= POLL_MAX_CONSECUTIVE_ERRORS) {
          throw new Error(t("editor.video.processStatusError"));
        }
      }
      if (Date.now() >= deadline) throw new Error(t("editor.video.processTimeout"));
    }
  };

  const uploadVideo = async (file: File) => {
    setError(null);
    setPhase("uploading");
    setProgress(0);
    try {
      const sourceHeight = await probeVideoHeight(file);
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
      const { videoId, libraryId, signature, expiration, hlsUrl, assetId } = json.data;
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
      const durationSec = await pollUntilEncoded(videoId);
      onSelect({ url: hlsUrl, bunnyVideoId: videoId, durationSec, assetId });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("editor.video.uploadError"));
      setPhase("idle");
    }
  };

  const uploadAudio = async (file: File) => {
    setError(null);
    setPhase("uploading");
    try {
      const res = await fetch("/api/media/audio-upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: file.name,
          contentType: file.type,
          size: file.size,
          courseId: courseId ?? null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("editor.audio.uploadError"));
      const put = await fetch(json.data.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!put.ok) throw new Error(t("editor.audio.uploadError"));
      onSelect({ url: json.data.publicUrl, bunnyVideoId: null, assetId: json.data.assetId });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("editor.audio.uploadError"));
      setPhase("idle");
    }
  };

  const handleFile = (file: File) => (isVideo ? void uploadVideo(file) : void uploadAudio(file));

  return (
    <ModernDialog
      open={open}
      onClose={busy ? () => {} : onClose}
      maxWidth="sm"
      title={t(`${ns}.title`)}
      icon={isVideo ? <VideoFileOutlinedIcon /> : <AudiotrackOutlinedIcon />}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          {tab === "link" ? (
            <Button
              variant="contained"
              disabled={!linkValid || busy}
              onClick={() => {
                onSelect({ url: url.trim(), bunnyVideoId: null });
                onClose();
              }}
            >
              {t(`${ns}.insert`)}
            </Button>
          ) : null}
        </>
      }
    >
      <Box>
        <ModernTabs<TabKey>
          value={tab}
          onChange={setTab}
          fullWidth
          ariaLabel={t(`${ns}.title`)}
          sx={{ mb: 2 }}
          items={[
            {
              value: "upload",
              label: t("editor.media.tabUpload"),
              icon: <CloudUploadOutlined />,
              disabled: busy,
            },
            {
              value: "link",
              label: t("editor.media.tabLink"),
              icon: <LinkOutlined />,
              disabled: busy,
            },
            ...(isVideo
              ? [
                  {
                    value: "library" as TabKey,
                    label: t("editor.media.tabLibrary"),
                    icon: <VideoLibraryOutlined />,
                    disabled: busy,
                  },
                ]
              : []),
          ]}
        />

        {tab === "upload" ? (
          <Stack spacing={2}>
            <Button component="label" variant="outlined" disabled={busy}>
              {phase === "uploading"
                ? t(`${ns}.uploading`)
                : phase === "processing"
                  ? t("editor.video.processing")
                  : t(`${ns}.uploadButton`)}
              <input
                type="file"
                hidden
                accept={isVideo ? VIDEO_ACCEPT : AUDIO_ACCEPT}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                }}
              />
            </Button>
            {phase === "uploading" ? (
              // Video TUS reports real progress; audio (a single fetch PUT) has
              // none, so it shows an indeterminate bar rather than a stuck 0%.
              isVideo ? (
                <LinearProgress variant="determinate" value={progress} />
              ) : (
                <LinearProgress />
              )
            ) : null}
            {phase === "processing" ? <LinearProgress /> : null}
            {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
            <Box sx={{ minHeight: 4 }} />
          </Stack>
        ) : null}

        {tab === "link" ? (
          <Stack spacing={2}>
            <ModernTextField
              label={t(`${ns}.urlLabel`)}
              placeholder={
                isVideo ? "https://…/video.mp4  •  YouTube / Vimeo" : "https://…/audio.mp3"
              }
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              fullWidth
              disabled={busy}
            />
            {url.trim() && !linkValid ? (
              <ModernAlert severity="warning">
                {isVideo ? t("editor.video.invalidUrl") : t("editor.audio.invalidUrl")}
              </ModernAlert>
            ) : null}
            {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
            <Box sx={{ minHeight: 4 }} />
          </Stack>
        ) : null}

        {tab === "library" && isVideo ? (
          <VideoLibraryPicker
            onPick={(v) => {
              onSelect({
                url: v.url,
                bunnyVideoId: v.bunnyVideoId,
                durationSec: v.durationSec,
              });
              onClose();
            }}
          />
        ) : null}
      </Box>
    </ModernDialog>
  );
}
