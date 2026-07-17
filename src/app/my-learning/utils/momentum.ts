// Pure, read-time "Momentum" derivation for the My Learning dashboard (D-172, S4).
//
// SHELLS ONLY: no persistence, no DB writes, no new Prisma model, no cron/award.
// Every number is recomputed from existing progress/certificate data on each
// render. The XP/level curve and the milestone badge catalog are DISPLAY
// conventions picked by the owner (2026-07-10): 10 XP per completed lesson,
// 100 XP per level, and a fixed six-badge catalog. Streaks use LOCAL calendar
// days (the viewer's timezone), so `computeStreak` must run client-side with a
// real `new Date()` — never on the UTC server.

export const XP_PER_LESSON = 10;
export const XP_PER_LEVEL = 100;

/** Ordered milestone catalog (owner-picked six). */
export const BADGE_KEYS = [
  "firstLesson",
  "streak5",
  "lessons50",
  "firstCourse",
  "courses3",
  "firstCertificate",
] as const;
export type BadgeKey = (typeof BADGE_KEYS)[number];

export interface MomentumInput {
  /** ISO timestamps of every COMPLETED lesson that carries a completedAt. */
  completedAtISO: string[];
  /** Count of COMPLETED lessons (drives XP; may exceed completedAtISO for legacy rows). */
  completedCount: number;
  /**
   * Courses at 100%. `computeCourseProgress` counts only `optional: false`
   * lessons, so this agrees with cert issuance and the unenroll guard (D-203).
   * Before that it did not: this comment claimed the required-lesson rule was
   * "applied upstream" while no caller applied it.
   */
  coursesCompletedCount: number;
  /** Non-revoked certificates earned. */
  certificateCount: number;
}

export interface StreakResult {
  current: number;
  record: number;
}

export interface XpResult {
  xp: number;
  level: number;
  xpIntoLevel: number;
  xpForLevel: number;
}

const MS_DAY = 86_400_000;

/** Local YYYY-MM-DD key (viewer timezone) for a Date. */
function localDayKey(d: Date): string {
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** XP / level from the completed-lesson count. Pure, timezone-independent. */
export function computeXp(completedCount: number): XpResult {
  const xp = Math.max(0, completedCount) * XP_PER_LESSON;
  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  const xpIntoLevel = xp % XP_PER_LEVEL;
  return { xp, level, xpIntoLevel, xpForLevel: XP_PER_LEVEL };
}

/**
 * Consecutive-day streak from completion timestamps, in LOCAL days.
 * `current` — the run ending today, or ending yesterday when nothing has been
 * completed yet today (a one-day grace so the streak doesn't read as broken
 * mid-morning). `record` — the longest run anywhere in history.
 */
export function computeStreak(completedAtISO: string[], now: Date): StreakResult {
  const days = new Set<string>();
  for (const iso of completedAtISO) {
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) days.add(localDayKey(d));
  }
  if (days.size === 0) return { current: 0, record: 0 };

  // record: longest consecutive run across the sorted day keys.
  const sorted = [...days].sort();
  let record = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = new Date(`${sorted[i - 1]}T00:00:00`);
    const cur = new Date(`${sorted[i]}T00:00:00`);
    const diff = Math.round((cur.getTime() - prev.getTime()) / MS_DAY);
    run = diff === 1 ? run + 1 : 1;
    if (run > record) record = run;
  }

  // current: walk back from today (grace-start at yesterday when today is empty).
  let cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!days.has(localDayKey(cursor))) {
    cursor = new Date(cursor.getTime() - MS_DAY);
    if (!days.has(localDayKey(cursor))) return { current: 0, record };
  }
  let current = 0;
  while (days.has(localDayKey(cursor))) {
    current++;
    cursor = new Date(cursor.getTime() - MS_DAY);
  }
  return { current, record };
}

/** Whether a milestone badge is earned, given the inputs + the (client) streak. */
export function badgeEarned(key: BadgeKey, input: MomentumInput, streak: StreakResult): boolean {
  switch (key) {
    case "firstLesson":
      return input.completedCount >= 1;
    case "streak5":
      return streak.current >= 5 || streak.record >= 5;
    case "lessons50":
      return input.completedCount >= 50;
    case "firstCourse":
      return input.coursesCompletedCount >= 1;
    case "courses3":
      return input.coursesCompletedCount >= 3;
    case "firstCertificate":
      return input.certificateCount >= 1;
  }
}
