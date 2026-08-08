"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { buildPoisonBlock, type ProctorPolicy, type ProctorSignals } from "@/lib/quiz-proctor";

export interface UseQuizProctor {
  /** True while the pledge overlay must block the quiz. */
  pledgeRequired: boolean;
  /** Returns true (and clears the overlay) only on an exact match. */
  submitPledge: (typed: string) => boolean;
  /** Call when the learner moves to a question; null when leaving the quiz. */
  setActiveQuestion: (questionId: string | null) => void;
  /** Snapshot for the submit payload. */
  collect: () => { integrity: ProctorSignals; questionTimes: Record<string, number> };
  /** Attach to the quiz container so copy/cut/paste are intercepted within it. */
  containerRef: React.RefObject<HTMLDivElement | null>;
}

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Client-side quiz proctoring signals (D-182). Inert when `policy` is null, and
 * equally inert while `active` is false.
 *
 * `active` means "an attempt is actually running" — NOT "the course is proctored".
 * Arming on load instead fired the pledge overlay (a modal with no escape) while
 * the learner was still on the start gate, and billed pre-start absences to the
 * integrity report. Nothing outside a live attempt is observed, at all.
 *
 * Counters live in refs, not state: they change on every copy/blur and must not
 * re-render the quiz. Only `pledgeRequired` is state, because it gates the UI.
 *
 * Every signal here is trivially forgeable by a student with DevTools, and a phone
 * running an AI assistant defeats all of them. That's expected — this measures the
 * honest majority; it does not police the rest.
 */
export function useQuizProctor(args: {
  policy: ProctorPolicy | null;
  studentName: string;
  studentEmail: string;
  /** True only while an attempt is in progress (started, not yet resulted). */
  active: boolean;
}): UseQuizProctor {
  const { policy, studentName, studentEmail, active } = args;
  const containerRef = useRef<HTMLDivElement | null>(null);

  const signals = useRef<ProctorSignals>({
    awayCount: 0,
    awayTotalMs: 0,
    awayEvents: [],
    pledgeCount: 0,
    copyCount: 0,
    pasteCount: 0,
  });
  const hiddenAt = useRef<number | null>(null);
  const [pledgeRequired, setPledgeRequired] = useState(false);
  // Ref mirror: the visibility handler needs the CURRENT value, not the one closed
  // over when the effect last ran.
  const pledgeRef = useRef(false);

  // Per-question timing. `activeSince` is null whenever the clock must not run
  // (no active question, the tab is hidden, or the pledge is blocking the quiz).
  const times = useRef<Record<string, number>>({});
  const activeId = useRef<string | null>(null);
  const activeSince = useRef<number | null>(null);

  const flushActive = useCallback(() => {
    if (activeId.current && activeSince.current != null) {
      const elapsed = Date.now() - activeSince.current;
      times.current[activeId.current] = (times.current[activeId.current] ?? 0) + elapsed;
    }
    activeSince.current = null;
  }, []);

  const setActiveQuestion = useCallback(
    (questionId: string | null) => {
      flushActive();
      activeId.current = questionId;
      activeSince.current =
        questionId && !document.hidden && !pledgeRef.current ? Date.now() : null;
    },
    [flushActive],
  );

  // ── One attempt, one report ──
  // The runner keeps this hook mounted across a retake (`retake()` resets only
  // `result`/`answers`/`started`), so without an explicit wipe attempt #2 would
  // submit attempt #1's absences, copies and per-question times as its own.
  // Wiping on the false→true edge — not on unmount — is what makes that work.
  const wasActive = useRef(false);
  useEffect(() => {
    if (active && !wasActive.current) {
      signals.current = {
        awayCount: 0,
        awayTotalMs: 0,
        awayEvents: [],
        pledgeCount: 0,
        copyCount: 0,
        pasteCount: 0,
      };
      times.current = {};
      activeId.current = null;
      activeSince.current = null;
      hiddenAt.current = null;
    }
    wasActive.current = active;
  }, [active]);

  // ── The pledge never outlives the attempt ──
  // The overlay is deliberately inescapable (no Escape, no backdrop close), so a
  // pledge still pending when the attempt ends would strand the learner on their
  // own result screen. `pledgeCount` is NOT reset — that absence really happened.
  useEffect(() => {
    if (active) return;
    pledgeRef.current = false;
    setPledgeRequired(false);
  }, [active]);

  // ── Tab-away tracking ──
  useEffect(() => {
    if (!policy || !active) return;
    const graceMs = policy.awayGraceSeconds * 1000;

    const onVisibility = () => {
      if (document.hidden) {
        hiddenAt.current = Date.now();
        flushActive(); // the question clock stops while away
        return;
      }
      const startedAt = hiddenAt.current;
      hiddenAt.current = null;
      if (startedAt == null) return;

      const ms = Date.now() - startedAt;
      const s = signals.current;
      s.awayCount += 1;
      s.awayTotalMs += ms;
      s.awayEvents.push({ at: new Date(startedAt).toISOString(), ms });

      const overGrace = ms > graceMs;
      if (overGrace) {
        s.pledgeCount += 1;
        pledgeRef.current = true;
        setPledgeRequired(true);
      }
      // Resume the question clock only if the pledge isn't blocking the quiz.
      if (activeId.current && !pledgeRef.current) activeSince.current = Date.now();
    };

    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      // Drop any absence still open when the attempt ends. Keeping it would make
      // a later re-arm bill the whole idle gap as one enormous away event.
      hiddenAt.current = null;
    };
  }, [policy, active, flushActive]);

  // ── Clipboard guard ──
  useEffect(() => {
    if (!policy || !active) return;
    const el = containerRef.current;
    if (!el) return;

    const onCopy = (e: ClipboardEvent) => {
      const selection = window.getSelection()?.toString() ?? "";
      if (!selection) return;
      e.preventDefault();
      signals.current.copyCount += 1;
      e.clipboardData?.setData(
        "text/plain",
        buildPoisonBlock({ selection, studentName, studentEmail, now: new Date() }),
      );
    };
    const onPaste = () => {
      // Count only. The pasted text itself is never read or stored.
      signals.current.pasteCount += 1;
    };

    el.addEventListener("copy", onCopy);
    el.addEventListener("cut", onCopy);
    el.addEventListener("paste", onPaste);
    return () => {
      el.removeEventListener("copy", onCopy);
      el.removeEventListener("cut", onCopy);
      el.removeEventListener("paste", onPaste);
    };
  }, [policy, active, studentName, studentEmail]);

  const submitPledge = useCallback(
    (typed: string) => {
      if (!policy) return true;
      if (norm(typed) !== norm(policy.pledgeText)) return false;
      pledgeRef.current = false;
      setPledgeRequired(false);
      if (activeId.current) activeSince.current = Date.now();
      return true;
    },
    [policy],
  );

  const collect = useCallback(() => {
    flushActive();
    // Re-arm the clock: collect() may be called while the learner keeps working.
    if (activeId.current && !document.hidden && !pledgeRef.current) {
      activeSince.current = Date.now();
    }
    return {
      integrity: { ...signals.current, awayEvents: [...signals.current.awayEvents] },
      questionTimes: { ...times.current },
    };
  }, [flushActive]);

  return { pledgeRequired, submitPledge, setActiveQuestion, collect, containerRef };
}
