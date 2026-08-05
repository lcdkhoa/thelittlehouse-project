"use client";

import { Box, Link as MuiLink, Stack, Typography } from "@mui/material";
import { DownloadIcon, FileIcon, LockIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { attachmentLabel, attachmentTone, formatSize } from "@/lib/attachment-display";
import type { AttachmentTone } from "@/lib/attachment-display";
import { tokens } from "@/styles/color";
import type { PlayerAttachment } from "@/utils/get-course-player";

const TONE_COLOR: Record<AttachmentTone, string> = {
  pdf: "error.main",
  doc: "info.main",
  sheet: "success.main",
  slides: "secondary.main",
  archive: "warning.main",
  image: "primary.main",
  plain: "text.secondary",
};

/**
 * Danh sách tệp tải về ở tab "Tệp" của rail phải (D-329). Hai nhóm theo quyết
 * định owner: tệp của bài đang xem, rồi tệp của cả khoá.
 *
 * Mỗi link trỏ tới /api/attachments/<id>/download — KHÔNG bao giờ trỏ thẳng R2.
 * Route đó kiểm quyền rồi mới 302 sang URL đã ký, nên một link bị copy ra ngoài
 * cũng vô dụng với người không có quyền.
 */
export default function AttachmentList({
  lessonFiles,
  courseFiles,
  locked = false,
}: {
  lessonFiles: PlayerAttachment[];
  courseFiles: PlayerAttachment[];
  locked?: boolean;
}) {
  const { t } = useTranslation();

  // Chương bị khoá thì tệp cũng khoá — nhưng phải nói vì sao. Hiện "chưa có tệp
  // nào" ở đây là nói dối: tệp có, chỉ chưa tới lúc.
  if (locked) {
    return (
      <Box sx={{ textAlign: "center", color: "text.secondary", py: 4, px: 1 }}>
        <LockIcon size={40} sx={{ color: "text.disabled", mb: 1 }} />
        <Typography variant="body2" sx={{ maxWidth: "26ch", mx: "auto" }}>
          {t("courses.notes.filesLocked")}
        </Typography>
      </Box>
    );
  }

  if (lessonFiles.length === 0 && courseFiles.length === 0) {
    return (
      <Box sx={{ textAlign: "center", color: "text.secondary", py: 4, px: 1 }}>
        <FileIcon size={40} sx={{ color: "text.disabled", mb: 1 }} />
        <Typography variant="body2" sx={{ maxWidth: "24ch", mx: "auto" }}>
          {t("courses.notes.filesEmpty")}
        </Typography>
      </Box>
    );
  }

  return (
    <Stack sx={{ gap: 2 }}>
      {lessonFiles.length > 0 ? (
        <Group title={t("courses.notes.filesLesson")} files={lessonFiles} />
      ) : null}
      {courseFiles.length > 0 ? (
        <Group title={t("courses.notes.filesCourse")} files={courseFiles} />
      ) : null}
    </Stack>
  );
}

function Group({ title, files }: { title: string; files: PlayerAttachment[] }) {
  return (
    <Box>
      <Typography
        variant="caption"
        sx={{ fontWeight: 700, color: "text.secondary", display: "block", mb: 0.75 }}
      >
        {title}
      </Typography>
      <Stack sx={{ gap: 0.5 }}>
        {files.map((f) => (
          <Row key={f.id} file={f} />
        ))}
      </Stack>
    </Box>
  );
}

function Row({ file }: { file: PlayerAttachment }) {
  const { t } = useTranslation();
  return (
    <MuiLink
      href={`/api/attachments/${file.id}/download`}
      underline="none"
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        px: 1.25,
        py: 0.85,
        borderRadius: `${tokens.radius.sm}px`,
        bgcolor: "action.hover",
        color: "text.primary",
        "&:hover": { bgcolor: "action.selected" },
      }}
    >
      <Box
        aria-hidden
        sx={{
          width: 28,
          height: 28,
          flexShrink: 0,
          display: "grid",
          placeItems: "center",
          borderRadius: `${tokens.radius.xs}px`,
          bgcolor: "background.paper",
          color: TONE_COLOR[attachmentTone(file.mime)],
          fontSize: 8.5,
          fontWeight: 700,
        }}
      >
        {attachmentLabel(file.mime, file.fileName)}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
          {file.name}
        </Typography>
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {formatSize(file.sizeBytes, t)}
        </Typography>
      </Box>
      <DownloadIcon size={16} sx={{ color: "text.secondary", flexShrink: 0 }} />
    </MuiLink>
  );
}
