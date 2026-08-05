"use client";

import { Box, IconButton, Stack, Typography } from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernDropzone from "@/components/ModernDropzone";
import ModernField from "@/components/ModernField";
import { FileIcon, TrashIcon } from "@/components/icons";
import { useOwnerLimit } from "@/contexts/OwnerEntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { tokens } from "@/styles/color";

interface AttachmentDto {
  id: string;
  name: string;
  fileName: string;
  mime: string;
  sizeBytes: number;
  lessonId: string | null;
}

/**
 * Quản lý tệp đính kèm cho MỘT phạm vi (D-329): `lessonId` = bài học, `null` =
 * cấp khoá học. Cùng một component dùng cho cả panel trong LessonEditor và
 * drawer "Tệp của khoá học" trong CourseEditor — không fork.
 *
 * Upload 3 bước, CỐ Ý không proxy bits qua server:
 *   1. POST …/attachments/upload-url  → presigned PUT
 *   2. PUT thẳng lên R2               → bits không đi qua serverless function
 *   3. POST …/attachments             → server xác nhận object có thật rồi ghi row
 * Bước 3 thất bại thì row không sinh ra ⇒ không có bản ghi mồ côi ăn quota (đổi
 * lại là bits mồ côi trên R2, xem "Nợ kỹ thuật" trong plan).
 *
 * Hạn mức MB đọc bằng `useOwnerLimit` — tier của CHỦ KHOÁ, không phải actor
 * (D-219). Một co-teacher gói free trong khoá Ultra phải thấy 200 MB, vì đó là
 * con số server sẽ chấp nhận; dùng `useLimit` của actor sẽ hiện 10 MB rồi chặn
 * oan ngay ở client.
 */
export default function AttachmentManager({
  courseId,
  lessonId,
}: {
  courseId: string;
  lessonId: string | null;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const maxMb = useOwnerLimit("lesson_attachment_max_mb");
  const [files, setFiles] = useState<AttachmentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const { fieldProps, formError, formErrorProps, clearField, applyError } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    idPrefix: "attachments",
    fallbacks: {
      form: t("teach.attachments.uploadFailed"),
      system: t("teach.attachments.uploadFailed"),
    },
  });

  const scope = lessonId ?? "course";

  const load = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/courses/${courseId}/attachments?lessonId=${encodeURIComponent(scope)}`,
      );
      const json = await res.json();
      // Đề phòng response không đúng khuôn (mock lỏng lẻo ở nơi gọi khác, hay
      // API đổi hình dạng) — không tin thẳng `json.data.attachments` là mảng.
      if (res.ok && json.success && Array.isArray(json.data?.attachments)) {
        setFiles(json.data.attachments);
      }
    } catch {
      // Danh sách không tải được không nên chặn cả trình soạn bài; dropzone vẫn dùng được.
    } finally {
      setLoading(false);
    }
  }, [courseId, scope]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setUploading(true);
    clearField("file");
    try {
      for (const file of Array.from(list)) {
        // 1. Presign.
        const presignRes = await fetch(`/api/courses/${courseId}/attachments/upload-url`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName: file.name,
            contentType: file.type,
            size: file.size,
            lessonId,
          }),
        });
        const presign = await presignRes.json();
        if (!presignRes.ok || !presign.success) {
          // KHÔNG được vứt body lỗi — đó chính là lớp bug D-317→D-324.
          applyError(presign, presignRes.status);
          break;
        }

        // 2. PUT thẳng lên R2.
        const put = await fetch(presign.data.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type },
          body: file,
        });
        if (!put.ok) {
          // Object chưa tồn tại ⇒ CỐ Ý không gọi register: thà không có gì còn
          // hơn một row trỏ vào object rỗng.
          snackbar.error(t("teach.attachments.uploadFailed"));
          break;
        }

        // 3. Register.
        const regRes = await fetch(`/api/courses/${courseId}/attachments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key: presign.data.key,
            fileName: file.name,
            name: file.name,
            mime: file.type,
            sizeBytes: file.size,
            lessonId,
          }),
        });
        const reg = await regRes.json();
        if (!regRes.ok || !reg.success) {
          applyError(reg, regRes.status);
          break;
        }
        setFiles((prev) => [...prev, reg.data.attachment]);
      }
    } finally {
      setUploading(false);
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm(t("teach.attachments.deleteConfirm"))) return;
    try {
      const res = await fetch(`/api/attachments/${id}`, { method: "DELETE" });
      if (res.ok) setFiles((prev) => prev.filter((f) => f.id !== id));
      else snackbar.error(t("teach.attachments.uploadFailed"));
    } catch {
      snackbar.error(t("teach.attachments.uploadFailed"));
    }
  };

  return (
    <Box>
      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.25 }}>
        {lessonId ? t("teach.attachments.lessonTitle") : t("teach.attachments.courseTitle")}
      </Typography>
      <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mb: 1.5 }}>
        {t("teach.attachments.description")}
      </Typography>

      {formError ? (
        <ModernAlert severity="error" sx={{ mb: 1.5 }} {...formErrorProps}>
          {formError}
        </ModernAlert>
      ) : null}

      <ModernField {...fieldProps("file")}>
        <ModernDropzone
          onFiles={(list) => void handleFiles(list)}
          busy={uploading}
          disabled={uploading}
          label={uploading ? t("teach.attachments.uploading") : t("teach.attachments.add")}
          hint={t("teach.attachments.hint", { size: maxMb })}
        />
      </ModernField>

      {!loading && files.length === 0 ? (
        <Typography variant="body2" sx={{ color: "text.secondary", mt: 1.5 }}>
          {t("teach.attachments.empty")}
        </Typography>
      ) : null}

      <Stack sx={{ gap: 0.5, mt: 1.5 }}>
        {files.map((f) => (
          <Stack
            key={f.id}
            direction="row"
            sx={{
              alignItems: "center",
              gap: 1,
              px: 1.25,
              py: 0.75,
              borderRadius: `${tokens.radius.sm}px`,
              bgcolor: "action.hover",
            }}
          >
            <FileIcon size={18} sx={{ color: "text.secondary" }} />
            <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap>
              {f.name}
            </Typography>
            <IconButton
              size="small"
              color="error"
              aria-label={t("common.delete")}
              onClick={() => void remove(f.id)}
            >
              <TrashIcon size={16} />
            </IconButton>
          </Stack>
        ))}
      </Stack>
    </Box>
  );
}
