"use client";

import { Box, Collapse, IconButton, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  ExternalLinkIcon,
  FileIcon,
  LightbulbIcon,
  StickyNoteIcon,
  TextIcon,
  XIcon,
} from "@/components/icons";
import ModernAlert from "@/components/ModernAlert";
import { useTranslation } from "@/contexts/LocaleContext";
import { usePlayerSideRail } from "@/contexts/PlayerSideRailContext";
import { PLAYER_CARD_RADIUS_PX } from "@/lib/course-settings";
import type { PlayerAttachment } from "@/utils/get-course-player";
import AttachmentList from "./AttachmentList";
import type { PlayerControls } from "./VideoLessonPlayer";
import NoteCard from "./notes/NoteCard";
import type { LessonNoteDto } from "./notes/useLessonNotes";

type TabKey = "notes" | "transcript" | "files" | "hints";

/** Sample answers for an ASSIGNMENT lesson, as served by the hints route (D-256). */
interface HintsPayload {
  available: boolean;
  locked: boolean;
  hints: {
    questionId: string;
    prompt: string;
    sample: string | null;
    explanation: string | null;
  }[];
}

/**
 * The course player's right side rail (D-221/D-222). A vertical icon strip + a
 * panel that can collapse down to just the strip (Coursera-style close/reopen,
 * D-222) — the strip's own tab buttons reopen it. Notes are available for
 * EVERY lesson type; the "Save note" trigger + dialog live in `LessonPane`
 * next to the content title (D-222), not here — this panel only lists/edits/
 * deletes. Transcript/Files are placeholders that will render per lesson type
 * later. Desktop-only; on mobile the rail's "My notes" link still opens the
 * full-page notes view.
 */
export default function LessonSideRail({
  notes,
  onUpdate,
  onDelete,
  controls,
  transcript = null,
  hintsLessonId = null,
  lessonFiles = [],
  courseFiles = [],
  isGuest = false,
  loginHref,
}: {
  notes: LessonNoteDto[];
  onUpdate: (id: string, patch: { body?: string }) => void;
  onDelete: (id: string) => void;
  /** Playback controls (video/audio) — enables seeking to a note's timestamp. */
  controls: PlayerControls | null;
  /**
   * Transcript of an AUDIO lesson (D-251), already resolved server-side (per-lesson
   * override → the audio file's own) and withheld entirely while the module is
   * locked. null = none, which keeps the tab inert as before.
   */
  transcript?: string | null;
  /**
   * Lesson id when this is an ASSIGNMENT with sample answers to offer (D-256);
   * null for every other lesson type, which keeps the Hints tab out of the strip.
   * The rail fetches the hints itself — the server decides whether the contents
   * come with them.
   */
  hintsLessonId?: string | null;
  /** Tệp của bài đang xem (D-329). Đã bị che rỗng nếu module khoá. */
  lessonFiles?: PlayerAttachment[];
  /** Tệp cấp khoá học — hiện ở mọi bài. */
  courseFiles?: PlayerAttachment[];
  /**
   * Anonymous share-link guest (M5, audit 2026-08-05). Narrows the strip to
   * ONLY the Files tab (Notes/Hints/Transcript stay authenticated-only, D-145)
   * and tells `AttachmentList` to render locked downloads instead of live links.
   */
  isGuest?: boolean;
  /** Where a guest's locked download link sends them. Forwarded to AttachmentList. */
  loginHref?: string;
}) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const sideRail = usePlayerSideRail();
  // Khách không có tab Ghi chú (bị lọc khỏi `visibleTabs` dưới) — mở thẳng
  // Tệp thay vì một tab họ không chạm tới được.
  const [localTab, setLocalTab] = useState<TabKey>(isGuest ? "files" : "notes");
  const tab = sideRail ? sideRail.tab : localTab;
  const setTab = sideRail ? sideRail.setTab : setLocalTab;

  const [hints, setHints] = useState<HintsPayload | null>(null);

  useEffect(() => {
    if (!hintsLessonId) {
      setHints(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/lessons/${hintsLessonId}/assignment/hints`);
        const json = await res.json();
        if (!cancelled && res.ok && json.success) setHints(json.data);
      } catch {
        // No hints, no tab. Nothing here is worth interrupting a learner over.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hintsLessonId]);
  // Closed by default (D-224): the rail starts as just the icon strip; clicking
  // a strip icon opens it, clicking the active icon (or the X) closes it again.
  const [localOpen, setLocalOpen] = useState(false);
  const open = sideRail ? sideRail.open : localOpen;
  const setOpen = sideRail ? sideRail.setOpen : setLocalOpen;

  // Newest first; a note on this lesson keeps its timestamp chip (seek in place).
  const sorted = useMemo(
    () => [...notes].sort((a, b) => (b.createdAt < a.createdAt ? -1 : 1)),
    [notes],
  );

  const TABS: { key: TabKey; label: string; icon: React.ReactNode; ready: boolean }[] = [
    {
      key: "hints",
      label: t("courses.assignment.hintsTab"),
      icon: <LightbulbIcon size={20} />,
      // Live as soon as the assignment HAS hints, even while they are still
      // locked — the panel then explains that submitting unlocks them, which is
      // more useful than a tab that silently isn't there.
      ready: !!hints?.available,
    },
    {
      key: "transcript",
      label: t("courses.notes.transcript"),
      icon: <TextIcon size={20} />,
      // Live only once a transcript exists (D-251); still a placeholder otherwise.
      ready: !!transcript,
    },
    {
      key: "notes",
      label: t("courses.notes.fabLabel"),
      icon: <StickyNoteIcon size={20} />,
      ready: true,
    },
    {
      key: "files",
      label: t("courses.notes.files"),
      icon: <FileIcon size={20} />,
      // Sống khi khoá học hoặc bài này có tệp (D-329); vẫn là placeholder khi
      // không có tệp nào, đúng như tab Phụ đề.
      ready: lessonFiles.length > 0 || courseFiles.length > 0,
    },
  ];

  // M5 (audit 2026-08-05): khách chỉ được thấy Tệp — Ghi chú/Gợi ý/Phụ đề vẫn
  // chỉ dành người đã đăng nhập (D-145).
  const visibleTabs = isGuest ? TABS.filter((it) => it.key === "files") : TABS;

  return (
    <Box
      component="aside"
      sx={{
        display: { xs: "none", md: "flex" },
        flexShrink: 0,
        // A floating card on the player ground, matching the rail + lesson card.
        border: "1px solid",
        borderColor: "divider",
        borderRadius: `${PLAYER_CARD_RADIUS_PX}px`,
        overflow: "hidden",
        bgcolor: "background.paper",
        minHeight: 0,
      }}
    >
      {/* Panel — horizontal Collapse gives a smooth slide when opening/closing
          (D-224); the fixed icon strip on the right stays put. */}
      <Collapse
        orientation="horizontal"
        in={open}
        unmountOnExit
        timeout={220}
        sx={{ height: "100%" }}
      >
        <Box sx={{ width: 292, height: "100%", overflowY: "auto", p: 2 }}>
          {tab === "notes" ? (
            <>
              <Box sx={{ mb: 1 }}>
                <Stack
                  direction="row"
                  sx={{ alignItems: "center", justifyContent: "space-between" }}
                >
                  <Typography variant="h6" sx={{ fontSize: "var(--lh-text-lg)" }}>
                    {t("courses.notes.fabLabel")}
                  </Typography>
                  <IconButton
                    size="small"
                    aria-label={t("common.close")}
                    onClick={() => setOpen(false)}
                  >
                    <XIcon size={16} />
                  </IconButton>
                </Stack>
                {/* "View all notes" sits below the title (D-224). */}
                <Box
                  component={Link}
                  href={`${pathname}?view=notes`}
                  sx={{
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: "primary.main",
                    textDecoration: "none",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 0.5,
                    mt: 0.25,
                    "&:hover": { textDecoration: "underline" },
                  }}
                >
                  {t("courses.notes.viewAllNotes")}
                  <ExternalLinkIcon size={13} />
                </Box>
              </Box>

              {sorted.length > 0 ? (
                <Stack sx={{ gap: 1 }}>
                  {sorted.map((note) => (
                    <NoteCard
                      key={note.id}
                      note={note}
                      onSeek={controls ? (sec) => controls.seekTo(sec) : undefined}
                      onSave={(id, b) => onUpdate(id, { body: b })}
                      onDelete={onDelete}
                    />
                  ))}
                </Stack>
              ) : (
                <Box sx={{ textAlign: "center", color: "text.secondary", py: 4, px: 1 }}>
                  <StickyNoteIcon size={40} sx={{ color: "text.disabled", mb: 1 }} />
                  <Typography variant="body2" sx={{ maxWidth: "24ch", mx: "auto" }}>
                    {t("courses.notes.sidebarEmpty")}
                  </Typography>
                </Box>
              )}
            </>
          ) : tab === "hints" && hints?.available ? (
            /* Sample answers (D-256). The server withholds the contents until the
               hints unlock, so `hints.hints` is simply empty while locked —
               there is no client-side secret to guard here. */
            <>
              <Stack
                direction="row"
                sx={{ alignItems: "center", justifyContent: "space-between", mb: 1 }}
              >
                <Typography variant="h6" sx={{ fontSize: "var(--lh-text-lg)" }}>
                  {t("courses.assignment.hintsTab")}
                </Typography>
                <IconButton
                  size="small"
                  aria-label={t("common.close")}
                  onClick={() => setOpen(false)}
                >
                  <XIcon size={16} />
                </IconButton>
              </Stack>
              {hints.locked ? (
                <ModernAlert severity="info">{t("courses.assignment.hintsLocked")}</ModernAlert>
              ) : (
                <Stack sx={{ gap: 2 }}>
                  {hints.hints.map((h) => (
                    <Box key={h.questionId}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5 }}>
                        {h.prompt}
                      </Typography>
                      {h.sample ? (
                        <Box sx={{ mb: 0.75 }}>
                          <Typography
                            variant="caption"
                            sx={{ fontWeight: 700, color: "text.secondary" }}
                          >
                            {t("courses.assignment.hintsSampleLabel")}
                          </Typography>
                          <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                            {h.sample}
                          </Typography>
                        </Box>
                      ) : null}
                      {h.explanation ? (
                        <Box>
                          <Typography
                            variant="caption"
                            sx={{ fontWeight: 700, color: "text.secondary" }}
                          >
                            {t("courses.assignment.hintsExplanationLabel")}
                          </Typography>
                          <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                            {h.explanation}
                          </Typography>
                        </Box>
                      ) : null}
                    </Box>
                  ))}
                </Stack>
              )}
            </>
          ) : tab === "transcript" && transcript ? (
            /* AUDIO lesson transcript (D-251). Read-only text; the server already
               resolved override-vs-file and withheld it entirely under a module
               lock, so there is nothing to gate here. `pre-wrap` is load-bearing —
               the line breaks separate speakers. */
            <>
              <Stack
                direction="row"
                sx={{ alignItems: "center", justifyContent: "space-between", mb: 1 }}
              >
                <Typography variant="h6" sx={{ fontSize: "var(--lh-text-lg)" }}>
                  {t("courses.notes.transcript")}
                </Typography>
                <IconButton
                  size="small"
                  aria-label={t("common.close")}
                  onClick={() => setOpen(false)}
                >
                  <XIcon size={16} />
                </IconButton>
              </Stack>
              <Typography
                variant="body2"
                sx={{ whiteSpace: "pre-wrap", lineHeight: 1.75, color: "text.primary" }}
              >
                {transcript}
              </Typography>
            </>
          ) : tab === "files" ? (
            <>
              <Stack
                direction="row"
                sx={{ alignItems: "center", justifyContent: "space-between", mb: 1 }}
              >
                <Typography variant="h6" sx={{ fontSize: "var(--lh-text-lg)" }}>
                  {t("courses.notes.files")}
                </Typography>
                <IconButton
                  size="small"
                  aria-label={t("common.close")}
                  onClick={() => setOpen(false)}
                >
                  <XIcon size={16} />
                </IconButton>
              </Stack>
              <AttachmentList
                lessonFiles={lessonFiles}
                courseFiles={courseFiles}
                isGuest={isGuest}
                loginHref={loginHref}
              />
            </>
          ) : (
            <Box sx={{ textAlign: "center", color: "text.secondary", py: 5, px: 1 }}>
              <Stack direction="row" sx={{ justifyContent: "flex-end", mb: 1 }}>
                <IconButton
                  size="small"
                  aria-label={t("common.close")}
                  onClick={() => setOpen(false)}
                >
                  <XIcon size={16} />
                </IconButton>
              </Stack>
              <Typography
                variant="h6"
                sx={{ fontSize: "var(--lh-text-lg)", color: "text.primary", mb: 1 }}
              >
                {tab === "transcript" ? t("courses.notes.transcript") : t("courses.notes.files")}
              </Typography>
              <Typography variant="body2">
                {tab === "transcript"
                  ? t("courses.quiz.transcriptEmpty")
                  : t("courses.notes.perLessonType")}
              </Typography>
            </Box>
          )}
        </Box>
      </Collapse>

      {/* Icon strip — also reopens the panel when it's collapsed. */}
      <Stack
        sx={{
          borderLeft: "1px solid",
          borderColor: "divider",
          alignItems: "center",
          gap: 0.5,
          py: 1.5,
        }}
      >
        {visibleTabs.map((it) => {
          const selected = open && tab === it.key;
          return (
            <Box
              key={it.key}
              component="button"
              type="button"
              disabled={!it.ready}
              aria-pressed={selected}
              aria-label={it.label}
              onClick={() => {
                if (!it.ready) return;
                // Toggle: clicking the icon of the already-open tab collapses
                // the rail; otherwise open (and switch to) that tab (D-224).
                if (open && tab === it.key) {
                  setOpen(false);
                } else {
                  setTab(it.key);
                  setOpen(true);
                }
              }}
              sx={{
                width: 52,
                border: 0,
                background: selected ? "action.selected" : "transparent",
                bgcolor: selected ? "primary.50" : "transparent",
                color: selected ? "primary.main" : "text.secondary",
                borderRadius: "var(--lh-radius-sm)",
                py: 1,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 0.5,
                cursor: it.ready ? "pointer" : "not-allowed",
                opacity: it.ready ? 1 : 0.45,
                "&:hover": it.ready ? { bgcolor: "action.hover" } : undefined,
              }}
            >
              {it.icon}
              <Typography
                component="span"
                sx={{ fontSize: 10.5, fontWeight: 600, lineHeight: 1.1 }}
              >
                {it.label}
              </Typography>
            </Box>
          );
        })}
      </Stack>
    </Box>
  );
}
