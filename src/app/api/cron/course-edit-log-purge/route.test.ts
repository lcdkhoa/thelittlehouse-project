import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/course-edit-log", () => ({ purgeCourseEditLog: vi.fn() }));
vi.mock("@/lib/auth", () => {
  class AuthError extends Error {}
  return { AuthError };
});

import { purgeCourseEditLog } from "@/lib/course-edit-log";
import { GET } from "./route";

const mockedPurge = vi.mocked(purgeCourseEditLog);

function makeReq(auth?: string): NextRequest {
  const headers = new Headers();
  if (auth) headers.set("authorization", auth);
  return { headers } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.stubEnv("CRON_SECRET", "sekret");
});

afterEach(() => vi.unstubAllEnvs());

describe("GET /api/cron/course-edit-log-purge", () => {
  it("purges old course edit logs when authorized", async () => {
    mockedPurge.mockResolvedValue(42);
    const res = await GET(makeReq("Bearer sekret"));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toEqual({ deleted: 42 });
    expect(mockedPurge).toHaveBeenCalledWith(expect.any(Date));
    expect(prismaMock.cronRun.create).toHaveBeenCalled();
  });

  it("rejects a wrong secret (401)", async () => {
    const res = await GET(makeReq("Bearer nope"));
    expect(res.status).toBe(401);
    expect(mockedPurge).not.toHaveBeenCalled();
    expect(prismaMock.cronRun.create).not.toHaveBeenCalled();
  });

  it("rejects when CRON_SECRET is unset (401)", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const res = await GET(makeReq("Bearer sekret"));
    expect(res.status).toBe(401);
    expect(prismaMock.cronRun.create).not.toHaveBeenCalled();
  });
});
