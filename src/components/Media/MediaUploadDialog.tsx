"use client";

import { AlertCircleIcon, CheckCircleIcon, UploadIcon, XIcon } from "@/components/icons";
import {
  Box,
  Button,
  CircularProgress,
  IconButton,
  LinearProgress,
  Stack,
  Typography,
} from "@mui/material";
import { useMemo, useRef, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernTabs from "@/components/ModernTabs";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { IMAGE_MAX_BYTES, compressImageIfNeeded } from "@/lib/image-compress";
import {
  AUDIO_ACCEPT,
  IMAGE_ACCEPT,
  VIDEO_ACCEPT,
  uploadAudioFile,
  uploadImageFile,
  uploadVideoFile,
} from "./upload-helpers";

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
type FileStatus = "uploading" | "done" | "error";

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
  // Per-file status during a run, keyed by the file's index in `files`.
  const [statuses, setStatuses] = useState<Record<number, FileStatus>>({});
  const inputRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setFiles([]);
    setBusy(false);
    setPct(null);
    setStatuses({});
    if (inputRef.current) inputRef.current.value = "";
  };
  const close = () => {
    if (busy) return;
    reset();
    onClose();
  };

  const totalBytes = useMemo(() => files.reduce((s, f) => s + f.size, 0), [files]);
  const overQuota = !isAdmin && totalBytes > remainingBytes;
  const oversizeImages = files.filter((f) => kindOf(f) === "IMAGE" && f.size > IMAGE_MAX_BYTES);
  const bulkVideos = mode === "bulk" ? files.filter((f) => kindOf(f) === "VIDEO") : [];
  const unsupported = files.filter((f) => kindOf(f) === null);
  const canUpload =
    files.length > 0 &&
    !busy &&
    !overQuota &&
    oversizeImages.length === 0 &&
    unsupported.length === 0;

  const pickFiles = async (list: FileList | null) => {
    if (!list) return;
    const picked = Array.from(list);
    // Nén NGAY khi chọn, không phải lúc gửi: con số hiện trên hàng, phép cộng
    // dung lượng và cảnh báo "ảnh quá lớn" đều phải nói về tệp SẼ ĐƯỢC GỬI.
    // Nén lúc gửi thì người dùng bị chặn bởi một con số không còn đúng nữa.
    const arr = await Promise.all(picked.map((f) => compressImageIfNeeded(f)));
    setFiles(mode === "single" ? arr.slice(0, 1) : arr);
    setStatuses({});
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
    setStatuses({});
    let ok = 0;
    let failed = 0;
    // Iterate by original index so per-file status maps back to the rendered row.
    // Bulk skips videos (owner's rule, surfaced as an info alert) — they get no
    // status marker; single handles whatever one file it has.
    for (let i = 0; i < files.length; i += 1) {
      const f = files[i];
      if (mode === "bulk" && kindOf(f) === "VIDEO") continue;
      setStatuses((s) => ({ ...s, [i]: "uploading" }));
      const done = await uploadOne(f);
      setStatuses((s) => ({ ...s, [i]: done ? "done" : "error" }));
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
      icon={<UploadIcon />}
      footer={
        <>
          <ModernButton buttonVariant="ghost" onClick={close} disabled={busy}>
            {t("common.cancel")}
          </ModernButton>
          <Button
            variant="contained"
            onClick={start}
            disabled={!canUpload}
            loading={busy}
            loadingPosition="start"
          >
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
          onChange={(e) => void pickFiles(e.target.files)}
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
          <UploadIcon size={40} sx={{ color: "text.disabled", mb: 1 }} />
          <Typography variant="body2" color="text.secondary">
            {t("teach.media.uploadDrop")}
          </Typography>
          <Typography variant="caption" color="text.disabled" sx={{ display: "block" }}>
            {mode === "bulk" ? t("teach.media.uploadHintBulk") : t("teach.media.uploadHintSingle")}
          </Typography>
        </Box>

        {files.length > 0 ? (
          <Stack spacing={0.5} sx={{ mt: 2 }}>
            {files.map((f, i) => {
              const st = statuses[i];
              return (
                <Stack
                  key={i}
                  direction="row"
                  sx={{ justifyContent: "space-between", alignItems: "center", gap: 1 }}
                >
                  {/* Left status marker (only once a run has started for this row). */}
                  <Box
                    sx={{
                      width: 18,
                      height: 18,
                      flexShrink: 0,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {st === "uploading" ? (
                      <CircularProgress size={14} />
                    ) : st === "done" ? (
                      <CheckCircleIcon size={16} sx={{ color: "success.main" }} />
                    ) : st === "error" ? (
                      <AlertCircleIcon size={16} sx={{ color: "error.main" }} />
                    ) : null}
                  </Box>
                  <Typography
                    variant="body2"
                    noWrap
                    sx={{ flex: 1, color: st === "done" ? "text.secondary" : "text.primary" }}
                    title={f.name}
                  >
                    {f.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
                    {fmt(f.size)}
                  </Typography>
                  {/* X only before a run — hidden once uploading/done to avoid clutter. */}
                  {!busy && !st ? (
                    <IconButton
                      size="small"
                      aria-label={t("common.delete")}
                      onClick={() => removeFile(i)}
                      sx={{ flexShrink: 0 }}
                    >
                      <XIcon size={20} />
                    </IconButton>
                  ) : (
                    <Box sx={{ width: 30, flexShrink: 0 }} />
                  )}
                </Stack>
              );
            })}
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
