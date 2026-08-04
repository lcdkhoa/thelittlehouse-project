"use client";

import IntegrationInstructionsOutlinedIcon from "@mui/icons-material/IntegrationInstructionsOutlined";
import { Button, Stack, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { EMBED_ALLOWLIST } from "@/configs/embed-allowlist";
import { useTranslation } from "@/contexts/LocaleContext";
import { resolveEmbedSource } from "@/lib/embed-source";

/**
 * Dán URL nội dung ngoài. Lỗi "ngoài allowlist" là lỗi của ĐÚNG MỘT Ô nên báo ở
 * TẦNG FIELD (viền đỏ + helper text), không toast — chuẩn báo lỗi 3 tầng
 * (D-317→D-324). Nút chèn KHÔNG disable: disable sẽ giấu mất ô nào sai.
 */
export default function EmbedUrlDialog({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (v: { url: string; title: string; caption: string }) => void;
}) {
  const { t } = useTranslation();
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setUrl("");
      setTitle("");
      setCaption("");
      setUrlError(null);
    }
  }, [open]);

  const allowedList = EMBED_ALLOWLIST.filter((s) => s.verified)
    .map((s) => s.label)
    .join(", ");

  const submit = () => {
    const resolved = resolveEmbedSource(url.trim());
    if (!resolved) {
      setUrlError(t("editor.embed.blocked"));
      return;
    }
    onSelect({ url: resolved.embedUrl, title: title.trim(), caption: caption.trim() });
    onClose();
  };

  return (
    <ModernDialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      title={t("editor.embed.dialogTitle")}
      icon={<IntegrationInstructionsOutlinedIcon />}
      footer={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button variant="contained" onClick={submit}>
            {t("editor.embed.insert")}
          </Button>
        </>
      }
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        <ModernTextField
          id="embed-url"
          label={t("editor.embed.urlLabel")}
          placeholder="https://phet.colorado.edu/sims/html/…"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            // Đã đỏ thì re-validate ngay khi gõ (D-317→D-324).
            if (urlError) setUrlError(null);
          }}
          error={Boolean(urlError)}
          helperText={urlError ?? undefined}
          required
          fullWidth
          autoFocus
        />
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {t("editor.embed.allowedHint").replace("{list}", allowedList)}
        </Typography>
        <ModernTextField
          id="embed-title"
          label={t("editor.embed.titleLabel")}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          fullWidth
        />
        <ModernTextField
          id="embed-caption"
          label={t("editor.embed.captionLabel")}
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
