import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/health/run-health-check", () => ({
  runHealthCheck: vi.fn(),
}));

import { runHealthCheck } from "@/lib/health/run-health-check";
import { GET } from "./route";

const mockedRunHealthCheck = vi.mocked(runHealthCheck);
const ORIGINAL_SECRET = process.env.CRON_SECRET;

function makeReq(auth?: string): NextRequest {
  const headers = new Headers();
  if (auth) headers.set("authorization", auth);
  return { headers } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  process.env.CRON_SECRET = "test_cron_secret";
  prismaMock.cronRun.create.mockResolvedValue({ id: "run_hc" });
  prismaMock.cronRun.update.mockResolvedValue({ id: "run_hc" });
  mockedRunHealthCheck.mockResolvedValue({
    checkedAt: "2026-11-13T09:00:00.000Z",
    version: "test",
    db: { ok: true, ms: 5 },
    logDir: { ok: true, usedBytes: 100, freeBytes: 1000 },
    crons: [],
    openIncidents: [],
    errors24h: { needsAttention: 0, regressed: 0, occurrences: 0, warnings: 0 },
    alertEmailsConfigured: false,
    bulletinSent: 0,
    purged: { cronRuns: 0, loginEvents: 0 },
  });
});

afterEach(() => {
  if (ORIGINAL_SECRET === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = ORIGINAL_SECRET;
});

describe("GET /api/cron/health-check", () => {
  it("returns 401 when authorization header is missing", async () => {
    const res = await GET(makeReq());
    expect(res.status).toBe(401);
    expect(mockedRunHealthCheck).not.toHaveBeenCalled();
    expect(prismaMock.cronRun.create).not.toHaveBeenCalled();
  });

  it("returns 401 when authorization token is wrong", async () => {
    const res = await GET(makeReq("Bearer wrong_secret"));
    expect(res.status).toBe(401);
    expect(mockedRunHealthCheck).not.toHaveBeenCalled();
    expect(prismaMock.cronRun.create).not.toHaveBeenCalled();
  });

  it("returns 401 when CRON_SECRET is not set", async () => {
    delete process.env.CRON_SECRET;
    const res = await GET(makeReq("Bearer test_cron_secret"));
    expect(res.status).toBe(401);
    expect(mockedRunHealthCheck).not.toHaveBeenCalled();
    expect(prismaMock.cronRun.create).not.toHaveBeenCalled();
  });

  it("executes withCronRun and returns 200 with summary when secret matches", async () => {
    const res = await GET(makeReq("Bearer test_cron_secret"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.checkedAt).toBe("2026-11-13T09:00:00.000Z");
    expect(mockedRunHealthCheck).toHaveBeenCalled();
    expect(prismaMock.cronRun.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ name: "health-check" }),
      }),
    );
  });

  it("handles error during runHealthCheck via handleApiError", async () => {
    mockedRunHealthCheck.mockRejectedValueOnce(new Error("Unexpected crash"));
    const res = await GET(makeReq("Bearer test_cron_secret"));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.success).toBe(false);
  });
});
