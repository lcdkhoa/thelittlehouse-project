"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { NoteAnchor, NoteColorKey } from "@/lib/validation";
import { safeRandomUUID } from "@/utils/safe-uuid";
import { prefix } from "@/hooks/useSimulationSession";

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
export function useLessonNotes(
  lessonId: string,
  enabled: boolean,
  opts?: { isGuest?: boolean; isTrial?: boolean; courseId?: string },
) {
  const isGuest = opts?.isGuest === true;
  const isTrial = opts?.isTrial === true;
  const courseId = opts?.courseId ?? "";
  const storageKey = `${prefix(isTrial)}-notes:${courseId}`;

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

    if (isGuest) {
      try {
        const raw = localStorage.getItem(storageKey);
        const all = raw ? (JSON.parse(raw) as LessonNoteDto[]) : [];
        setNotes(all.filter((n) => n.lessonId === lessonId));
      } catch {
        setNotes([]);
      }
      setLoaded(true);
      return;
    }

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
  }, [lessonId, enabled, isGuest, storageKey]);

  const create = useCallback(
    async (input: CreateNoteInput): Promise<LessonNoteDto | null> => {
      if (isGuest) {
        const note: LessonNoteDto = {
          id: `${prefix(isTrial)}-${safeRandomUUID()}`,
          lessonId,
          courseId,
          body: input.body ?? "",
          anchor: input.anchor ?? null,
          color: input.color ?? null,
          timestampSec: input.timestampSec ?? null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        try {
          const raw = localStorage.getItem(storageKey);
          const all = raw ? (JSON.parse(raw) as LessonNoteDto[]) : [];
          localStorage.setItem(storageKey, JSON.stringify([...all, note]));
        } catch {
          /* ignore */
        }
        setNotes((prev) => [...prev, note]);
        return note;
      }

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
    [lessonId, isGuest, isTrial, courseId, storageKey],
  );

  const update = useCallback(
    async (id: string, patch: { body?: string; color?: NoteColorKey }): Promise<boolean> => {
      if (isGuest) {
        setNotes((prev) =>
          prev.map((n) =>
            n.id === id ? { ...n, ...patch, updatedAt: new Date().toISOString() } : n,
          ),
        );
        try {
          const raw = localStorage.getItem(storageKey);
          const all = raw ? (JSON.parse(raw) as LessonNoteDto[]) : [];
          const next = all.map((n) =>
            n.id === id ? { ...n, ...patch, updatedAt: new Date().toISOString() } : n,
          );
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return true;
      }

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
    [isGuest, storageKey],
  );

  const remove = useCallback(
    async (id: string): Promise<boolean> => {
      if (isGuest) {
        setNotes((prev) => prev.filter((n) => n.id !== id));
        try {
          const raw = localStorage.getItem(storageKey);
          const all = raw ? (JSON.parse(raw) as LessonNoteDto[]) : [];
          const next = all.filter((n) => n.id !== id);
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return true;
      }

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
    },
    [isGuest, storageKey],
  );

  const clearError = useCallback(() => setError(null), []);

  return { notes, loaded, create, update, remove, error, clearError };
}
