import type { CronJobDefinition, CronSchedule } from "./registry";

export type CronState = "ok" | "failed" | "overdue" | "hung" | "never";

export interface CronRunLite {
  startedAt: Date;
  finishedAt: Date | null;
  ok: boolean | null;
  summary?: unknown;
  error?: string | null;
  durationMs?: number | null;
}

export function computeNextRunAt(schedule: CronSchedule, now: Date): Date {
  if ("dailyAtUtc" in schedule) {
    const target = new Date(now.getTime());
    target.setUTCHours(schedule.dailyAtUtc.hour, schedule.dailyAtUtc.minute, 0, 0);
    if (target.getTime() <= now.getTime()) {
      target.setUTCDate(target.getUTCDate() + 1);
    }
    return target;
  }

  const target = new Date(now.getTime());
  target.setUTCSeconds(0, 0);
  const minute = target.getUTCMinutes();
  const remainder = minute % schedule.everyMinutes;
  const minutesToAdd = schedule.everyMinutes - remainder;
  target.setUTCMinutes(minute + minutesToAdd);
  return target;
}

export function evaluateCron(
  job: CronJobDefinition,
  last: CronRunLite | null,
  now: Date,
): { state: CronState; nextRunAt: Date } {
  const nextRunAt = computeNextRunAt(job.schedule, now);

  if (!last) {
    return { state: "never", nextRunAt };
  }

  const diffMs = now.getTime() - last.startedAt.getTime();

  // 1. hung: finishedAt null và quá 30 phút
  if (last.finishedAt === null && diffMs > 30 * 60 * 1000) {
    return { state: "hung", nextRunAt };
  }

  // 2. failed: lượt cuối ok === false
  if (last.ok === false) {
    return { state: "failed", nextRunAt };
  }

  // 3. overdue: now - startedAt > chu kỳ + ân hạn
  let cycleMs = 0;
  let graceMs = 0;
  if ("everyMinutes" in job.schedule) {
    cycleMs = job.schedule.everyMinutes * 60 * 1000;
    graceMs = 15 * 60 * 1000;
  } else {
    cycleMs = 24 * 60 * 60 * 1000;
    graceMs = 60 * 60 * 1000;
  }

  if (diffMs > cycleMs + graceMs) {
    return { state: "overdue", nextRunAt };
  }

  return { state: "ok", nextRunAt };
}
