"use client";

import {
  Box,
  CircularProgress,
  IconButton,
  Link as MuiLink,
  Stack,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDropzone from "@/components/ModernDropzone";
import ModernField from "@/components/ModernField";
import ModernTabs from "@/components/ModernTabs";
import ModernTextField from "@/components/ModernTextField";
import { DownloadIcon, PencilIcon, TrashIcon } from "@/components/icons";
import { useOwnerLimit } from "@/contexts/OwnerEntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { attachmentLabel, attachmentTone, formatSize } from "@/lib/attachment-display";
import type { AttachmentTone } from "@/lib/attachment-display";
import type { Translator } from "@/i18n";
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
 *
 * D-331: khi đang soạn MỘT bài (`lessonId` khác null), thêm thẻ phạm vi thứ hai
 * chỉ đọc hiện tệp cấp khoá — tệp đó hiện ở MỌI bài, nên giáo viên cần thấy
 * ngay đây để khỏi tải trùng một bản đề cương vào từng bài. Ở phạm vi khoá thì
 * không cần thẻ vì danh sách chính đã là nó rồi.
 */
export default function AttachmentManager({
  courseId,
  lessonId,
  onChanged,
}: {
  courseId: string;
  lessonId: string | null;
  /**
   * Gọi sau MỖI lần dữ liệu tệp đổi thật. Cha (CourseFileHub) dùng để tải lại
   * lưới + thanh dung lượng, vì hai component giữ hai bản danh sách riêng và
   * bản của cha sẽ cũ ngay sau lần upload đầu (H1, audit 2026-08-05).
   * Tuỳ chọn: LessonEditor không có gì để làm mới nên không truyền.
   */
  onChanged?: () => void;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const maxMb = useOwnerLimit("lesson_attachment_max_mb");
  const [files, setFiles] = useState<AttachmentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [scopeTab, setScopeTab] = useState<"lesson" | "course">("lesson");
  const [courseFiles, setCourseFiles] = useState<AttachmentDto[]>([]);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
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

  // Tệp cấp khoá hiện ở MỌI bài, nên giáo viên cần thấy chúng ngay đây — không
  // thấy thì dễ tải trùng một bản đề cương vào từng bài. Chỉ tải khi đang soạn
  // một bài; ở phạm vi khoá thì danh sách chính đã là nó rồi.
  useEffect(() => {
    if (!lessonId) return;
    let alive = true;
    void (async () => {
      try {
        const res = await fetch(`/api/courses/${courseId}/attachments?lessonId=course`);
        const json = await res.json();
        if (alive && res.ok && json.success && Array.isArray(json.data?.attachments)) {
          setCourseFiles(json.data.attachments);
        }
      } catch {
        // Thẻ phụ không tải được không nên chặn việc soạn bài.
      }
    })();
    return () => {
      alive = false;
    };
  }, [courseId, lessonId]);

  const saveRename = async (id: string) => {
    const name = renameText.trim();
    // Tên rỗng thì thôi, không gọi API để nhận về đúng lỗi zod mình đoán trước được.
    if (!name) return;
    try {
      const res = await fetch(`/api/attachments/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        applyError(json, res.status);
        return;
      }
      setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, name } : f)));
      setRenaming(null);
      onChanged?.();
    } catch {
      snackbar.error(t("teach.attachments.uploadFailed"));
    }
  };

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
        onChanged?.();
      }
    } finally {
      setUploading(false);
    }
  };

  // Xác nhận nằm ngay tại dòng thay vì window.confirm: hộp thoại xám của trình
  // duyệt không nói được tệp nào, không theo theme, và không test được tử tế.
  const remove = async (id: string) => {
    setConfirming(null);
    setRemovingId(id);
    try {
      const res = await fetch(`/api/attachments/${id}`, { method: "DELETE" });
      if (res.ok) {
        setFiles((prev) => prev.filter((f) => f.id !== id));
        onChanged?.();
      } else snackbar.error(t("teach.attachments.uploadFailed"));
    } catch {
      snackbar.error(t("teach.attachments.uploadFailed"));
    } finally {
      setRemovingId(null);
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

      {/* Ẩn dropzone khi đang xem thẻ readonly "Tệp của khoá học" —
          handleFiles luôn gửi `lessonId` cố định của prop nên thả tệp lúc đó
          sẽ vào BÀI trong khi danh sách đang xem là khoá, gây hiểu lầm "upload
          không tác dụng" (M9, audit 2026-08-05; hub course-scope không có 2
          thẻ nên không bị ảnh hưởng). */}
      {lessonId && scopeTab === "course" ? null : (
        <ModernField {...fieldProps("file")}>
          <ModernDropzone
            onFiles={(list) => void handleFiles(list)}
            busy={uploading}
            disabled={uploading}
            label={uploading ? t("teach.attachments.uploading") : t("teach.attachments.add")}
            hint={t("teach.attachments.hint", { size: maxMb })}
          />
        </ModernField>
      )}

      {!loading && files.length === 0 && !lessonId ? (
        <Typography variant="body2" sx={{ color: "text.secondary", mt: 1.5 }}>
          {t("teach.attachments.empty")}
        </Typography>
      ) : null}

      {lessonId ? (
        <ModernTabs
          size="small"
          ariaLabel={t("teach.attachments.lessonTitle")}
          value={scopeTab}
          onChange={(v) => setScopeTab(v)}
          items={[
            { value: "lesson", label: `${t("teach.attachments.tabLesson")} (${files.length})` },
            {
              value: "course",
              label: `${t("teach.attachments.tabCourse")} (${courseFiles.length})`,
            },
          ]}
          sx={{ mt: 1.5 }}
        />
      ) : null}

      {lessonId && scopeTab === "course" ? (
        <>
          <ModernAlert severity="info" sx={{ mt: 1.5 }}>
            {t("teach.attachments.courseReadonly")}
          </ModernAlert>
          <Stack sx={{ gap: 0.5, mt: 1 }}>
            {courseFiles.length === 0 ? (
              <Typography variant="body2" sx={{ color: "text.secondary", mt: 1 }}>
                {t("teach.attachments.empty")}
              </Typography>
            ) : (
              courseFiles.map((f) => (
                <FileRow
                  key={f.id}
                  file={f}
                  readOnly
                  t={t}
                  isRenaming={renaming === f.id}
                  renameText={renameText}
                  onRenameTextChange={setRenameText}
                  onStartRename={() => {
                    setRenameText(f.name);
                    setRenaming(f.id);
                  }}
                  onSaveRename={() => void saveRename(f.id)}
                  onCancelRename={() => setRenaming(null)}
                  isConfirming={confirming === f.id}
                  isDeleting={removingId === f.id}
                  onConfirmDelete={() => setConfirming(f.id)}
                  onCancelDelete={() => setConfirming(null)}
                  onDelete={() => void remove(f.id)}
                />
              ))
            )}
          </Stack>
        </>
      ) : (
        <Stack sx={{ gap: 0.5, mt: 1.5 }}>
          {files.length === 0 && lessonId ? (
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {t("teach.attachments.empty")}
            </Typography>
          ) : (
            files.map((f) => (
              <FileRow
                key={f.id}
                file={f}
                readOnly={false}
                t={t}
                isRenaming={renaming === f.id}
                renameText={renameText}
                onRenameTextChange={setRenameText}
                onStartRename={() => {
                  setRenameText(f.name);
                  setRenaming(f.id);
                }}
                onSaveRename={() => void saveRename(f.id)}
                onCancelRename={() => setRenaming(null)}
                isConfirming={confirming === f.id}
                isDeleting={removingId === f.id}
                onConfirmDelete={() => setConfirming(f.id)}
                onCancelDelete={() => setConfirming(null)}
                onDelete={() => void remove(f.id)}
              />
            ))
          )}
        </Stack>
      )}
    </Box>
  );
}

/**
 * Một dòng tệp. HOISTED ra ngoài `AttachmentManager` — định nghĩa component
 * ngay trong thân component cha tạo ra một identity hàm MỚI mỗi lần cha
 * render, khiến React unmount+remount lại toàn bộ dòng (kể cả `<input>` đang
 * gõ dở) trên MỌI phím gõ, vì `renameText` đổi theo từng ký tự. Bug này tự vá
 * qua TDD: test gõ "Đề cương" xong bấm Lưu thấy state luôn rỗng.
 */
function FileRow({
  file: f,
  readOnly,
  t,
  isRenaming,
  renameText,
  onRenameTextChange,
  onStartRename,
  onSaveRename,
  onCancelRename,
  isConfirming,
  isDeleting,
  onConfirmDelete,
  onCancelDelete,
  onDelete,
}: {
  file: AttachmentDto;
  readOnly: boolean;
  t: Translator;
  isRenaming: boolean;
  renameText: string;
  onRenameTextChange: (v: string) => void;
  onStartRename: () => void;
  onSaveRename: () => void;
  onCancelRename: () => void;
  isConfirming: boolean;
  isDeleting: boolean;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
  onDelete: () => void;
}) {
  return (
    <Stack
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
      <TypeChip mime={f.mime} fileName={f.fileName} />
      {isRenaming ? (
        <>
          <ModernTextField
            id={`attachment-rename-${f.id}`}
            size="small"
            label={t("teach.attachments.rename")}
            value={renameText}
            onChange={(e) => onRenameTextChange(e.target.value)}
            sx={{ flex: 1, minWidth: 0 }}
          />
          <ModernButton size="small" buttonVariant="primary" onClick={onSaveRename}>
            {t("teach.attachments.renameSave")}
          </ModernButton>
          <ModernButton size="small" buttonVariant="ghost" onClick={onCancelRename}>
            {t("teach.attachments.renameCancel")}
          </ModernButton>
        </>
      ) : (
        <>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
              {f.name}
            </Typography>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              {formatSize(f.sizeBytes, t)}
            </Typography>
          </Box>
          {isConfirming ? (
            <Stack direction="row" sx={{ alignItems: "center", gap: 0.75 }}>
              <Typography variant="caption" sx={{ color: "error.main", fontWeight: 600 }}>
                {t("teach.attachments.deleteAsk")}
              </Typography>
              {/* ĐÃ KIỂM: ModernButtonVariant chỉ có primary|secondary|ghost|son|straw
                  (src/components/ModernButton/index.tsx:7) — KHÔNG có "danger".
                  Đè màu bằng sx thay vì thêm variant vào component dùng chung. */}
              <ModernButton
                size="small"
                buttonVariant="primary"
                sx={{ bgcolor: "error.main", "&:hover": { bgcolor: "error.dark" } }}
                onClick={onDelete}
              >
                {t("teach.attachments.deleteYes")}
              </ModernButton>
              <ModernButton size="small" buttonVariant="ghost" onClick={onCancelDelete}>
                {t("teach.attachments.deleteNo")}
              </ModernButton>
            </Stack>
          ) : (
            <Stack direction="row" sx={{ gap: 0.25 }}>
              {/* Link thật chứ không phải onClick+fetch: trình duyệt tự lo
                  phần tải, và route download trả 302 sang URL đã ký. */}
              <IconButton
                size="small"
                component={MuiLink}
                href={`/api/attachments/${f.id}/download`}
                aria-label={t("teach.attachments.download")}
              >
                <DownloadIcon size={16} />
              </IconButton>
              {readOnly ? null : (
                <>
                  <IconButton
                    size="small"
                    aria-label={t("teach.attachments.rename")}
                    onClick={onStartRename}
                  >
                    <PencilIcon size={16} />
                  </IconButton>
                  <IconButton
                    size="small"
                    color="error"
                    aria-label={t("teach.attachments.deleteYes")}
                    disabled={isDeleting}
                    onClick={onConfirmDelete}
                  >
                    {isDeleting ? (
                      <CircularProgress size={16} color="inherit" />
                    ) : (
                      <TrashIcon size={16} />
                    )}
                  </IconButton>
                </>
              )}
            </Stack>
          )}
        </>
      )}
    </Stack>
  );
}

/** Bảng tông → khoá palette. Đọc từ theme nên tự đúng theo brand/skin đang bật. */
const TONE_COLOR: Record<AttachmentTone, string> = {
  pdf: "error.main",
  doc: "info.main",
  sheet: "success.main",
  slides: "secondary.main",
  archive: "warning.main",
  image: "primary.main",
  plain: "text.secondary",
};

function TypeChip({ mime, fileName }: { mime: string; fileName: string }) {
  const color = TONE_COLOR[attachmentTone(mime)];
  return (
    <Box
      aria-hidden
      sx={{
        width: 34,
        height: 34,
        flexShrink: 0,
        display: "grid",
        placeItems: "center",
        borderRadius: `${tokens.radius.xs}px`,
        bgcolor: "background.paper",
        border: "1px solid",
        borderColor: "divider",
        color,
        fontSize: 9.5,
        fontWeight: 700,
        letterSpacing: ".03em",
      }}
    >
      {attachmentLabel(mime, fileName)}
    </Box>
  );
}
