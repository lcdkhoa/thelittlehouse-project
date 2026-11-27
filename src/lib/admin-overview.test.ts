import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const { mockGetDeviceOverLimit, mockReadLogLinesWithMeta } = vi.hoisted(() => ({
  mockGetDeviceOverLimit: vi.fn(),
  mockReadLogLinesWithMeta: vi.fn(() => ({ lines: [], truncatedBefore: null })),
}));
vi.mock("@/lib/device-signal", () => ({
  getDeviceOverLimit: mockGetDeviceOverLimit,
}));
vi.mock("@/lib/observability/log-reader", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/observability/log-reader")>();
  return {
    ...actual,
    readLogLinesWithMeta: mockReadLogLinesWithMeta,
  };
});

import { SIGNAL_ORDER } from "@/lib/admin-overview-core";
import { getAdminBadges, getAdminOverview } from "@/lib/admin-overview";
import { addDays, graceCutoff } from "@/lib/subscription-core";

const H = 3_600_000;
const NOW = new Date("2025-01-10T12:00:00.000Z");

beforeEach(() => {
  resetPrismaMock();
  prismaMock.user.groupBy.mockResolvedValue([]);
  prismaMock.user.count.mockResolvedValue(0);
  prismaMock.user.findMany.mockResolvedValue([]);
  prismaMock.order.count.mockResolvedValue(0);
  prismaMock.order.groupBy.mockResolvedValue([]);
  prismaMock.course.count.mockResolvedValue(0);
  prismaMock.course.groupBy.mockResolvedValue([]);
  prismaMock.adminAuditLog.findMany.mockResolvedValue([]);
  prismaMock.adminAuditLog.count.mockResolvedValue(0);
  prismaMock.certRevocationRequest.count.mockResolvedValue(0);
  prismaMock.mediaAsset.count.mockResolvedValue(0);
  prismaMock.errorIssue.findMany.mockResolvedValue([]);
  prismaMock.cronRun.findMany.mockResolvedValue([]);
  prismaMock.cronRun.findFirst.mockResolvedValue(null);
  mockGetDeviceOverLimit.mockResolvedValue({ count: 0, top: [] });
  mockReadLogLinesWithMeta.mockReturnValue({ lines: [], truncatedBefore: null });
});

describe("getAdminOverview", () => {
  it("populates system from getLatestHealthSummary, or null on error", async () => {
    const res = await getAdminOverview(NOW);
    expect(res).toHaveProperty("system");
  });

  it("marks health-check overdue and adds incident when snapshot is 3 days old", async () => {
    const threeDaysBefore = new Date(NOW.getTime() - 3 * 24 * 60 * 60 * 1000).toISOString();
    prismaMock.cronRun.findFirst.mockResolvedValueOnce({
      id: "run-1",
      name: "health-check",
      ok: true,
      startedAt: new Date(threeDaysBefore),
      finishedAt: new Date(threeDaysBefore),
      summary: {
        checkedAt: threeDaysBefore,
        version: "prod-v1.11.0",
        db: { ok: true, ms: 10 },
        logDir: { ok: true, usedBytes: 10, freeBytes: 100 },
        crons: [
          {
            name: "health-check",
            state: "ok",
            lastStartedAt: threeDaysBefore,
            nextRunAt: threeDaysBefore,
          },
        ],
        openIncidents: [],
        errors24h: { needsAttention: 0, regressed: 0, occurrences: 0, warnings: 0 },
        alertEmailsConfigured: true,
        bulletinSent: 0,
        purged: { cronRuns: 0, loginEvents: 0 },
      },
    } as never);

    const res = await getAdminOverview(NOW);
    expect(res.system?.openIncidents).toContain("cron:health-check:overdue");
    const hc = res.system?.crons.find((c) => c.name === "health-check");
    expect(hc?.state).toBe("overdue");
  });

  it("signups exclude demo accounts", async () => {
    await getAdminOverview(NOW);

    expect(prismaMock.user.groupBy).toHaveBeenCalledTimes(2);
    for (const call of prismaMock.user.groupBy.mock.calls) {
      expect(call[0]).toEqual(
        expect.objectContaining({
          by: ["role"],
          where: expect.objectContaining({ isDemo: false }),
          _count: true,
        }),
      );
    }
  });

  it("stale pending orders use a 24h cutoff", async () => {
    await getAdminOverview(NOW);

    const staleCalls = prismaMock.order.count.mock.calls as [
      { where?: { status?: string; createdAt?: { lt?: Date } } },
    ][];
    const staleCall = staleCalls.find(
      ([args]) => args.where?.status === "PENDING" && args.where?.createdAt?.lt instanceof Date,
    );

    expect(staleCall).toBeDefined();
    expect(staleCall?.[0]?.where).toEqual({
      status: "PENDING",
      createdAt: { lt: new Date(NOW.getTime() - 24 * H) },
    });
  });

  it("impersonation counts audit log entries in the last 24h", async () => {
    await getAdminOverview(NOW);

    const auditCalls = prismaMock.adminAuditLog.count.mock.calls as [
      { where?: { action?: string } },
    ][];
    const call = auditCalls.find(([args]) => args.where?.action === "impersonate.start");

    expect(call).toBeDefined();
    expect(call?.[0]?.where).toEqual({
      action: "impersonate.start",
      createdAt: { gte: new Date(NOW.getTime() - 24 * H) },
    });
  });

  it("roleNotChosen signal excludes demo users", async () => {
    prismaMock.user.count.mockImplementation(async (args?: { where?: Record<string, unknown> }) => {
      if (args?.where && "roleChosenAt" in args.where) {
        return args.where.isDemo === false ? 1 : 54;
      }
      return 0;
    });

    const overview = await getAdminOverview(NOW);
    const signal = overview.signals.find((s) => s.key === "roleNotChosen");
    expect(signal?.count).toBe(1);
  });

  it("paid in 30 days KPI counts by paidAt rather than createdAt", async () => {
    prismaMock.order.count.mockImplementation(
      async (args?: { where?: Record<string, unknown> }) => {
        if (args?.where?.status === "PAID") {
          if ("paidAt" in args.where) return 1;
          if ("createdAt" in args.where) return 0;
        }
        return 0;
      },
    );

    const overview = await getAdminOverview(NOW);
    expect(overview.kpis.paid30d).toBe(1);
  });

  it("teacher rows carry courseCount and hasPaid, student rows null", async () => {
    prismaMock.user.findMany.mockImplementation(
      async (args: { select?: { roleChosenAt?: boolean }; where?: { role?: string } }) => {
        if (args?.select?.roleChosenAt) {
          return [
            {
              id: "t1",
              name: "Teacher",
              email: "teacher@example.com",
              role: "teacher",
              createdAt: new Date("2025-01-09T00:00:00.000Z"),
              emailVerified: true,
              roleChosenAt: new Date("2025-01-09T00:00:00.000Z"),
            },
            {
              id: "s1",
              name: "Student",
              email: "student@example.com",
              role: "student",
              createdAt: new Date("2025-01-08T00:00:00.000Z"),
              emailVerified: false,
              roleChosenAt: null,
            },
          ];
        }
        if (args?.where?.role === "teacher") return [];
        return [];
      },
    );
    prismaMock.course.groupBy.mockResolvedValue([{ ownerId: "t1", _count: 3 }]);
    prismaMock.order.groupBy.mockResolvedValue([{ userId: "t1", _count: 1 }]);

    const overview = await getAdminOverview(NOW);

    expect(overview.recentSignups).toHaveLength(2);
    expect(overview.recentSignups[0]).toMatchObject({
      id: "t1",
      role: "teacher",
      courseCount: 3,
      hasPaid: true,
    });
    expect(overview.recentSignups[1]).toMatchObject({
      id: "s1",
      role: "student",
      courseCount: null,
      hasPaid: null,
    });
  });

  it("empty database yields zeros and empty lists", async () => {
    const overview = await getAdminOverview(NOW);

    expect(overview.generatedAt).toBe(NOW.toISOString());
    expect(overview.kpis).toEqual({
      signups7d: { total: 0, student: 0, teacher: 0 },
      signups30d: { total: 0, student: 0, teacher: 0 },
      demo30d: 0,
      paid30d: 0,
      canceled30d: 0,
      pendingOrders: 0,
      users: 0,
      courses: 0,
    });
    expect(overview.recentSignups).toEqual([]);
    expect(overview.teacherFunnel30d).toEqual({
      signedUp: 0,
      withCourse: 0,
      paid: 0,
    });
    expect(overview.recentAdminActions).toEqual([]);
    expect(overview.todo).toEqual({
      stalePendingOrders: 0,
      certRevocationsPending: 0,
    });
    expect(overview.signals).toEqual(
      SIGNAL_ORDER.map((key) => ({
        key,
        count: 0,
        tone: key === "banned" ? "info" : "ok",
      })),
    );
    expect(overview.deviceOverLimitTop).toEqual([]);
  });

  it("deviceOverLimit signal counts users from getDeviceOverLimit and populates deviceOverLimitTop", async () => {
    const topUsers = [
      {
        userId: "u-1",
        name: "User 1",
        email: "u1@test.com",
        deviceCount: 6,
        ipCount: 6,
        limit: 5,
        tier: "premium",
        paid: true,
      },
    ];
    mockGetDeviceOverLimit.mockResolvedValue({ count: 1, top: topUsers });

    const overview = await getAdminOverview(NOW);

    const signal = overview.signals.find((s) => s.key === "deviceOverLimit");
    expect(signal).toEqual({
      key: "deviceOverLimit",
      count: 1,
      tone: "warn",
    });
    expect(overview.deviceOverLimitTop).toEqual([
      {
        id: "u-1",
        name: "User 1",
        email: "u1@test.com",
        deviceCount: 6,
        ipCount: 6,
        limit: 5,
        tier: "premium",
      },
    ]);
  });

  it("falls back to count 0 and empty top when getDeviceOverLimit throws", async () => {
    mockGetDeviceOverLimit.mockRejectedValue(new Error("query failed"));

    const overview = await getAdminOverview(NOW);

    const signal = overview.signals.find((s) => s.key === "deviceOverLimit");
    expect(signal).toEqual({
      key: "deviceOverLimit",
      count: 0,
      tone: "ok",
    });
    expect(overview.deviceOverLimitTop).toEqual([]);
  });

  it("paidPastExpiry signal uses graceCutoff(NOW) minus paidPastExpiryDays (00:00 VN -8d)", async () => {
    await getAdminOverview(NOW);

    const calls = prismaMock.user.count.mock.calls as [
      { where?: { tier?: unknown; tierExpiresAt?: { lt?: Date } } },
    ][];
    const paidPastCall = calls.find(
      ([args]) =>
        typeof args?.where?.tier === "object" &&
        args.where.tier !== null &&
        "not" in args.where.tier,
    );
    expect(paidPastCall?.[0]?.where).toEqual({
      tier: { not: "free" },
      tierExpiresAt: { lt: addDays(graceCutoff(NOW), -1) },
    });
  });
});

describe("getAdminBadges", () => {
  it("returns the three badge counts", async () => {
    prismaMock.order.count.mockResolvedValue(4);
    prismaMock.certRevocationRequest.count.mockResolvedValue(2);

    await expect(getAdminBadges(NOW)).resolves.toEqual({
      certificates: 2,
      orders: 4,
      health: 0,
    });

    expect(prismaMock.order.count).toHaveBeenCalledWith({
      where: {
        status: "PENDING",
        createdAt: { lt: new Date(NOW.getTime() - 24 * H) },
      },
    });
    expect(prismaMock.user.count).not.toHaveBeenCalled();
  });

  it("counts errors needing attention in last 24 hours", async () => {
    prismaMock.order.count.mockResolvedValue(0);
    prismaMock.certRevocationRequest.count.mockResolvedValue(0);
    mockReadLogLinesWithMeta.mockReturnValue({
      lines: [
        {
          ts: NOW.toISOString(),
          level: "error",
          source: "api",
          msg: "Crash",
          version: "v1",
          fp: "abcd1234abcd1234",
        },
      ],
      truncatedBefore: null,
    });
    prismaMock.errorIssue.findMany.mockResolvedValue([]);

    await expect(getAdminBadges(NOW)).resolves.toEqual({
      certificates: 0,
      orders: 0,
      health: 1,
    });
  });

  it("falls back to health 0 when reading logs or querying errorIssue fails", async () => {
    prismaMock.order.count.mockResolvedValue(1);
    prismaMock.certRevocationRequest.count.mockResolvedValue(1);
    mockReadLogLinesWithMeta.mockImplementation(() => {
      throw new Error("log read failure");
    });

    await expect(getAdminBadges(NOW)).resolves.toEqual({
      certificates: 1,
      orders: 1,
      health: 0,
    });
  });
});
