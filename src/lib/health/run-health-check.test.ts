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
});
