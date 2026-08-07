"use client";

import { HeadphonesIcon } from "@/components/icons";
import { Box, Button, Stack } from "@mui/material";
import { useEffect, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { serverErrorMessage } from "@/lib/resolve-field-error";

const AUDIO_EXT = /\.(mp3|m4a|wav|ogg)(\?.*)?$/i;
const AUDIO_ACCEPT = "audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/ogg";

/**
 * Audio source dialog (D-192): upload a file to R2 (presigned PUT) or paste a
 * direct audio link (.mp3/.m4a/.wav/.ogg). Mirrors VideoUrlDialog's shell.
 * External embeds are intentionally unsupported (they lack a JS media API, which
 * would break in-audio checkpoints / anti-seek).
 */
export default function AudioSourceDialog({
  open,
  onClose,
  onSelect,
  initialUrl = "",
  courseId,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (url: string) => void;
  initialUrl?: string;
  courseId?: string;
}) {
  const { t } = useTranslation();
  const [url, setUrl] = useState(initialUrl);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setUrl(initialUrl);
      setError(null);
    }
  }, [open, initialUrl]);

  const linkValid = AUDIO_EXT.test(url.trim());

  const handleFile = async (file: File) => {
    setUploading(true);
    setError(null);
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
      onSelect(json.data.publicUrl);
      onClose();
    } catch (e) {
      setError(serverErrorMessage(t, e, t("editor.audio.uploadError")));
    } finally {
      setUploading(false);
    }
  };

  return (
    <ModernDialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      title={t("editor.audio.title")}
      icon={<HeadphonesIcon />}
      footer={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button
            variant="contained"
            disabled={!linkValid || uploading}
            onClick={() => {
              onSelect(url.trim());
              onClose();
            }}
          >
            {t("editor.audio.insert")}
          </Button>
        </>
      }
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        {/* Spinner beside the verb (D-347/D5): an upload is the slowest thing in
            this dialog and the label swap alone was easy to miss. */}
        <Button component="label" variant="outlined" loading={uploading} loadingPosition="start">
          {uploading ? t("editor.audio.uploading") : t("editor.audio.uploadButton")}
          <input
            type="file"
            hidden
            accept={AUDIO_ACCEPT}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
            }}
          />
        </Button>
        <ModernTextField
          label={t("editor.audio.urlLabel")}
          placeholder="https://…/audio.mp3"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          fullWidth
        />
        {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
        {url.trim() && !linkValid ? (
          <ModernAlert severity="warning">{t("editor.audio.invalidUrl")}</ModernAlert>
        ) : null}
        <Box sx={{ minHeight: 4 }} />
      </Stack>
    </ModernDialog>
  );
}
