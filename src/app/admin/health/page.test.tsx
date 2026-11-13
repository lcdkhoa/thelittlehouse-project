import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/admin-overview", () => ({
  getAdminBadges: vi.fn().mockResolvedValue({ certificates: 0, orders: 0, health: 3 }),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    cronRun: {
      findMany: vi.fn().mockResolvedValue([]),
    },
  },
}));

vi.mock("@/lib/health", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/health")>();
  return {
    ...actual,
    getLatestHealthSummary: vi.fn(),
  };
});

import AdminHealthPage, { generateMetadata } from "./page";
import { getAdminBadges } from "@/lib/admin-overview";
import { getLatestHealthSummary, type HealthSummary } from "@/lib/health";

const mockedGetSummary = vi.mocked(getLatestHealthSummary);
const mockedGetAdminBadges = vi.mocked(getAdminBadges);

describe("AdminHealthPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("generates page metadata with title", async () => {
    const meta = await generateMetadata();
    expect(meta.title).toBeDefined();
  });

  it("renders HealthView wrapped in Suspense with data", async () => {
    mockedGetSummary.mockResolvedValueOnce({
      checkedAt: "2026-11-13T09:42:00.000Z",
      version: "prod-v1.11.0-2026",
      db: { ok: true, ms: 42 },
      logDir: { ok: true, usedBytes: 100, freeBytes: 1000 },
      crons: [],
      openIncidents: [],
      errors24h: { needsAttention: 0, regressed: 0, occurrences: 0, warnings: 0 },
      alertEmailsConfigured: true,
      bulletinSent: 0,
      purged: { cronRuns: 0, loginEvents: 0 },
    });

    const jsx = await AdminHealthPage();
    expect(jsx).toBeDefined();
    expect(mockedGetSummary).toHaveBeenCalledTimes(1);
  });

  it("re-evaluates snapshot from 3 days ago as health-check overdue with incident", async () => {
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    mockedGetSummary.mockResolvedValueOnce({
      checkedAt: threeDaysAgo,
      version: "prod-v1.11.0-2026",
      db: { ok: true, ms: 42 },
      logDir: { ok: true, usedBytes: 100, freeBytes: 1000 },
      crons: [
        {
          name: "health-check",
          state: "ok",
          lastStartedAt: threeDaysAgo,
          nextRunAt: threeDaysAgo,
        },
      ],
      openIncidents: [],
      errors24h: { needsAttention: 0, regressed: 0, occurrences: 0, warnings: 0 },
      alertEmailsConfigured: true,
      bulletinSent: 0,
      purged: { cronRuns: 0, loginEvents: 0 },
    });

    const jsx = await AdminHealthPage();
    expect(jsx).toBeDefined();
    const suspenseChildren = (jsx.props as { children: React.ReactElement }).children;
    const healthViewProps = suspenseChildren.props as {
      initialSummary: HealthSummary;
      errorBadgeCount: number;
    };
    expect(healthViewProps.initialSummary.openIncidents).toContain("cron:health-check:overdue");
    const hc = healthViewProps.initialSummary.crons.find((c) => c.name === "health-check");
    expect(hc?.state).toBe("overdue");
    expect(healthViewProps.errorBadgeCount).toBe(3);
  });

  it("falls back to summary.errors24h.needsAttention when getAdminBadges rejects", async () => {
    mockedGetAdminBadges.mockRejectedValueOnce(new Error("DB query failed"));
    mockedGetSummary.mockResolvedValueOnce({
      checkedAt: new Date().toISOString(),
      version: "prod-v1.11.0-2026",
      db: { ok: true, ms: 10 },
      logDir: { ok: true, usedBytes: 10, freeBytes: 100 },
      crons: [],
      openIncidents: [],
      errors24h: { needsAttention: 5, regressed: 1, occurrences: 10, warnings: 2 },
      alertEmailsConfigured: true,
      bulletinSent: 0,
      purged: { cronRuns: 0, loginEvents: 0 },
    });

    const jsx = await AdminHealthPage();
    expect(jsx).toBeDefined();
    const suspenseChildren = (jsx.props as { children: React.ReactElement }).children;
    const healthViewProps = suspenseChildren.props as {
      initialSummary: HealthSummary;
      errorBadgeCount: number;
    };
    expect(healthViewProps.errorBadgeCount).toBe(5);
  });
});
