"use client";

import { Box, CircularProgress, MenuItem, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernSnackbar from "@/components/ModernSnackbar";
import ModernTextField from "@/components/ModernTextField";
import { ExternalLinkIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import {
  PLAYER_CARD_RADIUS_PX,
  PLAYER_CARD_RADIUS_XS_PX,
  PLAYER_GUTTER,
} from "@/lib/course-settings";
import NoteCard from "./NoteCard";
import type { LessonNoteDto } from "./useLessonNotes";

interface CourseNoteDto extends LessonNoteDto {
  lesson: { id: string; title: string; type: string; moduleId: string };
}

/**
 * Course-wide "My notes" pane (D-145, `?view=notes`): every note/highlight the
 * learner took in this course, grouped by lesson with a lesson filter, inline
 * edit/delete, and a jump-to-lesson link. Renders as a floating card on the
 * player ground, matching the lesson + rail cards (D-240).
 *
 * D-323 — edit/delete used to `throw new Error()` on any bad status and print
 * one generic toast, so "this note no longer exists" (deleted in another tab)
 * and a 500 read identically. No tier-1 target here on purpose: the only input
 * is NoteCard's textarea, and the card closes its edit mode before the response
 * lands, so a field error has nowhere to paint — the hook's invariant lifts it
 * to the banner, which is the right place for it.
 */
export default function CourseNotes({
  courseId,
  courseSlug,
}: {
  courseId: string;
  courseSlug: string;
}) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [notes, setNotes] = useState<CourseNoteDto[]>([]);
  const [lessonFilter, setLessonFilter] = useState<string>("all");
  const [toast, setToast] = useState<string | null>(null);
  const { formError, formErrorProps, submit, reset } = useFormErrors({
    t,
    onSystemError: setToast,
    idPrefix: "course-notes",
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/courses/${courseId}/notes`);
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error();
        if (!cancelled) setNotes(json.data as CourseNoteDto[]);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  // Lessons that have notes, in the order notes arrived (newest lesson first).
  const lessons = useMemo(() => {
    const seen = new Map<string, string>();
    for (const n of notes) if (!seen.has(n.lesson.id)) seen.set(n.lesson.id, n.lesson.title);
    return [...seen.entries()].map(([id, title]) => ({ id, title }));
  }, [notes]);

  const grouped = useMemo(() => {
    const filtered =
      lessonFilter === "all" ? notes : notes.filter((n) => n.lesson.id === lessonFilter);
    const byLesson = new Map<string, CourseNoteDto[]>();
    for (const n of filtered) {
      const list = byLesson.get(n.lesson.id) ?? [];
      list.push(n);
      byLesson.set(n.lesson.id, list);
    }
    return byLesson;
  }, [notes, lessonFilter]);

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

  return (
    <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
      <Box
        sx={{
          maxWidth: 760,
          mx: "auto",
          my: { xs: 2, md: PLAYER_GUTTER },
          p: { xs: 3, md: 6 },
          // Floating card on the player ground, matching the lesson + rail cards.
          bgcolor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
          borderRadius: {
            xs: `${PLAYER_CARD_RADIUS_XS_PX}px`,
            md: `${PLAYER_CARD_RADIUS_PX}px`,
          },
        }}
      >
        <Typography
          component="p"
          sx={{
            fontSize: "var(--lh-text-xs)",
            fontWeight: 700,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color: "primary.main",
            mb: 0.75,
          }}
        >
          {t("courses.notes.subtitle")}
        </Typography>
        <Typography variant="h2" sx={{ fontSize: { xs: "1.5rem", md: "2rem" }, mb: 3 }}>
          {t("courses.notes.title")}
        </Typography>

        {formError ? (
          <ModernAlert severity="error" sx={{ mb: 2 }} onClose={reset} {...formErrorProps}>
            {formError}
          </ModernAlert>
        ) : null}

        {loading ? (
          <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
            <CircularProgress size={28} />
          </Box>
        ) : error ? (
          <ModernAlert severity="error">{t("courses.notes.loadError")}</ModernAlert>
        ) : notes.length === 0 ? (
          <ModernAlert severity="info">{t("courses.notes.empty")}</ModernAlert>
        ) : (
          <>
            {lessons.length > 1 ? (
              <ModernTextField
                select
                size="small"
                aria-label={t("courses.notes.filterByLesson")}
                value={lessonFilter}
                onChange={(e) => setLessonFilter(e.target.value)}
                sx={{ mb: 3, minWidth: 240 }}
              >
                <MenuItem value="all">{t("courses.notes.allLessons")}</MenuItem>
                {lessons.map((l) => (
                  <MenuItem key={l.id} value={l.id}>
                    {l.title}
                  </MenuItem>
                ))}
              </ModernTextField>
            ) : null}

            <Stack sx={{ gap: 3 }}>
              {[...grouped.entries()].map(([lessonId, lessonNotes]) => (
                <Box key={lessonId}>
                  <Stack
                    direction="row"
                    sx={{ alignItems: "center", gap: 1, mb: 1.25, flexWrap: "wrap" }}
                  >
                    <Typography variant="subtitle1" sx={{ fontWeight: 700, flex: 1, minWidth: 0 }}>
                      {lessonNotes[0].lesson.title}
                    </Typography>
                    <ModernButton
                      buttonVariant="ghost"
                      component={Link}
                      href={`/courses/${courseSlug}/learn?lesson=${lessonId}`}
                      size="small"
                      endIcon={<ExternalLinkIcon size={16} />}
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
                        timestampHref={`/courses/${courseSlug}/learn?lesson=${lessonId}`}
                        onSave={(id, body) => void saveEdit(id, body)}
                        onDelete={(id) => void remove(id)}
                      />
                    ))}
                  </Stack>
                </Box>
              ))}
            </Stack>
          </>
        )}
      </Box>
      <ModernSnackbar
        open={toast !== null}
        severity="error"
        message={toast ?? ""}
        onClose={() => setToast(null)}
      />
    </Box>
  );
}
