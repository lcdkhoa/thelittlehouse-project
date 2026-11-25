import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/observability", () => ({
  getLogDir: vi.fn(),
  reportError: vi.fn(),
  logEvent: vi.fn(),
}));
vi.mock("@/lib/observability/log-reader", () => ({
  readLogLinesWithMeta: vi.fn(),
  groupErrors: vi.fn(),
}));

import { sendEmail } from "@/lib/email";
import { getLogDir } from "@/lib/observability";
import { groupErrors, readLogLinesWithMeta } from "@/lib/observability/log-reader";
import {
  getLatestHealthSummary,
  resetLastOpenIncidentsInMemoryForTest,
  resolveLiveHealthSummary,
  runHealthCheck,
} from "./run-health-check";

const mockedSendEmail = vi.mocked(sendEmail);
const mockedGetLogDir = vi.mocked(getLogDir);
const mockedReadLogLines = vi.mocked(readLogLinesWithMeta);
const mockedGroupErrors = vi.mocked(groupErrors);

describe("getLatestHealthSummary", () => {
  beforeEach(() => {
    resetPrismaMock();
    vi.clearAllMocks();
  });

  it("returns parsed summary when health-check ok run is found", async () => {
    const fakeSummary = { checkedAt: "2026-11-13T09:00:00.000Z", version: "v1.0" };
    prismaMock.cronRun.findFirst.mockResolvedValue({
      id: "run_1",
      name: "health-check",
      ok: true,
      summary: fakeSummary,
    });

    const res = await getLatestHealthSummary();
    expect(res).toEqual(fakeSummary);
    expect(prismaMock.cronRun.findFirst).toHaveBeenCalledWith({
      where: { name: "health-check", ok: true },
      orderBy: { startedAt: "desc" },
    });
  });

  it("returns null when no run found or error thrown", async () => {
    prismaMock.cronRun.findFirst.mockResolvedValue(null);
    expect(await getLatestHealthSummary()).toBeNull();

    prismaMock.cronRun.findFirst.mockRejectedValue(new Error("DB error"));
    expect(await getLatestHealthSummary()).toBeNull();
  });
});

describe("runHealthCheck", () => {
  const now = new Date("2026-11-13T09:15:00.000Z");

  beforeEach(() => {
    resetPrismaMock();
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    resetLastOpenIncidentsInMemoryForTest();

    vi.stubEnv("ALERT_EMAILS", "admin@site.com");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.site.com");
    mockedGetLogDir.mockReturnValue(undefined); // logDir not configured
    mockedReadLogLines.mockReturnValue({ lines: [], truncatedBefore: null });
    mockedGroupErrors.mockReturnValue([]);
    mockedSendEmail.mockResolvedValue(undefined);

    // Default: DB ok
    prismaMock.$queryRaw.mockResolvedValue([{ 1: 1 }]);
    // Default cronRun findMany for latest crons
    prismaMock.cronRun.findMany.mockResolvedValue([]);
    // Default cronRun findFirst for latest health summary
    prismaMock.cronRun.findFirst.mockResolvedValue(null);
    // Default errorIssue findMany
    prismaMock.errorIssue.findMany.mockResolvedValue([]);
    // Default purge queries
    prismaMock.cronRun.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.loginEvent.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.loginEvent.findMany.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("tracks incident opening and closing across consecutive runs", async () => {
    // Run 1: DB fails, logDir fails -> opened incidents ["db", "logdir"]
    prismaMock.$queryRaw.mockRejectedValue(new Error("Connection refused"));

    const summary1 = await runHealthCheck(now);
    expect(summary1.db.ok).toBe(false);
    expect(summary1.logDir.ok).toBe(false);
    expect(summary1.openIncidents).toEqual(["db", "logdir"]);
    // Should have sent 1 incident email
    expect(mockedSendEmail).toHaveBeenCalledTimes(1);
    const incidentMsg1 = mockedSendEmail.mock.calls[0]?.[0];
    expect(incidentMsg1?.to).toBe("admin@site.com");
    expect(incidentMsg1?.subject.toLowerCase()).toContain("sự cố");
    expect(incidentMsg1?.html).toContain("Cơ sở dữ liệu không trả lời");

    // Run 2: DB still fails, logDir still fails
    mockedSendEmail.mockClear();
    // Simulate getLatestHealthSummary returning summary1
    prismaMock.cronRun.findFirst.mockResolvedValue({
      id: "run_hc_1",
      name: "health-check",
      ok: true,
      startedAt: now,
      finishedAt: now,
      summary: summary1,
    });

    const summary2 = await runHealthCheck(now);
    expect(summary2.openIncidents).toEqual(["db", "logdir"]);
    // No new opened, no closed -> 0 emails sent!
    expect(mockedSendEmail).not.toHaveBeenCalled();

    // Run 3: DB recovers!
    mockedSendEmail.mockClear();
    prismaMock.$queryRaw.mockResolvedValue([{ 1: 1 }]);
    prismaMock.cronRun.findFirst.mockResolvedValue({
      id: "run_hc_2",
      name: "health-check",
      ok: true,
      startedAt: now,
      finishedAt: now,
      summary: summary2,
    });

    const summary3 = await runHealthCheck(now);
    expect(summary3.db.ok).toBe(true);
    expect(summary3.openIncidents).toEqual(["logdir"]);
    // Closed ["db"] -> exactly 1 email sent ("đã ổn lại")
    expect(mockedSendEmail).toHaveBeenCalledTimes(1);
    const incidentMsg3 = mockedSendEmail.mock.calls[0]?.[0];
    expect(incidentMsg3?.subject).toContain("đã ổn lại");
    expect(incidentMsg3?.html).toContain("Cơ sở dữ liệu không trả lời");
  });

  it("sends no emails when ALERT_EMAILS is not configured", async () => {
    delete process.env.ALERT_EMAILS;
    prismaMock.$queryRaw.mockRejectedValue(new Error("Connection refused"));

    const summary = await runHealthCheck(now);
    expect(summary.alertEmailsConfigured).toBe(false);
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });

  it("gathers multiple new 500 errors into exactly ONE bulletin email and updates ErrorIssue", async () => {
    const error1 = {
      fp: "fp_err_1",
      source: "api" as const,
      level: "error" as const,
      msg: "Cannot read property of undefined",
      route: "/api/courses",
      status: 500,
      count: 5,
      firstSeen: "2026-11-13T08:00:00.000Z",
      lastSeen: "2026-11-13T09:00:00.000Z",
      firstSeenTruncated: false,
      latest: {
        ts: "2026-11-13T09:00:00.000Z",
        level: "error" as const,
        source: "api" as const,
        msg: "Cannot read property of undefined",
        version: "dev",
        status: 500,
      },
      hourly: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 3],
    };

    const error2 = {
      fp: "fp_err_2",
      source: "render" as const,
      level: "error" as const,
      msg: "RSC rendering exploded",
      route: "/courses/[slug]",
      status: 500,
      count: 2,
      firstSeen: "2026-11-13T08:50:00.000Z",
      lastSeen: "2026-11-13T09:10:00.000Z",
      firstSeenTruncated: false,
      latest: {
        ts: "2026-11-13T09:10:00.000Z",
        level: "error" as const,
        source: "render" as const,
        msg: "RSC rendering exploded",
        version: "dev",
        status: 500,
      },
      hourly: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2],
    };

    mockedGroupErrors.mockReturnValue([error1, error2]);
    prismaMock.errorIssue.findMany.mockResolvedValue([]);
    prismaMock.errorIssue.upsert.mockResolvedValue({});
    // Ensure no new incident email by aligning prevOpen with currentOpen ["logdir"]
    prismaMock.cronRun.findFirst.mockResolvedValue({
      id: "run_hc_prev",
      name: "health-check",
      ok: true,
      startedAt: now,
      finishedAt: now,
      summary: { openIncidents: ["logdir"] },
    });

    const summary = await runHealthCheck(now);

    expect(summary.bulletinSent).toBe(2);
    expect(summary.errors24h.occurrences).toBe(7); // 5 + 2
    expect(summary.errors24h.needsAttention).toBe(2);

    // Exactly 1 email sent for bulletin
    expect(mockedSendEmail).toHaveBeenCalledTimes(1);
    const msg = mockedSendEmail.mock.calls[0]?.[0];
    expect(msg?.subject).toContain("Bản tin lỗi");
    expect(msg?.html).toContain("Cannot read property of undefined");
    expect(msg?.html).toContain("RSC rendering exploded");

    // Upsert called for each fp in bulletin
    expect(prismaMock.errorIssue.upsert).toHaveBeenCalledWith({
      where: { fingerprint: "fp_err_1" },
      update: { lastNotifiedAt: now },
      create: { fingerprint: "fp_err_1", status: "OPEN", lastNotifiedAt: now },
    });
    expect(prismaMock.errorIssue.upsert).toHaveBeenCalledWith({
      where: { fingerprint: "fp_err_2" },
      update: { lastNotifiedAt: now },
      create: { fingerprint: "fp_err_2", status: "OPEN", lastNotifiedAt: now },
    });
  });

  it("purges CronRun and LoginEvent older than 30 days in batches", async () => {
    let cronPurgeCall = 0;
    prismaMock.cronRun.findMany.mockImplementation(
      (args?: { where?: { startedAt?: { lt?: Date } } }) => {
        if (args?.where?.startedAt?.lt) {
          cronPurgeCall++;
          if (cronPurgeCall === 1) {
            return Promise.resolve(
              Array.from({ length: 1000 }, (_, i) => ({ id: `old_cron_${i}` })),
            );
          }
          if (cronPurgeCall === 2) {
            return Promise.resolve([{ id: "old_cron_1001" }]);
          }
        }
        return Promise.resolve([]);
      },
    );

    let cronDeleteCall = 0;
    prismaMock.cronRun.deleteMany.mockImplementation(() => {
      cronDeleteCall++;
      if (cronDeleteCall === 1) return Promise.resolve({ count: 1000 });
      if (cronDeleteCall === 2) return Promise.resolve({ count: 1 });
      return Promise.resolve({ count: 0 });
    });

    prismaMock.loginEvent.findMany.mockResolvedValueOnce([{ id: "old_login_1" }]);
    prismaMock.loginEvent.deleteMany.mockResolvedValueOnce({ count: 1 });

    const summary = await runHealthCheck(now);

    expect(summary.purged.cronRuns).toBe(1001);
    expect(summary.purged.loginEvents).toBe(1);
  });

  it("sends recovery incident email when DB recovers even if DB summary is stale from before crash", async () => {
    const t0 = new Date("2026-11-13T09:00:00.000Z");
    const t1 = new Date("2026-11-13T09:15:00.000Z");
    const t2 = new Date("2026-11-13T09:30:00.000Z");

    const summaryT0 = {
      checkedAt: t0.toISOString(),
      version: "v1.0",
      openIncidents: [],
    };

    // Lượt A: DB ok, summary DB trả T0
    prismaMock.$queryRaw.mockResolvedValue([{ 1: 1 }]);
    prismaMock.cronRun.findFirst.mockResolvedValue({
      id: "run_t0",
      name: "health-check",
      ok: true,
      startedAt: t0,
      finishedAt: t0,
      summary: summaryT0,
    });

    await runHealthCheck(t0);
    mockedSendEmail.mockClear();

    // Lượt B ở T1: pingDb lỗi + getLatestHealthSummary null => 1 email sự cố có "db"
    prismaMock.$queryRaw.mockRejectedValue(new Error("DB crashed"));
    prismaMock.cronRun.findFirst.mockResolvedValue(null);

    await runHealthCheck(t1);
    expect(mockedSendEmail).toHaveBeenCalledTimes(1);
    const emailB = mockedSendEmail.mock.calls[0]?.[0];
    expect(emailB?.html).toContain("Cơ sở dữ liệu không trả lời");
    mockedSendEmail.mockClear();

    // Lượt C ở T2: DB ok, findFirst vẫn trả summary T0 => phải có 1 email với closed chứa "db"
    prismaMock.$queryRaw.mockResolvedValue([{ 1: 1 }]);
    prismaMock.cronRun.findFirst.mockResolvedValue({
      id: "run_t0",
      name: "health-check",
      ok: true,
      startedAt: t0,
      finishedAt: t0,
      summary: summaryT0, // stale summary from before crash!
    });

    const summaryC = await runHealthCheck(t2);
    expect(summaryC.db.ok).toBe(true);
    expect(mockedSendEmail).toHaveBeenCalledTimes(1);
    const emailC = mockedSendEmail.mock.calls[0]?.[0];
    expect(emailC?.subject).toContain("đã ổn lại");
    expect(emailC?.html).toContain("Cơ sở dữ liệu không trả lời");
  });

  it("does not report an incident if health-check cron itself is overdue or failed", async () => {
    const twoHoursAgo = new Date(now.getTime() - 2 * 60 * 60 * 1000);
    const freshStartedAt = new Date(now.getTime() - 5 * 60 * 1000);

    prismaMock.cronRun.findMany.mockImplementation(
      (args?: { where?: { name?: { in?: string[] } } }) => {
        if (args?.where?.name?.in) {
          return Promise.resolve([
            {
              name: "subscriptions",
              startedAt: freshStartedAt,
              finishedAt: freshStartedAt,
              ok: true,
            },
            {
              name: "notifications-cleanup",
              startedAt: freshStartedAt,
              finishedAt: freshStartedAt,
              ok: true,
            },
            {
              name: "unverified-accounts",
              startedAt: freshStartedAt,
              finishedAt: freshStartedAt,
              ok: true,
            },
            {
              name: "media-purge",
              startedAt: freshStartedAt,
              finishedAt: freshStartedAt,
              ok: true,
            },
            { name: "asr-sweep", startedAt: freshStartedAt, finishedAt: freshStartedAt, ok: true },
            { name: "health-check", startedAt: twoHoursAgo, finishedAt: twoHoursAgo, ok: true },
          ]);
        }
        return Promise.resolve([]);
      },
    );

    const summary = await runHealthCheck(now);
    const hcIncident = summary.openIncidents.find((k) => k.startsWith("cron:health-check"));
    expect(hcIncident).toBeUndefined();
  });

  it("uses exact now - 30 days timestamp for purging old records", async () => {
    const fixedNow = new Date("2026-11-13T10:00:00.123Z");
    const expectedThreshold = new Date(fixedNow.getTime() - 30 * 24 * 60 * 60 * 1000);

    let cronWhereCapture: { startedAt?: { lt?: Date } } | null = null;
    let loginWhereCapture: { createdAt?: { lt?: Date } } | null = null;

    prismaMock.cronRun.findMany.mockImplementation(
      (args?: { where?: { startedAt?: { lt?: Date } } }) => {
        if (args?.where?.startedAt?.lt) {
          cronWhereCapture = args.where;
        }
        return Promise.resolve([]);
      },
    );

    prismaMock.loginEvent.findMany.mockImplementation(
      (args?: { where?: { createdAt?: { lt?: Date } } }) => {
        if (args?.where?.createdAt?.lt) {
          loginWhereCapture = args.where;
        }
        return Promise.resolve([]);
      },
    );

    await runHealthCheck(fixedNow);

    expect(cronWhereCapture?.startedAt?.lt?.getTime()).toBe(expectedThreshold.getTime());
    expect(loginWhereCapture?.createdAt?.lt?.getTime()).toBe(expectedThreshold.getTime());
  });

  it("excludes only its own in-progress run when querying latest cron runs", async () => {
    await runHealthCheck(now);

    expect(prismaMock.cronRun.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { name: "health-check", finishedAt: { not: null } },
      }),
    );
    expect(prismaMock.cronRun.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { name: "asr-sweep" },
      }),
    );
  });
});

describe("resolveLiveHealthSummary", () => {
  const now = new Date("2026-11-13T09:15:00.000Z");

  const snapshot = {
    checkedAt: now.toISOString(),
    version: "dev",
    db: { ok: true, ms: 1 },
    logDir: { ok: true, usedBytes: 0, freeBytes: 0 },
    crons: [],
    openIncidents: [],
    errors24h: { needsAttention: 0, regressed: 0, occurrences: 0, warnings: 0 },
    alertEmailsConfigured: true,
    bulletinSent: 0,
    purged: { cronRuns: 0, loginEvents: 0 },
  };

  beforeEach(() => {
    resetPrismaMock();
    vi.clearAllMocks();
    prismaMock.cronRun.findFirst.mockResolvedValue(null);
  });

  it("resolves to null immediately without querying cron runs when snapshot is null", async () => {
    const res = await resolveLiveHealthSummary(null, now);
    expect(res).toBeNull();
    expect(prismaMock.cronRun.findFirst).not.toHaveBeenCalled();
  });

  it("excludes only its own in-progress run when querying latest cron runs", async () => {
    await resolveLiveHealthSummary(snapshot, now);

    expect(prismaMock.cronRun.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { name: "health-check", finishedAt: { not: null } },
      }),
    );
    expect(prismaMock.cronRun.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { name: "asr-sweep" },
      }),
    );
  });

  it("reports a hung job", async () => {
    prismaMock.cronRun.findFirst.mockImplementation(
      async ({ where }: { where?: { name?: string } }) => {
        if (where?.name === "asr-sweep") {
          return {
            name: "asr-sweep",
            startedAt: new Date(now.getTime() - 40 * 60 * 1000),
            finishedAt: null,
            ok: null,
            durationMs: null,
            summary: null,
          } as unknown as Awaited<ReturnType<typeof prismaMock.cronRun.findFirst>>;
        }
        return null;
      },
    );

    const summary = await resolveLiveHealthSummary(snapshot, now);
    const asr = summary?.crons.find((c) => c.name === "asr-sweep");

    expect(asr?.state).toBe("hung");
    expect(summary?.openIncidents).toContain("cron:asr-sweep:hung");
  });

  it("treats health-check as overdue only when the snapshot is older than 30 minutes", async () => {
    const recentSnapshot = {
      ...snapshot,
      checkedAt: new Date(now.getTime() - 29 * 60 * 1000).toISOString(),
    };
    const recent = await resolveLiveHealthSummary(recentSnapshot, now);
    const recentHealthCheck = recent?.crons.find((c) => c.name === "health-check");

    expect(recentHealthCheck?.state).not.toBe("overdue");
    expect(recent?.openIncidents).not.toContain("cron:health-check:overdue");

    const staleSnapshot = {
      ...snapshot,
      checkedAt: new Date(now.getTime() - 31 * 60 * 1000).toISOString(),
    };
    const stale = await resolveLiveHealthSummary(staleSnapshot, now);
    const staleHealthCheck = stale?.crons.find((c) => c.name === "health-check");

    expect(staleHealthCheck?.state).toBe("overdue");
    expect(stale?.openIncidents).toContain("cron:health-check:overdue");
  });

  it("keeps state as failed when health-check latest run failed even if snapshot is stale", async () => {
    prismaMock.cronRun.findFirst.mockImplementation(
      async ({ where }: { where?: { name?: string } }) => {
        if (where?.name === "health-check") {
          return {
            name: "health-check",
            startedAt: new Date(now.getTime() - 10 * 60 * 1000),
            finishedAt: new Date(now.getTime() - 9 * 60 * 1000),
            ok: false,
            durationMs: 100,
            summary: null,
          } as unknown as Awaited<ReturnType<typeof prismaMock.cronRun.findFirst>>;
        }
        return null;
      },
    );

    const staleSnapshot = {
      ...snapshot,
      checkedAt: new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString(),
    };
    const summary = await resolveLiveHealthSummary(staleSnapshot, now);
    const hc = summary?.crons.find((c) => c.name === "health-check");

    expect(hc?.state).toBe("failed");
    expect(summary?.openIncidents).toContain("cron:health-check:failed");
    expect(summary?.openIncidents).not.toContain("cron:health-check:overdue");
  });
});
