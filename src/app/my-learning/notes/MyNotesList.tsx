"use client";

import { Box, Card, CardActionArea, CardContent, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowIcon,
  BookOpenIcon,
  ExternalLinkIcon,
  GraduationCapIcon,
  StickyNoteIcon,
} from "@/components/icons";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernSnackbar from "@/components/ModernSnackbar";
import { useTranslation } from "@/contexts/LocaleContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { cssPosition } from "@/utils/css-safe";
import { cssUrl } from "@/utils/css-url";
import NoteCard from "@/app/courses/components/notes/NoteCard";
import type { LessonNoteDto } from "@/app/courses/components/notes/useLessonNotes";

export interface MyNoteDto extends LessonNoteDto {
  course: {
    id: string;
    slug: string;
    title: string;
    coverImage: string | null;
    coverPosition: string | null;
  };
  lesson: { id: string; title: string; type: string };
}

interface CourseGroup {
  course: MyNoteDto["course"];
  lessons: Map<string, MyNoteDto[]>;
  noteCount: number;
}

/**
 * Cross-course notes review for My Learning (D-145): a grid of course cards
 * (cover, title, note count) — clicking a card opens a full-width detail panel
 * with that course's notes grouped by lesson, inline edit/delete (via
 * /api/notes/[id]) and jump links into the player.
 *
 * Same 3-tier retrofit as CourseNotes (D-323) — see the note there for why
 * there is no tier-1 target on this surface.
 */
export default function MyNotesList({ initialNotes }: { initialNotes: MyNoteDto[] }) {
  const { t } = useTranslation();
  const [notes, setNotes] = useState(initialNotes);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const { formError, formErrorProps, submit, reset } = useFormErrors({
    t,
    onSystemError: setToast,
    idPrefix: "my-notes",
  });

  // course id → { course, lesson id → notes }, preserving newest-first order.
  const groups = useMemo(() => {
    const byCourse = new Map<string, CourseGroup>();
    for (const n of notes) {
      const group =
        byCourse.get(n.course.id) ??
        ({ course: n.course, lessons: new Map(), noteCount: 0 } satisfies CourseGroup);
      const list = group.lessons.get(n.lesson.id) ?? [];
      list.push(n);
      group.lessons.set(n.lesson.id, list);
      group.noteCount += 1;
      byCourse.set(n.course.id, group);
    }
    return byCourse;
  }, [notes]);

  const saveEdit = async (id: string, body: string) => {
    const prev = notes;
    setNotes((cur) => cur.map((n) => (n.id === id ? { ...n, body } : n)));
    const result = await submit(
      () =>
        fetch(`/api/notes/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body }),
        }),
      { fallbacks: { form: t("courses.notes.saveError"), system: t("courses.notes.saveError") } },
    );
    if (!result.ok) setNotes(prev);
  };

  const remove = async (id: string) => {
    const prev = notes;
    setNotes((cur) => cur.filter((n) => n.id !== id));
    const result = await submit(() => fetch(`/api/notes/${id}`, { method: "DELETE" }), {
      fallbacks: { form: t("courses.notes.deleteError"), system: t("courses.notes.deleteError") },
    });
    if (!result.ok) setNotes(prev);
  };

  if (notes.length === 0) {
    return (
      <ModernEmptyState
        icon={<StickyNoteIcon size={32} />}
        description={t("myLearning.notesEmpty")}
      />
    );
  }

  // Deleting a course's last note drops its group — fall back to the grid.
  const selected = selectedCourseId ? groups.get(selectedCourseId) : undefined;

  return (
    <Box>
      {formError ? (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={reset} {...formErrorProps}>
          {formError}
        </ModernAlert>
      ) : null}
      {selected ? (
        <CourseNotesDetail
          group={selected}
          onBack={() => setSelectedCourseId(null)}
          onSave={(id, body) => void saveEdit(id, body)}
          onDelete={(id) => void remove(id)}
        />
      ) : (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
            gap: 2.5,
          }}
        >
          {[...groups.values()].map((group) => (
            <CourseNotesCard
              key={group.course.id}
              group={group}
              onOpen={() => setSelectedCourseId(group.course.id)}
            />
          ))}
        </Box>
      )}
      <ModernSnackbar
        open={toast !== null}
        severity="error"
        message={toast ?? ""}
        onClose={() => setToast(null)}
      />
    </Box>
  );
}

/** Compact course card: cover banner + title + note/lesson counts. */
function CourseNotesCard({ group, onOpen }: { group: CourseGroup; onOpen: () => void }) {
  const { t } = useTranslation();
  const { course } = group;
  const cover = cssUrl(course.coverImage);
  return (
    <Card
      elevation={0}
      sx={{
        borderRadius: "var(--lh-radius-md)",
        border: "1px solid",
        borderColor: "divider",
        transition: "border-color 0.2s, box-shadow 0.2s",
        "&:hover": { borderColor: "primary.main", boxShadow: 2 },
      }}
    >
      <CardActionArea onClick={onOpen} sx={{ height: "100%", alignItems: "stretch" }}>
        <Box
          sx={{
            height: 110,
            bgcolor: "action.hover",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            ...(cover
              ? {
                  backgroundImage: cover,
                  backgroundSize: "cover",
                  backgroundPosition: cssPosition(course.coverPosition) ?? "center",
                }
              : null),
          }}
        >
          {!cover ? <GraduationCapIcon size={36} sx={{ color: "text.secondary" }} /> : null}
        </Box>
        <CardContent sx={{ p: 2 }}>
          <Typography
            variant="subtitle1"
            sx={{
              fontWeight: 700,
              mb: 0.5,
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {course.title}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {t("myLearning.notesCount", { count: group.noteCount })}
            {" · "}
            {t("myLearning.notesLessonCount", { count: group.lessons.size })}
          </Typography>
        </CardContent>
      </CardActionArea>
    </Card>
  );
}

/** Full-width detail panel for one course: notes grouped by lesson. */
function CourseNotesDetail({
  group,
  onBack,
  onSave,
  onDelete,
}: {
  group: CourseGroup;
  onBack: () => void;
  onSave: (id: string, body: string) => void;
  onDelete: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { course } = group;
  return (
    <Box>
      <ModernButton
        onClick={onBack}
        buttonVariant="ghost"
        size="small"
        startIcon={<ArrowIcon size={18} sx={{ transform: "rotate(180deg)" }} />}
        sx={{ mb: 2 }}
      >
        {t("myLearning.notesBackToCourses")}
      </ModernButton>

      <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 2.5, flexWrap: "wrap" }}>
        <BookOpenIcon size={20} sx={{ color: "text.secondary" }} />
        <Typography variant="h6" sx={{ fontWeight: 700, flex: 1, minWidth: 0 }}>
          {course.title}
        </Typography>
        <ModernButton
          component={Link}
          href={`/courses/${course.slug}/learn?view=notes`}
          buttonVariant="ghost"
          size="small"
          endIcon={<ExternalLinkIcon size={16} />}
          sx={{ flexShrink: 0 }}
        >
          {t("myLearning.notesOpenCourse")}
        </ModernButton>
      </Stack>

      <Stack sx={{ gap: 2.5 }}>
        {[...group.lessons.entries()].map(([lessonId, lessonNotes]) => (
          <Box key={lessonId}>
            <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1, flexWrap: "wrap" }}>
              <Typography
                variant="subtitle2"
                sx={{ fontWeight: 600, flex: 1, minWidth: 0, color: "text.secondary" }}
              >
                {lessonNotes[0].lesson.title}
              </Typography>
              <ModernButton
                component={Link}
                href={`/courses/${course.slug}/learn?lesson=${lessonId}`}
                buttonVariant="ghost"
                size="small"
                sx={{ flexShrink: 0 }}
              >
                {t("courses.notes.goToLesson")}
              </ModernButton>
            </Stack>
            <Stack sx={{ gap: 1 }}>
              {lessonNotes.map((note) => (
                <NoteCard
                  key={note.id}
                  note={note}
                  timestampHref={`/courses/${course.slug}/learn?lesson=${lessonId}`}
                  onSave={onSave}
                  onDelete={onDelete}
                />
              ))}
            </Stack>
          </Box>
        ))}
      </Stack>
    </Box>
  );
}
