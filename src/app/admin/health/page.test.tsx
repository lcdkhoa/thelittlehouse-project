import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/health", () => ({
  getLatestHealthSummary: vi.fn(),
}));

import AdminHealthPage, { generateMetadata } from "./page";
import { getLatestHealthSummary } from "@/lib/health";

const mockedGetSummary = vi.mocked(getLatestHealthSummary);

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
});
