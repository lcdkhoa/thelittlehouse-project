import { WATCH_THRESHOLD_TOLERANCE_PCT } from "./lesson-completion";

export const RATE_CAP_MULTIPLIER = 2;
export const RATE_CAP_GRACE_SEC = 20;

export type WatchState = {
  durationSec: number;
  maxWatchedSec: number;
  fullWatchedAt: Date | null;
  rewatchCount: number;
  lastSessionId: string | null;
  lastBeatAt: Date | null;
};

export type WatchEvent = {
  sessionId: string;
  event: "play" | "beat" | "ended";
  position: number;
  duration: number;
  fromEnded?: boolean;
};

/**
 * Áp dụng một sự kiện xem video lên trạng thái trước đó.
 *
 * Hàm thuần: luôn trả về object mới, không bao giờ sửa `prev`. Mốc đã xem chỉ
 * được tăng theo tốc độ thực tế (2× + 20 giây) để một lần seek không thể đánh
 * dấu cả video là đã xem.
 */
export function applyWatchEvent(
  prev: WatchState | null,
  ev: WatchEvent,
  now: Date,
  serverDurationSec: number | null,
): WatchState {
  const serverDuration =
    typeof serverDurationSec === "number" &&
    Number.isFinite(serverDurationSec) &&
    serverDurationSec > 0
      ? serverDurationSec
      : null;
  const prevDuration =
    prev && Number.isFinite(prev.durationSec) && prev.durationSec > 0 ? prev.durationSec : null;
  const eventDuration = Number.isFinite(ev.duration) && ev.duration > 0 ? ev.duration : null;
  // Client có thể báo duration thấp ở sự kiện đầu; luôn lấy giá trị lớn nhất đã biết
  // để một request tay `{duration: 1}` không chốt ngắn độ dài video.
  const clientDurationSec = Math.max(prevDuration ?? 0, eventDuration ?? 0);
  const durationSec = serverDuration ?? clientDurationSec;

  const position = Number.isFinite(ev.position) ? Math.max(0, ev.position) : 0;

  const prevMax = prev && Number.isFinite(prev.maxWatchedSec) ? Math.max(0, prev.maxWatchedSec) : 0;

  const lastBeatAt = prev?.lastBeatAt ?? null;
  const elapsedSec =
    lastBeatAt && Number.isFinite(now.getTime())
      ? Math.max(0, (now.getTime() - lastBeatAt.getTime()) / 1000)
      : 0;
  const allowed = lastBeatAt
    ? prevMax + elapsedSec * RATE_CAP_MULTIPLIER + RATE_CAP_GRACE_SEC
    : RATE_CAP_GRACE_SEC;

  let maxWatchedSec = Math.max(prevMax, Math.min(position, allowed));
  if (durationSec > 0) maxWatchedSec = Math.min(maxWatchedSec, durationSec);
  if (!Number.isFinite(maxWatchedSec) || maxWatchedSec < 0) maxWatchedSec = 0;

  const fullWatchedAt =
    prev?.fullWatchedAt ?? (isFullyWatched(maxWatchedSec, durationSec) ? now : null);

  const shouldCountRewatch =
    ev.event === "play" &&
    prev?.fullWatchedAt != null &&
    (ev.sessionId !== prev?.lastSessionId || ev.fromEnded === true);
  const rewatchCount = (prev?.rewatchCount ?? 0) + (shouldCountRewatch ? 1 : 0);

  return {
    durationSec,
    maxWatchedSec,
    fullWatchedAt,
    rewatchCount,
    lastSessionId: ev.sessionId,
    lastBeatAt: now,
  };
}

/** Phần trăm đã xem, làm tròn và kẹp trong khoảng 0–100. */
export function watchedPct(maxWatchedSec: number, durationSec: number): number {
  if (!Number.isFinite(maxWatchedSec) || !Number.isFinite(durationSec) || durationSec <= 0) {
    return 0;
  }
  const pct = Math.round(Math.min(Math.max(maxWatchedSec, 0) / durationSec, 1) * 100);
  return Math.max(0, Math.min(100, pct));
}

export function isFullyWatched(maxWatchedSec: number, durationSec: number): boolean {
  return (
    durationSec > 0 && (maxWatchedSec / durationSec) * 100 >= 100 - WATCH_THRESHOLD_TOLERANCE_PCT
  );
}

export function checkpointOrdinal(
  checkpoints: { id: string; atSeconds: number; sortOrder: number }[],
  questionId: string,
): number | null {
  const sorted = [...checkpoints].sort(
    (a, b) => a.atSeconds - b.atSeconds || a.sortOrder - b.sortOrder,
  );
  const index = sorted.findIndex((checkpoint) => checkpoint.id === questionId);
  return index === -1 ? null : index + 1;
}

export function checkpointColumn(
  totalCheckpoints: number,
  answers: { ordinal: number; correct: boolean }[],
): 0 | 1 | null {
  if (totalCheckpoints <= 0) return null;

  const considered = answers.filter(
    (answer) => answer.ordinal >= 1 && answer.ordinal <= totalCheckpoints,
  );
  if (considered.some((answer) => !answer.correct)) return 0;

  const answered = new Set(considered.map((answer) => answer.ordinal));
  for (let ordinal = 1; ordinal <= totalCheckpoints; ordinal += 1) {
    if (!answered.has(ordinal)) return null;
  }
  return 1;
}
