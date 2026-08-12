"use client";

import {
  Box,
  Button,
  CircularProgress,
  Divider,
  IconButton,
  InputAdornment,
  LinearProgress,
  ListSubheader,
  MenuItem,
  Paper,
  Stack,
  Tooltip,
  Typography,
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
import ModernToggle from "@/components/ModernToggle";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import {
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
import ModernButton from "@/components/ModernButton";
import ModernChip, { type ChipTone } from "@/components/ModernChip";
import {
  PublishIcon,
  CheckCircleIcon,
  GearIcon,
  RestoreIcon,
  ChartBarIcon,
  ExternalLinkIcon,
  StackIcon,
  BookIcon,
  LockIcon,
  ClockIcon,
  GripIcon,
  PencilIcon,
  TrashIcon,
  PlusIcon,
  FolderIcon,
  BookOpenIcon,
  MegaphoneIcon,
  UsersIcon,
  VideoIcon,
  ChevronIcon,
  GlobeIcon,
  CheckIcon,
  ImageIcon,
  PaperclipIcon,
  SendIcon,
} from "@/components/icons";
import ModernDateTimePicker from "@/components/ModernDateTimePicker";
import ModernDialog from "@/components/ModernDialog";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernFormDrawer, { DrawerSection } from "@/components/ModernFormDrawer";
import ModernField from "@/components/ModernField";
import StatStrip, { Stat } from "@/components/StatStrip";
import ModernTabs from "@/components/ModernTabs";
import CertificateSettings from "./CertificateSettings";
import ShareCourseDialog from "./ShareCourseDialog";
import ProctorSettings from "./ProctorSettings";
import CourseBackupSettings from "./CourseBackupSettings";
import CourseFileHub from "./CourseFileHub";
import CourseActionMenu, { type CourseOpsSummary } from "./CourseActionMenu";
import CourseAccentPicker from "./CourseAccentPicker";
import ModernPremiumFeature from "@/components/ModernPremiumFeature";
import LessonTypeIcon, { LESSON_TYPE_META } from "@/components/LessonTypeIcon";
import CourseBackgroundPicker from "./CourseBackgroundPicker";
import type { CourseAccentKey } from "@/configs/course-accents";
import type { CourseBackground } from "@/lib/course-settings";
import { FEATURES } from "@/configs/features";
import { useEntitlements, useLimit } from "@/contexts/EntitlementContext";
import { useOwnerFeature } from "@/contexts/OwnerEntitlementContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation, useLocale } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import { LESSON_TYPES, COURSE_LEVELS } from "@/lib/validation";
import { isOwnershipLost } from "@/utils/ownership-lost";
import { resolveLocale, type LocalizedString } from "@/utils/resolve-locale";
import type { SafeCourseDetail } from "@/utils/get-course";
import type { LessonReadiness } from "@/utils/get-course-readiness";
import { useAuth } from "@/contexts/AuthContext";
import { serverErrorMessage } from "@/lib/resolve-field-error";
import AnnouncementsManager from "./classroom/AnnouncementsManager";
import CoTeachersManager from "./classroom/CoTeachersManager";
import LiveSessionsPanel from "./classroom/LiveSessionsPanel";
import OwnerTransferPanel from "./classroom/OwnerTransferPanel";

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

type Module = SafeCourseDetail["modules"][number];
type Lesson = Module["lessons"][number];
type Section = Module["sections"][number];
type LessonType = (typeof LESSON_TYPES)[number];
type PaletteKey = "primary" | "secondary" | "success" | "error" | "info" | "warning";

// Lesson-type identity (icon + palette per "room") is the shared LessonTypeIcon
// primitive, imported above — one source across the editor and the player rail.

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
        <GripIcon size={18} />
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

function metaFromCourse(course: SafeCourseDetail) {
  return {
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
    // Content background — course-level since 2026-07-28 (owner-only).
    bgType: (course.bgType ?? "none") as CourseBackground["bgType"],
    bgColor: course.bgColor ?? null,
    bgImage: course.bgImage ?? null,
    // "Bạn sẽ học được gì" bullets + series membership (D-147).
    outcomes: (course.outcomes ?? []) as string[],
    seriesId: course.seriesId ?? "",
    seriesOrder: course.seriesOrder ?? 0,
  };
}

function metaFieldEqual(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return JSON.stringify(a) === JSON.stringify(b);
  return a === b;
}

/**
 * Rebase field-by-field sau một `saveMeta()` round-trip (L15, audit
 * 2026-08-05). Chỉ lấy giá trị SERVER cho field nào `prev` vẫn còn khớp với
 * cái đã GỬI LÊN (`submitted`) — field đó chưa bị ai đụng lại từ lúc bấm lưu.
 * Field nào `prev` đã khác `submitted` (người dùng gõ tiếp trong lúc
 * router.refresh() round-trip) thì GIỮ `prev`, không ghi đè.
 */
function mergeMetaAfterSave<T extends Record<string, unknown>>(prev: T, submitted: T, fresh: T): T {
  const next = { ...prev };
  for (const key of Object.keys(fresh) as (keyof T)[]) {
    if (metaFieldEqual(prev[key], submitted[key])) {
      next[key] = fresh[key];
    }
  }
  return next;
}

export default function CourseEditor({
  course,
  readiness,
  categories,
  initialShareToken = null,
}: {
  course: SafeCourseDetail;
  readiness: LessonReadiness | null;
  categories: CategoryOption[];
  /** The course's guest-mode share token (owner-only, D-233). */
  initialShareToken?: string | null;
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
      // A transfer may have landed while this tab was open (D-263): the writer
      // is no longer the owner, so every save fails. Say so once and re-render
      // from the server instead of letting the user retry into the same wall.
      if (isOwnershipLost(e)) {
        snackbar.error(t("teach.classroom.ownerTransfer.ownershipChanged"));
        router.refresh();
        return;
      }
      setError(serverErrorMessage(t, e, t("teach.common.requestFailed")));
    } finally {
      setBusy(false);
    }
  };

  // ── Meta form ──
  const [meta, setMeta] = useState(() => metaFromCourse(course));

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

  // BUG #6: `meta` is seeded once from `course` and never resynced. After a
  // successful saveMeta() round-trip, `router.refresh()` (inside `run()`)
  // eventually hands CourseEditor a fresh `course` prop — but if the server
  // normalizes a field (e.g. trims/dedupes), it can differ textually from
  // what the user typed, leaving getChangedFields() permanently dirty even
  // though the save succeeded. `pendingMetaSyncRef` is set only by saveMeta,
  // so this only rebases after a save this component itself triggered — never
  // on a `course` prop refresh caused by an unrelated mutation (creating a
  // lesson, reordering, …), which would otherwise clobber in-progress edits.
  //
  // L15 (audit 2026-08-05): rebase THEO TỪNG FIELD qua `mergeMetaAfterSave`,
  // không ghi đè toàn bộ `meta` — nếu người dùng gõ tiếp một field trong lúc
  // `router.refresh()` còn đang round-trip, field đó khác `metaSnapshotRef`
  // (giá trị lúc bấm lưu) nên được GIỮ, chỉ field chưa bị đụng lại mới lấy
  // giá trị server.
  const pendingMetaSyncRef = useRef(false);
  const metaSnapshotRef = useRef<ReturnType<typeof metaFromCourse> | null>(null);
  useEffect(() => {
    if (!pendingMetaSyncRef.current) return;
    pendingMetaSyncRef.current = false;
    const submitted = metaSnapshotRef.current;
    metaSnapshotRef.current = null;
    const fresh = metaFromCourse(course);
    setMeta((prev) => (submitted ? mergeMetaAfterSave(prev, submitted, fresh) : fresh));
  }, [course]);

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
    if (
      meta.bgType !== (course.bgType ?? "none") ||
      meta.bgColor !== (course.bgColor ?? null) ||
      meta.bgImage !== (course.bgImage ?? null)
    ) {
      changes.push("background");
    }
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
      metaSnapshotRef.current = meta;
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
        bgType: meta.bgType,
        bgColor: meta.bgColor,
        bgImage: meta.bgImage,
        outcomes: meta.outcomes.map((o) => o.trim()).filter(Boolean),
        // Series assignment is owner-only server-side — a co-teacher must not
        // send these fields at all or the whole save 403s.
        ...(isOwner ? { seriesId: meta.seriesId || null, seriesOrder: meta.seriesOrder } : {}),
      });
      pendingMetaSyncRef.current = true;
    }, t("teach.course.metaSaved"));

  // ── UI state ──
  const { user } = useAuth();
  const isOwner = user?.role === "admin" || !course.ownerId || course.ownerId === user?.id;

  const [infoOpen, setInfoOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareToken, setShareToken] = useState<string | null>(initialShareToken ?? null);
  useEffect(() => {
    setShareToken(initialShareToken ?? null);
  }, [initialShareToken]);
  const [certOpen, setCertOpen] = useState(false);
  const [proctorOpen, setProctorOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);

  // Số liệu cho bảng "Quản lí khoá" (D-330). Tải một lần, KHÔNG chặn render:
  // thanh vẽ ngay, dòng trạng thái điền sau. Hỏng thì để null — bảng vẫn bấm
  // được, chỉ thiếu mấy con số tham khảo.
  //
  // `opsRefreshKey` bump khi đóng một ngăn kéo có số liệu SỐNG trong bảng
  // (Chứng chỉ/Giám sát/Lớp học) — router.refresh() không đổi course.id nên
  // effect theo course.id không tự chạy lại, làm dòng trạng thái cũ ngay sau
  // khi người dùng vừa đổi (M7, audit 2026-08-05).
  const [opsRefreshKey, setOpsRefreshKey] = useState(0);
  const [ops, setOps] = useState<CourseOpsSummary | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch(`/api/courses/${course.id}/ops-summary`);
        const json = await res.json();
        if (alive && res.ok && json.success) setOps(json.data as CourseOpsSummary);
      } catch {
        // Im lặng có chủ đích: đây là số liệu trang trí cho một cái menu.
      }
    })();
    return () => {
      alive = false;
    };
  }, [course.id, opsRefreshKey]);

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
  // Đóng 3 ngăn kéo có số liệu SỐNG trong bảng "Quản lí khoá" thì bump
  // opsRefreshKey (M7, audit 2026-08-05). Sao lưu/Tệp không có số liệu sống
  // trong bảng nên cố ý không cần bump.
  const closeCertDrawer = () => {
    setCertOpen(false);
    setOpsRefreshKey((k) => k + 1);
  };
  const closeProctorDrawer = () => {
    setProctorOpen(false);
    setOpsRefreshKey((k) => k + 1);
  };
  const closeClassroomDrawer = () => {
    setClassroomOpen(false);
    setOpsRefreshKey((k) => k + 1);
  };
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

  const visibilityTone: ChipTone =
    course.visibility === "PUBLIC"
      ? "success"
      : course.visibility === "PRIVATE"
        ? "info"
        : "warning";
  const visibilityChip = (
    <ModernChip
      tone={visibilityTone}
      label={t(`teach.visibility.${course.visibility.toLowerCase()}`)}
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
          <Typography
            component="span"
            sx={{
              display: "block",
              fontSize: 11,
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.1em",
              color: "secondary.dark",
              mb: 0.75,
            }}
          >
            {t("teach.builder.eyebrow")}
          </Typography>
          <Stack
            direction="row"
            sx={{
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 1.5,
              flexWrap: "wrap",
            }}
          >
            <Box sx={{ minWidth: 0 }}>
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
            {isDraft ? (
              <ModernButton
                buttonVariant="primary"
                withArrow
                startIcon={<PublishIcon size={18} />}
                disabled={!isOwner}
                loading={busy}
                onClick={isOwner ? publish : undefined}
                sx={{ flexShrink: 0 }}
              >
                {t("teach.course.publish")}
              </ModernButton>
            ) : (
              <ModernButton
                buttonVariant="ghost"
                disabled
                startIcon={<CheckCircleIcon size={18} />}
                sx={{
                  flexShrink: 0,
                  color: "success.dark",
                  "&.Mui-disabled": { color: "success.dark" },
                }}
              >
                {t("teach.course.published")}
              </ModernButton>
            )}
          </Stack>
        </Box>
        {/* ── Thanh quản lí khoá (D-330) ──
            Trước đây là 8 nút ngang hàng ngăn nhau bằng Divider, tự xuống dòng ở
            ~1230px. Nay còn 5: hai việc chạm khi SOẠN bài ở trái, hai lối rời
            khỏi trình soạn ở phải, bốn việc chỉ làm lúc DỰNG khoá gom vào bảng
            CourseActionMenu (ở đó mỗi ô nói luôn trạng thái).
            Tệp KHÔNG bọc `isOwner ?` — route ghi tệp cấp khoá đã cho co-teacher
            ACCEPTED ghi, nên UI phải khớp quyền server. */}
        <Paper
          variant="outlined"
          sx={{
            borderRadius: `${tokens.radius.md}px`,
            p: 0.75,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 0.5,
          }}
        >
          <ModernButton
            buttonVariant="ghost"
            size="small"
            startIcon={<GearIcon size={18} />}
            onClick={() => setInfoOpen(true)}
          >
            {t("teach.course.settings")}
            {hasAttemptedLeave && changedCount > 0 ? (
              <Box
                component="span"
                sx={{
                  ml: 0.75,
                  px: 0.5,
                  minWidth: 16,
                  display: "inline-block",
                  textAlign: "center",
                  borderRadius: `${tokens.radius.pill}px`,
                  bgcolor: "warning.main",
                  color: "warning.contrastText",
                  fontSize: 10,
                  lineHeight: "16px",
                }}
              >
                {changedCount}
              </Box>
            ) : null}
          </ModernButton>

          <ModernButton
            buttonVariant="ghost"
            size="small"
            startIcon={<PaperclipIcon size={18} />}
            onClick={() => setFilesOpen(true)}
          >
            {t("teach.courseMenu.filesCount")}
            {ops && ops.attachments > 0 ? (
              <Box
                component="span"
                sx={{
                  ml: 0.75,
                  px: 0.5,
                  minWidth: 16,
                  display: "inline-block",
                  textAlign: "center",
                  borderRadius: `${tokens.radius.pill}px`,
                  bgcolor: "action.selected",
                  color: "text.secondary",
                  fontSize: 10,
                  lineHeight: "16px",
                }}
              >
                {ops.attachments}
              </Box>
            ) : null}
          </ModernButton>

          <Divider orientation="vertical" flexItem sx={{ mx: 0.5, my: 0.5 }} />

          <CourseActionMenu
            isOwner={isOwner}
            summary={ops}
            onOpenClassroom={() => setClassroomOpen(true)}
            onOpenCert={() => setCertOpen(true)}
            onOpenProctor={() => setProctorOpen(true)}
            onOpenBackup={() => setBackupOpen(true)}
          />

          {/* Đẩy hai lối "rời khỏi trình soạn" sang phải. Trên máy hẹp thanh
              wrap thì phần tử này co về 0 và hai nút xuống dòng bình thường. */}
          <Box sx={{ flex: 1, minWidth: 8 }} />

          <ModernButton
            component={Link}
            href={`/teach/classroom/${course.id}/gradebook`}
            buttonVariant="ghost"
            size="small"
            startIcon={<ChartBarIcon size={18} />}
          >
            {t("teach.gradebook.link")}
          </ModernButton>
          <ModernButton
            component={Link}
            href={`/courses/${course.slug}/learn?preview=1`}
            target="_blank"
            buttonVariant="ghost"
            size="small"
            endIcon={<ExternalLinkIcon size={18} />}
          >
            {t("teach.common.preview")}
          </ModernButton>
        </Paper>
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
            icon={<StackIcon size={20} />}
            palette="primary"
            value={course.modules.length}
            label={t("teach.course.summaryModules")}
          />
          <Stat
            icon={<BookIcon size={20} />}
            palette="success"
            value={lessonCount}
            label={t("teach.course.summaryLessons")}
          />
          {gatedCount > 0 ? (
            <Stat
              icon={<LockIcon size={20} />}
              palette="warning"
              value={gatedCount}
              label={t("teach.course.summaryLocked")}
            />
          ) : null}
          {totalMinutes > 0 ? (
            <Stat
              icon={<ClockIcon size={20} />}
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
                <Typography
                  component="span"
                  sx={{
                    fontSize: 10,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.1em",
                    color: "text.secondary",
                  }}
                >
                  {t("teach.course.completeness")}
                </Typography>
                <Typography
                  component="span"
                  sx={{
                    fontFamily: "var(--font-display)",
                    fontWeight: 700,
                    fontSize: 14,
                    lineHeight: 1.2,
                    color: completionPct === 100 ? "success.main" : "text.primary",
                  }}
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
            {/* Every write here flows through run(), which toggles ONE `busy`.
                That is not the D4 lie: each of these buttons lives in its own
                dialog/drawer, so no two spinnable buttons are ever on screen
                together. The co-teacher panel below, where two ARE, keys its
                own flag by action. */}
            <Button variant="contained" onClick={saveMeta} disabled={!metaDirty} loading={busy}>
              {t("teach.course.saveInfo")}
            </Button>
          </Stack>
        }
      >
        {/* Basics */}
        <DrawerSection title={t("teach.course.sectionBasic")}>
          <Box>
            <ModernTextField
              id="course-title"
              label={t("teach.fields.title")}
              labelPlacement="above"
              hint={t("teach.fields.tips.title")}
              value={meta.title}
              onChange={(e) => setMeta({ ...meta, title: e.target.value })}
              required
              fullWidth
              sx={meta.title !== course.title ? dirtyFieldSx : undefined}
            />
          </Box>
          <Box>
            <ModernTextField
              id="course-slug"
              label={t("teach.fields.slugLabel")}
              labelPlacement="above"
              hint={t("teach.fields.tips.slug")}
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
            <ModernTextField
              id="course-excerpt"
              label={t("teach.fields.excerpt")}
              labelPlacement="above"
              hint={t("teach.fields.tips.excerpt")}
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
            <ModernTextField
              id="course-description"
              label={t("teach.fields.description")}
              labelPlacement="above"
              hint={t("teach.fields.tips.description")}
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
          {/* ModernField bọc NGOÀI Box mang dirtyContainerSx — giữ nguyên hai
              lớp, đừng gộp: ModernField có `sx` riêng, gộp vào sẽ mất chỉ báo
              "đã đổi". */}
          <ModernField
            id="course-outcomes"
            label={t("teach.fields.outcomes")}
            hint={t("teach.fields.tips.outcomes")}
          >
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
                      id={`course-outcome-${i}`}
                      aria-label={t("teach.fields.outcomeItem", { n: i + 1 })}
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
                      <TrashIcon size={18} />
                    </IconButton>
                  </Stack>
                ))}
                <Button
                  startIcon={<PlusIcon size={18} />}
                  size="small"
                  disabled={meta.outcomes.length >= 12}
                  onClick={() => setMeta((m) => ({ ...m, outcomes: [...m.outcomes, ""] }))}
                  sx={{ alignSelf: "flex-start" }}
                >
                  {t("teach.fields.outcomesAdd")}
                </Button>
              </Stack>
            </Box>
          </ModernField>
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
            {/* `select`: nhãn nối bằng slotProps.select.labelId (ModernTextField
                tự lo). `displayEmpty` của caller được giữ — merge là
                `{ labelId, ...caller.select }`. */}
            <ModernTextField
              id="course-category"
              label={t("teach.fields.category")}
              labelPlacement="above"
              hint={t("teach.fields.tips.category")}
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
            <ModernTextField
              id="course-level"
              label={t("teach.fields.level")}
              labelPlacement="above"
              hint={t("teach.fields.tips.level")}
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
            <ModernTextField
              id="course-tags"
              label={t("teach.fields.tags")}
              labelPlacement="above"
              hint={t("teach.fields.tips.tags")}
              value={meta.tags}
              onChange={(e) => setMeta({ ...meta, tags: e.target.value })}
              fullWidth
              sx={meta.tags !== course.tags.join(", ") ? dirtyFieldSx : undefined}
            />
          </Box>
        </DrawerSection>

        {/* Series (chuyên đề) membership — owner-only (D-147) */}
        {isOwner ? (
          <DrawerSection title={t("teach.series.title")}>
            <Box>
              <ModernTextField
                id="course-series"
                label={t("teach.series.pick")}
                labelPlacement="above"
                hint={t("teach.series.tip")}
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
              <Button
                startIcon={<PlusIcon size={18} />}
                size="small"
                onClick={() => setSeriesDialogOpen(true)}
              >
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
          <ModernField
            id="course-accent"
            label={t("teach.fields.accentLabel")}
            hint={t("teach.fields.tips.accent")}
          >
            <Box sx={meta.accentKey !== (course.accentKey ?? null) ? dirtyContainerSx : undefined}>
              <CourseAccentPicker
                value={meta.accentKey}
                onChange={(v) => setMeta((m) => ({ ...m, accentKey: v }))}
              />
            </Box>
          </ModernField>

          {/* Content background — the ground behind the lesson every learner
              sees. Owner-only server-side, so a co-teacher never sees it. */}
          {isOwner ? (
            <ModernField
              id="course-background"
              label={t("teach.fields.background.label")}
              hint={t("teach.fields.tips.background")}
              sx={{ mt: 2.5 }}
            >
              <Box
                sx={
                  meta.bgType !== (course.bgType ?? "none") ||
                  meta.bgColor !== (course.bgColor ?? null) ||
                  meta.bgImage !== (course.bgImage ?? null)
                    ? dirtyContainerSx
                    : undefined
                }
              >
                <CourseBackgroundPicker
                  value={{ bgType: meta.bgType, bgColor: meta.bgColor, bgImage: meta.bgImage }}
                  onChange={(v) => setMeta((m) => ({ ...m, ...v }))}
                />
              </Box>
            </ModernField>
          ) : null}
        </DrawerSection>

        {/* Visibility — access control sits with ownership (D-264) */}
        <DrawerSection title={t("teach.course.sectionVisibility")}>
          <ModernField
            id="course-visibility"
            label={t("teach.visibility.choose")}
            hint={t("teach.fields.tips.visibility")}
          >
            <Box sx={meta.visibility !== course.visibility ? dirtyContainerSx : undefined}>
              <VisibilitySelector
                value={meta.visibility}
                onChange={(v) => setMeta((m) => ({ ...m, visibility: v }))}
                disabled={!isOwner}
              />
            </Box>
          </ModernField>
          {meta.visibility === "PRIVATE" && isOwner ? (
            <Box sx={{ mt: 2 }}>
              <InvitesManager courseId={course.id} />
            </Box>
          ) : null}
          {isOwner ? (
            <Box sx={{ mt: 2 }}>
              <Button
                variant="outlined"
                startIcon={<SendIcon size={18} />}
                onClick={() => setShareOpen(true)}
              >
                {t("teach.share.button")}
              </Button>
              <Box
                sx={{
                  mt: 1.5,
                  pl: 1.25,
                  borderLeft: "2px solid",
                  borderColor: shareToken ? "success.main" : "divider",
                }}
              >
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 600,
                    display: "block",
                    color: shareToken ? "success.main" : "text.secondary",
                  }}
                >
                  {shareToken ? t("teach.share.statusPublic") : t("teach.share.statusRestricted")}
                </Typography>
                <Typography
                  variant="caption"
                  sx={{
                    display: "block",
                    mt: 0.25,
                    fontSize: "10.5px",
                    color: "text.secondary",
                    lineHeight: 1.3,
                  }}
                >
                  {shareToken
                    ? t("teach.share.statusPublicSub")
                    : t("teach.share.statusRestrictedSub")}
                </Typography>
              </Box>
              <ShareCourseDialog
                open={shareOpen}
                onClose={() => setShareOpen(false)}
                courseId={course.id}
                courseSlug={course.slug}
                courseTitle={course.title}
                initialShareToken={shareToken}
                onShareTokenChange={setShareToken}
              />
            </Box>
          ) : null}
        </DrawerSection>

        {/* Ownership handover — course-level setting, not classroom ops (D-264) */}
        {isOwner ? (
          <DrawerSection title={t("teach.classroom.ownerTransfer.title")}>
            <OwnerTransferPanel courseId={course.id} isOwner={isOwner} />
          </DrawerSection>
        ) : null}
      </ModernFormDrawer>

      {/* ── Certificate settings drawer ── */}
      <ModernFormDrawer
        open={certOpen}
        onClose={closeCertDrawer}
        title={t("certs.sectionTitle")}
        footer={
          <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end" }}>
            <Button variant="outlined" onClick={closeCertDrawer}>
              {t("common.close")}
            </Button>
          </Stack>
        }
      >
        <CertificateSettings courseId={course.id} />
      </ModernFormDrawer>

      {/* ── Quiz proctoring drawer (owner-only, D-182) ── */}
      <ModernFormDrawer
        open={proctorOpen}
        onClose={closeProctorDrawer}
        title={t("proctor.title")}
        footer={
          <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end" }}>
            <Button variant="outlined" onClick={closeProctorDrawer}>
              {t("common.close")}
            </Button>
          </Stack>
        }
      >
        <ProctorSettings courseId={course.id} />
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

      {/* ── Trung tâm tệp của khoá (D-329 → D-331) ──
          840px thay vì 520 mặc định: cây chương→bài và lưới thẻ đều cần bề
          ngang. `width` là prop có sẵn của ModernFormDrawer và nó tự thu về
          100% dưới breakpoint sm, nên máy nhỏ không bị tràn. */}
      <ModernFormDrawer
        open={filesOpen}
        onClose={() => setFilesOpen(false)}
        width={840}
        title={t("teach.attachments.hubTitle")}
        footer={
          <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end" }}>
            <Button variant="outlined" onClick={() => setFilesOpen(false)}>
              {t("common.close")}
            </Button>
          </Stack>
        }
      >
        <CourseFileHub
          courseId={course.id}
          modules={course.modules.map((m) => ({
            id: m.id,
            title: m.title,
            lessons: m.lessons.map((l) => ({
              id: l.id,
              title: l.title,
            })),
          }))}
        />
      </ModernFormDrawer>

      {/* ── Classroom drawer ── */}
      <ModernFormDrawer
        open={classroomOpen}
        onClose={closeClassroomDrawer}
        title={t("teach.classroom.title")}
        footer={
          <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end" }}>
            <Button variant="outlined" onClick={closeClassroomDrawer}>
              {t("common.close")}
            </Button>
          </Stack>
        }
      >
        <ModernTabs
          value={classroomTab}
          onChange={setClassroomTab}
          fullWidth
          ariaLabel={t("teach.classroom.title")}
          sx={{ mb: 2 }}
          items={[
            {
              value: 0,
              label: t("teach.classroom.announcements.title"),
              icon: <MegaphoneIcon size={18} />,
              id: "classroom-tab-announcements",
            },
            {
              value: 1,
              label: t("teach.classroom.coTeachers.title"),
              icon: <UsersIcon size={18} />,
              id: "classroom-tab-teachers",
            },
            {
              value: 2,
              label: t("teach.classroom.liveSessions.title"),
              icon: <VideoIcon size={18} />,
              id: "classroom-tab-sessions",
            },
          ]}
        />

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
              disabled={!newSeriesTitle.trim()}
              loading={busy}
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

      {/* ── Builder header ── */}
      <Box sx={{ mb: 2 }}>
        <Typography variant="h5">{t("teach.builder.heading")}</Typography>
        {course.modules.length > 0 ? (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {t("teach.builder.hint")}
          </Typography>
        ) : null}
      </Box>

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
                            <ModernChip
                              tone="warning"
                              icon={<LockIcon size={14} />}
                              label={t("teach.module.passwordChip")}
                            />
                          ) : null}
                          {mod.availableFrom || mod.availableUntil ? (
                            <ModernChip
                              tone="info"
                              icon={<ClockIcon size={14} />}
                              label={t("teach.module.scheduleChip")}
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
                              <ModernButton
                                buttonVariant="ghost"
                                size="small"
                                startIcon={<PlusIcon size={16} />}
                                sx={{ mt: 0.5 }}
                                onClick={() =>
                                  setLessonDialog({ moduleId: mod.id, sectionId: section.id })
                                }
                              >
                                {t("teach.lesson.addToSection")}
                              </ModernButton>
                            </SortableSection>
                          ))}
                        </SortableContext>
                      </DndContext>

                      {/* Module-level add actions */}
                      <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: "wrap" }}>
                        <ModernButton
                          buttonVariant="secondary"
                          size="small"
                          startIcon={<PlusIcon size={16} />}
                          onClick={() => setLessonDialog({ moduleId: mod.id, sectionId: null })}
                        >
                          {t("teach.lesson.add")}
                        </ModernButton>
                        <ModernButton
                          buttonVariant="ghost"
                          size="small"
                          startIcon={<FolderIcon size={16} />}
                          onClick={() => setSectionDialog({ moduleId: mod.id, mode: "create" })}
                        >
                          {t("teach.section.add")}
                        </ModernButton>
                      </Stack>
                    </SortableModuleCard>
                  ))}
                </Stack>
              </SortableContext>
            </DndContext>
          )}

          {/* Add-module footer button (when modules exist) */}
          {course.modules.length > 0 ? (
            <ModernButton
              buttonVariant="ghost"
              fullWidth
              startIcon={<PlusIcon size={18} />}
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
            </ModernButton>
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
                } else {
                  /* v8 ignore next -- sectionDialog.data is always set together with
                     mode:"edit" by the single onEdit setter below; no path leaves
                     them apart. */
                  if (sectionDialog.data) {
                    await api(`/api/sections/${sectionDialog.data.id}`, "PATCH", { title });
                  }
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
  const accent: PaletteKey = locked ? "warning" : "primary";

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
              <PencilIcon size={18} />
            </IconButton>
          </Tooltip>
          <Divider orientation="vertical" flexItem sx={{ mx: 0.5, my: 0.5 }} />
          <Tooltip title={deleteLabel}>
            <IconButton size="small" color="error" onClick={onDelete}>
              <TrashIcon size={18} />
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
        "&:focus-within .lesson-actions": { opacity: 1 },
      }}
    >
      <DragHandle attributes={attributes} listeners={listeners} label={dragLabel} />
      {/* Readiness dot: leaf when the lesson has content, faint when still empty. */}
      <Box
        data-ready={incomplete ? "false" : "true"}
        sx={{
          width: 8,
          height: 8,
          flexShrink: 0,
          borderRadius: "50%",
          bgcolor: incomplete ? "action.disabled" : "success.main",
        }}
      />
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
        <ModernChip tone="warning" label={incompleteLabel} sx={{ flexShrink: 0 }} />
      ) : null}
      <Stack
        direction="row"
        spacing={0.25}
        className="lesson-actions"
        sx={{ opacity: { xs: 1, md: 0 }, transition: "opacity .15s" }}
      >
        <Tooltip title={editLabel}>
          <IconButton size="small" component={Link} href={`/teach/lessons/${lesson.id}`}>
            <PencilIcon size={18} />
          </IconButton>
        </Tooltip>
        <Divider orientation="vertical" flexItem sx={{ mx: 0.5, my: 0.5 }} />
        <Tooltip title={deleteLabel}>
          <IconButton size="small" color="error" onClick={onDelete}>
            <TrashIcon size={18} />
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
        <Box sx={{ color: "text.secondary", display: "grid", placeItems: "center" }}>
          <FolderIcon size={17} />
        </Box>
        <Typography
          variant="subtitle2"
          sx={{
            flex: 1,
            minWidth: 0,
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            fontSize: 12,
          }}
          noWrap
        >
          {title}
        </Typography>
        <Typography variant="caption" color="text.secondary">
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
              <PencilIcon size={18} />
            </IconButton>
          </Tooltip>
          <Divider orientation="vertical" flexItem sx={{ mx: 0.5, my: 0.5 }} />
          <Tooltip title={deleteLabel}>
            <IconButton size="small" color="error" onClick={onDelete}>
              <TrashIcon size={18} />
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
    <ModernEmptyState
      sx={{ mt: 2 }}
      icon={<BookOpenIcon size={32} />}
      title={t("teach.onboarding.title")}
      description={t("teach.onboarding.body")}
      action={
        <Stack spacing={2.5} sx={{ alignItems: "center" }}>
          {/* The four-step guidance, kept from the old empty state (owner ask). */}
          <Stack direction="row" sx={{ flexWrap: "wrap", justifyContent: "center", gap: 1 }}>
            {steps.map((label, i) => (
              <ModernChip
                key={i}
                tone="neutral"
                label={label}
                icon={
                  <Box
                    component="span"
                    sx={{
                      width: 24,
                      height: 24,
                      borderRadius: "50%",
                      bgcolor: (theme) => {
                        const p = (theme.vars || theme).palette;
                        const roles = [p.primary.main, p.info.main, p.warning.main, p.success.main];
                        return roles[i % roles.length];
                      },
                      color: (theme) =>
                        `${(theme.vars || theme).palette.primary.contrastText} !important`,
                      fontSize: 12,
                      fontWeight: 800,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      boxShadow: "0 1.5px 3px rgba(0,0,0,0.18)",
                      lineHeight: 1,
                    }}
                  >
                    {i + 1}
                  </Box>
                }
                sx={{
                  height: 34,
                  px: 0.5,
                  fontSize: 13,
                  fontWeight: 600,
                  color: "text.primary",
                  bgcolor: (theme) =>
                    theme.palette.mode === "dark" ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.035)",
                  border: "1px solid",
                  borderColor: (theme) =>
                    theme.palette.mode === "dark" ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.08)",
                  "& .MuiChip-icon": {
                    ml: 0.5,
                    mr: -0.25,
                    color: "inherit",
                  },
                }}
              />
            ))}
          </Stack>
          <ModernButton buttonVariant="primary" withArrow onClick={onAdd}>
            {t("teach.onboarding.cta")}
          </ModernButton>
        </Stack>
      }
    />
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
        dot: LESSON_TYPE_META[l.type].color,
      });
    for (const sec of mod.sections) {
      rows.push({ key: `s-${sec.id}`, depth: 2, label: sec.title, dot: "text.disabled" });
      for (const l of mod.lessons.filter((x) => x.sectionId === sec.id))
        rows.push({
          key: l.id,
          depth: 3,
          label: l.title,
          dot: LESSON_TYPE_META[l.type].color,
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
              maxHeight: "320px",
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
            <ChevronIcon size={18} sx={{ color: "text.secondary", mb: 0.25 }} />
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
        display: "flex",
        flexDirection: "column",
        gap: 2.5,
      }}
    >
      <CourseOutline course={course} />

      <Box
        sx={(theme) => {
          /* v8 ignore next -- theme.vars is always populated by the cssVariables
             theme (D-157); the plain `theme` fallback only applies pre-hydration. */
          const p = (theme.vars || theme).palette;
          return {
            p: 2,
            borderRadius: `${tokens.radius.md}px`,
            bgcolor: `rgba(${p.primary.mainChannel} / 0.04)`,
            border: "1px solid",
            borderColor: `rgba(${p.primary.mainChannel} / 0.1)`,
          };
        }}
      >
        <Typography
          component="span"
          sx={{
            display: "block",
            mb: 1.25,
            fontSize: 11,
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.1em",
            color: "secondary.dark",
          }}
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
  { icon: (size: number) => ReactNode; palette: "warning" | "primary" | "success" }
> = {
  DRAFT: { icon: (size) => <PencilIcon size={size} />, palette: "warning" },
  PRIVATE: { icon: (size) => <LockIcon size={size} />, palette: "primary" },
  PUBLIC: { icon: (size) => <GlobeIcon size={size} />, palette: "success" },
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
            sx={(theme) => {
              /* v8 ignore next -- theme.vars is always populated by the cssVariables
                 theme (D-157); the plain `theme` fallback only applies pre-hydration. */
              const p = (theme.vars || theme).palette;
              return {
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
                bgcolor: active ? `rgba(${p[m.palette].mainChannel} / 0.08)` : "transparent",
                boxShadow: active ? `0 0 0 3px rgba(${p[m.palette].mainChannel} / 0.16)` : "none",
                transition: "all .14s",
                "&:hover": { borderColor: `${m.palette}.main` },
                "&:focus-visible": {
                  outline: "2px solid",
                  outlineColor: `${m.palette}.main`,
                  outlineOffset: 2,
                },
              };
            }}
          >
            <Box
              sx={(theme) => {
                /* v8 ignore next -- theme.vars is always populated by the cssVariables
                   theme (D-157); the plain `theme` fallback only applies pre-hydration. */
                const p = (theme.vars || theme).palette;
                return {
                  width: 38,
                  height: 38,
                  borderRadius: `${tokens.radius.sm}px`,
                  display: "grid",
                  placeItems: "center",
                  flexShrink: 0,
                  bgcolor: `rgba(${p[m.palette].mainChannel} / 0.12)`,
                  color: `${m.palette}.main`,
                };
              }}
            >
              <ModernPremiumFeature allowed={!locked} icon={m.icon(21)} />
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 650 }}>
                  {t(`teach.visibility.${v.toLowerCase()}`)}
                </Typography>
                {active ? (
                  <CheckIcon size={18} sx={{ ml: "auto", color: `${m.palette}.main` }} />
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
        <Button variant="outlined" startIcon={<ImageIcon size={18} />} onClick={onChange}>
          {t("teach.course.addCover")}
        </Button>
      </Box>
    );
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = frameRef.current;
    /* v8 ignore next -- frameRef is always attached: this handler only ever
       fires from a pointerdown originating on (or inside) that same node. */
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
          <GripIcon size={18} />
          {t("teach.course.coverReposition")}
        </Box>
      </Box>
      <Stack direction="row" spacing={1} sx={{ mt: 1.25, flexWrap: "wrap", alignItems: "center" }}>
        <Button
          size="small"
          variant="outlined"
          startIcon={<ImageIcon size={18} />}
          onClick={onChange}
        >
          {t("teach.course.changeCover")}
        </Button>
        <Button
          size="small"
          startIcon={<RestoreIcon size={18} />}
          sx={{ color: "text.secondary" }}
          onClick={() => onPosition("50% 50%")}
        >
          {t("teach.course.resetPosition")}
        </Button>
        <Button
          size="small"
          color="error"
          startIcon={<TrashIcon size={18} />}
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
  // upgrade. Mirrors the server gate in the module create/update routes, which
  // resolves on the course OWNER's tier, never the acting author's (D-203/
  // BUG#5) — requirePermission admits an ACCEPTED co-teacher, so gating on the
  // actor would show the wrong padlock to a co-teacher whose own tier differs
  // from the owner's.
  const canLock = useOwnerFeature(FEATURES.MODULE_ACCESS_LOCK);
  const { openUpgrade } = useEntitlements();
  const d = dialog.data;
  const [title, setTitle] = useState(d.title ?? "");
  const [summary, setSummary] = useState(d.summary ?? "");
  const [password, setPassword] = useState("");
  const [clearPassword, setClearPassword] = useState(false);
  const [from, setFrom] = useState<Date | null>(d.availableFrom ? new Date(d.availableFrom) : null);
  const [until, setUntil] = useState<Date | null>(
    d.availableUntil ? new Date(d.availableUntil) : null,
  );
  // BUG #2: an inverted window (from > until) locks the module for every
  // student forever, invisibly to the owner (the owner bypasses gating).
  // Block Save client-side; the server mirrors this in moduleCreateSchema /
  // moduleUpdateSchema (src/lib/validation.ts).
  const scheduleWindowInvalid = !!from && !!until && from > until;

  const submit = () => {
    const body: Record<string, unknown> = {
      title,
      summary: summary || undefined,
      availableFrom: from ? from.toISOString() : null,
      availableUntil: until ? until.toISOString() : null,
    };
    if (dialog.mode === "create") {
      /* v8 ignore next -- d.sortOrder is always provided by CourseEditor's two
         create-mode callers (header "Add module" / onboarding CTA); defensive
         fallback only, for any future direct caller of this internal dialog. */
      body.sortOrder = d.sortOrder ?? 0;
    }
    if (clearPassword) body.password = null;
    else if (password) body.password = password;
    onSubmit(body);
  };

  return (
    <ModernFormDrawer
      open
      onClose={onClose}
      title={dialog.mode === "create" ? t("teach.module.add") : t("teach.module.edit")}
      footer={
        <Stack direction="row" spacing={1.25} sx={{ justifyContent: "flex-end" }}>
          <Button onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="contained"
            onClick={submit}
            disabled={!title.trim() || scheduleWindowInvalid}
            loading={busy}
          >
            {t("common.save")}
          </Button>
        </Stack>
      }
    >
      <DrawerSection title={t("teach.module.sectionBasic")}>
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
      </DrawerSection>

      <DrawerSection title={t("teach.module.accessSection")}>
        <Stack
          direction="row"
          sx={{ alignItems: "center", gap: 0.75, cursor: canLock ? "default" : "pointer" }}
          onClick={canLock ? undefined : () => openUpgrade(FEATURES.MODULE_ACCESS_LOCK)}
        >
          <ModernPremiumFeature
            allowed={canLock}
            icon={
              <Typography variant="caption" color="text.secondary">
                {t("features.gate.moduleLock")}
              </Typography>
            }
          />
        </Stack>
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
          <ModernToggle
            checked={clearPassword}
            onChange={(e) => setClearPassword(e.target.checked)}
            disabled={busy}
            label={t("teach.module.clearPassword")}
          />
        ) : null}
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          <ModernDateTimePicker
            mode="datetime"
            label={t("teach.module.availableFrom")}
            value={from}
            onChange={(v) => setFrom((v as Date | null) ?? null)}
            fullWidth
            disabled={busy}
          />
          <ModernDateTimePicker
            mode="datetime"
            label={t("teach.module.availableUntil")}
            value={until}
            onChange={(v) => setUntil((v as Date | null) ?? null)}
            minDateTime={from ?? undefined}
            fullWidth
            disabled={busy}
            error={scheduleWindowInvalid}
          />
        </Stack>
        {scheduleWindowInvalid ? (
          <Typography variant="caption" color="error.main">
            {t("teach.module.scheduleWindowInvalid")}
          </Typography>
        ) : null}
      </DrawerSection>
    </ModernFormDrawer>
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
            disabled={!title.trim()}
            loading={busy}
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
              const meta = LESSON_TYPE_META[lt];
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
                  sx={{
                    display: "flex",
                    gap: 1.5,
                    alignItems: "flex-start",
                    p: 1.5,
                    cursor: "pointer",
                    borderRadius: `${tokens.radius.md}px`,
                    border: "1.5px solid",
                    // Màu theo LOẠI BÀI qua biến CSS (D-383). Alpha tự chọn từ bộ ba
                    // kênh `--lh-lesson-*-rgb` — biến CSS không có `mainChannel` của
                    // MUI, nên `theme.vars.palette[...]` không dùng được ở đây nữa.
                    borderColor: active ? meta.color : "divider",
                    bgcolor: active ? `rgba(${meta.rgb} / 0.08)` : "transparent",
                    boxShadow: active ? `0 0 0 3px rgba(${meta.rgb} / 0.16)` : "none",
                    transition: "all .14s",
                    "&:hover": { borderColor: meta.color },
                    "&:focus-visible": {
                      outline: "2px solid",
                      outlineColor: meta.color,
                      outlineOffset: 2,
                    },
                  }}
                >
                  <LessonTypeIcon type={lt} size={40} />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 650 }}>
                        {t(`teach.lessonType.${lt.toLowerCase()}.label`)}
                      </Typography>
                      {active ? (
                        <CheckIcon size={18} sx={{ ml: "auto", color: meta.color }} />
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
            disabled={!title.trim()}
            loading={busy}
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
  // Keyed, not boolean (D-347/D5): Add and every invite's remove button are on
  // screen together, so a shared flag would spin all of them at once.
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const busy = busyKey !== null;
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

  const fail = (e: unknown) => setErr(serverErrorMessage(t, e, t("teach.common.requestFailed")));

  const add = async () => {
    const value = email.trim();
    if (!value) return;
    setBusyKey("add");
    setErr(null);
    try {
      await api(`/api/courses/${courseId}/invites`, "POST", { email: value });
      setEmail("");
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusyKey(null);
    }
  };

  const remove = async (id: string) => {
    setBusyKey(id);
    setErr(null);
    try {
      await api(`/api/courses/${courseId}/invites/${id}`, "DELETE");
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusyKey(null);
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
        <Button
          variant="outlined"
          onClick={add}
          disabled={busy || !email.trim()}
          loading={busyKey === "add"}
          sx={{ mt: 0.25 }}
        >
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
                {busyKey === inv.id ? (
                  <CircularProgress size={18} color="inherit" />
                ) : (
                  <TrashIcon size={18} />
                )}
              </IconButton>
            </Stack>
          ))
        )}
      </Stack>
    </Box>
  );
}
