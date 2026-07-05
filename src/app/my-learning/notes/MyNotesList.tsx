"use client";

import {
  ArrowBackOutlined,
  EditNoteOutlined,
  LaunchOutlined,
  MenuBookOutlined,
} from "@mui/icons-material";
import { Box, Button, Card, CardActionArea, CardContent, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useMemo, useState } from "react";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernSnackbar from "@/components/ModernSnackbar";
import { useTranslation } from "@/contexts/LocaleContext";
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
 */
export default function MyNotesList({ initialNotes }: { initialNotes: MyNoteDto[] }) {
  const { t } = useTranslation();
  const [notes, setNotes] = useState(initialNotes);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [actionError, setActionError] = useState(false);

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
    try {
      const res = await fetch(`/api/notes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setNotes(prev);
      setActionError(true);
    }
  };

  const remove = async (id: string) => {
    const prev = notes;
    setNotes((cur) => cur.filter((n) => n.id !== id));
    try {
      const res = await fetch(`/api/notes/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
    } catch {
      setNotes(prev);
      setActionError(true);
    }
  };

  if (notes.length === 0) {
    return (
      <ModernEmptyState icon={<EditNoteOutlined />} description={t("myLearning.notesEmpty")} />
    );
  }

  // Deleting a course's last note drops its group — fall back to the grid.
  const selected = selectedCourseId ? groups.get(selectedCourseId) : undefined;

  return (
    <Box>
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
        open={actionError}
        severity="error"
        message={t("courses.notes.saveError")}
        onClose={() => setActionError(false)}
      />
    </Box>
  );
}

/** Compact course card: cover banner + title + note/lesson counts. */
function CourseNotesCard({ group, onOpen }: { group: CourseGroup; onOpen: () => void }) {
  const { t } = useTranslation();
  const { course } = group;
  return (
    <Card
      elevation={0}
      sx={{
        borderRadius: "16px",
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
            ...(course.coverImage
              ? {
                  backgroundImage: `url(${course.coverImage})`,
                  backgroundSize: "cover",
                  backgroundPosition: course.coverPosition ?? "center",
                }
              : null),
          }}
        >
          {!course.coverImage ? (
            <MenuBookOutlined sx={{ fontSize: 36, color: "text.secondary" }} />
          ) : null}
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
      <Button
        onClick={onBack}
        size="small"
        startIcon={<ArrowBackOutlined />}
        sx={{ textTransform: "none", mb: 2 }}
      >
        {t("myLearning.notesBackToCourses")}
      </Button>

      <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 2.5, flexWrap: "wrap" }}>
        <MenuBookOutlined sx={{ color: "text.secondary", fontSize: 20 }} />
        <Typography variant="h6" sx={{ fontWeight: 700, flex: 1, minWidth: 0 }}>
          {course.title}
        </Typography>
        <Button
          component={Link}
          href={`/courses/${course.slug}/learn?view=notes`}
          size="small"
          endIcon={<LaunchOutlined />}
          sx={{ textTransform: "none", flexShrink: 0 }}
        >
          {t("myLearning.notesOpenCourse")}
        </Button>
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
              <Button
                component={Link}
                href={`/courses/${course.slug}/learn?lesson=${lessonId}`}
                size="small"
                sx={{ textTransform: "none", flexShrink: 0 }}
              >
                {t("courses.notes.goToLesson")}
              </Button>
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
