import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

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
  return {
    AuthError,
    getAuthContext: vi.fn(),
    requireAuth: vi.fn(),
  };
});

vi.mock("@/lib/course-access", () => ({
  getLessonGate: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

vi.mock("@/lib/usage-metering", () => ({
  recordVideoPlay: vi.fn(),
}));

vi.mock("@/lib/notifications", () => ({
  createTransactionalNotification: vi.fn(),
}));

import { POST } from "./route";
import { AuthError, getAuthContext, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { enforceRateLimit } from "@/lib/rate-limit";
import { recordVideoPlay } from "@/lib/usage-metering";
import { createTransactionalNotification } from "@/lib/notifications";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetLessonGate = vi.mocked(getLessonGate);
const mockedEnforceRateLimit = vi.mocked(enforceRateLimit);
const mockedRecordVideoPlay = vi.mocked(recordVideoPlay);
const mockedCreateNotification = vi.mocked(createTransactionalNotification);

function makeReq(url = "http://localhost/api/lessons/l1/video-play", ip = "1.2.3.4"): NextRequest {
  return {
    headers: new Headers({ "x-forwarded-for": ip }),
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

const student = { id: "u-student", email: "s@x.com", role: "student" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedGetAuthContext.mockResolvedValue({ user: student as never });
  mockedRequireAuth.mockResolvedValue(student as never);
  mockedGetLessonGate.mockResolvedValue({
    courseId: "c1",
    ownerId: "owner-1",
    canView: true,
    isOwnerOrAdmin: false,
    lock: { locked: false },
  } as never);
  prismaMock.lesson.findUnique.mockResolvedValue({
    bunnyVideoId: "bunny-123",
    module: { course: { ownerId: "owner-1" } },
  } as never);
  prismaMock.mediaAsset.findUnique.mockResolvedValue({
    durationSec: 120,
    height: 1080,
  } as never);
  mockedRecordVideoPlay.mockResolvedValue({
    usedGb: 10,
    limitGb: 100,
    crossedPct: null,
  } as never);
});

describe("POST /api/lessons/[id]/video-play", () => {
  it("học viên đăng nhập: ghi nhận egress cho chủ khoá, rate limit theo userId", async () => {
    const res = await POST(makeReq(), { params: Promise.resolve({ id: "l1" }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toEqual({ recorded: true });

    expect(mockedEnforceRateLimit).toHaveBeenCalledWith("u-student", {
      name: "video-play",
      limit: 60,
      windowSec: 60,
    });
    expect(mockedRecordVideoPlay).toHaveBeenCalledWith({
      ownerId: "owner-1",
      durationSec: 120,
      height: 1080,
    });
    expect(mockedGetLessonGate).toHaveBeenCalledWith("l1", student);
  });

  it("không phiên ⇒ 401, không tăng egress chủ khoá", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await POST(makeReq(), { params: Promise.resolve({ id: "l1" }) });
    expect(res.status).toBe(401);
    expect(mockedRecordVideoPlay).not.toHaveBeenCalled();
  });

  it("module bị khoá ⇒ 403", async () => {
    mockedGetLessonGate.mockResolvedValue({
      canView: true,
      isOwnerOrAdmin: false,
      lock: { locked: true },
    } as never);

    const res = await POST(makeReq(), { params: Promise.resolve({ id: "l1" }) });
    expect(res.status).toBe(403);
    expect(mockedRecordVideoPlay).not.toHaveBeenCalled();
  });

  it("vượt ngưỡng 80% băng thông ⇒ gửi thông báo cho chủ khoá", async () => {
    mockedRecordVideoPlay.mockResolvedValue({
      usedGb: 80.5,
      limitGb: 100,
      crossedPct: 80,
    } as never);

    const res = await POST(makeReq(), { params: Promise.resolve({ id: "l1" }) });
    expect(res.status).toBe(200);
    expect(mockedCreateNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "owner-1",
        title: "Bạn đã dùng 80% băng thông tháng này",
      }),
    );
  });
});
