import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * API-route tests for /api/lessons/[id]/video-watch (POST). Best-effort watch
 * tracking: only enrolled students are recorded; owners, accepted co-teachers,
 * admins and non-enrolled students are refused.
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

vi.mock("@/lib/video-watch-service", () => ({ recordWatchEvent: vi.fn() }));

import { POST } from "./route";
import { AuthError, assertLearner, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { RateLimitError, enforceRateLimit } from "@/lib/rate-limit";
import { recordWatchEvent } from "@/lib/video-watch-service";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedAssertLearner = vi.mocked(assertLearner);
const mockedGetLessonGate = vi.mocked(getLessonGate);
const mockedEnforceRateLimit = vi.mocked(enforceRateLimit);
const mockedRecordWatchEvent = vi.mocked(recordWatchEvent);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "l1" }) };
const student = { id: "u-student", email: "s@x.com", role: "student" };

const validBody = {
  sessionId: "sess-abcdefgh",
  event: "beat",
  position: 12,
  duration: 100,
};

type Delegate = { findUnique: ReturnType<typeof vi.fn> };

function delegate(name: "enrollment"): Delegate {
  const holder = prismaMock as unknown as Record<string, Partial<Delegate>>;
  const model = (holder[name] ??= {});
  model.findUnique ??= vi.fn();
  return model as Delegate;
}

function videoGate(over: Record<string, unknown> = {}) {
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
  mockedGetLessonGate.mockResolvedValue(videoGate());
  mockedEnforceRateLimit.mockResolvedValue(undefined);
  mockedRecordWatchEvent.mockResolvedValue({ maxWatchedSec: 20, durationSec: 100 });
});

describe("POST /api/lessons/[id]/video-watch", () => {
  it("401 khi chưa đăng nhập", async () => {
    mockedRequireAuth.mockRejectedValueOnce(new AuthError(401, "Authentication required"));

    const res = await POST(makeReq(validBody), params);

    expect(res.status).toBe(401);
    expect(mockedEnforceRateLimit).not.toHaveBeenCalled();
    expect(mockedRecordWatchEvent).not.toHaveBeenCalled();
  });

  it("429 khi vượt rate limit", async () => {
    mockedEnforceRateLimit.mockRejectedValueOnce(new RateLimitError());

    const res = await POST(makeReq(validBody), params);

    expect(res.status).toBe(429);
    expect(mockedAssertLearner).not.toHaveBeenCalled();
    expect(mockedRecordWatchEvent).not.toHaveBeenCalled();
  });

  it("403 giáo viên (assertLearner)", async () => {
    mockedRequireAuth.mockResolvedValueOnce({ ...student, role: "teacher" } as never);

    const res = await POST(makeReq(validBody), params);

    expect(res.status).toBe(403);
    expect(mockedGetLessonGate).not.toHaveBeenCalled();
    expect(mockedRecordWatchEvent).not.toHaveBeenCalled();
  });

  it("403 admin, không ghi", async () => {
    mockedRequireAuth.mockResolvedValueOnce({
      ...student,
      id: "u-admin",
      role: "admin",
    } as never);

    const res = await POST(makeReq(validBody), params);

    expect(res.status).toBe(403);
    expect(mockedGetLessonGate).not.toHaveBeenCalled();
    expect(mockedRecordWatchEvent).not.toHaveBeenCalled();
  });

  it("404 khi không xem được bài (gate null và canView false)", async () => {
    mockedGetLessonGate.mockResolvedValueOnce(null);
    const first = await POST(makeReq(validBody), params);
    expect(first.status).toBe(404);

    mockedGetLessonGate.mockResolvedValueOnce(videoGate({ canView: false }));
    const second = await POST(makeReq(validBody), params);
    expect(second.status).toBe(404);

    expect(mockedRecordWatchEvent).not.toHaveBeenCalled();
  });

  it("403 khi bài bị khoá", async () => {
    mockedGetLessonGate.mockResolvedValueOnce(videoGate({ lock: { locked: true } }));

    const res = await POST(makeReq(validBody), params);

    expect(res.status).toBe(403);
    expect(delegate("enrollment").findUnique).not.toHaveBeenCalled();
    expect(mockedRecordWatchEvent).not.toHaveBeenCalled();
  });

  it("403 chủ khoá / co-teacher ACCEPTED (isOwnerOrAdmin) — không ghi", async () => {
    mockedGetLessonGate.mockResolvedValueOnce(videoGate({ isOwnerOrAdmin: true }));

    const res = await POST(makeReq(validBody), params);

    expect(res.status).toBe(403);
    expect(mockedRecordWatchEvent).not.toHaveBeenCalled();
  });

  it("400 khi bài không phải VIDEO", async () => {
    mockedGetLessonGate.mockResolvedValueOnce(videoGate({ type: "READING" }));

    const res = await POST(makeReq(validBody), params);

    expect(res.status).toBe(400);
    expect(mockedRecordWatchEvent).not.toHaveBeenCalled();
  });

  it("403 khi chưa ghi danh", async () => {
    delegate("enrollment").findUnique.mockResolvedValue(null);

    const res = await POST(makeReq(validBody), params);

    expect(res.status).toBe(403);
    expect(mockedRecordWatchEvent).not.toHaveBeenCalled();
  });

  it("400 khi body sai", async () => {
    const res = await POST(makeReq({ ...validBody, event: "seek", duration: -1 }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error).toBe("errors.validation");
    expect(mockedRecordWatchEvent).not.toHaveBeenCalled();
  });

  it("học sinh hợp lệ ⇒ gọi recordWatchEvent(userId, lessonId, ev) và trả {maxWatchedSec, durationSec}", async () => {
    const res = await POST(makeReq(validBody), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(mockedRecordWatchEvent).toHaveBeenCalledWith("u-student", "l1", validBody);
    expect(body.success).toBe(true);
    expect(body.data).toEqual({ maxWatchedSec: 20, durationSec: 100 });
    expect(delegate("enrollment").findUnique).toHaveBeenCalledWith({
      where: { userId_courseId: { userId: "u-student", courseId: "c1" } },
      select: { id: true },
    });
  });
});
