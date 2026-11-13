import { CRON_JOBS, type CronName } from "@/lib/cron/registry";
import { evaluateCron, type CronState } from "@/lib/cron/evaluate";
import { sendEmail } from "@/lib/email";
import { errorBulletinEmail, healthIncidentEmail } from "@/lib/email/templates";
import { getLogDir } from "@/lib/observability";
import { deriveStatus } from "@/lib/observability/issue-status";
import { groupErrors, readLogLinesWithMeta } from "@/lib/observability/log-reader";
import { prisma } from "@/lib/prisma";
import { getAlertRecipients, selectBulletin } from "./bulletin";
import { checkLogDir, pingDb } from "./checks";
import { diffIncidents } from "./incidents";

export interface HealthSummary {
  checkedAt: string;
  version: string;
  db: { ok: boolean; ms: number | null };
  logDir: { ok: boolean; usedBytes: number | null; freeBytes: number | null };
  crons: {
    name: CronName;
    state: CronState;
    lastStartedAt: string | null;
    nextRunAt: string;
    durationMs?: number | null;
    failed?: number;
  }[];
  openIncidents: string[];
  errors24h: { needsAttention: number; regressed: number; occurrences: number; warnings: number };
  alertEmailsConfigured: boolean;
  bulletinSent: number;
  purged: { cronRuns: number; loginEvents: number };
}

interface IncidentMemory {
  at: number;
  open: string[];
}

let lastOpenIncidentsInMemory: IncidentMemory | null = null;

export function resetLastOpenIncidentsInMemoryForTest(): void {
  lastOpenIncidentsInMemory = null;
}

export async function getLatestHealthSummary(): Promise<HealthSummary | null> {
  try {
    const run = await prisma.cronRun.findFirst({
      where: { name: "health-check", ok: true },
      orderBy: { startedAt: "desc" },
    });
    if (!run?.summary) return null;
    return run.summary as unknown as HealthSummary;
  } catch {
    return null;
  }
}

export async function resolveLiveHealthSummary(
  snapshot: HealthSummary | null,
  now: Date = new Date(),
): Promise<HealthSummary | null> {
  const base: HealthSummary = snapshot
    ? { ...snapshot, crons: [...snapshot.crons], openIncidents: [...snapshot.openIncidents] }
    : {
        checkedAt: "",
        version: process.env.NEXT_PUBLIC_APP_VERSION ?? "dev",
        db: { ok: false, ms: null },
        logDir: { ok: false, usedBytes: null, freeBytes: null },
        crons: [],
        openIncidents: [],
        errors24h: { needsAttention: 0, regressed: 0, occurrences: 0, warnings: 0 },
        alertEmailsConfigured: getAlertRecipients().length > 0,
        bulletinSent: 0,
        purged: { cronRuns: 0, loginEvents: 0 },
      };

  const checkedAtMs = snapshot?.checkedAt ? Date.parse(snapshot.checkedAt) : NaN;
  const isHealthCheckOverdue =
    !snapshot || Number.isNaN(checkedAtMs) || now.getTime() - checkedAtMs > 30 * 60 * 1000;

  const jobNames = CRON_JOBS.map((j) => j.name);
  type CronRunRow = {
    name: string;
    startedAt: Date;
    finishedAt: Date | null;
    ok: boolean | null;
    durationMs?: number | null;
    summary?: unknown;
  };
  let latestRuns: CronRunRow[] = [];
  try {
    latestRuns = await prisma.cronRun.findMany({
      where: { name: { in: jobNames }, finishedAt: { not: null } },
      distinct: ["name"],
      orderBy: { startedAt: "desc" },
    });
  } catch {
    // DB might be down
  }

  const runMap = new Map<string, CronRunRow>();
  for (const r of latestRuns) {
    runMap.set(r.name, r);
  }

  const crons: HealthSummary["crons"] = [];
  const cronIncidents: string[] = [];

  for (const job of CRON_JOBS) {
    const last = runMap.get(job.name) ?? null;
    const { state: evaluatedState, nextRunAt } = evaluateCron(job, last, now);
    let state = evaluatedState;
    if (job.name === "health-check" && isHealthCheckOverdue) {
      state = "overdue";
    }

    const lastSummary =
      last?.summary && typeof last.summary === "object"
        ? (last.summary as Record<string, unknown>)
        : null;
    const failed = typeof lastSummary?.failed === "number" ? lastSummary.failed : 0;
    const durationMs = last?.durationMs ?? null;

    crons.push({
      name: job.name,
      state,
      lastStartedAt: last ? last.startedAt.toISOString() : null,
      nextRunAt: nextRunAt.toISOString(),
      durationMs,
      failed,
    });

    if (state === "failed" || state === "overdue" || state === "hung") {
      cronIncidents.push(`cron:${job.name}:${state}`);
    }
  }

  const nonCronIncidents = base.openIncidents.filter((inc) => !inc.startsWith("cron:"));
  const openIncidents = Array.from(new Set([...nonCronIncidents, ...cronIncidents]));

  return {
    ...base,
    crons,
    openIncidents,
  };
}

export async function runHealthCheck(now: Date): Promise<HealthSummary> {
  // 1. Ping DB
  const db = await pingDb();

  // 2. Check Log Dir
  const logDir = checkLogDir(getLogDir());

  // 3. Query latest cron runs for all registered cron jobs
  const jobNames = CRON_JOBS.map((j) => j.name);
  type CronRunRow = {
    name: string;
    startedAt: Date;
    finishedAt: Date | null;
    ok: boolean | null;
    durationMs?: number | null;
    summary?: unknown;
  };
  let latestRuns: CronRunRow[] = [];
  try {
    latestRuns = await prisma.cronRun.findMany({
      where: { name: { in: jobNames }, finishedAt: { not: null } },
      distinct: ["name"],
      orderBy: { startedAt: "desc" },
    });
  } catch {
    // DB might be down
  }

  const runMap = new Map<string, CronRunRow>();
  for (const r of latestRuns) {
    runMap.set(r.name, r);
  }

  const crons: HealthSummary["crons"] = [];
  for (const job of CRON_JOBS) {
    const last = runMap.get(job.name) ?? null;
    const { state, nextRunAt } = evaluateCron(job, last, now);
    const lastSummary =
      last?.summary && typeof last.summary === "object"
        ? (last.summary as Record<string, unknown>)
        : null;
    const failed = typeof lastSummary?.failed === "number" ? lastSummary.failed : 0;
    const durationMs = last?.durationMs ?? null;

    crons.push({
      name: job.name,
      state,
      lastStartedAt: last ? last.startedAt.toISOString() : null,
      nextRunAt: nextRunAt.toISOString(),
      durationMs,
      failed,
    });
  }

  // 4. Calculate open incidents
  const currentOpen: string[] = [];
  if (!db.ok) {
    currentOpen.push("db");
  }
  if (!logDir.ok) {
    currentOpen.push("logdir");
  }
  for (const c of crons) {
    if (c.name === "health-check") continue;
    if (c.state === "failed" || c.state === "overdue" || c.state === "hung") {
      currentOpen.push(`cron:${c.name}:${c.state}`);
    }
  }

  // 5. Diff incidents against previous run
  const prevSummary = await getLatestHealthSummary();
  const mem = lastOpenIncidentsInMemory;
  let prevOpen: string[];
  if (prevSummary && (!mem || Date.parse(prevSummary.checkedAt) >= mem.at)) {
    prevOpen = prevSummary.openIncidents;
  } else {
    prevOpen = mem ? mem.open : [];
  }
  lastOpenIncidentsInMemory = { at: now.getTime(), open: currentOpen };

  const { opened, closed } = diffIncidents(prevOpen, currentOpen);
  const recipients = getAlertRecipients();
  const alertEmailsConfigured = recipients.length > 0;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

  // 6. Send incident email if there are opened or closed incidents
  if ((opened.length > 0 || closed.length > 0) && alertEmailsConfigured) {
    for (const to of recipients) {
      try {
        await sendEmail(healthIncidentEmail(to, { opened, closed, appUrl }));
      } catch {
        // ignore email send errors
      }
    }
  }

  // 7. Scan error logs and build bulletin
  const dir = getLogDir();
  const { lines: errorLines, truncatedBefore } = readLogLinesWithMeta(dir, "error.log");
  const groups = groupErrors(errorLines, now, { truncatedBefore });

  const fps = groups.map((g) => g.fp);
  const issuesMap = new Map<
    string,
    {
      status: "OPEN" | "RESOLVED" | "IGNORED";
      resolvedAt: Date | null;
      resolvedVersion?: string | null;
      lastNotifiedAt: Date | null;
    }
  >();

  if (fps.length > 0) {
    try {
      const issues = await prisma.errorIssue.findMany({
        where: { fingerprint: { in: fps } },
      });
      for (const iss of issues) {
        issuesMap.set(iss.fingerprint, {
          status: iss.status,
          resolvedAt: iss.resolvedAt,
          resolvedVersion: iss.resolvedVersion,
          lastNotifiedAt: iss.lastNotifiedAt,
        });
      }
    } catch {
      // ignore DB read error
    }
  }

  let needsAttentionCount = 0;
  let regressedCount = 0;
  let occurrencesCount = 0;
  let warningsCount = 0;

  for (const group of groups) {
    const count24h = group.hourly.reduce((acc, c) => acc + c, 0);
    if (count24h === 0) continue;

    if (group.level === "warn") {
      warningsCount += count24h;
    } else {
      occurrencesCount += count24h;
    }

    const issue = issuesMap.get(group.fp) ?? null;
    const status = deriveStatus(issue, new Date(group.lastSeen));
    if (status === "regressed") {
      regressedCount += 1;
    }
    if (status === "new" || status === "regressed") {
      needsAttentionCount += 1;
    }
  }

  const errors24h = {
    needsAttention: needsAttentionCount,
    regressed: regressedCount,
    occurrences: occurrencesCount,
    warnings: warningsCount,
  };

  const bulletin = selectBulletin(groups, issuesMap);
  let bulletinSent = 0;

  if (bulletin.length > 0 && alertEmailsConfigured) {
    for (const to of recipients) {
      try {
        await sendEmail(errorBulletinEmail(to, { groups: bulletin, issues: issuesMap, appUrl }));
      } catch {
        // ignore email send error
      }
    }
    bulletinSent = bulletin.length;

    for (const group of bulletin) {
      try {
        await prisma.errorIssue.upsert({
          where: { fingerprint: group.fp },
          update: { lastNotifiedAt: now },
          create: {
            fingerprint: group.fp,
            status: "OPEN",
            lastNotifiedAt: now,
          },
        });
      } catch {
        // ignore DB write error
      }
    }
  }

  // 8. Purge old CronRun and LoginEvent (> 30 days)
  const threshold = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  let purgedCronRuns = 0;
  let purgedLoginEvents = 0;

  try {
    for (let batch = 0; batch < 10; batch++) {
      const rows = await prisma.cronRun.findMany({
        where: { startedAt: { lt: threshold } },
        select: { id: true },
        take: 1000,
      });
      if (rows.length === 0) break;
      const res = await prisma.cronRun.deleteMany({
        where: { id: { in: rows.map((r) => r.id) } },
      });
      purgedCronRuns += res.count;
      if (rows.length < 1000) break;
    }
  } catch {
    // ignore
  }

  try {
    for (let batch = 0; batch < 10; batch++) {
      const rows = await prisma.loginEvent.findMany({
        where: { createdAt: { lt: threshold } },
        select: { id: true },
        take: 1000,
      });
      if (rows.length === 0) break;
      const res = await prisma.loginEvent.deleteMany({
        where: { id: { in: rows.map((r) => r.id) } },
      });
      purgedLoginEvents += res.count;
      if (rows.length < 1000) break;
    }
  } catch {
    // ignore
  }

  return {
    checkedAt: now.toISOString(),
    version: process.env.NEXT_PUBLIC_APP_VERSION ?? "dev",
    db,
    logDir,
    crons,
    openIncidents: currentOpen,
    errors24h,
    alertEmailsConfigured,
    bulletinSent,
    purged: {
      cronRuns: purgedCronRuns,
      loginEvents: purgedLoginEvents,
    },
  };
}
