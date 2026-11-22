"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { NoteAnchor, NoteColorKey } from "@/lib/validation";

/** LessonNote row as returned by the notes API (dates serialized). */
export interface LessonNoteDto {
  id: string;
  lessonId: string;
  courseId: string;
  body: string;
  anchor: NoteAnchor | null;
  color: NoteColorKey | null;
  timestampSec: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateNoteInput {
  body?: string;
  anchor?: NoteAnchor;
  color?: NoteColorKey;
  timestampSec?: number;
}

/**
 * CRUD state for the current user's notes on one lesson (D-145). Optimistic
 * update/delete with rollback; create waits for the server (it needs the real
 * id for highlight painting).
 *
 * Khách xem qua link chia sẻ (D-443 #10): lưu cục bộ vào localStorage khoá
 * `guest-notes:{courseId}`, không gọi bất kỳ API mạng nào.
 */
export function useLessonNotes(lessonId: string, enabled: boolean) {
  const [notes, setNotes] = useState<LessonNoteDto[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Mirrors `notes` synchronously so optimistic update/remove can snapshot the
  // pre-mutation value without depending on when React invokes the setState
  // updater — a fast-rejecting fetch can otherwise run the rollback before the
  // updater's side-effect assignment has happened, wiping notes to [].
  const notesRef = useRef(notes);
  useEffect(() => {
    notesRef.current = notes;
  }, [notes]);

  useEffect(() => {
    setNotes([]);
    setLoaded(false);
    if (!enabled || !lessonId) return;

    let cancelled = false;
    void fetch(`/api/lessons/${lessonId}/notes`)
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        if (json?.success) setNotes(json.data as LessonNoteDto[]);
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLoaded(true); // notes must never block the lesson
      });
    return () => {
      cancelled = true;
    };
  }, [lessonId, enabled]);

  const create = useCallback(
    async (input: CreateNoteInput): Promise<LessonNoteDto | null> => {
      try {
        const res = await fetch(`/api/lessons/${lessonId}/notes`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        const json = await res.json();
        if (!res.ok || !json?.success) {
          setError(json?.details?.code === "NOTE_LIMIT" ? "limit" : "save");
          return null;
        }
        const note = json.data as LessonNoteDto;
        setNotes((prev) => [...prev, note]);
        return note;
      } catch {
        setError("save");
        return null;
      }
    },
    [lessonId],
  );

  const update = useCallback(
    async (id: string, patch: { body?: string; color?: NoteColorKey }): Promise<boolean> => {
      const prevSnapshot = notesRef.current;
      setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
      try {
        const res = await fetch(`/api/notes/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        if (!res.ok) throw new Error();
        return true;
      } catch {
        setNotes(prevSnapshot);
        setError("save");
        return false;
      }
    },
    [],
  );

  const remove = useCallback(async (id: string): Promise<boolean> => {
    const prevSnapshot = notesRef.current;
    setNotes((prev) => prev.filter((n) => n.id !== id));
    try {
      const res = await fetch(`/api/notes/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      return true;
    } catch {
      setNotes(prevSnapshot);
      setError("delete");
      return false;
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return { notes, loaded, create, update, remove, error, clearError };
}
