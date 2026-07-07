import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * API-route tests for /api/lessons/[id]/content (GET/PUT). The reading body
 * lives in R2, so `@/utils/lesson-content` (and its bucket dependency) are
 * mocked to return stub JSON without hitting storage.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(
      public status: 401 | 403,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  return { AuthError, getAuthContext: vi.fn(), requirePermission: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({
  getLessonGate: vi.fn(),
  getLessonContext: vi.fn(),
}));

vi.mock("@/utils/cloudflare-bucket", () => ({
  getObjectText: vi.fn(),
  getR2Client: vi.fn(),
  getR2Bucket: vi.fn(),
  deleteObject: vi.fn(),
}));

vi.mock("@/utils/lesson-content", () => ({
  readLessonContent: vi.fn(),
  writeLessonContent: vi.fn(),
}));

import { GET, PUT } from "./route";
import { AuthError, getAuthContext, requirePermission } from "@/lib/auth";
import { getLessonContext, getLessonGate } from "@/lib/course-access";
import { readLessonContent, writeLessonContent } from "@/utils/lesson-content";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedGetLessonGate = vi.mocked(getLessonGate);
const mockedGetLessonContext = vi.mocked(getLessonContext);
const mockedRead = vi.mocked(readLessonContent);
const mockedWrite = vi.mocked(writeLessonContent);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "l1" }) };

function openGate(over: Record<string, unknown> = {}) {
  return {
    courseId: "c1",
    ownerId: "u-owner",
    canView: true,
    isOwnerOrAdmin: false,
    lock: { locked: false },
    type: "READING",
    completionRule: "MANUAL",
    ...over,
  } as never;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/lessons/[id]/content", () => {
  it("returns the R2 block JSON when viewable + unlocked", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    mockedRead.mockResolvedValue({ type: "doc", content: [] });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { content: { type: "doc", content: [] } } });
    expect(mockedRead).toHaveBeenCalledWith("c1", "l1");
  });

  it("returns 403 when the module is locked", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ lock: { locked: true } }));

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.success).toBe(false);
    expect(mockedRead).not.toHaveBeenCalled();
  });

  it("returns 404 when the viewer cannot see the lesson", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ canView: false }));

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });
});

describe("PUT /api/lessons/[id]/content", () => {
  it("writes the block JSON to R2 and returns ok", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    mockedWrite.mockResolvedValue(undefined);

    const res = await PUT(makeReq({ content: { type: "doc" } }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { ok: true } });
    expect(mockedWrite).toHaveBeenCalledWith("c1", "l1", { type: "doc" });
  });

  it("maps an AuthError from requirePermission to 403", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await PUT(makeReq({ content: {} }), params);
    expect(res.status).toBe(403);
    expect(mockedWrite).not.toHaveBeenCalled();
  });

  it("returns 404 when the lesson context is missing", async () => {
    mockedGetLessonContext.mockResolvedValue(null);

    const res = await PUT(makeReq({ content: {} }), params);
    expect(res.status).toBe(404);
  });
});
