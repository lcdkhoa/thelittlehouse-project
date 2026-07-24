"use client";

import CloseIcon from "@mui/icons-material/Close";
import CloudUploadOutlined from "@mui/icons-material/CloudUploadOutlined";
import { Box, Button, IconButton, LinearProgress, Stack, Typography } from "@mui/material";
import { useMemo, useRef, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernTabs from "@/components/ModernTabs";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import {
  AUDIO_ACCEPT,
  IMAGE_ACCEPT,
  VIDEO_ACCEPT,
  uploadAudioFile,
  uploadImageFile,
  uploadVideoFile,
} from "./upload-helpers";

const IMAGE_MAX = 5 * 1024 * 1024;

function kindOf(file: File): "IMAGE" | "AUDIO" | "VIDEO" | null {
  if (file.type.startsWith("image/")) return "IMAGE";
  if (file.type.startsWith("audio/")) return "AUDIO";
  if (file.type.startsWith("video/")) return "VIDEO";
  return null;
}

function fmt(bytes: number): string {
  const u = ["B", "KB", "MB", "GB"];
  let n = bytes;
  let i = 0;
  while (n >= 1024 && i < u.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n.toFixed(i === 0 || n >= 10 ? 0 : 1)} ${u[i]}`;
}

type Mode = "single" | "bulk";

/**
 * MediaUploadDialog — the /teach/multimedia upload entry point (D-246). "Single"
 * accepts one image/audio/video; "Bulk" accepts many audio + image files (video
 * is one-at-a-time because of the Bunny TUS + encode-poll flow). Runs a
 * client-side pre-upload size check against remaining storage; the server's
 * assertStorageWithin stays the real gate. Every upload registers a MediaAsset.
 */
export default function MediaUploadDialog({
  open,
  onClose,
  onUploaded,
  remainingBytes,
  isAdmin,
}: {
  open: boolean;
  onClose: () => void;
  onUploaded: () => void;
  remainingBytes: number;
  isAdmin: boolean;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [mode, setMode] = useState<Mode>("single");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setFiles([]);
    setBusy(false);
    setPct(null);
    if (inputRef.current) inputRef.current.value = "";
  };
  const close = () => {
    if (busy) return;
    reset();
    onClose();
  };

  const totalBytes = useMemo(() => files.reduce((s, f) => s + f.size, 0), [files]);
  const overQuota = !isAdmin && totalBytes > remainingBytes;
  const oversizeImages = files.filter((f) => kindOf(f) === "IMAGE" && f.size > IMAGE_MAX);
  const bulkVideos = mode === "bulk" ? files.filter((f) => kindOf(f) === "VIDEO") : [];
  const unsupported = files.filter((f) => kindOf(f) === null);
  const canUpload =
    files.length > 0 &&
    !busy &&
    !overQuota &&
    oversizeImages.length === 0 &&
    unsupported.length === 0;

  const pickFiles = (list: FileList | null) => {
    if (!list) return;
    const arr = Array.from(list);
    setFiles(mode === "single" ? arr.slice(0, 1) : arr);
    // Let the same file be re-picked after being removed (input keeps its value).
    if (inputRef.current) inputRef.current.value = "";
  };

  const removeFile = (index: number) => setFiles((prev) => prev.filter((_, i) => i !== index));

  const uploadOne = async (file: File): Promise<boolean> => {
    const k = kindOf(file);
    try {
      if (k === "IMAGE") await uploadImageFile(file);
      else if (k === "AUDIO") await uploadAudioFile(file, null);
      else if (k === "VIDEO")
        await uploadVideoFile(file, {
          courseId: null,
          onProgress: setPct,
          onPhase: () => setPct(0),
          t,
        });
      else return false;
      return true;
    } catch {
      return false;
    }
  };

  const start = async () => {
    setBusy(true);
    // Bulk skips videos (owner's rule, surfaced as an info alert); single handles
    // whatever one file it has.
    const queue = mode === "bulk" ? files.filter((f) => kindOf(f) !== "VIDEO") : files;
    let ok = 0;
    let failed = 0;
    for (const f of queue) {
      const done = await uploadOne(f);
      if (done) ok += 1;
      else failed += 1;
      setPct(null);
    }
    setBusy(false);
    if (failed === 0) snackbar.success(t("teach.media.uploadDoneAll", { ok }));
    else snackbar.error(t("teach.media.uploadDoneSome", { ok, failed }));
    onUploaded();
    reset();
    onClose();
  };

  return (
    <ModernDialog
      open={open}
      onClose={close}
      maxWidth="sm"
      title={t("teach.media.uploadTitle")}
      icon={<CloudUploadOutlined />}
      footer={
        <>
          <ModernButton buttonVariant="ghost" onClick={close} disabled={busy}>
            {t("common.cancel")}
          </ModernButton>
          <Button variant="contained" onClick={start} disabled={!canUpload}>
            {busy ? t("teach.media.uploadBusy") : t("teach.media.uploadStart")}
          </Button>
        </>
      }
    >
      <Box>
        <ModernTabs<Mode>
          value={mode}
          onChange={(m) => {
            setMode(m);
            setFiles([]);
          }}
          fullWidth
          sx={{ mb: 2 }}
          items={[
            { value: "single", label: t("teach.media.uploadSingle"), disabled: busy },
            { value: "bulk", label: t("teach.media.uploadBulk"), disabled: busy },
          ]}
        />
        <input
          ref={inputRef}
          type="file"
          hidden
          multiple={mode === "bulk"}
          accept={
            mode === "bulk"
              ? `${IMAGE_ACCEPT},${AUDIO_ACCEPT}`
              : `${IMAGE_ACCEPT},${AUDIO_ACCEPT},${VIDEO_ACCEPT}`
          }
          onChange={(e) => pickFiles(e.target.files)}
        />
        <Box
          onClick={() => !busy && inputRef.current?.click()}
          sx={{
            border: "2px dashed",
            borderColor: "divider",
            borderRadius: 2,
            p: 3,
            textAlign: "center",
            cursor: busy ? "default" : "pointer",
            "&:hover": { borderColor: busy ? "divider" : "primary.main" },
          }}
        >
          <CloudUploadOutlined sx={{ fontSize: 40, color: "text.disabled", mb: 1 }} />
          <Typography variant="body2" color="text.secondary">
            {t("teach.media.uploadDrop")}
          </Typography>
          <Typography variant="caption" color="text.disabled" sx={{ display: "block" }}>
            {mode === "bulk" ? t("teach.media.uploadHintBulk") : t("teach.media.uploadHintSingle")}
          </Typography>
        </Box>

        {files.length > 0 ? (
          <Stack spacing={0.5} sx={{ mt: 2 }}>
            {files.map((f, i) => (
              <Stack
                key={i}
                direction="row"
                sx={{ justifyContent: "space-between", alignItems: "center", gap: 1 }}
              >
                <Typography variant="body2" noWrap sx={{ flex: 1 }} title={f.name}>
                  {f.name}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
                  {fmt(f.size)}
                </Typography>
                <IconButton
                  size="small"
                  aria-label={t("common.delete")}
                  onClick={() => removeFile(i)}
                  disabled={busy}
                  sx={{ flexShrink: 0 }}
                >
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Stack>
            ))}
            <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, fontWeight: 600 }}>
              {fmt(totalBytes)}
            </Typography>
          </Stack>
        ) : null}

        {overQuota ? (
          <ModernAlert severity="error" sx={{ mt: 2 }}>
            {t("teach.media.uploadOverQuota", {
              size: fmt(totalBytes),
              remaining: fmt(Math.max(0, remainingBytes)),
            })}
          </ModernAlert>
        ) : null}
        {oversizeImages.map((f) => (
          <ModernAlert key={f.name} severity="warning" sx={{ mt: 1 }}>
            {t("teach.media.uploadImageTooBig", { name: f.name })}
          </ModernAlert>
        ))}
        {unsupported.map((f) => (
          <ModernAlert key={f.name} severity="warning" sx={{ mt: 1 }}>
            {t("teach.media.uploadUnsupported", { name: f.name })}
          </ModernAlert>
        ))}
        {bulkVideos.map((f) => (
          <ModernAlert key={f.name} severity="info" sx={{ mt: 1 }}>
            {t("teach.media.uploadVideoInBulk", { name: f.name })}
          </ModernAlert>
        ))}
        {busy && pct !== null ? (
          <LinearProgress variant="determinate" value={pct} sx={{ mt: 2 }} />
        ) : null}
        {busy && pct === null ? <LinearProgress sx={{ mt: 2 }} /> : null}
      </Box>
    </ModernDialog>
  );
}
