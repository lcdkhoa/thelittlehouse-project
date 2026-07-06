"use client";

import {
  Add,
  ArrowForwardRounded,
  AssignmentOutlined,
  AutoStoriesOutlined,
  ChatBubbleOutlineOutlined,
  CheckCircleRounded,
  CheckRounded,
  DeleteOutlined,
  DragIndicator,
  EditNoteOutlined,
  EditOutlined,
  FactCheckOutlined,
  GradeOutlined,
  FolderOutlined,
  ImageOutlined,
  KeyboardArrowDownRounded,
  LockOutlined,
  MenuBookOutlined,
  AutoStories,
  OpenInNew,
  OpenWithRounded,
  PublicOutlined,
  PublishOutlined,
  RestartAltOutlined,
  RocketLaunchOutlined,
  ScheduleOutlined,
  SettingsBackupRestoreOutlined,
  SettingsOutlined,
  SmartDisplayOutlined,
  ViewModuleOutlined,
  WorkspacePremiumOutlined,
  CampaignOutlined,
  PeopleOutlined,
  VideocamOutlined,
  ClassOutlined,
} from "@mui/icons-material";
import {
  Box,
  Button,
  Chip,
  Divider,
  FormControlLabel,
  IconButton,
  InputAdornment,
  LinearProgress,
  ListSubheader,
  MenuItem,
  Paper,
  Stack,
  Switch,
  Tooltip,
  Typography,
  Badge,
  Tab,
  Tabs,
  type SvgIconProps,
} from "@mui/material";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DraggableAttributes,
  type DraggableSyntheticListeners,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import ModernTextField from "@/components/ModernTextField";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import LoadingOverlay from "@/components/LoadingOverlay";
import ImagePickerDialog from "@/components/Media/ImagePickerDialog";
import ModernAlert from "@/components/ModernAlert";
import ModernBreadcrumb from "@/components/ModernBreadcrumb";
import ModernDialog from "@/components/ModernDialog";
import ModernFormDrawer, { DrawerSection, FieldLabel } from "@/components/ModernFormDrawer";
import StatStrip, { Stat } from "@/components/StatStrip";
import CertificateSettings from "./CertificateSettings";
import CourseBackupSettings from "./CourseBackupSettings";
import CourseAccentPicker from "./CourseAccentPicker";
import ModernPremiumFeature from "@/components/ModernPremiumFeature";
import type { CourseAccentKey } from "@/configs/course-accents";
import { FEATURES } from "@/configs/features";
import { useEntitlements, useFeature, useLimit } from "@/contexts/EntitlementContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation, useLocale } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import { LESSON_TYPES, COURSE_LEVELS } from "@/lib/validation";
import { resolveLocale, type LocalizedString } from "@/utils/resolve-locale";
import type { SafeCourseDetail } from "@/utils/get-course";
import type { LessonReadiness } from "@/utils/get-course-readiness";
import { useAuth } from "@/contexts/AuthContext";
import AnnouncementsManager from "./classroom/AnnouncementsManager";
import CoTeachersManager from "./classroom/CoTeachersManager";
import LiveSessionsPanel from "./classroom/LiveSessionsPanel";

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
type LessonType = (typeof LESSON_TYPES)[number];
type PaletteKey = "primary" | "secondary" | "success" | "error" | "info";

// Each lesson type carries a fixed icon + palette colour so it reads the same
// in the outline, the type picker and (eventually) the player. See design doc.
const LESSON_TYPE_META: Record<
  LessonType,
  { icon: (p: SvgIconProps) => ReactNode; palette: PaletteKey }
> = {
  READING: { icon: (p) => <AutoStoriesOutlined {...p} />, palette: "primary" },
  VIDEO: { icon: (p) => <SmartDisplayOutlined {...p} />, palette: "error" },
  QUIZ: { icon: (p) => <FactCheckOutlined {...p} />, palette: "secondary" },
  DISCUSSION: { icon: (p) => <ChatBubbleOutlineOutlined {...p} />, palette: "success" },
  ASSIGNMENT: { icon: (p) => <AssignmentOutlined {...p} />, palette: "info" },
};

/** Soft-tinted square holding a lesson type's icon. */
function LessonTypeIcon({ type, size = 32 }: { type: LessonType; size?: number }) {
  const meta = LESSON_TYPE_META[type];
  return (
    <Box
      sx={(theme) => ({
        width: size,
        height: size,
        borderRadius: `${tokens.radius.sm}px`,
        display: "grid",
        placeItems: "center",
        flexShrink: 0,
        bgcolor: `rgba(${(theme.vars || theme).palette[meta.palette].mainChannel} / 0.12)`,
        color: `${meta.palette}.main`,
        ...theme.applyStyles("dark", {
          bgcolor: `rgba(${(theme.vars || theme).palette[meta.palette].mainChannel} / 0.24)`,
        }),
      })}
    >
      {meta.icon({ sx: { fontSize: Math.round(size * 0.55) } })}
    </Box>
  );
}

/** Drag handle wired to a dnd-kit sortable; shared by every reorderable row. */
function DragHandle({
  attributes,
  listeners,
  label,
}: {
  attributes: DraggableAttributes;
  listeners: DraggableSyntheticListeners;
  label: string;
}) {
  return (
    <Tooltip title={label}>
      <Box
        component="span"
        {...attributes}
        {...listeners}
        aria-label={label}
        sx={{
          display: "grid",
          placeItems: "center",
          cursor: "grab",
          color: "text.disabled",
          touchAction: "none",
          borderRadius: `${tokens.radius.xs}px`,
          "&:hover": { color: "text.secondary" },
          "&:active": { cursor: "grabbing" },
          "&:focus-visible": {
            outline: "2px solid",
            outlineColor: "primary.main",
            outlineOffset: 1,
          },
        }}
      >
        <DragIndicator fontSize="small" />
      </Box>
    </Tooltip>
  );
}

/** A subject-category option for the picker (grouped via `group`/`groupName`). */
type CategoryOption = {
  id: string;
  slug: string;
  name: LocalizedString;
  group: string;
  groupName: LocalizedString;
};

export default function CourseEditor({
  course,
  readiness,
  categories,
}: {
  course: SafeCourseDetail;
  readiness: LessonReadiness | null;
  categories: CategoryOption[];
}) {
  const router = useRouter();
  const snackbar = useSnackbar();
  const { t } = useTranslation();
  const { locale } = useLocale();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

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
    coverPosition: course.coverPosition ?? "50% 50%",
    categoryId: course.categoryId ?? "",
    level: course.level,
    tags: course.tags.join(", "),
    visibility: course.visibility,
    accentKey: (course.accentKey ?? null) as CourseAccentKey | null,
    // "Bạn sẽ học được gì" bullets + series membership (D-147).
    outcomes: (course.outcomes ?? []) as string[],
    seriesId: course.seriesId ?? "",
    seriesOrder: course.seriesOrder ?? 0,
  });

  const [hasAttemptedLeave, setHasAttemptedLeave] = useState(false);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);

  // Group the subject categories for the picker (already ordered group → sortOrder).
  const categoryGroups = useMemo(() => {
    const groups: { group: string; groupName: LocalizedString; items: CategoryOption[] }[] = [];
    for (const cat of categories) {
      const last = groups[groups.length - 1];
      if (last && last.group === cat.group) last.items.push(cat);
      else groups.push({ group: cat.group, groupName: cat.groupName, items: [cat] });
    }
    return groups;
  }, [categories]);

  const getChangedFields = () => {
    const changes: string[] = [];
    if (meta.title !== course.title) changes.push("title");
    if (meta.slug !== course.slug) changes.push("slug");
    if (meta.excerpt !== course.excerpt) changes.push("excerpt");
    if (meta.description !== (course.description ?? "")) changes.push("description");
    if (
      meta.coverImage !== (course.coverImage ?? "") ||
      meta.coverPosition !== (course.coverPosition ?? "50% 50%")
    ) {
      changes.push("coverImage");
    }
    if (meta.categoryId !== (course.categoryId ?? "")) changes.push("category");
    if (meta.level !== course.level) changes.push("level");
    if (meta.tags !== course.tags.join(", ")) changes.push("tags");
    if (meta.visibility !== course.visibility) changes.push("visibility");
    if (meta.accentKey !== (course.accentKey ?? null)) changes.push("accent");
    if (JSON.stringify(meta.outcomes) !== JSON.stringify(course.outcomes ?? []))
      changes.push("outcomes");
    if (meta.seriesId !== (course.seriesId ?? "")) changes.push("series");
    if (meta.seriesOrder !== (course.seriesOrder ?? 0)) changes.push("seriesOrder");
    return changes;
  };

  const changedFields = getChangedFields();
  const changedCount = changedFields.length;
  const metaDirty = changedCount > 0;

  const dirtyFieldSx = {
    "& .MuiOutlinedInput-notchedOutline": {
      borderColor: "warning.main",
      borderWidth: "1.5px",
    },
    "& .MuiOutlinedInput-root:hover .MuiOutlinedInput-notchedOutline": {
      borderColor: "warning.main",
    },
    "& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline": {
      borderColor: "warning.main",
      borderWidth: "1.5px",
    },
  };

  const dirtyContainerSx = {
    border: "1.5px solid",
    borderColor: "warning.main",
    borderRadius: `${tokens.radius.md}px`,
    p: 1.5,
  };

  const saveMeta = () =>
    run(async () => {
      await api(`/api/courses/${course.id}`, "PATCH", {
        title: meta.title,
        slug: meta.slug,
        excerpt: meta.excerpt,
        description: meta.description || undefined,
        coverImage: meta.coverImage || null,
        coverPosition: meta.coverImage ? meta.coverPosition : null,
        categoryId: meta.categoryId || null,
        level: meta.level,
        tags: meta.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        visibility: meta.visibility,
        accentKey: meta.accentKey,
        outcomes: meta.outcomes.map((o) => o.trim()).filter(Boolean),
        // Series assignment is owner-only server-side — a co-teacher must not
        // send these fields at all or the whole save 403s.
        ...(isOwner ? { seriesId: meta.seriesId || null, seriesOrder: meta.seriesOrder } : {}),
      });
    }, t("teach.course.metaSaved"));

  // ── UI state ──
  const { user } = useAuth();
  const isOwner = user?.role === "admin" || !course.ownerId || course.ownerId === user?.id;

  const [infoOpen, setInfoOpen] = useState(false);
  const [certOpen, setCertOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);

  // ── Series picker (D-147, owner-only) ──
  const [seriesOptions, setSeriesOptions] = useState<
    { id: string; title: string; _count?: { courses: number } }[] | null
  >(null);
  const [seriesDialogOpen, setSeriesDialogOpen] = useState(false);
  const [newSeriesTitle, setNewSeriesTitle] = useState("");
  const [newSeriesExcerpt, setNewSeriesExcerpt] = useState("");

  useEffect(() => {
    if (infoOpen && isOwner && seriesOptions === null) {
      api("/api/series", "GET")
        .then((data) => setSeriesOptions(data))
        .catch(() => setSeriesOptions([]));
    }
  }, [infoOpen, isOwner, seriesOptions]);

  const createSeries = () =>
    run(async () => {
      const created = await api("/api/series", "POST", {
        title: newSeriesTitle.trim(),
        excerpt: newSeriesExcerpt.trim() || undefined,
      });
      setSeriesOptions((prev) => [...(prev ?? []), created]);
      setMeta((m) => ({ ...m, seriesId: created.id }));
      setSeriesDialogOpen(false);
      setNewSeriesTitle("");
      setNewSeriesExcerpt("");
    }, t("teach.series.created"));
  const [classroomOpen, setClassroomOpen] = useState(false);
  const [classroomTab, setClassroomTab] = useState(0);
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

  // Reorder via drag: drop the moved item into its new slot, then persist by
  // reassigning each changed item the sortOrder value of its new position.
  // The group keeps its own set of sortOrder "slots", so groups never collide.
  const persistReorder = (
    list: { id: string; sortOrder: number }[],
    oldIndex: number,
    newIndex: number,
    patch: (id: string, sortOrder: number) => Promise<void>,
  ) => {
    if (oldIndex === newIndex || oldIndex < 0 || newIndex < 0) return;
    const reordered = arrayMove(list, oldIndex, newIndex);
    const slots = list
      .map((i) => i.sortOrder)
      .slice()
      .sort((a, b) => a - b);
    const updates = reordered
      .map((item, idx) => ({ id: item.id, sortOrder: slots[idx], prev: item.sortOrder }))
      .filter((u) => u.sortOrder !== u.prev);
    if (updates.length === 0) return;
    run(async () => {
      await Promise.all(updates.map((u) => patch(u.id, u.sortOrder)));
    });
  };

  const onDragEnd =
    (
      list: { id: string; sortOrder: number }[],
      patch: (id: string, sortOrder: number) => Promise<void>,
    ) =>
    ({ active, over }: DragEndEvent) => {
      if (!over || active.id === over.id) return;
      const ids = list.map((i) => i.id);
      persistReorder(list, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)), patch);
    };

  // Lessons grouped within a module: ungrouped (sectionId null) + per section.
  const ungroupedLessons = (mod: Module) => mod.lessons.filter((l) => l.sectionId == null);
  const sectionLessons = (mod: Module, sectionId: string) =>
    mod.lessons.filter((l) => l.sectionId === sectionId);

  // ── Course-level summary stats ──
  const lessonCount = course.modules.reduce((n, m) => n + m.lessons.length, 0);
  const gatedCount = course.modules.filter(
    (m) => m.hasPassword || m.availableFrom || m.availableUntil,
  ).length;
  const totalMinutes = course.modules.reduce(
    (n, m) => n + m.lessons.reduce((s, l) => s + (l.estimatedMinutes ?? 0), 0),
    0,
  );
  const readyCount = readiness ? Object.values(readiness).filter(Boolean).length : 0;
  const completionPct = lessonCount ? Math.round((readyCount / lessonCount) * 100) : 0;

  const isDraft = course.visibility === "DRAFT";
  const publish = () =>
    run(async () => {
      await api(`/api/courses/${course.id}`, "PATCH", { visibility: "PUBLIC" });
    }, t("teach.course.metaSaved"));

  const lessonMeta = (lesson: Lesson) => {
    const label = t(`teach.lessonType.${lesson.type.toLowerCase()}.label`);
    return lesson.estimatedMinutes
      ? `${label} · ${t("teach.builder.minutes", { count: lesson.estimatedMinutes })}`
      : label;
  };

  // One lesson row, sortable within its sibling group.
  const lessonRow = (list: Lesson[], lesson: Lesson) => (
    <SortableLessonRow
      key={lesson.id}
      lesson={lesson}
      meta={lessonMeta(lesson)}
      busy={busy}
      incomplete={readiness ? readiness[lesson.id] === false : false}
      incompleteLabel={t("teach.lesson.noContent")}
      dragLabel={t("teach.common.moveUp")}
      editLabel={t("teach.module.edit")}
      deleteLabel={t("teach.lesson.deleteButton")}
      onDelete={() =>
        setConfirmState({
          message: t("teach.lesson.deleteConfirm", { title: lesson.title }),
          onConfirm: () =>
            run(() => api(`/api/lessons/${lesson.id}`, "DELETE"), t("teach.lesson.deleted")),
        })
      }
    />
  );

  const lessonIds = (list: Lesson[]) => list.map((l) => l.id);

  const visibilityChip = (
    <Chip
      size="small"
      label={t(`teach.visibility.${course.visibility.toLowerCase()}`)}
      color={
        course.visibility === "PUBLIC"
          ? "success"
          : course.visibility === "PRIVATE"
            ? "info"
            : "warning"
      }
      sx={{ fontWeight: 600, height: 24 }}
    />
  );

  return (
    <Box
      sx={{
        maxWidth: tokens.layout.wide,
        mx: "auto",
        px: { xs: 2, md: 3 },
        py: { xs: 3, md: 5 },
      }}
    >
      {/* Blocking spinner for every API call (save, create, delete, reorder)
          — all of them flow through run() which toggles `busy`. */}
      <LoadingOverlay open={busy} />

      {/* ── Top bar: context + actions ── */}
      <ModernBreadcrumb
        items={[
          {
            label: t("teach.dashboard.title"),
            onClick: () => {
              if (metaDirty) {
                setHasAttemptedLeave(true);
                setLeaveDialogOpen(true);
              } else {
                router.push("/teach");
              }
            },
          },
          { label: course.title },
        ]}
        sx={{ mb: 1.5 }}
      />
      <Stack
        direction="column"
        sx={{
          alignItems: "stretch",
          gap: 2,
          mb: 3,
        }}
      >
        <Box sx={{ width: "100%" }}>
          <Stack direction="row" sx={{ alignItems: "center", gap: 1.25, flexWrap: "wrap" }}>
            <Typography
              variant="h3"
              sx={{
                fontSize: "clamp(1.35rem, 1.05rem + 1.8vw, 2.1rem)",
                lineHeight: 1.2,
                wordBreak: "break-word",
              }}
            >
              {course.title}
            </Typography>
            {visibilityChip}
          </Stack>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ mt: 0.5, fontFamily: "var(--font-mono)", wordBreak: "break-all" }}
          >
            /courses/{course.slug}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
          <Button
            size="small"
            variant="outlined"
            startIcon={
              <Badge
                badgeContent={hasAttemptedLeave && changedCount > 0 ? changedCount : 0}
                color="warning"
                sx={{
                  "& .MuiBadge-badge": {
                    backgroundColor: "warning.main",
                    color: "warning.contrastText",
                    fontSize: 10,
                    height: 16,
                    minWidth: 16,
                    padding: "0 4px",
                  },
                }}
              >
                <SettingsOutlined />
              </Badge>
            }
            onClick={() => setInfoOpen(true)}
          >
            {t("teach.course.settings")}
          </Button>
          <Button
            size="small"
            variant="outlined"
            startIcon={<ClassOutlined />}
            onClick={() => setClassroomOpen(true)}
          >
            {t("teach.classroom.title")}
          </Button>
          {isOwner ? (
            <Button
              size="small"
              variant="outlined"
              startIcon={<WorkspacePremiumOutlined />}
              onClick={() => setCertOpen(true)}
            >
              {t("certs.sectionTitle")}
            </Button>
          ) : null}
          {isOwner ? (
            <Button
              size="small"
              variant="outlined"
              startIcon={<SettingsBackupRestoreOutlined />}
              onClick={() => setBackupOpen(true)}
            >
              {t("teach.backup.sectionTitle")}
            </Button>
          ) : null}
          <Button
            component={Link}
            href={`/teach/courses/${course.id}/gradebook`}
            size="small"
            variant="outlined"
            startIcon={<GradeOutlined />}
          >
            {t("teach.gradebook.link")}
          </Button>
          <Button
            component={Link}
            href={`/courses/${course.slug}/learn?preview=1`}
            target="_blank"
            size="small"
            variant="outlined"
            endIcon={<OpenInNew />}
          >
            {t("teach.common.preview")}
          </Button>
          <Button
            size="small"
            variant="contained"
            color={isDraft ? "primary" : "success"}
            startIcon={isDraft ? <PublishOutlined /> : <CheckCircleRounded />}
            disabled={busy || !isDraft || !isOwner}
            onClick={isDraft && isOwner ? publish : undefined}
          >
            {isDraft ? t("teach.course.publish") : t("teach.course.published")}
          </Button>
        </Stack>
      </Stack>

      {error ? (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </ModernAlert>
      ) : null}

      {/* ── Summary strip ── */}
      {course.modules.length > 0 ? (
        <StatStrip>
          <Stat
            icon={<ViewModuleOutlined />}
            palette="primary"
            value={course.modules.length}
            label={t("teach.course.summaryModules")}
          />
          <Stat
            icon={<MenuBookOutlined />}
            palette="success"
            value={lessonCount}
            label={t("teach.course.summaryLessons")}
          />
          {gatedCount > 0 ? (
            <Stat
              icon={<LockOutlined />}
              palette="warning"
              value={gatedCount}
              label={t("teach.course.summaryLocked")}
            />
          ) : null}
          {totalMinutes > 0 ? (
            <Stat
              icon={<ScheduleOutlined />}
              palette="info"
              value={t("teach.builder.minutes", { count: totalMinutes })}
              label={t("teach.course.summaryDuration")}
            />
          ) : null}
          {readiness && lessonCount > 0 ? (
            <Box
              sx={{
                flex: { xs: "1 1 100%", md: "1 1 240px" },
                minWidth: 200,
                ml: { md: "auto" },
                alignSelf: "center",
              }}
            >
              <Stack
                direction="row"
                sx={{ justifyContent: "space-between", alignItems: "baseline", mb: 0.75 }}
              >
                <Typography variant="caption" color="text.secondary">
                  {t("teach.course.completeness")}
                </Typography>
                <Typography
                  variant="caption"
                  color={completionPct === 100 ? "success.main" : "text.secondary"}
                  sx={{ fontFamily: "var(--font-mono)", fontWeight: 600 }}
                >
                  {t("teach.course.completenessDetail", { ready: readyCount, total: lessonCount })}
                </Typography>
              </Stack>
              <LinearProgress
                variant="determinate"
                value={completionPct}
                color={completionPct === 100 ? "success" : "primary"}
                sx={{ height: 8, borderRadius: `${tokens.radius.pill}px` }}
              />
            </Box>
          ) : null}
        </StatStrip>
      ) : null}

      {/* ── Course details drawer (shared shell) ── */}
      <ModernFormDrawer
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        title={t("teach.course.info")}
        footer={
          <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end" }}>
            <Button variant="outlined" onClick={() => setInfoOpen(false)} disabled={busy}>
              {t("common.close")}
            </Button>
            <Button variant="contained" onClick={saveMeta} disabled={busy || !metaDirty}>
              {t("teach.course.saveInfo")}
            </Button>
          </Stack>
        }
      >
        {/* Basics */}
        <DrawerSection title={t("teach.course.sectionBasic")}>
          <Box>
            <FieldLabel
              label={t("teach.fields.title")}
              required
              hint={t("teach.fields.tips.title")}
            />
            <ModernTextField
              value={meta.title}
              onChange={(e) => setMeta({ ...meta, title: e.target.value })}
              required
              fullWidth
              sx={meta.title !== course.title ? dirtyFieldSx : undefined}
            />
          </Box>
          <Box>
            <FieldLabel
              label={t("teach.fields.slugLabel")}
              required
              hint={t("teach.fields.tips.slug")}
            />
            <ModernTextField
              value={meta.slug}
              onChange={(e) => setMeta({ ...meta, slug: e.target.value })}
              required
              fullWidth
              sx={meta.slug !== course.slug ? dirtyFieldSx : undefined}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <Typography
                        variant="body2"
                        color="text.disabled"
                        sx={{ fontFamily: "var(--font-mono)" }}
                      >
                        /courses/
                      </Typography>
                    </InputAdornment>
                  ),
                },
              }}
            />
          </Box>
          <Box>
            <FieldLabel
              label={t("teach.fields.excerpt")}
              required
              hint={t("teach.fields.tips.excerpt")}
            />
            <ModernTextField
              value={meta.excerpt}
              onChange={(e) => setMeta({ ...meta, excerpt: e.target.value })}
              required
              fullWidth
              kind="textarea"
              rows={3}
              sx={meta.excerpt !== course.excerpt ? dirtyFieldSx : undefined}
            />
          </Box>
        </DrawerSection>

        {/* Detailed description */}
        <DrawerSection title={t("teach.course.sectionDetail")}>
          <Box>
            <FieldLabel
              label={t("teach.fields.description")}
              hint={t("teach.fields.tips.description")}
            />
            <ModernTextField
              value={meta.description}
              onChange={(e) => setMeta({ ...meta, description: e.target.value })}
              fullWidth
              kind="textarea"
              rows={5}
              sx={meta.description !== (course.description ?? "") ? dirtyFieldSx : undefined}
            />
          </Box>
        </DrawerSection>

        {/* "Bạn sẽ học được gì" bullets for the overview page (D-147) */}
        <DrawerSection title={t("teach.course.sectionOutcomes")}>
          <FieldLabel label={t("teach.fields.outcomes")} hint={t("teach.fields.tips.outcomes")} />
          <Box
            sx={
              JSON.stringify(meta.outcomes) !== JSON.stringify(course.outcomes ?? [])
                ? dirtyContainerSx
                : undefined
            }
          >
            <Stack spacing={1}>
              {meta.outcomes.map((outcome, i) => (
                <Stack key={i} direction="row" spacing={1} sx={{ alignItems: "center" }}>
                  <ModernTextField
                    fullWidth
                    value={outcome}
                    onChange={(e) =>
                      setMeta((m) => ({
                        ...m,
                        outcomes: m.outcomes.map((o, j) => (j === i ? e.target.value : o)),
                      }))
                    }
                  />
                  <IconButton
                    size="small"
                    aria-label={t("common.delete")}
                    onClick={() =>
                      setMeta((m) => ({ ...m, outcomes: m.outcomes.filter((_, j) => j !== i) }))
                    }
                  >
                    <DeleteOutlined fontSize="small" />
                  </IconButton>
                </Stack>
              ))}
              <Button
                startIcon={<Add />}
                size="small"
                disabled={meta.outcomes.length >= 12}
                onClick={() => setMeta((m) => ({ ...m, outcomes: [...m.outcomes, ""] }))}
                sx={{ alignSelf: "flex-start" }}
              >
                {t("teach.fields.outcomesAdd")}
              </Button>
            </Stack>
          </Box>
        </DrawerSection>

        {/* Cover image — preview matches the course card (16:9), drag to reposition */}
        <DrawerSection title={t("teach.course.sectionCover")}>
          <Box
            sx={
              meta.coverImage !== (course.coverImage ?? "") ||
              meta.coverPosition !== (course.coverPosition ?? "50% 50%")
                ? dirtyContainerSx
                : undefined
            }
          >
            <CoverReposition
              url={meta.coverImage}
              position={meta.coverPosition}
              onPosition={(p) => setMeta((m) => ({ ...m, coverPosition: p }))}
              onChange={() => setCoverPicker(true)}
              onRemove={() => setMeta((m) => ({ ...m, coverImage: "", coverPosition: "50% 50%" }))}
            />
          </Box>
        </DrawerSection>

        {/* Classification — stacked full-width (tags can be many/long) */}
        <DrawerSection title={t("teach.course.sectionTaxonomy")}>
          <Box>
            <FieldLabel label={t("teach.fields.category")} hint={t("teach.fields.tips.category")} />
            <ModernTextField
              select
              fullWidth
              value={meta.categoryId}
              onChange={(e) => setMeta({ ...meta, categoryId: e.target.value })}
              slotProps={{ select: { displayEmpty: true } }}
              sx={meta.categoryId !== (course.categoryId ?? "") ? dirtyFieldSx : undefined}
            >
              <MenuItem value="">{t("teach.fields.categoryNone")}</MenuItem>
              {categoryGroups.flatMap((g) => [
                <ListSubheader key={g.group}>{resolveLocale(g.groupName, locale)}</ListSubheader>,
                ...g.items.map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    {resolveLocale(c.name, locale)}
                  </MenuItem>
                )),
              ])}
            </ModernTextField>
          </Box>
          <Box>
            <FieldLabel label={t("teach.fields.level")} hint={t("teach.fields.tips.level")} />
            <ModernTextField
              select
              fullWidth
              value={meta.level}
              onChange={(e) => setMeta({ ...meta, level: e.target.value as typeof meta.level })}
              sx={meta.level !== course.level ? dirtyFieldSx : undefined}
            >
              {COURSE_LEVELS.map((lvl) => (
                <MenuItem key={lvl} value={lvl}>
                  {t(`courses.index.levels.${lvl}`)}
                </MenuItem>
              ))}
            </ModernTextField>
          </Box>
          <Box>
            <FieldLabel label={t("teach.fields.tags")} hint={t("teach.fields.tips.tags")} />
            <ModernTextField
              value={meta.tags}
              onChange={(e) => setMeta({ ...meta, tags: e.target.value })}
              fullWidth
              sx={meta.tags !== course.tags.join(", ") ? dirtyFieldSx : undefined}
            />
          </Box>
        </DrawerSection>

        {/* Visibility */}
        <DrawerSection title={t("teach.course.sectionVisibility")}>
          <FieldLabel
            label={t("teach.visibility.choose")}
            hint={t("teach.fields.tips.visibility")}
          />
          <Box sx={meta.visibility !== course.visibility ? dirtyContainerSx : undefined}>
            <VisibilitySelector
              value={meta.visibility}
              onChange={(v) => setMeta((m) => ({ ...m, visibility: v }))}
              disabled={!isOwner}
            />
          </Box>
          {meta.visibility === "PRIVATE" && isOwner ? (
            <Box sx={{ mt: 2 }}>
              <InvitesManager courseId={course.id} />
            </Box>
          ) : null}
        </DrawerSection>

        {/* Series (chuyên đề) membership — owner-only (D-147) */}
        {isOwner ? (
          <DrawerSection title={t("teach.series.title")}>
            <Box>
              <FieldLabel label={t("teach.series.pick")} hint={t("teach.series.tip")} />
              <ModernTextField
                select
                fullWidth
                value={meta.seriesId}
                onChange={(e) => setMeta((m) => ({ ...m, seriesId: e.target.value }))}
                slotProps={{ select: { displayEmpty: true } }}
                sx={meta.seriesId !== (course.seriesId ?? "") ? dirtyFieldSx : undefined}
              >
                <MenuItem value="">{t("teach.series.none")}</MenuItem>
                {(seriesOptions ?? []).map((s) => (
                  <MenuItem key={s.id} value={s.id}>
                    {s.title}
                    {s._count ? ` (${s._count.courses})` : ""}
                  </MenuItem>
                ))}
              </ModernTextField>
            </Box>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", flexWrap: "wrap" }}>
              <Button startIcon={<Add />} size="small" onClick={() => setSeriesDialogOpen(true)}>
                {t("teach.series.create")}
              </Button>
              {meta.seriesId ? (
                <ModernTextField
                  type="number"
                  label={t("teach.series.order")}
                  value={meta.seriesOrder}
                  onChange={(e) =>
                    setMeta((m) => ({
                      ...m,
                      seriesOrder: Math.max(0, Number.parseInt(e.target.value, 10) || 0),
                    }))
                  }
                  sx={{
                    width: 140,
                    ...(meta.seriesOrder !== (course.seriesOrder ?? 0) ? dirtyFieldSx : {}),
                  }}
                />
              ) : null}
            </Stack>
          </DrawerSection>
        ) : null}

        {/* Course appearance — accent color (plan-gated, whitelist only) */}
        <DrawerSection title={t("teach.course.sectionAppearance")}>
          <FieldLabel label={t("teach.fields.accentLabel")} hint={t("teach.fields.tips.accent")} />
          <Box sx={meta.accentKey !== (course.accentKey ?? null) ? dirtyContainerSx : undefined}>
            <CourseAccentPicker
              value={meta.accentKey}
              onChange={(v) => setMeta((m) => ({ ...m, accentKey: v }))}
            />
          </Box>
        </DrawerSection>
      </ModernFormDrawer>

      {/* ── Certificate settings drawer ── */}
      <ModernFormDrawer
        open={certOpen}
        onClose={() => setCertOpen(false)}
        title={t("certs.sectionTitle")}
        footer={
          <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end" }}>
            <Button variant="outlined" onClick={() => setCertOpen(false)}>
              {t("common.close")}
            </Button>
          </Stack>
        }
      >
        <CertificateSettings courseId={course.id} />
      </ModernFormDrawer>

      {/* ── Backup & Restore drawer (owner-only, Ultra) ── */}
      <ModernFormDrawer
        open={backupOpen}
        onClose={() => setBackupOpen(false)}
        title={t("teach.backup.sectionTitle")}
        footer={
          <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end" }}>
            <Button variant="outlined" onClick={() => setBackupOpen(false)}>
              {t("common.close")}
            </Button>
          </Stack>
        }
      >
        <CourseBackupSettings courseId={course.id} />
      </ModernFormDrawer>

      {/* ── Classroom drawer ── */}
      <ModernFormDrawer
        open={classroomOpen}
        onClose={() => setClassroomOpen(false)}
        title={t("teach.classroom.title")}
        footer={
          <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end" }}>
            <Button variant="outlined" onClick={() => setClassroomOpen(false)}>
              {t("common.close")}
            </Button>
          </Stack>
        }
      >
        <Tabs
          value={classroomTab}
          onChange={(_, v) => setClassroomTab(v)}
          sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}
        >
          <Tab
            icon={<CampaignOutlined sx={{ fontSize: 18 }} />}
            iconPosition="start"
            label={t("teach.classroom.announcements.title")}
            id="classroom-tab-announcements"
            sx={{ minHeight: 48, fontSize: "0.85rem" }}
          />
          <Tab
            icon={<PeopleOutlined sx={{ fontSize: 18 }} />}
            iconPosition="start"
            label={t("teach.classroom.coTeachers.title")}
            id="classroom-tab-teachers"
            sx={{ minHeight: 48, fontSize: "0.85rem" }}
          />
          <Tab
            icon={<VideocamOutlined sx={{ fontSize: 18 }} />}
            iconPosition="start"
            label={t("teach.classroom.liveSessions.title")}
            id="classroom-tab-sessions"
            sx={{ minHeight: 48, fontSize: "0.85rem" }}
          />
        </Tabs>

        <Box sx={{ mt: 2 }}>
          {classroomTab === 0 && <AnnouncementsManager courseId={course.id} />}
          {classroomTab === 1 && <CoTeachersManager courseId={course.id} isOwner={isOwner} />}
          {classroomTab === 2 && <LiveSessionsPanel courseId={course.id} isTeacher={true} />}
        </Box>
      </ModernFormDrawer>

      <ImagePickerDialog
        open={coverPicker}
        onClose={() => setCoverPicker(false)}
        confirmLabel={t("teach.course.chooseCover")}
        onSelect={(img) => setMeta((m) => ({ ...m, coverImage: img.url }))}
      />

      {/* ── Create-series dialog (D-147) ── */}
      <ModernDialog
        open={seriesDialogOpen}
        onClose={() => setSeriesDialogOpen(false)}
        maxWidth="xs"
        title={t("teach.series.createTitle")}
        footer={
          <>
            <Button onClick={() => setSeriesDialogOpen(false)} disabled={busy}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="contained"
              onClick={createSeries}
              disabled={busy || !newSeriesTitle.trim()}
            >
              {t("common.create")}
            </Button>
          </>
        }
      >
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          <ModernTextField
            label={t("teach.series.nameLabel")}
            value={newSeriesTitle}
            onChange={(e) => setNewSeriesTitle(e.target.value)}
            required
            fullWidth
            autoFocus
          />
          <ModernTextField
            label={t("teach.series.excerptLabel")}
            value={newSeriesExcerpt}
            onChange={(e) => setNewSeriesExcerpt(e.target.value)}
            fullWidth
            kind="textarea"
            rows={2}
          />
        </Stack>
      </ModernDialog>

      <ModernDialog
        open={leaveDialogOpen}
        onClose={() => setLeaveDialogOpen(false)}
        maxWidth="xs"
        title={t("teach.confirmLeave.title")}
        footer={
          <>
            <Button onClick={() => setLeaveDialogOpen(false)}>
              {t("teach.confirmLeave.stay")}
            </Button>
            <Button
              variant="contained"
              color="error"
              onClick={() => {
                setLeaveDialogOpen(false);
                router.push("/teach");
              }}
            >
              {t("teach.confirmLeave.leave")}
            </Button>
          </>
        }
      >
        <Typography variant="body2">{t("teach.confirmLeave.message")}</Typography>
      </ModernDialog>

      {/* ── Builder: content (left) + reference aside (right) ── */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "minmax(0, 1fr) 296px" },
          gap: { xs: 3, md: 0 },
          alignItems: "stretch",
        }}
      >
        <Box sx={{ minWidth: 0, pr: { md: 3 } }}>
          {/* ── Modules ── */}
          <Typography variant="h5">{t("teach.builder.heading")}</Typography>
          {course.modules.length > 0 ? (
            <Stack
              direction="row"
              sx={{ alignItems: "center", justifyContent: "space-between", gap: 2, mb: 2 }}
            >
              <Typography variant="body2" color="text.secondary">
                {t("teach.builder.hint")}
              </Typography>
              <Button
                startIcon={<Add />}
                sx={{ flexShrink: 0 }}
                onClick={() =>
                  setModuleDialog({ mode: "create", data: { sortOrder: course.modules.length } })
                }
              >
                {t("teach.module.add")}
              </Button>
            </Stack>
          ) : null}

          {course.modules.length === 0 ? (
            <OnboardingEmpty
              onAdd={() => setModuleDialog({ mode: "create", data: { sortOrder: 0 } })}
            />
          ) : (
            <DndContext
              id={`dnd-modules-${course.id}`}
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={onDragEnd(course.modules, (id, sortOrder) =>
                api(`/api/modules/${id}`, "PATCH", { sortOrder }),
              )}
            >
              <SortableContext
                items={course.modules.map((m) => m.id)}
                strategy={verticalListSortingStrategy}
              >
                <Stack spacing={2}>
                  {course.modules.map((mod, mi) => (
                    <SortableModuleCard
                      key={mod.id}
                      id={mod.id}
                      index={mi}
                      locked={mod.hasPassword || !!mod.availableFrom || !!mod.availableUntil}
                      busy={busy}
                      dragLabel={t("teach.common.moveUp")}
                      title={mod.title}
                      subline={[
                        t("teach.builder.lessonsCount", { count: mod.lessons.length }),
                        mod.sections.length
                          ? t("teach.builder.sectionsCount", { count: mod.sections.length })
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                      chips={
                        <>
                          {mod.hasPassword ? (
                            <Chip
                              size="small"
                              color="warning"
                              variant="outlined"
                              icon={<LockOutlined sx={{ fontSize: 14 }} />}
                              label={t("teach.module.passwordChip")}
                              sx={{ height: 22 }}
                            />
                          ) : null}
                          {mod.availableFrom || mod.availableUntil ? (
                            <Chip
                              size="small"
                              color="info"
                              variant="outlined"
                              icon={<ScheduleOutlined sx={{ fontSize: 14 }} />}
                              label={t("teach.module.scheduleChip")}
                              sx={{ height: 22 }}
                            />
                          ) : null}
                        </>
                      }
                      onEdit={() => setModuleDialog({ mode: "edit", data: mod })}
                      editLabel={t("teach.module.edit")}
                      deleteLabel={t("teach.module.delete")}
                      onDelete={() =>
                        setConfirmState({
                          message: t("teach.module.deleteConfirm", { title: mod.title }),
                          onConfirm: () =>
                            run(
                              () => api(`/api/modules/${mod.id}`, "DELETE"),
                              t("teach.module.deleted"),
                            ),
                        })
                      }
                    >
                      {/* Ungrouped lessons (render directly under the module). */}
                      <DndContext
                        id={`dnd-ungrouped-${mod.id}`}
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={onDragEnd(ungroupedLessons(mod), (id, sortOrder) =>
                          api(`/api/lessons/${id}`, "PATCH", { sortOrder }),
                        )}
                      >
                        <SortableContext
                          items={lessonIds(ungroupedLessons(mod))}
                          strategy={verticalListSortingStrategy}
                        >
                          <Stack spacing={0.25}>
                            {ungroupedLessons(mod).map((lesson) =>
                              lessonRow(ungroupedLessons(mod), lesson),
                            )}
                          </Stack>
                        </SortableContext>
                      </DndContext>

                      {/* Sub-modules (lesson groups). */}
                      <DndContext
                        id={`dnd-sections-${mod.id}`}
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={onDragEnd(mod.sections, (id, sortOrder) =>
                          api(`/api/sections/${id}`, "PATCH", { sortOrder }),
                        )}
                      >
                        <SortableContext
                          items={mod.sections.map((s) => s.id)}
                          strategy={verticalListSortingStrategy}
                        >
                          {mod.sections.map((section: Section) => (
                            <SortableSection
                              key={section.id}
                              id={section.id}
                              busy={busy}
                              dragLabel={t("teach.common.moveUp")}
                              title={section.title}
                              count={t("teach.builder.lessonsCount", {
                                count: sectionLessons(mod, section.id).length,
                              })}
                              editLabel={t("teach.section.edit")}
                              deleteLabel={t("teach.section.deleteConfirm", {
                                title: section.title,
                              })}
                              onEdit={() =>
                                setSectionDialog({
                                  moduleId: mod.id,
                                  mode: "edit",
                                  data: { id: section.id, title: section.title },
                                })
                              }
                              onDelete={() =>
                                setConfirmState({
                                  message: t("teach.section.deleteConfirm", {
                                    title: section.title,
                                  }),
                                  onConfirm: () =>
                                    run(
                                      () => api(`/api/sections/${section.id}`, "DELETE"),
                                      t("teach.section.deleted"),
                                    ),
                                })
                              }
                            >
                              <DndContext
                                id={`dnd-section-lessons-${section.id}`}
                                sensors={sensors}
                                collisionDetection={closestCenter}
                                onDragEnd={onDragEnd(
                                  sectionLessons(mod, section.id),
                                  (id, sortOrder) =>
                                    api(`/api/lessons/${id}`, "PATCH", { sortOrder }),
                                )}
                              >
                                <SortableContext
                                  items={lessonIds(sectionLessons(mod, section.id))}
                                  strategy={verticalListSortingStrategy}
                                >
                                  <Stack spacing={0.25}>
                                    {sectionLessons(mod, section.id).map((lesson) =>
                                      lessonRow(sectionLessons(mod, section.id), lesson),
                                    )}
                                  </Stack>
                                </SortableContext>
                              </DndContext>
                              <Button
                                size="small"
                                startIcon={<Add />}
                                sx={{ mt: 0.5, color: "text.secondary" }}
                                onClick={() =>
                                  setLessonDialog({ moduleId: mod.id, sectionId: section.id })
                                }
                              >
                                {t("teach.lesson.addToSection")}
                              </Button>
                            </SortableSection>
                          ))}
                        </SortableContext>
                      </DndContext>

                      {/* Module-level add actions */}
                      <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: "wrap" }}>
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<Add />}
                          onClick={() => setLessonDialog({ moduleId: mod.id, sectionId: null })}
                        >
                          {t("teach.lesson.add")}
                        </Button>
                        <Button
                          size="small"
                          startIcon={<FolderOutlined />}
                          sx={{ color: "text.secondary" }}
                          onClick={() => setSectionDialog({ moduleId: mod.id, mode: "create" })}
                        >
                          {t("teach.section.add")}
                        </Button>
                      </Stack>
                    </SortableModuleCard>
                  ))}
                </Stack>
              </SortableContext>
            </DndContext>
          )}

          {/* Add-module footer button (when modules exist) */}
          {course.modules.length > 0 ? (
            <Button
              fullWidth
              startIcon={<Add />}
              onClick={() =>
                setModuleDialog({ mode: "create", data: { sortOrder: course.modules.length } })
              }
              sx={{
                mt: 2,
                py: 1.5,
                border: "1px dashed",
                borderColor: "divider",
                borderRadius: `${tokens.radius.md}px`,
                color: "primary.main",
                "&:hover": {
                  borderColor: "primary.main",
                  bgcolor: "action.hover",
                  borderStyle: "solid",
                },
              }}
            >
              {t("teach.module.add")}
            </Button>
          ) : null}
        </Box>
        <BuilderAside course={course} />
      </Box>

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
              moduleDialog.mode === "create" ? t("teach.module.added") : t("teach.module.updated"),
            )
          }
        />
      ) : null}

      {lessonDialog ? (
        <LessonDialog
          busy={busy}
          onClose={() => setLessonDialog(null)}
          onSubmit={(body) =>
            run(async () => {
              const mod = course.modules.find((m) => m.id === lessonDialog.moduleId);
              await api(`/api/modules/${lessonDialog.moduleId}/lessons`, "POST", {
                ...body,
                sortOrder: mod?.lessons.length ?? 0,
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

/** One stat in the course summary strip. */
/** Module card — sortable, with number badge, accent stripe and gating chips. */
function SortableModuleCard({
  id,
  index,
  locked,
  busy,
  dragLabel,
  title,
  subline,
  chips,
  onEdit,
  editLabel,
  onDelete,
  deleteLabel,
  children,
}: {
  id: string;
  index: number;
  locked: boolean;
  busy: boolean;
  dragLabel: string;
  title: string;
  subline: string;
  chips: ReactNode;
  onEdit: () => void;
  editLabel: string;
  onDelete: () => void;
  deleteLabel: string;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled: busy,
  });
  const accent: PaletteKey = locked ? "secondary" : "primary";

  return (
    <Paper
      ref={setNodeRef}
      variant="outlined"
      sx={{
        position: "relative",
        borderRadius: `${tokens.radius.md}px`,
        overflow: "hidden",
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.6 : 1,
        boxShadow: isDragging ? 8 : "none",
        "&::before": {
          content: '""',
          position: "absolute",
          left: 0,
          top: 0,
          bottom: 0,
          width: 4,
          bgcolor: `${accent}.main`,
        },
        "&:hover .mod-actions": { opacity: 1 },
      }}
    >
      <Stack direction="row" sx={{ alignItems: "center", gap: 1.25, p: 2, pl: 2.25 }}>
        <DragHandle attributes={attributes} listeners={listeners} label={dragLabel} />
        <Box
          sx={{
            flexShrink: 0,
            width: 34,
            height: 34,
            borderRadius: `${tokens.radius.sm}px`,
            display: "grid",
            placeItems: "center",
            color: "common.white",
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            background: (theme) =>
              `linear-gradient(135deg, ${theme.palette[accent].light}, ${theme.palette[accent].dark})`,
          }}
        >
          {index + 1}
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" sx={{ alignItems: "center", gap: 1, flexWrap: "wrap" }}>
            <Typography variant="h6" sx={{ fontSize: 16 }}>
              {title}
            </Typography>
            {chips}
          </Stack>
          <Typography variant="caption" color="text.secondary">
            {subline}
          </Typography>
        </Box>
        <Stack
          direction="row"
          spacing={0.25}
          className="mod-actions"
          sx={{ opacity: { xs: 1, md: 0.45 }, transition: "opacity .15s" }}
        >
          <Tooltip title={editLabel}>
            <IconButton size="small" onClick={onEdit}>
              <EditOutlined fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title={deleteLabel}>
            <IconButton size="small" color="error" onClick={onDelete}>
              <DeleteOutlined fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
      </Stack>
      <Divider />
      <Box sx={{ p: 2, pt: 1.5 }}>{children}</Box>
    </Paper>
  );
}

/** A single lesson row — sortable, with coloured type icon + hover actions. */
function SortableLessonRow({
  lesson,
  meta,
  busy,
  incomplete,
  incompleteLabel,
  dragLabel,
  editLabel,
  deleteLabel,
  onDelete,
}: {
  lesson: Lesson;
  meta: string;
  busy: boolean;
  incomplete: boolean;
  incompleteLabel: string;
  dragLabel: string;
  editLabel: string;
  deleteLabel: string;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: lesson.id,
    disabled: busy,
  });

  return (
    <Stack
      ref={setNodeRef}
      direction="row"
      sx={{
        alignItems: "center",
        gap: 1,
        px: 1,
        py: 0.75,
        borderRadius: `${tokens.radius.sm}px`,
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.6 : 1,
        bgcolor: isDragging ? "action.hover" : "transparent",
        "&:hover": { bgcolor: "action.hover" },
        "&:hover .lesson-actions": { opacity: 1 },
      }}
    >
      <DragHandle attributes={attributes} listeners={listeners} label={dragLabel} />
      <LessonTypeIcon type={lesson.type} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 500 }} noWrap>
          {lesson.title}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {meta}
        </Typography>
      </Box>
      {incomplete ? (
        <Chip
          size="small"
          color="warning"
          variant="outlined"
          label={incompleteLabel}
          sx={{ height: 22, fontSize: 11, flexShrink: 0 }}
        />
      ) : null}
      <Stack
        direction="row"
        spacing={0.25}
        className="lesson-actions"
        sx={{ opacity: { xs: 1, md: 0 }, transition: "opacity .15s" }}
      >
        <Tooltip title={editLabel}>
          <IconButton size="small" component={Link} href={`/teach/lessons/${lesson.id}`}>
            <EditOutlined fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title={deleteLabel}>
          <IconButton size="small" color="error" onClick={onDelete}>
            <DeleteOutlined fontSize="small" />
          </IconButton>
        </Tooltip>
      </Stack>
    </Stack>
  );
}

/** A sub-module (lesson group) — sortable, indented, with its own lessons. */
function SortableSection({
  id,
  title,
  count,
  busy,
  dragLabel,
  onEdit,
  editLabel,
  onDelete,
  deleteLabel,
  children,
}: {
  id: string;
  title: string;
  count: string;
  busy: boolean;
  dragLabel: string;
  onEdit: () => void;
  editLabel: string;
  onDelete: () => void;
  deleteLabel: string;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled: busy,
  });

  return (
    <Box
      ref={setNodeRef}
      sx={{
        mt: 1,
        p: 1.25,
        borderRadius: `${tokens.radius.sm}px`,
        bgcolor: "action.hover",
        border: "1px solid",
        borderColor: "divider",
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.6 : 1,
        "&:hover .section-actions": { opacity: 1 },
      }}
    >
      <Stack direction="row" sx={{ alignItems: "center", gap: 0.75, pb: 0.5 }}>
        <DragHandle attributes={attributes} listeners={listeners} label={dragLabel} />
        <FolderOutlined sx={{ fontSize: 17, color: "text.secondary" }} />
        <Typography variant="subtitle2" sx={{ flex: 1, minWidth: 0, fontWeight: 600 }} noWrap>
          {title}
        </Typography>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ fontFamily: "var(--font-mono)" }}
        >
          {count}
        </Typography>
        <Stack
          direction="row"
          spacing={0.25}
          className="section-actions"
          sx={{ opacity: { xs: 1, md: 0.45 }, transition: "opacity .15s" }}
        >
          <Tooltip title={editLabel}>
            <IconButton size="small" onClick={onEdit}>
              <EditOutlined fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title={deleteLabel}>
            <IconButton size="small" color="error" onClick={onDelete}>
              <DeleteOutlined fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
      </Stack>
      <Box sx={{ pl: 1 }}>{children}</Box>
    </Box>
  );
}

/** Onboarding empty-state shown when a course has no modules yet. */
function OnboardingEmpty({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation();
  const steps = [
    t("teach.onboarding.step1"),
    t("teach.onboarding.step2"),
    t("teach.onboarding.step3"),
    t("teach.onboarding.step4"),
  ];
  return (
    <Paper
      variant="outlined"
      sx={{
        mt: 2,
        p: { xs: 3, sm: 5 },
        borderRadius: `${tokens.radius.md}px`,
        borderStyle: "dashed",
        textAlign: "center",
      }}
    >
      <Box
        sx={{
          width: 56,
          height: 56,
          mx: "auto",
          mb: 2,
          borderRadius: `${tokens.radius.md}px`,
          display: "grid",
          placeItems: "center",
          color: "common.white",
          background: (theme) =>
            `linear-gradient(135deg, ${theme.palette.primary.light}, ${theme.palette.primary.dark})`,
          "& svg": { fontSize: 28 },
        }}
      >
        <AutoStories />
      </Box>
      <Typography variant="h5">{t("teach.onboarding.title")}</Typography>
      <Typography
        variant="body2"
        color="text.secondary"
        sx={{ mt: 1, mb: 3, maxWidth: 460, mx: "auto" }}
      >
        {t("teach.onboarding.body")}
      </Typography>
      <Stack
        direction="row"
        spacing={1}
        sx={{
          justifyContent: "center",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 1,
          mb: 3,
        }}
      >
        {steps.map((label, i) => {
          const colorKey = ["primary", "info", "secondary", "success"][i] as
            | "primary"
            | "info"
            | "secondary"
            | "success";
          return (
            <Fragment key={i}>
              <Chip
                label={`${label}`}
                variant="outlined"
                color={colorKey}
                icon={
                  <Box
                    component="span"
                    sx={{
                      width: 18,
                      height: 18,
                      borderRadius: "50%",
                      bgcolor: `${colorKey}.main`,
                      color: `${colorKey}.contrastText`,
                      fontSize: 11,
                      fontWeight: 700,
                      display: "grid",
                      placeItems: "center",
                    }}
                  >
                    {i + 1}
                  </Box>
                }
                sx={{
                  "& .MuiChip-icon": { ml: 0.75 },
                  fontWeight: 600,
                  bgcolor: (theme) =>
                    `rgba(${(theme.vars || theme).palette[colorKey].mainChannel} / 0.04)`,
                  borderColor: (theme) =>
                    `rgba(${(theme.vars || theme).palette[colorKey].mainChannel} / 0.25)`,
                  "&:hover": {
                    bgcolor: (theme) =>
                      `rgba(${(theme.vars || theme).palette[colorKey].mainChannel} / 0.08)`,
                    borderColor: `${colorKey}.main`,
                  },
                }}
              />
              {i < steps.length - 1 && (
                <ArrowForwardRounded
                  sx={{
                    fontSize: 16,
                    color: "text.secondary",
                    opacity: 0.5,
                    mx: 0.25,
                  }}
                />
              )}
            </Fragment>
          );
        })}
      </Stack>
      <Button variant="contained" size="large" startIcon={<RocketLaunchOutlined />} onClick={onAdd}>
        {t("teach.onboarding.cta")}
      </Button>
    </Paper>
  );
}

/**
 * Live outline of THIS course — titles only, nested by the real hierarchy
 * (Course → Chapter → Section → Lesson), so the teacher sees their structure at
 * a glance. Colour-coded dots mirror the level scheme; lessons use their type
 * colour. Mirrors the canvas order (ungrouped lessons before sections).
 */
function CourseOutline({ course }: { course: SafeCourseDetail }) {
  const { t } = useTranslation();
  type Row = { key: string; depth: number; label: string; dot: string; bold?: boolean };
  const rows: Row[] = [
    { key: course.id, depth: 0, label: course.title, dot: "text.primary", bold: true },
  ];
  for (const mod of course.modules) {
    rows.push({ key: `m-${mod.id}`, depth: 1, label: mod.title, dot: "primary.main" });
    for (const l of mod.lessons.filter((x) => x.sectionId == null))
      rows.push({
        key: l.id,
        depth: 2,
        label: l.title,
        dot: `${LESSON_TYPE_META[l.type].palette}.main`,
      });
    for (const sec of mod.sections) {
      rows.push({ key: `s-${sec.id}`, depth: 2, label: sec.title, dot: "text.disabled" });
      for (const l of mod.lessons.filter((x) => x.sectionId === sec.id))
        rows.push({
          key: l.id,
          depth: 3,
          label: l.title,
          dot: `${LESSON_TYPE_META[l.type].palette}.main`,
        });
    }
  }

  // Track overflow so we can fade the top/bottom edges as a "more content" hint.
  const scrollRef = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState({ top: false, bottom: false });
  const updateOverflow = () => {
    const el = scrollRef.current;
    if (!el) return;
    setOver({
      top: el.scrollTop > 4,
      bottom: el.scrollTop + el.clientHeight < el.scrollHeight - 4,
    });
  };
  useEffect(() => {
    updateOverflow();
    window.addEventListener("resize", updateOverflow);
    return () => window.removeEventListener("resize", updateOverflow);
    // Recompute when the outline content changes (rows length is a good proxy).
  }, [rows.length]);

  return (
    <Paper variant="outlined" sx={{ borderRadius: `${tokens.radius.md}px`, p: 2 }}>
      <Typography variant="subtitle2" sx={{ fontWeight: 650, mb: 1 }}>
        {t("teach.builder.outlineTitle")}
      </Typography>
      {course.modules.length === 0 ? (
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: "block", lineHeight: 1.5 }}
        >
          {t("teach.builder.outlineEmpty")}
        </Typography>
      ) : (
        <Box sx={{ position: "relative" }}>
          <Box
            ref={scrollRef}
            onScroll={updateOverflow}
            sx={(theme) => ({
              maxHeight: "360px",
              overflowY: "auto",
              pr: 0.5,
              // Scrollbar hidden by default, revealed on hover.
              scrollbarWidth: "thin",
              scrollbarColor: "transparent transparent",
              "&:hover": { scrollbarColor: `${theme.palette.divider} transparent` },
              "&::-webkit-scrollbar": { width: 6 },
              "&::-webkit-scrollbar-track": { background: "transparent" },
              "&::-webkit-scrollbar-thumb": {
                backgroundColor: "transparent",
                borderRadius: 8,
                transition: "background-color .2s",
              },
              "&:hover::-webkit-scrollbar-thumb": { backgroundColor: theme.palette.divider },
            })}
          >
            {rows.map((r) => (
              <Stack
                key={r.key}
                direction="row"
                sx={{ alignItems: "center", gap: 1, py: 0.4, pl: r.depth * 1.75 }}
              >
                <Box
                  sx={{
                    width: r.bold ? 9 : 7,
                    height: r.bold ? 9 : 7,
                    borderRadius: "2px",
                    bgcolor: r.dot,
                    flexShrink: 0,
                  }}
                />
                <Typography
                  variant="body2"
                  noWrap
                  title={r.label}
                  sx={{
                    fontSize: r.depth === 0 ? 13.5 : 12.5,
                    fontWeight: r.bold ? 650 : r.depth === 1 ? 600 : 400,
                    color: r.depth >= 2 ? "text.secondary" : "text.primary",
                  }}
                >
                  {r.label}
                </Typography>
              </Stack>
            ))}
          </Box>

          {/* Top fade — appears once scrolled down. */}
          <Box
            sx={(theme) => ({
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: 28,
              pointerEvents: "none",
              opacity: over.top ? 1 : 0,
              transition: "opacity .2s",
              background: `linear-gradient(to bottom, ${theme.palette.background.paper}, transparent)`,
            })}
          />
          {/* Bottom fade + chevron — signals there's more below. */}
          <Box
            sx={(theme) => ({
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              height: 32,
              pointerEvents: "none",
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "center",
              opacity: over.bottom ? 1 : 0,
              transition: "opacity .2s",
              background: `linear-gradient(to top, ${theme.palette.background.paper}, transparent)`,
            })}
          >
            <KeyboardArrowDownRounded sx={{ fontSize: 18, color: "text.secondary", mb: 0.25 }} />
          </Box>
        </Box>
      )}
    </Paper>
  );
}

/**
 * Sticky reference rail: a lesson-type legend plus a live outline of the course
 * so teachers understand the tool and see their own structure at a glance.
 */
function BuilderAside({ course }: { course: SafeCourseDetail }) {
  const { t } = useTranslation();
  return (
    <Box
      component="aside"
      sx={{
        position: { md: "sticky" },
        top: { md: 24 },
        alignSelf: "start",
        // Push the rail down so its top lines up with the first module card
        // (past the "Course content" heading + hint, which only show when there
        // are modules). Keeps the two columns visually balanced.
        mt: { md: course.modules.length > 0 ? "76px" : 0 },
        display: "flex",
        flexDirection: "column",
        gap: 2.5,
      }}
    >
      <CourseOutline course={course} />

      <Box>
        <Typography
          variant="overline"
          color="text.secondary"
          sx={{ letterSpacing: ".12em", display: "block", mb: 1.25 }}
        >
          {t("teach.builder.legendTitle")}
        </Typography>
        <Stack spacing={1.5}>
          {LESSON_TYPES.map((lt) => (
            <Stack key={lt} direction="row" spacing={1.25} sx={{ alignItems: "flex-start" }}>
              <LessonTypeIcon type={lt} size={30} />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {t(`teach.lessonType.${lt.toLowerCase()}.label`)}
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ display: "block", lineHeight: 1.45 }}
                >
                  {t(`teach.lessonType.${lt.toLowerCase()}.desc`)}
                </Typography>
              </Box>
            </Stack>
          ))}
        </Stack>
      </Box>
    </Box>
  );
}

type VisibilityKey = "DRAFT" | "PRIVATE" | "PUBLIC";
const VISIBILITY_META: Record<
  VisibilityKey,
  { icon: (p: SvgIconProps) => ReactNode; palette: "warning" | "primary" | "success" }
> = {
  DRAFT: { icon: (p) => <EditNoteOutlined {...p} />, palette: "warning" },
  PRIVATE: { icon: (p) => <LockOutlined {...p} />, palette: "primary" },
  PUBLIC: { icon: (p) => <PublicOutlined {...p} />, palette: "success" },
};

/** Visibility chooser as three explanatory cards (clearer than a dropdown). */
function VisibilitySelector({
  value,
  onChange,
  disabled = false,
}: {
  value: VisibilityKey;
  onChange: (v: VisibilityKey) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  // Private courses are plan-gated (max_private_courses). limit 0 → the plan
  // can't set Private at all; clicking the card opens the upgrade prompt instead
  // of selecting it. (Premium at-quota still selects; the server blocks on save.)
  const privateLimit = useLimit(FEATURES.MAX_PRIVATE_COURSES);
  const { openUpgrade } = useEntitlements();
  return (
    <Stack spacing={1.25}>
      {(["DRAFT", "PRIVATE", "PUBLIC"] as const).map((v) => {
        const active = value === v;
        const m = VISIBILITY_META[v];
        const locked = v === "PRIVATE" && privateLimit <= 0;
        const pick = () => {
          if (disabled) return;
          if (locked) openUpgrade(FEATURES.MAX_PRIVATE_COURSES);
          else onChange(v);
        };
        return (
          <Box
            key={v}
            role="radio"
            aria-checked={active}
            tabIndex={disabled ? -1 : 0}
            onClick={pick}
            onKeyDown={(e) => {
              if (disabled) return;
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                pick();
              }
            }}
            sx={(theme) => ({
              display: "flex",
              gap: 1.5,
              alignItems: "flex-start",
              p: 1.5,
              cursor: disabled ? "default" : "pointer",
              pointerEvents: disabled ? "none" : "auto",
              opacity: disabled ? 0.65 : 1,
              borderRadius: `${tokens.radius.md}px`,
              border: "1.5px solid",
              borderColor: active ? `${m.palette}.main` : "divider",
              bgcolor: active
                ? `rgba(${(theme.vars || theme).palette[m.palette].mainChannel} / 0.08)`
                : "transparent",
              boxShadow: active
                ? `0 0 0 3px rgba(${(theme.vars || theme).palette[m.palette].mainChannel} / 0.16)`
                : "none",
              ...theme.applyStyles("dark", {
                bgcolor: active
                  ? `rgba(${(theme.vars || theme).palette[m.palette].mainChannel} / 0.16)`
                  : "transparent",
              }),
              transition: "all .14s",
              "&:hover": { borderColor: `${m.palette}.main` },
              "&:focus-visible": {
                outline: "2px solid",
                outlineColor: `${m.palette}.main`,
                outlineOffset: 2,
              },
            })}
          >
            <Box
              sx={(theme) => ({
                width: 38,
                height: 38,
                borderRadius: `${tokens.radius.sm}px`,
                display: "grid",
                placeItems: "center",
                flexShrink: 0,
                bgcolor: `rgba(${(theme.vars || theme).palette[m.palette].mainChannel} / 0.12)`,
                color: `${m.palette}.main`,
                ...theme.applyStyles("dark", {
                  bgcolor: `rgba(${(theme.vars || theme).palette[m.palette].mainChannel} / 0.24)`,
                }),
              })}
            >
              <ModernPremiumFeature allowed={!locked} icon={m.icon({ sx: { fontSize: 21 } })} />
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 650 }}>
                  {t(`teach.visibility.${v.toLowerCase()}`)}
                </Typography>
                {active ? (
                  <CheckRounded sx={{ fontSize: 18, ml: "auto", color: `${m.palette}.main` }} />
                ) : null}
              </Stack>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                {locked
                  ? t("features.gate.privateCourse")
                  : t(`teach.visibility.help.${v.toLowerCase()}`)}
              </Typography>
            </Box>
          </Box>
        );
      })}
    </Stack>
  );
}

/** Parse a "x% y%" position string into numeric percentages (default centre). */
function parsePosition(p: string): { x: number; y: number } {
  const m = /(-?\d+(?:\.\d+)?)%\s+(-?\d+(?:\.\d+)?)%/.exec(p || "");
  return m ? { x: Number(m[1]), y: Number(m[2]) } : { x: 50, y: 50 };
}

/**
 * Cover image control: shows the cover in the SAME 16:9 frame as the course
 * card, and lets the teacher drag the image to choose which part is visible
 * (like repositioning a Facebook cover). The chosen focal point is saved as a
 * background-position and applied identically on the public card.
 */
function CoverReposition({
  url,
  position,
  onPosition,
  onChange,
  onRemove,
}: {
  url: string;
  position: string;
  onPosition: (p: string) => void;
  onChange: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const frameRef = useRef<HTMLDivElement>(null);
  const drag = useRef<null | {
    sx: number;
    sy: number;
    px: number;
    py: number;
    w: number;
    h: number;
  }>(null);
  const pos = parsePosition(position);

  if (!url) {
    return (
      <Box
        sx={{
          aspectRatio: "16 / 9",
          borderRadius: `${tokens.radius.md}px`,
          border: "1px dashed",
          borderColor: "divider",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 1.5,
          textAlign: "center",
          p: 2,
        }}
      >
        <Typography variant="caption" color="text.secondary">
          {t("teach.course.coverEmpty")}
        </Typography>
        <Button variant="outlined" startIcon={<ImageOutlined />} onClick={onChange}>
          {t("teach.course.addCover")}
        </Button>
      </Box>
    );
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = frameRef.current;
    if (!el) return;
    el.setPointerCapture(e.pointerId);
    const r = el.getBoundingClientRect();
    drag.current = { sx: e.clientX, sy: e.clientY, px: pos.x, py: pos.y, w: r.width, h: r.height };
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const nx = Math.min(100, Math.max(0, d.px - ((e.clientX - d.sx) / d.w) * 100));
    const ny = Math.min(100, Math.max(0, d.py - ((e.clientY - d.sy) / d.h) * 100));
    onPosition(`${Math.round(nx)}% ${Math.round(ny)}%`);
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    drag.current = null;
    try {
      frameRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* capture may already be released */
    }
  };

  return (
    <Box>
      <Box
        ref={frameRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        sx={{
          position: "relative",
          aspectRatio: "16 / 9",
          borderRadius: `${tokens.radius.md}px`,
          overflow: "hidden",
          border: "1px solid",
          borderColor: "divider",
          cursor: "grab",
          touchAction: "none",
          userSelect: "none",
          backgroundImage: `url(${url})`,
          backgroundSize: "cover",
          backgroundPosition: `${pos.x}% ${pos.y}%`,
          "&:active": { cursor: "grabbing" },
          "&:hover .cover-drag-hint": { opacity: 1 },
        }}
      >
        <Box
          className="cover-drag-hint"
          sx={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 0.75,
            color: "common.white",
            bgcolor: "rgba(20,24,19,0.32)",
            opacity: 0,
            transition: "opacity .18s",
            pointerEvents: "none",
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <OpenWithRounded sx={{ fontSize: 18 }} />
          {t("teach.course.coverReposition")}
        </Box>
      </Box>
      <Stack direction="row" spacing={1} sx={{ mt: 1.25, flexWrap: "wrap", alignItems: "center" }}>
        <Button size="small" variant="outlined" startIcon={<ImageOutlined />} onClick={onChange}>
          {t("teach.course.changeCover")}
        </Button>
        <Button
          size="small"
          startIcon={<RestartAltOutlined />}
          sx={{ color: "text.secondary" }}
          onClick={() => onPosition("50% 50%")}
        >
          {t("teach.course.resetPosition")}
        </Button>
        <Button
          size="small"
          color="error"
          startIcon={<DeleteOutlined />}
          sx={{ ml: "auto" }}
          onClick={onRemove}
        >
          {t("common.delete")}
        </Button>
      </Stack>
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
  // Password + scheduled-release gating (module_access_lock). When the plan lacks
  // it, the access-lock inputs are disabled and clicking the section prompts an
  // upgrade. Mirrors the server gate in the module create/update routes.
  const { allowed: canLock } = useFeature(FEATURES.MODULE_ACCESS_LOCK);
  const { openUpgrade } = useEntitlements();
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
          autoComplete="off"
        />
        <ModernTextField
          label={t("teach.fields.summary")}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          fullWidth
          kind="textarea"
          minRows={2}
          autoComplete="off"
        />
        <Divider textAlign="left">
          <Stack
            direction="row"
            sx={{ alignItems: "center", gap: 0.75, cursor: canLock ? "default" : "pointer" }}
            onClick={canLock ? undefined : () => openUpgrade(FEATURES.MODULE_ACCESS_LOCK)}
          >
            <ModernPremiumFeature
              allowed={canLock}
              icon={<Typography variant="caption">{t("teach.module.accessSection")}</Typography>}
            />
          </Stack>
        </Divider>
        {!canLock ? (
          <Typography variant="caption" sx={{ color: "text.secondary", mt: -1 }}>
            {t("features.gate.moduleLock")}
          </Typography>
        ) : null}
        <ModernTextField
          label={d.hasPassword ? t("teach.module.newPassword") : t("teach.module.password")}
          kind="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          fullWidth
          disabled={clearPassword || !canLock}
          autoComplete="new-password"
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
            disabled={!canLock}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <ModernTextField
            label={t("teach.module.availableUntil")}
            type="datetime-local"
            value={until}
            onChange={(e) => setUntil(e.target.value)}
            fullWidth
            disabled={!canLock}
            slotProps={{ inputLabel: { shrink: true } }}
          />
        </Stack>
      </Stack>
    </ModernDialog>
  );
}

function LessonDialog({
  busy,
  onClose,
  onSubmit,
}: {
  busy: boolean;
  onClose: () => void;
  onSubmit: (body: Record<string, unknown>) => void;
}) {
  const { t } = useTranslation();
  const [title, setTitle] = useState("");
  const [type, setType] = useState<LessonType>("READING");

  return (
    <ModernDialog
      open
      onClose={onClose}
      maxWidth="sm"
      title={t("teach.lesson.add")}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="contained"
            onClick={() => onSubmit({ title, type })}
            disabled={busy || !title.trim()}
          >
            {t("teach.lesson.addSubmit")}
          </Button>
        </>
      }
    >
      <Stack spacing={2.5} sx={{ mt: 1 }}>
        <ModernTextField
          label={t("teach.fields.title")}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          fullWidth
          autoFocus
        />
        <Box>
          <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
            {t("teach.lesson.chooseType")}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1.5 }}>
            {t("teach.lesson.typeHint")}
          </Typography>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
              gap: 1.25,
            }}
          >
            {LESSON_TYPES.map((lt) => {
              const active = type === lt;
              const palette = LESSON_TYPE_META[lt].palette;
              return (
                <Box
                  key={lt}
                  role="radio"
                  aria-checked={active}
                  tabIndex={0}
                  onClick={() => setType(lt)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setType(lt);
                    }
                  }}
                  sx={(theme) => ({
                    display: "flex",
                    gap: 1.5,
                    alignItems: "flex-start",
                    p: 1.5,
                    cursor: "pointer",
                    borderRadius: `${tokens.radius.md}px`,
                    border: "1.5px solid",
                    borderColor: active ? `${palette}.main` : "divider",
                    bgcolor: active
                      ? `rgba(${(theme.vars || theme).palette[palette].mainChannel} / 0.08)`
                      : "transparent",
                    boxShadow: active
                      ? `0 0 0 3px rgba(${(theme.vars || theme).palette[palette].mainChannel} / 0.16)`
                      : "none",
                    ...theme.applyStyles("dark", {
                      bgcolor: active
                        ? `rgba(${(theme.vars || theme).palette[palette].mainChannel} / 0.16)`
                        : "transparent",
                    }),
                    transition: "all .14s",
                    "&:hover": { borderColor: `${palette}.main` },
                    "&:focus-visible": {
                      outline: "2px solid",
                      outlineColor: `${palette}.main`,
                      outlineOffset: 2,
                    },
                  })}
                >
                  <LessonTypeIcon type={lt} size={40} />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 650 }}>
                        {t(`teach.lessonType.${lt.toLowerCase()}.label`)}
                      </Typography>
                      {active ? (
                        <CheckRounded sx={{ fontSize: 18, ml: "auto", color: `${palette}.main` }} />
                      ) : null}
                    </Stack>
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                      {t(`teach.lessonType.${lt.toLowerCase()}.desc`)}
                    </Typography>
                  </Box>
                </Box>
              );
            })}
          </Box>
        </Box>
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
