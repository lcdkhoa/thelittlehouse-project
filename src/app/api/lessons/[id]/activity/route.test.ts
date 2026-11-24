import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * API-route tests for /api/lessons/[id]/activity (POST). Best-effort lesson
 * activity heartbeat: only enrolled students are recorded; owners, accepted
 * co-teachers, admins, teachers and non-enrolled students are refused. Lesson
 * type is irrelevant — every lesson records activity.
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
  return { AuthError, requireAuth: vi.fn(), assertLearner: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getLessonGate: vi.fn() }));

vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {
    constructor(message = "Too many requests") {
      super(message);
      this.name = "RateLimitError";
    }
  }
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

vi.mock("@/lib/lesson-activity", () => ({ recordLessonActivity: vi.fn() }));

import { POST } from "./route";
import { AuthError, assertLearner, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { recordLessonActivity } from "@/lib/lesson-activity";
import { RateLimitError, enforceRateLimit } from "@/lib/rate-limit";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedAssertLearner = vi.mocked(assertLearner);
const mockedGetLessonGate = vi.mocked(getLessonGate);
const mockedEnforceRateLimit = vi.mocked(enforceRateLimit);
const mockedRecordLessonActivity = vi.mocked(recordLessonActivity);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "l1" }) };
const student = { id: "u-student", email: "s@x.com", role: "student" };

const validBody = { kind: "beat" };

type Delegate = { findUnique: ReturnType<typeof vi.fn> };

function delegate(name: "enrollment"): Delegate {
  const holder = prismaMock as unknown as Record<string, Partial<Delegate>>;
  const model = (holder[name] ??= {});
  model.findUnique ??= vi.fn();
  return model as Delegate;
}

function activityGate(over: Record<string, unknown> = {}) {
  return {
    courseId: "c1",
    ownerId: "u-owner",
    canView: true,
    isOwnerOrAdmin: false,
    lock: { locked: false },
    type: "VIDEO",
    completionRule: "WATCH_END",
    ...over,
  } as never;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  delegate("enrollment").findUnique.mockResolvedValue({ id: "e1" });
  mockedRequireAuth.mockResolvedValue(student as never);
  mockedAssertLearner.mockImplementation((user) => {
    if (user.role === "teacher") {
      throw new AuthError(403, "Teachers cannot participate in courses as learners");
    }
  });
  mockedGetLessonGate.mockResolvedValue(activityGate());
  mockedEnforceRateLimit.mockResolvedValue(undefined);
  mockedRecordLessonActivity.mockResolvedValue({ activeSeconds: 30, visitCount: 1 });
});

describe("POST /api/lessons/[id]/activity", () => {
  it("học sinh ghi được", async () => {
    const res = await POST(makeReq(validBody), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(mockedEnforceRateLimit).toHaveBeenCalledTimes(2);
    expect(mockedEnforceRateLimit).toHaveBeenNthCalledWith(1, "u-student:l1", {
      name: "lesson-activity",
      limit: 12,
      windowSec: 60,
    });
    expect(mockedEnforceRateLimit).toHaveBeenNthCalledWith(2, "u-student", {
      name: "lesson-activity-user",
      limit: 60,
      windowSec: 60,
    });
    expect(mockedRecordLessonActivity).toHaveBeenCalledWith("u-student", "l1", "beat");
    expect(body.success).toBe(true);
    expect(body.data).toEqual({ activeSeconds: 30, visitCount: 1 });
    expect(delegate("enrollment").findUnique).toHaveBeenCalledWith({
      where: { userId_courseId: { userId: "u-student", courseId: "c1" } },
      select: { id: true },
    });
  });

  it("chủ khoá 403 không gọi service", async () => {
    mockedGetLessonGate.mockResolvedValueOnce(activityGate({ isOwnerOrAdmin: true }));

    const res = await POST(makeReq(validBody), params);

    expect(res.status).toBe(403);
    expect(mockedRecordLessonActivity).not.toHaveBeenCalled();
  });

  it("co-teacher ACCEPTED (isOwnerOrAdmin) 403", async () => {
    mockedGetLessonGate.mockResolvedValueOnce(
      activityGate({ isOwnerOrAdmin: true, ownerId: "u-someone-else" }),
    );

    const res = await POST(makeReq(validBody), params);

    expect(res.status).toBe(403);
    expect(mockedRecordLessonActivity).not.toHaveBeenCalled();
  });

  it("admin 403", async () => {
    mockedRequireAuth.mockResolvedValueOnce({ ...student, id: "u-admin", role: "admin" } as never);

    const res = await POST(makeReq(validBody), params);

    expect(res.status).toBe(403);
    expect(mockedGetLessonGate).not.toHaveBeenCalled();
    expect(mockedRecordLessonActivity).not.toHaveBeenCalled();
  });

  it("giáo viên (assertLearner ném) 403", async () => {
    mockedRequireAuth.mockResolvedValueOnce({ ...student, role: "teacher" } as never);

    const res = await POST(makeReq(validBody), params);

    expect(res.status).toBe(403);
    expect(mockedGetLessonGate).not.toHaveBeenCalled();
    expect(mockedRecordLessonActivity).not.toHaveBeenCalled();
  });

  it("chưa enroll 403", async () => {
    delegate("enrollment").findUnique.mockResolvedValue(null);

    const res = await POST(makeReq(validBody), params);

    expect(res.status).toBe(403);
    expect(mockedRecordLessonActivity).not.toHaveBeenCalled();
  });

  it("module khoá 403", async () => {
    mockedGetLessonGate.mockResolvedValueOnce(activityGate({ lock: { locked: true } }));

    const res = await POST(makeReq(validBody), params);

    expect(res.status).toBe(403);
    expect(delegate("enrollment").findUnique).not.toHaveBeenCalled();
    expect(mockedRecordLessonActivity).not.toHaveBeenCalled();
  });

  it("bài không tồn tại 404", async () => {
    mockedGetLessonGate.mockResolvedValueOnce(null);

    const res = await POST(makeReq(validBody), params);

    expect(res.status).toBe(404);
    expect(mockedRecordLessonActivity).not.toHaveBeenCalled();
  });

  it("kind lạ 400", async () => {
    const res = await POST(makeReq({ kind: "seek" }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error).toBe("errors.validation");
    expect(mockedRecordLessonActivity).not.toHaveBeenCalled();
  });

  it("rate limit 429 (theo học sinh × bài)", async () => {
    mockedEnforceRateLimit.mockRejectedValueOnce(new RateLimitError());

    const res = await POST(makeReq(validBody), params);

    expect(res.status).toBe(429);
    expect(mockedAssertLearner).not.toHaveBeenCalled();
    expect(mockedRecordLessonActivity).not.toHaveBeenCalled();
  });

  it("rate limit 429 (mức thô theo học sinh)", async () => {
    mockedEnforceRateLimit
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new RateLimitError());

    const res = await POST(makeReq(validBody), params);

    expect(res.status).toBe(429);
    expect(mockedRecordLessonActivity).not.toHaveBeenCalled();
  });

  it("bài READING vẫn ghi được (không chặn loại bài)", async () => {
    mockedGetLessonGate.mockResolvedValueOnce(activityGate({ type: "READING" }));

    const res = await POST(makeReq(validBody), params);

    expect(res.status).toBe(200);
    expect(mockedRecordLessonActivity).toHaveBeenCalledWith("u-student", "l1", "beat");
  });
});
