"use client";

import { useEffect, useState } from "react";

export type AnswerKeyEntry = { sample: string | null; explanation: string | null };
export type AnswerKeyMap = Record<string, AnswerKeyEntry>;

const EMPTY: AnswerKeyMap = {};

/**
 * The teacher's reference answers, shown under each question once the learner
 * has submitted (owner, 2026-10-14). The server alone decides whether they are
 * unlocked (`hintsUnlocked`); a locked or failed response simply yields nothing —
 * the submitted work is still on screen and the rail's "Hints" tab still exists,
 * so a toast here would interrupt for no gain.
 *
 * `reloadKey` (the submission's `submittedAt`) refetches after a resubmit.
 */
export function useAssignmentAnswerKey(
  lessonId: string,
  enabled: boolean,
  reloadKey: string | null,
  shareToken?: string | null,
): AnswerKeyMap {
  const [keys, setKeys] = useState<AnswerKeyMap>(EMPTY);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    (async () => {
      try {
        const qs = shareToken ? `?share=${encodeURIComponent(shareToken)}` : "";
        const res = await fetch(`/api/lessons/${lessonId}/assignment/hints${qs}`);
        const json = await res.json();
        if (cancelled || !res.ok || json?.success !== true || json.data?.locked) return;
        const next: AnswerKeyMap = {};
        for (const h of json.data.hints ?? []) {
          next[h.questionId] = { sample: h.sample ?? null, explanation: h.explanation ?? null };
        }
        setKeys(next);
      } catch {
        // Non-critical — see the note above.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lessonId, enabled, reloadKey, shareToken]);

  return enabled ? keys : EMPTY;
}
