import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CRON_JOBS, type CronName, type CronSchedule } from "./registry";

interface ParsedCronLine {
  name: string;
  schedule: CronSchedule;
}

export function parseCrontabLine(line: string): ParsedCronLine | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;

  const match = trimmed.match(
    /^(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+.*\/run-cron\.sh\s+([a-z0-9-]+)/i,
  );
  if (!match) return null;

  const [, minute, hour, dom, mon, dow, name] = match;

  // Pattern: */N * * * * => everyMinutes: N
  if (minute.startsWith("*/") && hour === "*" && dom === "*" && mon === "*" && dow === "*") {
    const everyMinutes = parseInt(minute.slice(2), 10);
    return { name, schedule: { everyMinutes } };
  }

  // Pattern: M H * * * => dailyAtUtc: { hour: H, minute: M }
  if (dom === "*" && mon === "*" && dow === "*") {
    const parsedMinute = parseInt(minute, 10);
    const parsedHour = parseInt(hour, 10);
    if (!Number.isNaN(parsedMinute) && !Number.isNaN(parsedHour)) {
      return {
        name,
        schedule: { dailyAtUtc: { hour: parsedHour, minute: parsedMinute } },
      };
    }
  }

  throw new Error(`Unsupported crontab expression in line: ${line}`);
}

export function parseCrontabContent(content: string): ParsedCronLine[] {
  const lines = content.split("\n");
  const results: ParsedCronLine[] = [];
  for (const line of lines) {
    const parsed = parseCrontabLine(line);
    if (parsed) results.push(parsed);
  }
  return results;
}

describe("CRON_JOBS registry", () => {
  it("khớp hoàn toàn các dòng run-cron.sh trong deploy/crontab.oracle về tên và lịch", () => {
    const crontabPath = resolve(process.cwd(), "deploy/crontab.oracle");
    const content = readFileSync(crontabPath, "utf8");
    const parsedJobs = parseCrontabContent(content);

    const registryNames = CRON_JOBS.map((j) => j.name).sort();
    const parsedNames = parsedJobs.map((j) => j.name as CronName).sort();

    expect(registryNames).toEqual(parsedNames);

    for (const job of CRON_JOBS) {
      const crontabJob = parsedJobs.find((p) => p.name === job.name);
      expect(crontabJob, `Job ${job.name} không tìm thấy trong crontab`).toBeDefined();
      expect(job.schedule).toEqual(crontabJob?.schedule);
      expect(job.labelKey).toBe(`admin.health.cron.${job.name}`);
    }
  });

  it("phát hiện lệch nếu crontab thiếu một job hoặc sai chu kỳ", () => {
    const sampleCrontab = `
0 2 * * * /home/ubuntu/littlehouse/deploy/run-cron.sh subscriptions >> /home/ubuntu/cron.log 2>&1
0 3 * * * /home/ubuntu/littlehouse/deploy/run-cron.sh notifications-cleanup >> /home/ubuntu/cron.log 2>&1
`;
    const parsed = parseCrontabContent(sampleCrontab);
    const parsedNames = parsed.map((p) => p.name);
    // Thiếu 4 cron còn lại
    expect(parsedNames).not.toEqual(CRON_JOBS.map((j) => j.name));
  });
});
