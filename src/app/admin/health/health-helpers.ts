import type { CronSchedule } from "@/lib/cron/registry";
import type { Translator } from "@/i18n";

export function formatUptime(seconds: number, t: Translator): string {
  const safeSec = Math.max(0, Math.floor(seconds));
  const days = Math.floor(safeSec / 86400);
  const hours = Math.floor((safeSec % 86400) / 3600);
  const minutes = Math.floor((safeSec % 3600) / 60);

  if (days > 0) {
    return t("admin.health.format.uptimeDaysHours", { days, hours, d: days, h: hours });
  }
  if (hours > 0) {
    return t("admin.health.format.uptimeHoursMinutes", { hours, minutes, h: hours, m: minutes });
  }
  return t("admin.health.format.uptimeMinutes", { n: minutes, minutes });
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${Math.round(mb)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(1)} GB`;
}

export function formatDuration(ms: number | null | undefined, locale: "vi" | "en" = "en"): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "—";
  const sec = Math.round(ms / 100) / 10;
  const numStr = sec.toFixed(1);
  return `${locale === "vi" ? numStr.replace(".", ",") : numStr} s`;
}

export function formatCronSchedule(schedule: CronSchedule, t: Translator): string {
  if ("everyMinutes" in schedule) {
    return t("admin.health.format.cronEveryMinutes", {
      n: schedule.everyMinutes,
      minutes: schedule.everyMinutes,
    });
  }

  const d = new Date(Date.UTC(2026, 0, 1, schedule.dailyAtUtc.hour, schedule.dailyAtUtc.minute));
  const timeStr = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);

  return t("admin.health.format.cronDaily", { time: timeStr });
}

export function formatNextRun(
  nextIso: string | Date | null | undefined,
  t: Translator,
  now: Date = new Date(),
): string {
  if (!nextIso) return "—";
  const nextDate = typeof nextIso === "string" ? new Date(nextIso) : nextIso;
  if (Number.isNaN(nextDate.getTime())) return "—";

  const timeFormatter = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  });
  const timeStr = timeFormatter.format(nextDate);

  const dateFormatter = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  });
  const nextYmd = dateFormatter.format(nextDate);
  const nowYmd = dateFormatter.format(now);

  if (nextYmd === nowYmd) {
    if (nextDate.getTime() < now.getTime()) {
      return t("admin.health.format.nextRunMissed", { time: timeStr });
    }
    return timeStr;
  }

  return t("admin.health.format.nextRunTomorrow", { time: timeStr });
}

export interface MaskedStackResult {
  displayedLines: string[];
  hiddenCount: number;
  totalLines: number;
}

export function maskStackLines(stack: string | undefined): MaskedStackResult {
  if (!stack || stack.trim() === "") {
    return { displayedLines: [], hiddenCount: 0, totalLines: 0 };
  }

  const allLines = stack.split("\n");
  const displayedLines: string[] = [];
  let hiddenCount = 0;

  for (const line of allLines) {
    if (line.includes("node_modules")) {
      hiddenCount += 1;
    } else {
      displayedLines.push(line);
    }
  }

  return {
    displayedLines,
    hiddenCount,
    totalLines: allLines.length,
  };
}
