import type { CronSchedule } from "@/lib/cron/registry";

export function formatUptime(seconds: number, locale: "vi" | "en"): string {
  const safeSec = Math.max(0, Math.floor(seconds));
  const days = Math.floor(safeSec / 86400);
  const hours = Math.floor((safeSec % 86400) / 3600);
  const minutes = Math.floor((safeSec % 3600) / 60);

  if (locale === "vi") {
    if (days > 0) return `chạy liên tục ${days} ngày ${hours} giờ`;
    if (hours > 0) return `chạy liên tục ${hours} giờ ${minutes} phút`;
    return `chạy liên tục ${minutes} phút`;
  } else {
    if (days > 0) return `running for ${days}d ${hours}h`;
    if (hours > 0) return `running for ${hours}h ${minutes}m`;
    return `running for ${minutes}m`;
  }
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

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "—";
  const sec = Math.round(ms / 100) / 10;
  return `${sec.toFixed(1)} s`;
}

export function formatCronSchedule(schedule: CronSchedule, locale: "vi" | "en"): string {
  if ("everyMinutes" in schedule) {
    return locale === "vi"
      ? `mỗi ${schedule.everyMinutes} phút`
      : `every ${schedule.everyMinutes}m`;
  }

  const d = new Date(Date.UTC(2026, 0, 1, schedule.dailyAtUtc.hour, schedule.dailyAtUtc.minute));
  const timeStr = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);

  return locale === "vi" ? `${timeStr} hằng ngày` : `${timeStr} daily`;
}

export function formatNextRun(
  nextIso: string | Date | null | undefined,
  locale: "vi" | "en",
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
      return locale === "vi" ? `đã lỡ ${timeStr}` : `missed ${timeStr}`;
    }
    return timeStr;
  }

  return locale === "vi" ? `mai ${timeStr}` : `tomorrow ${timeStr}`;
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
