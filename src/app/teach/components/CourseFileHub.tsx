"use client";

import { Box, IconButton, Link as MuiLink, Popover, Stack, Typography } from "@mui/material";
import { useCallback, useEffect, useMemo, useState } from "react";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { ChevronIcon, DownloadIcon, TrashIcon, XIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { attachmentLabel, attachmentTone, formatSize } from "@/lib/attachment-display";
import type { AttachmentTone } from "@/lib/attachment-display";
import type { Translator } from "@/i18n";
import { tokens } from "@/styles/color";
import AttachmentManager from "./AttachmentManager";

export interface HubLesson {
  id: string;
  title: string;
}
export interface HubModule {
  id: string;
  title: string;
  lessons: HubLesson[];
}
interface Attachment {
  id: string;
  name: string;
  fileName: string;
  mime: string;
  sizeBytes: number;
  lessonId: string | null;
  sortOrder: number;
  createdAt: string;
}
type Storage = { usedMb: number; limitMb: number } | null;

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
 * Trung tâm tệp của khoá (D-331) — chỗ duy nhất nhìn thấy toàn bộ tệp đính kèm.
 *
 * Hai kiểu xem: CÂY theo chương→bài (để biết tệp nào thuộc đâu, và thêm tệp cho
 * một bài mà không phải mở bài đó), và LƯỚI phẳng (để dọn dẹp: chọn nhiều, đổi
 * phạm vi, xoá hàng loạt).
 *
 * SỐNG LƯNG PHẠM VI: khối tệp cấp khoá cắm vào đầu một đường dọc chạy suốt cây,
 * các chương rẽ nhánh từ đường đó. Quy tắc "tệp khoá hiện ở mọi bài" được VẼ ra
 * chứ không chỉ chú thích bằng chữ.
 *
 * MA SÁT TỈ LỆ VỚI MỨC KHÓ ĐẢO NGƯỢC (quyết định owner 2026-08-05):
 *   - Đổi phạm vi: chọn đích ĐÃ LÀ bước cân nhắc, và bảng chọn nói ra hệ quả
 *     ("Sẽ hiện ở cả N bài"). KHÔNG thêm hộp thoại xác nhận thứ hai.
 *   - Xoá: mất hẳn object trên R2, không lấy lại được ⇒ ModernDialog thật, kèm
 *     số lượng và tổng dung lượng.
 * CỐ Ý không dựa vào "Hoàn tác": useSnackbar() chỉ nhận message + severity,
 * không có nút hành động, nên ma sát phải đặt TRƯỚC lúc bấm.
 *
 * `modules` nhận qua prop vì CourseEditor đã có sẵn cây chương trong bộ nhớ —
 * gọi lại API cho dữ liệu đang nằm sẵn là thừa một request.
 */
export default function CourseFileHub({
  courseId,
  modules,
}: {
  courseId: string;
  modules: HubModule[];
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [files, setFiles] = useState<Attachment[]>([]);
  const [storage, setStorage] = useState<Storage>(null);
  const [view, setView] = useState<"tree" | "grid">("tree");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [moveAnchor, setMoveAnchor] = useState<HTMLElement | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Keyed by action (D-347/D5): a bulk MOVE fires from a menu item, so the only
  // control that can show its progress is the "Move" trigger behind the menu —
  // and it must not also spin while a bulk DELETE runs from the other dialog.
  const [busyAction, setBusyAction] = useState<"delete" | "move" | null>(null);
  const busy = busyAction !== null;
  const [open, setOpen] = useState<Set<string>>(() => new Set(modules[0] ? [modules[0].id] : []));

  const lessonTitle = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of modules) for (const l of m.lessons) map.set(l.id, l.title);
    return map;
  }, [modules]);
  const lessonCount = useMemo(() => modules.reduce((n, m) => n + m.lessons.length, 0), [modules]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/courses/${courseId}/attachments?withStorage=1`);
      const json = await res.json();
      if (res.ok && json.success && Array.isArray(json.data?.attachments)) {
        setFiles(json.data.attachments);
        setStorage((json.data.storage ?? null) as Storage);
        return json.data.attachments as Attachment[];
      }
    } catch {
      // Danh sách hỏng không nên làm trắng cả ngăn kéo.
    }
    return null;
  }, [courseId]);

  useEffect(() => {
    void load();
  }, [load]);

  const byLesson = useMemo(() => {
    const map = new Map<string, Attachment[]>();
    for (const f of files) {
      if (!f.lessonId) continue;
      const list = map.get(f.lessonId) ?? [];
      list.push(f);
      map.set(f.lessonId, list);
    }
    return map;
  }, [files]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? files.filter((f) => f.name.toLowerCase().includes(q)) : files;
  }, [files, query]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const selectedFiles = files.filter((f) => selected.has(f.id));
  const selectedTotal = selectedFiles.reduce((n, f) => n + f.sizeBytes, 0);

  const runBulk = async (action: "delete" | "move", lessonId?: string | null) => {
    setBusyAction(action);
    try {
      const res = await fetch(`/api/attachments/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [...selected], action, lessonId }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        // GIỮ nguyên lựa chọn: người dùng vừa mất công chọn, bắt chọn lại sau
        // một lỗi mạng là hình phạt vô cớ. Nhưng nếu lỗi là do một id đã bị
        // xoá ở tab khác, nạp lại danh sách và bỏ id không còn tồn tại khỏi
        // `selected` — không thì bấm lại sẽ dùng đúng bộ id cũ (gồm id hỏng)
        // và lỗi mãi, không có cách tự thoát (L10, audit 2026-08-05).
        snackbar.error(t("teach.attachments.bulkFailed"));
        const fresh = await load();
        if (fresh) {
          const freshIds = new Set(fresh.map((f) => f.id));
          setSelected((prev) => new Set([...prev].filter((id) => freshIds.has(id))));
        }
        return;
      }
      setSelected(new Set());
      setConfirmDelete(false);
      setMoveAnchor(null);
      await load();
    } catch {
      snackbar.error(t("teach.attachments.bulkFailed"));
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <Box>
      {/* ── Thanh công cụ: DÍNH ở đỉnh vùng cuộn ──
          Không dính thì cuộn tới chương 6 là mất luôn ô tìm kiếm và nút đổi
          kiểu xem — đúng hai thứ cần nhất khi danh sách đã dài. */}
      <Stack
        direction="row"
        sx={{
          position: "sticky",
          top: 0,
          zIndex: 5,
          bgcolor: "background.paper",
          pt: 0.5,
          pb: 1.5,
          gap: 1,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <ModernTextField
          id="hub-search"
          size="small"
          label={t("teach.attachments.search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          sx={{ flex: 1, minWidth: 180 }}
        />
        <Stack direction="row" sx={{ gap: 0.5 }}>
          <ModernButton
            size="small"
            buttonVariant={view === "tree" ? "primary" : "ghost"}
            onClick={() => setView("tree")}
          >
            {t("teach.attachments.viewTree")}
          </ModernButton>
          <ModernButton
            size="small"
            buttonVariant={view === "grid" ? "primary" : "ghost"}
            onClick={() => setView("grid")}
          >
            {t("teach.attachments.viewGrid")}
          </ModernButton>
        </Stack>
      </Stack>

      {selected.size > 0 ? (
        <Stack
          direction="row"
          sx={{
            alignItems: "center",
            gap: 1,
            px: 1.5,
            py: 1,
            mb: 1.5,
            borderRadius: `${tokens.radius.sm}px`,
            bgcolor: "primary.main",
            color: "primary.contrastText",
          }}
        >
          <Typography variant="body2" sx={{ flex: 1, fontWeight: 600 }}>
            {t("teach.attachments.selectedCount", { count: selected.size })}
          </Typography>
          <ModernButton
            size="small"
            buttonVariant="ghost"
            disabled={busy}
            loading={busyAction === "move"}
            sx={{ color: "inherit" }}
            onClick={(e) => setMoveAnchor(e.currentTarget)}
          >
            {t("teach.attachments.move")}
          </ModernButton>
          <ModernButton
            size="small"
            buttonVariant="ghost"
            disabled={busy}
            sx={{ color: "inherit" }}
            onClick={() => setConfirmDelete(true)}
          >
            {t("teach.attachments.deleteYes")}
          </ModernButton>
          <IconButton
            size="small"
            sx={{ color: "inherit" }}
            aria-label={t("teach.attachments.clearSelection")}
            onClick={() => setSelected(new Set())}
          >
            <XIcon size={16} />
          </IconButton>
        </Stack>
      ) : null}

      {view === "tree" ? (
        <Box sx={{ position: "relative", pl: 3.75 }}>
          {/* Sống lưng: đường dọc nối tệp cấp khoá với mọi chương. */}
          <Box
            aria-hidden
            sx={{
              position: "absolute",
              left: 11,
              top: 14,
              bottom: 26,
              width: 2,
              borderRadius: 1,
              bgcolor: "primary.light",
              opacity: 0.5,
            }}
          />
          {/* Khối tệp cấp khoá — cắm vào THÂN, nên hiện ở mọi bài. */}
          <Box
            sx={{
              mb: 1,
              p: 2,
              border: "1.5px solid",
              borderColor: "primary.light",
              borderRadius: `${tokens.radius.md}px`,
              bgcolor: "action.hover",
            }}
          >
            <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, flex: 1 }}>
                {t("teach.attachments.courseScopeTitle")}
              </Typography>
              <Typography variant="caption" sx={{ color: "primary.main", fontWeight: 700 }}>
                {t("teach.attachments.shownInAll", { count: lessonCount })}
              </Typography>
            </Stack>
            <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mb: 1 }}>
              {t("teach.attachments.courseScopeHint")}
            </Typography>
            {/* Dùng lại AttachmentManager thay vì vẽ chip tĩnh: D-331 thay ngăn kéo
                AttachmentManager → CourseFileHub và làm MẤT luôn đường upload/đổi
                tên tệp cấp khoá (audit 2026-08-05, H1). Đây là chỗ đúng để trả nó
                về — khối này CHÍNH LÀ phạm vi khoá. `onChanged` để lưới + thanh
                dung lượng của hub không bị cũ sau lần upload đầu. */}
            <AttachmentManager courseId={courseId} lessonId={null} onChanged={load} />
          </Box>

          {modules.map((m) => {
            const count = m.lessons.reduce((n, l) => n + (byLesson.get(l.id)?.length ?? 0), 0);
            const isOpen = open.has(m.id);
            return (
              <Box
                key={m.id}
                sx={{
                  position: "relative",
                  mb: 1,
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: `${tokens.radius.md}px`,
                  overflow: "hidden",
                  "&::before": {
                    content: '""',
                    position: "absolute",
                    left: -19,
                    top: 22,
                    width: 19,
                    height: 2,
                    bgcolor: "primary.light",
                    opacity: 0.5,
                  },
                }}
              >
                <Stack
                  component="button"
                  type="button"
                  direction="row"
                  aria-expanded={isOpen}
                  onClick={() =>
                    setOpen((prev) => {
                      const next = new Set(prev);
                      if (next.has(m.id)) next.delete(m.id);
                      else next.add(m.id);
                      return next;
                    })
                  }
                  sx={{
                    width: "100%",
                    alignItems: "center",
                    gap: 1.25,
                    px: 1.75,
                    py: 1.25,
                    border: "none",
                    bgcolor: "transparent",
                    cursor: "pointer",
                    font: "inherit",
                    color: "text.primary",
                    "&:hover": { bgcolor: "action.hover" },
                  }}
                >
                  <Typography variant="body2" sx={{ fontWeight: 600, flex: 1, textAlign: "left" }}>
                    {m.title}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{ color: count ? "text.secondary" : "text.disabled" }}
                  >
                    {count
                      ? t("teach.attachments.fileCount", { count })
                      : t("teach.attachments.moduleNoFiles")}
                  </Typography>
                  <ChevronIcon
                    size={18}
                    sx={{
                      color: "text.disabled",
                      transform: isOpen ? "rotate(180deg)" : "none",
                      transition: `transform ${tokens.motion.base} ${tokens.motion.ease}`,
                    }}
                  />
                </Stack>
                {isOpen ? (
                  <Box sx={{ borderTop: "1px solid", borderColor: "divider" }}>
                    {m.lessons.map((l) => (
                      <Box key={l.id} sx={{ px: 1.75, py: 1 }}>
                        <Typography variant="body2">{l.title}</Typography>
                        <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.75, mt: 0.75 }}>
                          {(byLesson.get(l.id) ?? []).map((f) => (
                            <FileChip key={f.id} file={f} t={t} />
                          ))}
                        </Stack>
                      </Box>
                    ))}
                  </Box>
                ) : null}
              </Box>
            );
          })}
        </Box>
      ) : (
        <Box
          sx={{
            display: "grid",
            gap: 1.5,
            gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
          }}
        >
          {visible.map((f) => {
            const isSel = selected.has(f.id);
            return (
              <Box key={f.id} sx={{ position: "relative" }}>
                <Stack
                  component="button"
                  type="button"
                  aria-pressed={isSel}
                  onClick={() => toggle(f.id)}
                  sx={{
                    p: 1.5,
                    gap: 0.75,
                    alignItems: "flex-start",
                    textAlign: "left",
                    border: "1.5px solid",
                    borderColor: isSel ? "primary.main" : "divider",
                    borderRadius: `${tokens.radius.md}px`,
                    bgcolor: "background.paper",
                    cursor: "pointer",
                    font: "inherit",
                    color: "text.primary",
                    width: "100%",
                  }}
                >
                  <TypeChip mime={f.mime} fileName={f.fileName} />
                  <Typography variant="body2" sx={{ fontWeight: 600, width: "100%" }} noWrap>
                    {f.name}
                  </Typography>
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    {formatSize(f.sizeBytes, t)}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      px: 0.75,
                      borderRadius: `${tokens.radius.xs}px`,
                      bgcolor: "action.hover",
                      color: f.lessonId ? "text.secondary" : "primary.main",
                      fontWeight: 700,
                      maxWidth: "100%",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {f.lessonId
                      ? (lessonTitle.get(f.lessonId) ?? f.lessonId)
                      : t("teach.attachments.moveToCourse")}
                  </Typography>
                </Stack>
                {/* Anh em, KHÔNG lồng trong <button> ở trên — bấm không kích
                    hoạt chọn/bỏ chọn (L16, audit 2026-08-05). */}
                <IconButton
                  size="small"
                  component={MuiLink}
                  href={`/api/attachments/${f.id}/download`}
                  aria-label={`${t("teach.attachments.download")} ${f.name}`}
                  sx={{
                    position: "absolute",
                    top: 6,
                    right: 6,
                    bgcolor: "background.paper",
                    border: "1px solid",
                    borderColor: "divider",
                    "&:hover": { bgcolor: "action.hover" },
                  }}
                >
                  <DownloadIcon size={13} />
                </IconButton>
              </Box>
            );
          })}
        </Box>
      )}

      {/* Bảng chọn đích. KHÔNG có bước xác nhận sau nó — chọn đích chính là
          bước cân nhắc, và hệ quả được nói ra ngay tại đây. */}
      <Popover
        open={Boolean(moveAnchor)}
        anchorEl={moveAnchor}
        onClose={() => setMoveAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        slotProps={{ paper: { sx: { p: 1, width: 330, maxWidth: "100%" } } }}
      >
        <Typography
          variant="caption"
          sx={{ display: "block", px: 1.25, py: 1, fontWeight: 700, color: "text.secondary" }}
        >
          {t("teach.attachments.moveTitle", { count: selected.size })}
        </Typography>
        <Stack
          component="button"
          type="button"
          disabled={busy}
          onClick={() => void runBulk("move", null)}
          sx={{
            width: "100%",
            alignItems: "flex-start",
            p: 1.25,
            border: "none",
            borderRadius: `${tokens.radius.sm}px`,
            bgcolor: "transparent",
            cursor: "pointer",
            font: "inherit",
            color: "text.primary",
            "&:hover": { bgcolor: "action.hover" },
          }}
        >
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {t("teach.attachments.moveToCourse")}
          </Typography>
          <Typography variant="caption" sx={{ color: "primary.main", fontWeight: 600 }}>
            {t("teach.attachments.moveToCourseEffect", { count: lessonCount })}
          </Typography>
        </Stack>
        {modules.flatMap((m) =>
          m.lessons.map((l) => (
            <Stack
              key={l.id}
              component="button"
              type="button"
              disabled={busy}
              onClick={() => void runBulk("move", l.id)}
              sx={{
                width: "100%",
                alignItems: "flex-start",
                p: 1.25,
                border: "none",
                borderRadius: `${tokens.radius.sm}px`,
                bgcolor: "transparent",
                cursor: "pointer",
                font: "inherit",
                color: "text.primary",
                "&:hover": { bgcolor: "action.hover" },
              }}
            >
              <Typography variant="body2">{l.title}</Typography>
            </Stack>
          )),
        )}
      </Popover>

      {/* Xoá thì hỏi thật: mất object trên R2, không lấy lại được. */}
      <ModernDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t("teach.attachments.deleteManyTitle", { count: selected.size })}
        icon={<TrashIcon size={20} />}
        footer={
          <>
            <ModernButton
              buttonVariant="ghost"
              disabled={busy}
              onClick={() => setConfirmDelete(false)}
            >
              {t("teach.attachments.deleteNo")}
            </ModernButton>
            <ModernButton
              buttonVariant="primary"
              loading={busy}
              sx={{ bgcolor: "error.main", "&:hover": { bgcolor: "error.dark" } }}
              onClick={() => void runBulk("delete")}
            >
              {t("teach.attachments.deleteManyConfirm", { count: selected.size })}
            </ModernButton>
          </>
        }
      >
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {t("teach.attachments.deleteManyBody")}
        </Typography>
        {/* M6 (audit 2026-08-05): liệt kê tên từ `files`, KHÔNG phải `visible` —
            tìm kiếm chỉ ẩn khỏi lưới, không bỏ khỏi lựa chọn, nên hộp xoá phải
            nói rõ ĐANG xoá gì kể cả phần đang bị lọc ẩn. */}
        <Stack sx={{ gap: 0.5, mt: 1, maxHeight: 160, overflowY: "auto" }}>
          {selectedFiles.map((f) => (
            <Typography key={f.id} variant="caption" sx={{ fontWeight: 600 }} noWrap>
              {f.name}
            </Typography>
          ))}
        </Stack>
        <Typography variant="caption" sx={{ display: "block", mt: 1, color: "text.secondary" }}>
          {t("teach.attachments.deleteManyTotal", { size: formatSize(selectedTotal, t) })}
        </Typography>
      </ModernDialog>

      {storage ? (
        <Box sx={{ mt: 2, pt: 1.5, borderTop: "1px solid", borderColor: "divider" }}>
          <Stack direction="row" sx={{ justifyContent: "space-between", mb: 0.75 }}>
            <Typography variant="caption">{t("teach.attachments.storageUsed")}</Typography>
            <Typography variant="caption" sx={{ fontWeight: 700 }}>
              {storage.usedMb} / {storage.limitMb} MB
            </Typography>
          </Stack>
          <Box sx={{ height: 7, borderRadius: 1, bgcolor: "action.hover", overflow: "hidden" }}>
            <Box
              sx={{
                height: "100%",
                bgcolor: "primary.main",
                width: `${Math.min(100, (storage.usedMb / Math.max(1, storage.limitMb)) * 100)}%`,
              }}
            />
          </Box>
        </Box>
      ) : null}
    </Box>
  );
}

function FileChip({ file, t }: { file: Attachment; t: Translator }) {
  return (
    <Stack
      direction="row"
      sx={{
        alignItems: "center",
        gap: 0.75,
        px: 1,
        py: 0.5,
        border: "1px solid",
        borderColor: "divider",
        borderRadius: `${tokens.radius.xs}px`,
        bgcolor: "background.paper",
      }}
    >
      <TypeChip mime={file.mime} fileName={file.fileName} small />
      <Typography variant="caption" sx={{ fontWeight: 600 }}>
        {file.name}
      </Typography>
      <Typography variant="caption" sx={{ color: "text.disabled" }}>
        {formatSize(file.sizeBytes, t)}
      </Typography>
      {/* L16 (audit 2026-08-05): trước đây phải mở bài rồi vào thẻ readonly
          mới tải được tệp của bài — thêm thẳng vào đây. */}
      <IconButton
        size="small"
        component={MuiLink}
        href={`/api/attachments/${file.id}/download`}
        aria-label={`${t("teach.attachments.download")} ${file.name}`}
      >
        <DownloadIcon size={13} />
      </IconButton>
    </Stack>
  );
}

function TypeChip({
  mime,
  fileName,
  small = false,
}: {
  mime: string;
  fileName: string;
  small?: boolean;
}) {
  const size = small ? 24 : 34;
  return (
    <Box
      aria-hidden
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        display: "grid",
        placeItems: "center",
        borderRadius: `${tokens.radius.xs}px`,
        bgcolor: "action.hover",
        color: TONE_COLOR[attachmentTone(mime)],
        fontSize: small ? 8 : 9.5,
        fontWeight: 700,
      }}
    >
      {attachmentLabel(mime, fileName)}
    </Box>
  );
}
