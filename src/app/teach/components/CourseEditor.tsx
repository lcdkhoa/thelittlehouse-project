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
import { useRouter } from "nextjs-toploader/app";
import { useEffect, useState } from "react";
import LoadingOverlay from "@/components/LoadingOverlay";
import ImagePickerDialog from "@/components/Media/ImagePickerDialog";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import { LESSON_TYPES } from "@/lib/validation";
import type { SafeCourseDetail } from "@/utils/get-course";

async function api(path: string, method: string, body?: unknown) {
  const res = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) throw new Error(json.error ?? "");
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
type Section = Module["sections"][number];

export default function CourseEditor({ course }: { course: SafeCourseDetail }) {
  const router = useRouter();
  const snackbar = useSnackbar();
  const { t } = useTranslation();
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
      setError(e instanceof Error && e.message ? e.message : t("teach.common.requestFailed"));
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
    visibility: course.visibility,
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
        visibility: meta.visibility,
      });
    }, t("teach.course.metaSaved"));

  // ── UI state ──
  const [infoOpen, setInfoOpen] = useState(false);
  const [coverPicker, setCoverPicker] = useState(false);
  const [moduleDialog, setModuleDialog] = useState<null | {
    mode: "create" | "edit";
    data: Partial<Module>;
  }>(null);
  const [lessonDialog, setLessonDialog] = useState<null | {
    moduleId: string;
    sectionId: string | null;
  }>(null);
  const [sectionDialog, setSectionDialog] = useState<null | {
    moduleId: string;
    mode: "create" | "edit";
    data?: { id: string; title: string };
  }>(null);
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

  // Lessons grouped within a module: ungrouped (sectionId null) + per section.
  const ungroupedLessons = (mod: Module) => mod.lessons.filter((l) => l.sectionId == null);
  const sectionLessons = (mod: Module, sectionId: string) =>
    mod.lessons.filter((l) => l.sectionId === sectionId);

  // One lesson row. `list` is its sibling list (ungrouped or a section's lessons)
  // so reorder swaps within that group only.
  const lessonRow = (list: Lesson[], lesson: Lesson, li: number) => (
    <Stack key={lesson.id} direction="row" sx={{ alignItems: "center", gap: 1, py: 0.5 }}>
      <Chip size="small" label={lesson.type} variant="outlined" sx={{ minWidth: 92 }} />
      <Typography variant="body2" sx={{ flex: 1 }}>
        {lesson.title}
      </Typography>
      <IconButton
        size="small"
        disabled={busy || li === 0}
        onClick={() =>
          reorder(list, li, -1, (id, sortOrder) => api(`/api/lessons/${id}`, "PATCH", { sortOrder }))
        }
      >
        <ArrowUpward fontSize="small" />
      </IconButton>
      <IconButton
        size="small"
        disabled={busy || li === list.length - 1}
        onClick={() =>
          reorder(list, li, 1, (id, sortOrder) => api(`/api/lessons/${id}`, "PATCH", { sortOrder }))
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
            message: t("teach.lesson.deleteConfirm", { title: lesson.title }),
            onConfirm: () =>
              run(() => api(`/api/lessons/${lesson.id}`, "DELETE"), t("teach.lesson.deleted")),
          })
        }
      >
        <DeleteOutlined fontSize="small" />
      </IconButton>
    </Stack>
  );

  return (
    <Box sx={{ maxWidth: tokens.layout.content, mx: "auto", px: { xs: 2, md: 3 }, py: 5 }}>
      {/* Blocking spinner for every API call (save, create, delete, reorder)
          — all of them flow through run() which toggles `busy`. */}
      <LoadingOverlay open={busy} />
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
          ← {t("teach.dashboard.title")}
        </Button>
        <Stack direction="row" spacing={1}>
          <Button
            size="small"
            variant="outlined"
            startIcon={<TuneOutlined />}
            onClick={() => setInfoOpen(true)}
          >
            {t("teach.course.info")}
          </Button>
          <Button
            component={Link}
            href={`/courses/${course.slug}?preview=1`}
            target="_blank"
            size="small"
            endIcon={<OpenInNew />}
          >
            {t("teach.common.preview")}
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
        {course.visibility === "DRAFT"
          ? ` · ${t("teach.visibility.draft")}`
          : course.visibility === "PRIVATE"
            ? ` · ${t("teach.visibility.private")}`
            : ""}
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
          <Typography variant="h5">{t("teach.course.info")}</Typography>
          <IconButton onClick={() => setInfoOpen(false)}>
            <Close />
          </IconButton>
        </Stack>
        <Stack
          spacing={2}
          sx={{ flex: 1, overflowY: "auto", overflowX: "hidden", pt: 1, px: 0.5, pr: 1.5 }}
        >
          <ModernTextField
            label={t("teach.fields.title")}
            value={meta.title}
            onChange={(e) => setMeta({ ...meta, title: e.target.value })}
            required
            fullWidth
          />
          <ModernTextField
            label={t("teach.fields.slug")}
            value={meta.slug}
            onChange={(e) => setMeta({ ...meta, slug: e.target.value })}
            required
            fullWidth
          />
          <ModernTextField
            label={t("teach.fields.excerpt")}
            value={meta.excerpt}
            onChange={(e) => setMeta({ ...meta, excerpt: e.target.value })}
            required
            fullWidth
            kind="textarea"
            rows={3}
            sx={{ "& textarea": { resize: "vertical" } }}
          />
          <ModernTextField
            label={t("teach.fields.description")}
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
              {t("teach.course.coverImage")}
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
                {meta.coverImage ? t("teach.course.changeCover") : t("teach.course.chooseCover")}
              </Button>
              {meta.coverImage ? (
                <Button color="error" onClick={() => setMeta((m) => ({ ...m, coverImage: "" }))}>
                  {t("common.delete")}
                </Button>
              ) : null}
            </Stack>
          </Box>

          <ModernTextField
            label={t("teach.fields.category")}
            value={meta.category}
            onChange={(e) => setMeta({ ...meta, category: e.target.value })}
            fullWidth
          />
          <ModernTextField
            label={t("teach.fields.tags")}
            value={meta.tags}
            onChange={(e) => setMeta({ ...meta, tags: e.target.value })}
            fullWidth
          />
          <ModernTextField
            select
            label={t("teach.visibility.label")}
            value={meta.visibility}
            onChange={(e) =>
              setMeta({ ...meta, visibility: e.target.value as typeof meta.visibility })
            }
            fullWidth
            helperText={t(`teach.visibility.help.${meta.visibility.toLowerCase()}`)}
          >
            <MenuItem value="DRAFT">{t("teach.visibility.draft")}</MenuItem>
            <MenuItem value="PRIVATE">{t("teach.visibility.private")}</MenuItem>
            <MenuItem value="PUBLIC">{t("teach.visibility.public")}</MenuItem>
          </ModernTextField>

          {meta.visibility === "PRIVATE" ? <InvitesManager courseId={course.id} /> : null}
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
            {t("common.close")}
          </Button>
          <Button variant="contained" onClick={saveMeta} disabled={busy}>
            {t("teach.course.saveInfo")}
          </Button>
        </Stack>
      </Drawer>

      <ImagePickerDialog
        open={coverPicker}
        onClose={() => setCoverPicker(false)}
        confirmLabel={t("teach.course.chooseCover")}
        onSelect={(img) => setMeta((m) => ({ ...m, coverImage: img.url }))}
      />

      {/* ── Modules ── */}
      <Stack
        direction="row"
        sx={{ alignItems: "center", justifyContent: "space-between", mb: 1.5 }}
      >
        <Typography variant="h5">{t("teach.course.content")}</Typography>
        <Button
          startIcon={<Add />}
          onClick={() =>
            setModuleDialog({
              mode: "create",
              data: { sortOrder: course.modules.length },
            })
          }
        >
          {t("teach.module.add")}
        </Button>
      </Stack>

      <Stack spacing={2}>
        {course.modules.map((mod, mi) => (
          <Paper key={mod.id} variant="outlined" sx={{ p: 2, borderRadius: "14px" }}>
            <Stack direction="row" sx={{ alignItems: "center", gap: 1, flexWrap: "wrap" }}>
              <Typography variant="h6" sx={{ flex: 1 }}>
                {mod.title}
              </Typography>
              {mod.hasPassword ? (
                <Chip size="small" color="warning" label={t("teach.module.passwordChip")} />
              ) : null}
              {mod.availableFrom || mod.availableUntil ? (
                <Chip size="small" color="info" label={t("teach.module.scheduleChip")} />
              ) : null}
              <Tooltip title={t("teach.common.moveUp")}>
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
              <Tooltip title={t("teach.common.moveDown")}>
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
              <Tooltip title={t("teach.module.edit")}>
                <IconButton
                  size="small"
                  onClick={() => setModuleDialog({ mode: "edit", data: mod })}
                >
                  <EditOutlined fontSize="small" />
                </IconButton>
              </Tooltip>
              <Tooltip title={t("teach.module.delete")}>
                <IconButton
                  size="small"
                  color="error"
                  onClick={() =>
                    setConfirmState({
                      message: t("teach.module.deleteConfirm", { title: mod.title }),
                      onConfirm: () =>
                        run(() => api(`/api/modules/${mod.id}`, "DELETE"), t("teach.module.deleted")),
                    })
                  }
                >
                  <DeleteOutlined fontSize="small" />
                </IconButton>
              </Tooltip>
            </Stack>

            <Divider sx={{ my: 1.5 }} />

            <Stack spacing={0.5}>
              {/* Ungrouped lessons (render directly under the module). */}
              {ungroupedLessons(mod).map((lesson, li) =>
                lessonRow(ungroupedLessons(mod), lesson, li),
              )}
              <Box>
                <Button
                  size="small"
                  startIcon={<Add />}
                  onClick={() => setLessonDialog({ moduleId: mod.id, sectionId: null })}
                >
                  {t("teach.lesson.add")}
                </Button>
              </Box>

              {/* Sub-modules (lesson groups). */}
              {mod.sections.map((section: Section, si: number) => (
                <Box
                  key={section.id}
                  sx={{ mt: 1, pl: 1.5, borderLeft: "2px solid", borderColor: "divider" }}
                >
                  <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
                    <Typography variant="subtitle2" sx={{ flex: 1 }}>
                      {section.title}
                    </Typography>
                    <IconButton
                      size="small"
                      disabled={busy || si === 0}
                      onClick={() =>
                        reorder(mod.sections, si, -1, (id, sortOrder) =>
                          api(`/api/sections/${id}`, "PATCH", { sortOrder }),
                        )
                      }
                    >
                      <ArrowUpward fontSize="small" />
                    </IconButton>
                    <IconButton
                      size="small"
                      disabled={busy || si === mod.sections.length - 1}
                      onClick={() =>
                        reorder(mod.sections, si, 1, (id, sortOrder) =>
                          api(`/api/sections/${id}`, "PATCH", { sortOrder }),
                        )
                      }
                    >
                      <ArrowDownward fontSize="small" />
                    </IconButton>
                    <IconButton
                      size="small"
                      onClick={() =>
                        setSectionDialog({
                          moduleId: mod.id,
                          mode: "edit",
                          data: { id: section.id, title: section.title },
                        })
                      }
                    >
                      <EditOutlined fontSize="small" />
                    </IconButton>
                    <IconButton
                      size="small"
                      color="error"
                      onClick={() =>
                        setConfirmState({
                          message: t("teach.section.deleteConfirm", { title: section.title }),
                          onConfirm: () =>
                            run(
                              () => api(`/api/sections/${section.id}`, "DELETE"),
                              t("teach.section.deleted"),
                            ),
                        })
                      }
                    >
                      <DeleteOutlined fontSize="small" />
                    </IconButton>
                  </Stack>
                  <Stack spacing={0.5} sx={{ mt: 0.5 }}>
                    {sectionLessons(mod, section.id).map((lesson, li) =>
                      lessonRow(sectionLessons(mod, section.id), lesson, li),
                    )}
                  </Stack>
                  <Box>
                    <Button
                      size="small"
                      startIcon={<Add />}
                      onClick={() => setLessonDialog({ moduleId: mod.id, sectionId: section.id })}
                    >
                      {t("teach.lesson.add")}
                    </Button>
                  </Box>
                </Box>
              ))}

              <Box sx={{ mt: 1 }}>
                <Button
                  size="small"
                  startIcon={<Add />}
                  onClick={() => setSectionDialog({ moduleId: mod.id, mode: "create" })}
                >
                  {t("teach.section.add")}
                </Button>
              </Box>
            </Stack>
          </Paper>
        ))}
        {course.modules.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            {t("teach.module.empty")}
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
              moduleDialog.mode === "create"
                ? t("teach.module.added")
                : t("teach.module.updated"),
            )
          }
        />
      ) : null}

      {lessonDialog ? (
        <LessonDialog
          sortOrder={
            course.modules.find((m) => m.id === lessonDialog.moduleId)?.lessons.length ?? 0
          }
          busy={busy}
          onClose={() => setLessonDialog(null)}
          onSubmit={(body) =>
            run(async () => {
              await api(`/api/modules/${lessonDialog.moduleId}/lessons`, "POST", {
                ...body,
                sectionId: lessonDialog.sectionId,
              });
              setLessonDialog(null);
            }, t("teach.lesson.added"))
          }
        />
      ) : null}

      {sectionDialog ? (
        <SectionDialog
          dialog={sectionDialog}
          busy={busy}
          onClose={() => setSectionDialog(null)}
          onSubmit={(title) =>
            run(
              async () => {
                if (sectionDialog.mode === "create") {
                  const sortOrder =
                    course.modules.find((m) => m.id === sectionDialog.moduleId)?.sections.length ??
                    0;
                  await api(`/api/modules/${sectionDialog.moduleId}/sections`, "POST", {
                    title,
                    sortOrder,
                  });
                } else if (sectionDialog.data) {
                  await api(`/api/sections/${sectionDialog.data.id}`, "PATCH", { title });
                }
                setSectionDialog(null);
              },
              sectionDialog.mode === "create"
                ? t("teach.section.added")
                : t("teach.section.updated"),
            )
          }
        />
      ) : null}

      <ModernDialog
        open={confirmState !== null}
        onClose={() => setConfirmState(null)}
        maxWidth="xs"
        title={t("teach.confirmDelete.title")}
        footer={
          <>
            <Button onClick={() => setConfirmState(null)}>{t("common.cancel")}</Button>
            <Button
              variant="contained"
              color="error"
              onClick={() => {
                confirmState?.onConfirm();
                setConfirmState(null);
              }}
            >
              {t("common.delete")}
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
  const { t } = useTranslation();
  const d = dialog.data;
  const [title, setTitle] = useState(d.title ?? "");
  const [summary, setSummary] = useState(d.summary ?? "");
  const [password, setPassword] = useState("");
  const [clearPassword, setClearPassword] = useState(false);
  const [from, setFrom] = useState(toLocalInput(d.availableFrom ?? null));
  const [until, setUntil] = useState(toLocalInput(d.availableUntil ?? null));

  const submit = () => {
    const body: Record<string, unknown> = {
      title,
      summary: summary || undefined,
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
      title={dialog.mode === "create" ? t("teach.module.add") : t("teach.module.edit")}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button variant="contained" onClick={submit} disabled={busy || !title.trim()}>
            {t("common.save")}
          </Button>
        </>
      }
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        <ModernTextField
          label={t("teach.fields.title")}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          fullWidth
          autoFocus
        />
        <ModernTextField
          label={t("teach.fields.summary")}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          fullWidth
          kind="textarea"
          minRows={2}
        />
        <Divider textAlign="left">
          <Typography variant="caption">{t("teach.module.accessSection")}</Typography>
        </Divider>
        <ModernTextField
          label={d.hasPassword ? t("teach.module.newPassword") : t("teach.module.password")}
          kind="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          fullWidth
          disabled={clearPassword}
          helperText={
            d.hasPassword
              ? t("teach.module.passwordHelperExisting")
              : t("teach.module.passwordHelper")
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
            label={t("teach.module.clearPassword")}
          />
        ) : null}
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          <ModernTextField
            label={t("teach.module.availableFrom")}
            type="datetime-local"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            fullWidth
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <ModernTextField
            label={t("teach.module.availableUntil")}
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
  sortOrder: number;
  busy: boolean;
  onClose: () => void;
  onSubmit: (body: Record<string, unknown>) => void;
}) {
  const { t } = useTranslation();
  const [title, setTitle] = useState("");
  const [type, setType] = useState<(typeof LESSON_TYPES)[number]>("READING");

  return (
    <ModernDialog
      open
      onClose={onClose}
      maxWidth="xs"
      title={t("teach.lesson.add")}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="contained"
            onClick={() => onSubmit({ title, type, sortOrder })}
            disabled={busy || !title.trim()}
          >
            {t("teach.lesson.addSubmit")}
          </Button>
        </>
      }
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        <ModernTextField
          label={t("teach.fields.title")}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          fullWidth
          autoFocus
        />
        <ModernTextField
          select
          label={t("teach.fields.lessonType")}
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

function SectionDialog({
  dialog,
  busy,
  onClose,
  onSubmit,
}: {
  dialog: { mode: "create" | "edit"; data?: { id: string; title: string } };
  busy: boolean;
  onClose: () => void;
  onSubmit: (title: string) => void;
}) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(dialog.data?.title ?? "");

  return (
    <ModernDialog
      open
      onClose={onClose}
      maxWidth="xs"
      title={dialog.mode === "create" ? t("teach.section.add") : t("teach.section.edit")}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="contained"
            onClick={() => onSubmit(title)}
            disabled={busy || !title.trim()}
          >
            {t("common.save")}
          </Button>
        </>
      }
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        <ModernTextField
          label={t("teach.section.titleField")}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          fullWidth
          autoFocus
        />
      </Stack>
    </ModernDialog>
  );
}

// Manage the invite allowlist for a PRIVATE course. Loads on mount and on each
// add/remove; uses the shared `api()` helper. Errors render inline (own state),
// independent of the parent editor's busy/error flow.
function InvitesManager({ courseId }: { courseId: string }) {
  const { t } = useTranslation();
  const [invites, setInvites] = useState<{ id: string; email: string }[] | null>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    try {
      setInvites(await api(`/api/courses/${courseId}/invites`, "GET"));
    } catch {
      setInvites([]);
    }
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId]);

  const fail = (e: unknown) =>
    setErr(e instanceof Error && e.message ? e.message : t("teach.common.requestFailed"));

  const add = async () => {
    const value = email.trim();
    if (!value) return;
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/courses/${courseId}/invites`, "POST", { email: value });
      setEmail("");
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/courses/${courseId}/invites/${id}`, "DELETE");
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2, p: 2 }}>
      <Typography variant="subtitle2">{t("teach.invites.title")}</Typography>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>
        {t("teach.invites.help")}
      </Typography>
      <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
        <ModernTextField
          label={t("teach.invites.emailLabel")}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          fullWidth
          size="small"
        />
        <Button variant="outlined" onClick={add} disabled={busy || !email.trim()} sx={{ mt: 0.25 }}>
          {t("common.add")}
        </Button>
      </Stack>
      {err ? (
        <ModernAlert severity="error" sx={{ mt: 1 }} onClose={() => setErr(null)}>
          {err}
        </ModernAlert>
      ) : null}
      <Stack spacing={0.5} sx={{ mt: 1.5 }}>
        {invites === null ? (
          <Typography variant="caption" color="text.secondary">
            {t("common.loading")}
          </Typography>
        ) : invites.length === 0 ? (
          <Typography variant="caption" color="text.secondary">
            {t("teach.invites.empty")}
          </Typography>
        ) : (
          invites.map((inv) => (
            <Stack key={inv.id} direction="row" sx={{ alignItems: "center", gap: 1 }}>
              <Typography variant="body2" sx={{ flex: 1, wordBreak: "break-all" }}>
                {inv.email}
              </Typography>
              <IconButton size="small" color="error" disabled={busy} onClick={() => remove(inv.id)}>
                <DeleteOutlined fontSize="small" />
              </IconButton>
            </Stack>
          ))
        )}
      </Stack>
    </Box>
  );
}
