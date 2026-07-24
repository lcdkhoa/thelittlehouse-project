"use client";

import AudiotrackOutlinedIcon from "@mui/icons-material/AudiotrackOutlined";
import CloudUploadOutlined from "@mui/icons-material/CloudUploadOutlined";
import LinkOutlined from "@mui/icons-material/LinkOutlined";
import VideoFileOutlinedIcon from "@mui/icons-material/VideoFileOutlined";
import VideoLibraryOutlined from "@mui/icons-material/VideoLibraryOutlined";
import { Box, Button, LinearProgress, Stack } from "@mui/material";
import { useEffect, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import ModernTabs from "@/components/ModernTabs";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import VideoLibraryPicker from "./VideoLibraryPicker";
import { AUDIO_ACCEPT, VIDEO_ACCEPT, uploadAudioFile, uploadVideoFile } from "./upload-helpers";

export interface MediaSourceResult {
  url: string;
  bunnyVideoId: string | null;
  durationSec?: number | null;
  /** The MediaAsset id for a freshly-uploaded file (D-198), used by the replace
   *  flow. Absent for a pasted link or a reused library video. */
  assetId?: string | null;
}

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

  // Upload + encode-poll logic lives in ./upload-helpers (shared with the
  // /teach/multimedia upload dialog, D-246). The dialog owns only the UI state.
  const uploadVideo = async (file: File) => {
    setError(null);
    setProgress(0);
    try {
      const result = await uploadVideoFile(file, {
        courseId,
        onProgress: setProgress,
        onPhase: setPhase,
        t,
      });
      onSelect(result);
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
      const result = await uploadAudioFile(file, courseId);
      onSelect({ url: result.url, bunnyVideoId: null, assetId: result.assetId });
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
