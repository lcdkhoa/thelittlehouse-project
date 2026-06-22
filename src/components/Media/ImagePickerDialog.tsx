"use client";

import { Close, CloudUploadOutlined, LinkOutlined } from "@mui/icons-material";
import {
  Box,
  Button,
  CircularProgress,
  IconButton,
  LinearProgress,
  Tab,
  Tabs,
  Typography,
} from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import { useRef, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";

export interface PickedImage {
  url: string;
  alt: string;
  caption: string;
}

/**
 * Image picker dialog — Upload tab (drag/drop or pick → Cloudinary on confirm)
 * or URL tab, with a live preview. MUI port of the retired MDX editor dialog
 * (logic preserved). Set `withMeta` to collect alt/caption (block editor);
 * leave off for a plain URL pick (cover image).
 */
export default function ImagePickerDialog({
  open,
  onClose,
  onSelect,
  withMeta = false,
  confirmLabel,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (image: PickedImage) => void;
  withMeta?: boolean;
  confirmLabel?: string;
}) {
  const { t } = useTranslation();
  const resolvedConfirmLabel = confirmLabel ?? t("editor.image.insert");
  const [tab, setTab] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [directUrl, setDirectUrl] = useState("");
  const [alt, setAlt] = useState("");
  const [caption, setCaption] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setTab(0);
    setUploading(false);
    setError("");
    setDirectUrl("");
    setAlt("");
    setCaption("");
    setFile(null);
    setPreview("");
    setDragOver(false);
  };

  const close = () => {
    reset();
    onClose();
  };

  const pickFile = (f: File) => {
    if (!f.type.startsWith("image/")) {
      setError(t("editor.image.invalidFile"));
      return;
    }
    setFile(f);
    setError("");
    const reader = new FileReader();
    reader.onload = (ev) => setPreview(ev.target?.result as string);
    reader.readAsDataURL(f);
  };

  const upload = async (): Promise<string | null> => {
    if (!file) return null;
    setUploading(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/media/upload-image", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error ?? t("editor.image.uploadError"));
        return null;
      }
      return json.data.url as string;
    } catch {
      setError(t("editor.image.uploadErrorNetwork"));
      return null;
    } finally {
      setUploading(false);
    }
  };

  const confirm = async () => {
    const url = tab === 0 ? await upload() : directUrl.trim();
    if (!url) return;
    onSelect({ url, alt, caption });
    close();
  };

  const canSubmit = tab === 0 ? !!file : !!directUrl.trim();

  return (
    <ModernDialog
      open={open}
      onClose={() => {
        if (!uploading) close();
      }}
      maxWidth="sm"
      title={t("editor.image.title")}
      icon={<CloudUploadOutlined />}
      footer={
        <>
          <Button onClick={close} disabled={uploading}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="contained"
            onClick={confirm}
            disabled={!canSubmit || uploading}
            startIcon={uploading ? <CircularProgress size={16} color="inherit" /> : undefined}
          >
            {uploading ? t("editor.image.uploading") : resolvedConfirmLabel}
          </Button>
        </>
      }
    >
      <Box>
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v)}
          sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}
        >
          <Tab
            icon={<CloudUploadOutlined fontSize="small" />}
            iconPosition="start"
            label={t("editor.image.tabUpload")}
          />
          <Tab
            icon={<LinkOutlined fontSize="small" />}
            iconPosition="start"
            label={t("editor.image.tabUrl")}
          />
        </Tabs>

        {tab === 0 ? (
          <Box>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => e.target.files?.[0] && pickFile(e.target.files[0])}
            />
            {!file ? (
              <Box
                onClick={() => inputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) pickFile(f);
                }}
                sx={{
                  border: "2px dashed",
                  borderColor: dragOver ? "primary.main" : "divider",
                  borderRadius: 2,
                  p: 3,
                  textAlign: "center",
                  cursor: "pointer",
                  bgcolor: dragOver ? "action.hover" : "transparent",
                  "&:hover": { borderColor: "primary.main", bgcolor: "action.hover" },
                }}
              >
                <CloudUploadOutlined sx={{ fontSize: 40, color: "text.disabled", mb: 1 }} />
                <Typography variant="body2" color="text.secondary">
                  {t("editor.image.dropzone")}
                </Typography>
                <Typography variant="caption" color="text.disabled">
                  PNG, JPG, WEBP, GIF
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
                  border: "1px solid",
                  borderColor: "divider",
                }}
              >
                <Typography
                  variant="body2"
                  noWrap
                  sx={{ flex: 1, fontWeight: 600 }}
                  title={file.name}
                >
                  {file.name}
                </Typography>
                <IconButton
                  size="small"
                  onClick={() => {
                    setFile(null);
                    setPreview("");
                    if (inputRef.current) inputRef.current.value = "";
                  }}
                  disabled={uploading}
                >
                  <Close fontSize="small" />
                </IconButton>
              </Box>
            )}
            {uploading ? <LinearProgress sx={{ mt: 2, borderRadius: 1 }} /> : null}
          </Box>
        ) : (
          <ModernTextField
            label={t("editor.image.urlLabel")}
            placeholder="https://…"
            value={directUrl}
            onChange={(e) => {
              setDirectUrl(e.target.value);
              setPreview(e.target.value);
            }}
            fullWidth
            size="small"
          />
        )}

        {error ? (
          <Box sx={{ mt: 2 }}>
            <ModernAlert severity="error">{error}</ModernAlert>
          </Box>
        ) : null}

        {preview ? (
          <Box
            sx={{
              mt: 2,
              borderRadius: 2,
              overflow: "hidden",
              border: "1px solid",
              borderColor: "divider",
              maxHeight: 200,
              display: "flex",
              justifyContent: "center",
              bgcolor: "background.body",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={preview}
              alt="preview"
              style={{ maxHeight: 200, maxWidth: "100%", objectFit: "contain" }}
            />
          </Box>
        ) : null}

        {withMeta ? (
          <Box sx={{ mt: 2.5, display: "flex", flexDirection: "column", gap: 1.5 }}>
            <ModernTextField
              label={t("editor.image.altLabel")}
              value={alt}
              onChange={(e) => setAlt(e.target.value)}
              fullWidth
              size="small"
            />
            <ModernTextField
              label={t("editor.image.captionLabel")}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              fullWidth
              size="small"
              kind="textarea"
              minRows={2}
            />
          </Box>
        ) : null}
      </Box>
    </ModernDialog>
  );
}
