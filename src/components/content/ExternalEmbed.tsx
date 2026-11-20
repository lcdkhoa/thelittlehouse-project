"use client";

import { ExternalLinkIcon } from "@/components/icons";
import { Box, Button, Chip, Link as MuiLink, Stack, Typography } from "@mui/material";
import { useState } from "react";
import { EMBED_SANDBOX_BASE } from "@/configs/embed-allowlist";
import { useTranslation } from "@/contexts/LocaleContext";
import { resolveEmbedSource } from "@/lib/embed-source";
import { safeHref } from "@/utils/safe-href";

/**
 * Khối nhúng nội dung ngoài — dùng CHUNG cho NodeView của editor và renderer
 * của học sinh (renderDoc), giống cặp VideoNode/VideoEmbed.
 *
 * Fail-closed: allowlist được kiểm tại thời điểm RENDER, không tin attrs đã lưu.
 * Nguồn bị gỡ khỏi allowlist ⇒ mọi bài giảng đang dùng tự hạ xuống thẻ link,
 * không cần migration; đồng thời phủ luôn đường course backup/restore và import
 * (spec 2026-08-04 §6.3).
 */
export default function ExternalEmbed({
  url,
  title,
  caption,
}: {
  url: string;
  title?: string;
  caption?: string;
}) {
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState(false);
  const resolved = resolveEmbedSource(url);

  const href = safeHref(url);
  const externalLink =
    href === "#" ? null : (
      <MuiLink
        href={href}
        target="_blank"
        rel="noopener noreferrer nofollow"
        variant="caption"
        sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}
      >
        <ExternalLinkIcon size={14} />
        {t("editor.embed.openNewTab")}
      </MuiLink>
    );

  // Nguồn không hợp lệ / chưa xác minh ⇒ thẻ link, không tệ hơn hiện trạng của
  // giáo viên (link trần), và KHÔNG BAO GIỜ thành iframe.
  if (!resolved) {
    return (
      <Box
        component="figure"
        sx={{
          my: 4,
          mx: 0,
          p: 2,
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 1,
        }}
      >
        <Typography variant="body2" sx={{ fontWeight: 600, wordBreak: "break-all" }}>
          {title || url}
        </Typography>
        <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 0.5 }}>
          {t("editor.embed.blocked")}
        </Typography>
        {externalLink ? <Box sx={{ mt: 1 }}>{externalLink}</Box> : null}
      </Box>
    );
  }

  const { source, embedUrl } = resolved;
  const host = new URL(embedUrl).hostname;
  const sandbox = [...EMBED_SANDBOX_BASE, ...(source.sandboxExtra ?? [])].join(" ");

  return (
    <Box component="figure" sx={{ my: 4, mx: 0, width: "100%" }}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1.5, flexWrap: "wrap" }}>
        <Chip size="small" variant="outlined" color="primary" label={source.label} />
        {/* Nhãn nguồn LUÔN hiển thị: minh bạch + chống phishing (spec §3.1). */}
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {t("editor.embed.sourceLabel").replace("{host}", host)}
        </Typography>
        {externalLink ? <Box sx={{ ml: "auto" }}>{externalLink}</Box> : null}
      </Stack>
      <Box
        sx={{
          position: "relative",
          width: "100%",
          paddingBottom: `${100 / source.aspectRatio}%`,
          borderRadius: 1,
          overflow: "hidden",
          border: "1px solid",
          borderColor: "divider",
          bgcolor: "action.hover",
        }}
      >
        {loaded ? (
          <Box
            component="iframe"
            src={embedUrl}
            title={title || source.label}
            sandbox={sandbox}
            referrerPolicy="no-referrer"
            allowFullScreen
            loading="lazy"
            sx={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: "none" }}
          />
        ) : (
          <Stack
            sx={{
              position: "absolute",
              inset: 0,
              alignItems: "center",
              justifyContent: "center",
              gap: 1.5,
              p: 2,
            }}
          >
            <Typography variant="body2" sx={{ fontWeight: 600, textAlign: "center" }}>
              {title || source.label}
            </Typography>
            {/* Click-to-load: một sim PhET nặng 5–20MB; không tự tải (spec §7). */}
            <Button variant="contained" size="small" onClick={() => setLoaded(true)}>
              {t("editor.embed.load")}
            </Button>
          </Stack>
        )}
      </Box>
      {caption ? (
        <Box component="figcaption" sx={{ mt: 2, textAlign: "center" }}>
          <Typography variant="caption" sx={{ fontStyle: "italic", color: "text.secondary" }}>
            {caption}
          </Typography>
        </Box>
      ) : null}
    </Box>
  );
}
