export type Waiting =
  | { key: "teach.today.waiting.underHour"; count: 0; stale: false }
  | { key: "teach.today.waiting.hours"; count: number; stale: false }
  | { key: "teach.today.waiting.days"; count: number; stale: boolean };

const MS_PER_HOUR = 60 * 60 * 1000;

export function waitingSince(oldest: Date, now: Date): Waiting {
  const diffMs = now.getTime() - oldest.getTime();
  if (diffMs < MS_PER_HOUR) {
    return { key: "teach.today.waiting.underHour", count: 0, stale: false };
  }
  const hours = Math.floor(diffMs / MS_PER_HOUR);
  if (hours < 24) {
    return { key: "teach.today.waiting.hours", count: hours, stale: false };
  }
  const days = Math.floor(hours / 24);
  return { key: "teach.today.waiting.days", count: days, stale: days >= 2 };
}
