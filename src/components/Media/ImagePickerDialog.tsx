"use client";

import { ExternalLinkIcon, FolderIcon, UploadIcon, XIcon } from "@/components/icons";
import {
  Box,
  Button,
  CircularProgress,
  IconButton,
  LinearProgress,
  Typography,
} from "@mui/material";
import ModernTabs from "@/components/ModernTabs";
import ModernTextField from "@/components/ModernTextField";
import { useRef, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";
import { compressImageIfNeeded } from "@/lib/image-compress";
import { serverErrorText } from "@/lib/resolve-field-error";
import MediaLibraryPicker from "./MediaLibraryPicker";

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
 *
 * `uploadEndpoint` defaults to the teacher media route; profile avatar passes
 * `/api/account/avatar` so students can upload too (media route is 403 for them).
 * Set `showLibrary={false}` when the media library is not applicable (e.g. avatar).
 */
export default function ImagePickerDialog({
  open,
  onClose,
  onSelect,
  withMeta = false,
  confirmLabel,
  uploadEndpoint = "/api/media/upload-image",
  showLibrary = true,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (image: PickedImage) => void;
  withMeta?: boolean;
  confirmLabel?: string;
  /** POST multipart endpoint that returns `{ success, data: { url } }`. */
  uploadEndpoint?: string;
  /** When false, only Upload + URL tabs are shown. */
  showLibrary?: boolean;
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
  const [libraryUrl, setLibraryUrl] = useState("");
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
    setLibraryUrl("");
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
      // Nén trước khi gửi — đây là đường chèn ảnh chính của editor và ảnh bìa,
      // nơi ảnh chụp điện thoại (3–8 MB) tới thẳng từ máy người dùng. Không nén
      // thì trần 4 MB biến thành "không dùng được ảnh của mình".
      const prepared = await compressImageIfNeeded(file);
      const fd = new FormData();
      fd.append("file", prepared);
      const res = await fetch(uploadEndpoint, { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok || !json.success) {
        // Temporary until this dialog is retrofitted to useFormErrors (Phase 2+).
        // handleApiError now returns i18n keys — never show the raw key.
        setError(serverErrorText(t, json.error, t("editor.image.uploadError")));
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
    const url =
      tab === 0 ? await upload() : tab === 1 ? directUrl.trim() : showLibrary ? libraryUrl : null;
    if (!url) return;
    onSelect({ url, alt, caption });
    close();
  };

  const canSubmit =
    tab === 0 ? !!file : tab === 1 ? !!directUrl.trim() : showLibrary && !!libraryUrl;

  const tabItems = [
    {
      value: 0,
      label: t("editor.image.tabUpload"),
      icon: <UploadIcon />,
    },
    {
      value: 1,
      label: t("editor.image.tabUrl"),
      icon: <ExternalLinkIcon />,
    },
    ...(showLibrary
      ? [
          {
            value: 2,
            label: t("editor.image.tabLibrary"),
            icon: <FolderIcon />,
          },
        ]
      : []),
  ];

  return (
    <ModernDialog
      open={open}
      onClose={() => {
        if (!uploading) close();
      }}
      maxWidth="sm"
      title={t("editor.image.title")}
      icon={<UploadIcon />}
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
        <ModernTabs value={tab} onChange={setTab} fullWidth sx={{ mb: 2 }} items={tabItems} />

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
                <UploadIcon size={40} sx={{ color: "text.disabled", mb: 1 }} />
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
                  <XIcon size={20} data-testid="x-icon" />
                </IconButton>
              </Box>
            )}
            {uploading ? <LinearProgress sx={{ mt: 2, borderRadius: 1 }} /> : null}
          </Box>
        ) : tab === 1 ? (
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
        ) : showLibrary ? (
          <MediaLibraryPicker
            kind="IMAGE"
            onPick={(a) => {
              setLibraryUrl(a.url);
              setPreview(a.url);
            }}
          />
        ) : null}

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
