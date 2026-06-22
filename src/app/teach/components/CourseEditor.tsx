"use client";

import {
  Add,
  ArrowDownward,
  ArrowUpward,
  Close,
  DeleteOutlined,
  EditOutlined,
  ImageOutlined,
  OpenInNew,
  TuneOutlined,
} from "@mui/icons-material";
import {
  Box,
  Button,
  Chip,
  Divider,
  Drawer,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Switch,
  Tooltip,
  Typography,
} from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import ImagePickerDialog from "@/components/Media/ImagePickerDialog";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { LESSON_TYPES, MODULE_KINDS } from "@/lib/validation";
import type { SafeCourseDetail } from "@/utils/get-course";

async function api(path: string, method: string, body?: unknown) {
  const res = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) throw new Error(json.error ?? "Yêu cầu thất bại.");
  return json.data;
}

const toLocalInput = (d: Date | string | null): string => {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

type Module = SafeCourseDetail["modules"][number];
type Lesson = Module["lessons"][number];

export default function CourseEditor({ course }: { course: SafeCourseDetail }) {
  const router = useRouter();
  const snackbar = useSnackbar();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>, successMsg?: string) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      if (successMsg) snackbar.success(successMsg);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Có lỗi xảy ra.");
    } finally {
      setBusy(false);
    }
  };

  // ── Meta form ──
  const [meta, setMeta] = useState({
    title: course.title,
    slug: course.slug,
    excerpt: course.excerpt,
    description: course.description ?? "",
    coverImage: course.coverImage ?? "",
    category: course.category ?? "",
    tags: course.tags.join(", "),
    published: course.published,
  });

  const saveMeta = () =>
    run(async () => {
      await api(`/api/courses/${course.id}`, "PATCH", {
        title: meta.title,
        slug: meta.slug,
        excerpt: meta.excerpt,
        description: meta.description || undefined,
        coverImage: meta.coverImage || undefined,
        category: meta.category || undefined,
        tags: meta.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        published: meta.published,
      });
    }, "Đã lưu thông tin khoá học");

  // ── UI state ──
  const [infoOpen, setInfoOpen] = useState(false);
  const [coverPicker, setCoverPicker] = useState(false);
  const [moduleDialog, setModuleDialog] = useState<null | {
    mode: "create" | "edit";
    data: Partial<Module>;
  }>(null);
  const [lessonDialog, setLessonDialog] = useState<null | { moduleId: string }>(null);
  // Inline delete confirmation (replaces window.confirm).
  const [confirmState, setConfirmState] = useState<null | {
    message: string;
    onConfirm: () => void;
  }>(null);

  const reorder = (
    list: { id: string; sortOrder: number }[],
    index: number,
    dir: -1 | 1,
    patch: (id: string, sortOrder: number) => Promise<void>,
  ) => {
    const target = index + dir;
    if (target < 0 || target >= list.length) return;
    const a = list[index];
    const b = list[target];
    run(async () => {
      await Promise.all([patch(a.id, b.sortOrder), patch(b.id, a.sortOrder)]);
    });
  };

  return (
    <Box sx={{ maxWidth: 920, mx: "auto", px: { xs: 2, md: 3 }, py: 5 }}>
      <Stack
        direction="row"
        sx={{
          alignItems: "center",
          justifyContent: "space-between",
          mb: 3,
          flexWrap: "wrap",
          gap: 1,
        }}
      >
        <Button component={Link} href="/teach" size="small">
          ← Khoá học của tôi
        </Button>
        <Stack direction="row" spacing={1}>
          <Button
            size="small"
            variant="outlined"
            startIcon={<TuneOutlined />}
            onClick={() => setInfoOpen(true)}
          >
            Thông tin khoá học
          </Button>
          <Button
            component={Link}
            href={`/courses/${course.slug}`}
            target="_blank"
            size="small"
            endIcon={<OpenInNew />}
          >
            Xem trước
          </Button>
        </Stack>
      </Stack>

      {error ? (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </ModernAlert>
      ) : null}

      {/* Show the course title as context now that info is in the drawer. */}
      <Typography variant="h3" sx={{ mb: 0.5 }}>
        {course.title}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        /{course.slug}
        {!course.published ? " · Bản nháp" : ""}
      </Typography>

      {/* ── Course metadata drawer (right) ── */}
      <Drawer
        anchor="right"
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        slotProps={{
          paper: {
            sx: {
              width: { xs: "100%", sm: "40vw" },
              minWidth: { sm: 360 },
              p: 3,
              display: "flex",
              flexDirection: "column",
            },
          },
        }}
      >
        <Stack
          direction="row"
          sx={{ alignItems: "center", justifyContent: "space-between", mb: 2, flexShrink: 0 }}
        >
          <Typography variant="h5">Thông tin khoá học</Typography>
          <IconButton onClick={() => setInfoOpen(false)}>
            <Close />
          </IconButton>
        </Stack>
        <Stack
          spacing={2}
          sx={{ flex: 1, overflowY: "auto", overflowX: "hidden", pt: 1, px: 0.5, pr: 1.5 }}
        >
          <ModernTextField
            label="Tiêu đề"
            value={meta.title}
            onChange={(e) => setMeta({ ...meta, title: e.target.value })}
            fullWidth
          />
          <ModernTextField
            label="Slug"
            value={meta.slug}
            onChange={(e) => setMeta({ ...meta, slug: e.target.value })}
            fullWidth
          />
          <ModernTextField
            label="Mô tả ngắn"
            value={meta.excerpt}
            onChange={(e) => setMeta({ ...meta, excerpt: e.target.value })}
            fullWidth
            kind="textarea"
            rows={3}
            sx={{ "& textarea": { resize: "vertical" } }}
          />
          <ModernTextField
            label="Mô tả chi tiết"
            value={meta.description}
            onChange={(e) => setMeta({ ...meta, description: e.target.value })}
            fullWidth
            kind="textarea"
            rows={4}
            sx={{ "& textarea": { resize: "vertical" } }}
          />

          {/* Cover image — picker dialog instead of a raw URL field */}
          <Box>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ mb: 0.75, display: "block" }}
            >
              Ảnh bìa
            </Typography>
            {meta.coverImage ? (
              <Box
                component="img"
                src={meta.coverImage}
                alt="cover"
                sx={{
                  width: "100%",
                  maxHeight: 160,
                  objectFit: "cover",
                  borderRadius: 2,
                  border: "1px solid",
                  borderColor: "divider",
                  mb: 1,
                  display: "block",
                }}
              />
            ) : null}
            <Stack direction="row" spacing={1}>
              <Button
                variant="outlined"
                startIcon={<ImageOutlined />}
                onClick={() => setCoverPicker(true)}
              >
                {meta.coverImage ? "Đổi ảnh bìa" : "Chọn ảnh bìa"}
              </Button>
              {meta.coverImage ? (
                <Button color="error" onClick={() => setMeta((m) => ({ ...m, coverImage: "" }))}>
                  Xoá
                </Button>
              ) : null}
            </Stack>
          </Box>

          <ModernTextField
            label="Danh mục"
            value={meta.category}
            onChange={(e) => setMeta({ ...meta, category: e.target.value })}
            fullWidth
          />
          <ModernTextField
            label="Thẻ (phân tách bằng dấu phẩy)"
            value={meta.tags}
            onChange={(e) => setMeta({ ...meta, tags: e.target.value })}
            fullWidth
          />
          <FormControlLabel
            control={
              <Switch
                checked={meta.published}
                onChange={(e) => setMeta({ ...meta, published: e.target.checked })}
              />
            }
            label={meta.published ? "Đã xuất bản (học viên thấy được)" : "Bản nháp"}
          />
        </Stack>
        <Stack
          direction="row"
          spacing={1.5}
          sx={{
            justifyContent: "flex-end",
            pt: 2,
            mt: 1,
            borderTop: "1px solid",
            borderColor: "divider",
            flexShrink: 0,
          }}
        >
          <Button variant="outlined" onClick={() => setInfoOpen(false)} disabled={busy}>
            Đóng
          </Button>
          <Button variant="contained" onClick={saveMeta} disabled={busy}>
            Lưu thông tin
          </Button>
        </Stack>
      </Drawer>

      <ImagePickerDialog
        open={coverPicker}
        onClose={() => setCoverPicker(false)}
        confirmLabel="Chọn ảnh bìa"
        onSelect={(img) => setMeta((m) => ({ ...m, coverImage: img.url }))}
      />

      {/* ── Modules ── */}
      <Stack
        direction="row"
        sx={{ alignItems: "center", justifyContent: "space-between", mb: 1.5 }}
      >
        <Typography variant="h5">Nội dung khoá học</Typography>
        <Button
          startIcon={<Add />}
          onClick={() =>
            setModuleDialog({
              mode: "create",
              data: { kind: "STANDARD", sortOrder: course.modules.length },
            })
          }
        >
          Thêm mô-đun
        </Button>
      </Stack>

      <Stack spacing={2}>
        {course.modules.map((mod, mi) => (
          <Paper key={mod.id} variant="outlined" sx={{ p: 2, borderRadius: "14px" }}>
            <Stack direction="row" sx={{ alignItems: "center", gap: 1, flexWrap: "wrap" }}>
              <Typography variant="h6" sx={{ flex: 1 }}>
                {mod.title}
              </Typography>
              <Chip size="small" label={mod.kind} variant="outlined" />
              {mod.hasPassword ? <Chip size="small" color="warning" label="Mật khẩu" /> : null}
              {mod.availableFrom || mod.availableUntil ? (
                <Chip size="small" color="info" label="Lịch mở" />
              ) : null}
              <Tooltip title="Lên">
                <span>
                  <IconButton
                    size="small"
                    disabled={busy || mi === 0}
                    onClick={() =>
                      reorder(course.modules, mi, -1, (id, sortOrder) =>
                        api(`/api/modules/${id}`, "PATCH", { sortOrder }),
                      )
                    }
                  >
                    <ArrowUpward fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title="Xuống">
                <span>
                  <IconButton
                    size="small"
                    disabled={busy || mi === course.modules.length - 1}
                    onClick={() =>
                      reorder(course.modules, mi, 1, (id, sortOrder) =>
                        api(`/api/modules/${id}`, "PATCH", { sortOrder }),
                      )
                    }
                  >
                    <ArrowDownward fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title="Sửa mô-đun">
                <IconButton
                  size="small"
                  onClick={() => setModuleDialog({ mode: "edit", data: mod })}
                >
                  <EditOutlined fontSize="small" />
                </IconButton>
              </Tooltip>
              <Tooltip title="Xoá mô-đun">
                <IconButton
                  size="small"
                  color="error"
                  onClick={() =>
                    setConfirmState({
                      message: `Xoá mô-đun “${mod.title}” và toàn bộ bài học?`,
                      onConfirm: () =>
                        run(() => api(`/api/modules/${mod.id}`, "DELETE"), "Đã xoá mô-đun"),
                    })
                  }
                >
                  <DeleteOutlined fontSize="small" />
                </IconButton>
              </Tooltip>
            </Stack>

            <Divider sx={{ my: 1.5 }} />

            <Stack spacing={0.5}>
              {mod.lessons.map((lesson: Lesson, li: number) => (
                <Stack
                  key={lesson.id}
                  direction="row"
                  sx={{ alignItems: "center", gap: 1, py: 0.5 }}
                >
                  <Chip size="small" label={lesson.type} variant="outlined" sx={{ minWidth: 92 }} />
                  <Typography variant="body2" sx={{ flex: 1 }}>
                    {lesson.title}
                  </Typography>
                  <IconButton
                    size="small"
                    disabled={busy || li === 0}
                    onClick={() =>
                      reorder(mod.lessons, li, -1, (id, sortOrder) =>
                        api(`/api/lessons/${id}`, "PATCH", { sortOrder }),
                      )
                    }
                  >
                    <ArrowUpward fontSize="small" />
                  </IconButton>
                  <IconButton
                    size="small"
                    disabled={busy || li === mod.lessons.length - 1}
                    onClick={() =>
                      reorder(mod.lessons, li, 1, (id, sortOrder) =>
                        api(`/api/lessons/${id}`, "PATCH", { sortOrder }),
                      )
                    }
                  >
                    <ArrowDownward fontSize="small" />
                  </IconButton>
                  <IconButton size="small" component={Link} href={`/teach/lessons/${lesson.id}`}>
                    <EditOutlined fontSize="small" />
                  </IconButton>
                  <IconButton
                    size="small"
                    color="error"
                    onClick={() =>
                      setConfirmState({
                        message: `Xoá bài học “${lesson.title}”?`,
                        onConfirm: () =>
                          run(() => api(`/api/lessons/${lesson.id}`, "DELETE"), "Đã xoá bài học"),
                      })
                    }
                  >
                    <DeleteOutlined fontSize="small" />
                  </IconButton>
                </Stack>
              ))}
              <Box>
                <Button
                  size="small"
                  startIcon={<Add />}
                  onClick={() => setLessonDialog({ moduleId: mod.id })}
                >
                  Thêm bài học
                </Button>
              </Box>
            </Stack>
          </Paper>
        ))}
        {course.modules.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            Chưa có mô-đun nào.
          </Typography>
        ) : null}
      </Stack>

      {moduleDialog ? (
        <ModuleDialog
          courseId={course.id}
          dialog={moduleDialog}
          busy={busy}
          onClose={() => setModuleDialog(null)}
          onSubmit={(body) =>
            run(
              async () => {
                if (moduleDialog.mode === "create")
                  await api(`/api/courses/${course.id}/modules`, "POST", body);
                else await api(`/api/modules/${moduleDialog.data.id}`, "PATCH", body);
                setModuleDialog(null);
              },
              moduleDialog.mode === "create" ? "Đã thêm mô-đun" : "Đã cập nhật mô-đun",
            )
          }
        />
      ) : null}

      {lessonDialog ? (
        <LessonDialog
          moduleId={lessonDialog.moduleId}
          sortOrder={
            course.modules.find((m) => m.id === lessonDialog.moduleId)?.lessons.length ?? 0
          }
          busy={busy}
          onClose={() => setLessonDialog(null)}
          onSubmit={(body) =>
            run(async () => {
              await api(`/api/modules/${lessonDialog.moduleId}/lessons`, "POST", body);
              setLessonDialog(null);
            }, "Đã thêm bài học")
          }
        />
      ) : null}

      <ModernDialog
        open={confirmState !== null}
        onClose={() => setConfirmState(null)}
        maxWidth="xs"
        title="Xác nhận xoá"
        footer={
          <>
            <Button onClick={() => setConfirmState(null)}>Huỷ</Button>
            <Button
              variant="contained"
              color="error"
              onClick={() => {
                confirmState?.onConfirm();
                setConfirmState(null);
              }}
            >
              Xoá
            </Button>
          </>
        }
      >
        <Typography variant="body2">{confirmState?.message}</Typography>
      </ModernDialog>
    </Box>
  );
}

function ModuleDialog({
  dialog,
  busy,
  onClose,
  onSubmit,
}: {
  courseId: string;
  dialog: { mode: "create" | "edit"; data: Partial<Module> };
  busy: boolean;
  onClose: () => void;
  onSubmit: (body: Record<string, unknown>) => void;
}) {
  const d = dialog.data;
  const [title, setTitle] = useState(d.title ?? "");
  const [summary, setSummary] = useState(d.summary ?? "");
  const [kind, setKind] = useState(d.kind ?? "STANDARD");
  const [password, setPassword] = useState("");
  const [clearPassword, setClearPassword] = useState(false);
  const [from, setFrom] = useState(toLocalInput(d.availableFrom ?? null));
  const [until, setUntil] = useState(toLocalInput(d.availableUntil ?? null));

  const submit = () => {
    const body: Record<string, unknown> = {
      title,
      summary: summary || undefined,
      kind,
      availableFrom: from ? new Date(from).toISOString() : null,
      availableUntil: until ? new Date(until).toISOString() : null,
    };
    if (dialog.mode === "create") body.sortOrder = d.sortOrder ?? 0;
    if (clearPassword) body.password = null;
    else if (password) body.password = password;
    onSubmit(body);
  };

  return (
    <ModernDialog
      open
      onClose={onClose}
      maxWidth="sm"
      title={dialog.mode === "create" ? "Thêm mô-đun" : "Sửa mô-đun"}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Huỷ
          </Button>
          <Button variant="contained" onClick={submit} disabled={busy || !title.trim()}>
            Lưu
          </Button>
        </>
      }
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        <ModernTextField
          label="Tiêu đề"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          fullWidth
          autoFocus
        />
        <ModernTextField
          label="Tóm tắt"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          fullWidth
          kind="textarea"
          minRows={2}
        />
        <ModernTextField
          select
          label="Loại mô-đun"
          value={kind}
          onChange={(e) => setKind(e.target.value as typeof kind)}
          fullWidth
        >
          {MODULE_KINDS.map((k) => (
            <MenuItem key={k} value={k}>
              {k}
            </MenuItem>
          ))}
        </ModernTextField>
        <Divider textAlign="left">
          <Typography variant="caption">Khoá truy cập (tuỳ chọn)</Typography>
        </Divider>
        <ModernTextField
          label={d.hasPassword ? "Đặt mật khẩu mới" : "Mật khẩu"}
          kind="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          fullWidth
          disabled={clearPassword}
          helperText={
            d.hasPassword ? "Để trống = giữ nguyên mật khẩu hiện tại." : "Để trống = không khoá."
          }
        />
        {d.hasPassword ? (
          <FormControlLabel
            control={
              <Switch
                checked={clearPassword}
                onChange={(e) => setClearPassword(e.target.checked)}
              />
            }
            label="Xoá mật khẩu"
          />
        ) : null}
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          <ModernTextField
            label="Mở từ"
            type="datetime-local"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            fullWidth
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <ModernTextField
            label="Đóng vào"
            type="datetime-local"
            value={until}
            onChange={(e) => setUntil(e.target.value)}
            fullWidth
            slotProps={{ inputLabel: { shrink: true } }}
          />
        </Stack>
      </Stack>
    </ModernDialog>
  );
}

function LessonDialog({
  sortOrder,
  busy,
  onClose,
  onSubmit,
}: {
  moduleId: string;
  sortOrder: number;
  busy: boolean;
  onClose: () => void;
  onSubmit: (body: Record<string, unknown>) => void;
}) {
  const [title, setTitle] = useState("");
  const [type, setType] = useState<(typeof LESSON_TYPES)[number]>("READING");

  return (
    <ModernDialog
      open
      onClose={onClose}
      maxWidth="xs"
      title="Thêm bài học"
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Huỷ
          </Button>
          <Button
            variant="contained"
            onClick={() => onSubmit({ title, type, sortOrder })}
            disabled={busy || !title.trim()}
          >
            Thêm
          </Button>
        </>
      }
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        <ModernTextField
          label="Tiêu đề"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          fullWidth
          autoFocus
        />
        <ModernTextField
          select
          label="Loại bài học"
          value={type}
          onChange={(e) => setType(e.target.value as typeof type)}
          fullWidth
        >
          {LESSON_TYPES.map((t) => (
            <MenuItem key={t} value={t}>
              {t}
            </MenuItem>
          ))}
        </ModernTextField>
      </Stack>
    </ModernDialog>
  );
}
