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
import { getAuthContext } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { enforceRateLimit } from "@/lib/rate-limit";
import { recordVideoPlay } from "@/lib/usage-metering";
import { createTransactionalNotification } from "@/lib/notifications";

const mockedGetAuthContext = vi.mocked(getAuthContext);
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
  });

  // ── Đợt 4 (D-444): Người xem không phiên chỉ xem bài học thử hoặc có share ──
  it("khách không token + bài học thử: 200, ghi nhận egress cho chủ khoá, rate limit theo IP, không ghi DB", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null });
    mockedGetLessonGate.mockResolvedValue({
      courseId: "c1",
      ownerId: "owner-1",
      canView: true,
      isOwnerOrAdmin: false,
      lock: { locked: false },
    } as never);

    const res = await POST(makeReq("http://localhost/api/lessons/l1/video-play", "203.0.113.88"), {
      params: Promise.resolve({ id: "l1" }),
    });
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ recorded: true });

    expect(mockedEnforceRateLimit).toHaveBeenCalledWith("guest-video-play:203.0.113.88", {
      name: "video-play",
      limit: 60,
      windowSec: 60,
    });
    expect(mockedGetLessonGate).toHaveBeenCalledWith("l1", null, { guestToken: undefined });
    expect(mockedRecordVideoPlay).toHaveBeenCalledWith({
      ownerId: "owner-1",
      durationSec: 120,
      height: 1080,
    });
    expect(prismaMock.lesson.create).not.toHaveBeenCalled();
    expect(prismaMock.lesson.update).not.toHaveBeenCalled();
    expect(prismaMock.lesson.delete).not.toHaveBeenCalled();
  });

  it("khách không token + bài thứ hai PUBLIC: 404 bị từ chối", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null });
    mockedGetLessonGate.mockResolvedValue({
      canView: false,
    } as never);
    const res = await POST(makeReq(), { params: Promise.resolve({ id: "l1" }) });
    expect(res.status).toBe(404);
    expect(mockedRecordVideoPlay).not.toHaveBeenCalled();
  });

  it("khách token đúng: ghi nhận egress cho chủ khoá, rate limit theo IP (D-443 #23)", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null });
    mockedGetLessonGate.mockResolvedValue({
      courseId: "c1",
      ownerId: "owner-1",
      canView: true,
      isOwnerOrAdmin: false,
      lock: { locked: false },
    } as never);

    const res = await POST(
      makeReq("http://localhost/api/lessons/l1/video-play?share=valid-token", "203.0.113.1"),
      { params: Promise.resolve({ id: "l1" }) },
    );
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ recorded: true });

    // Rate limit theo IP khách
    expect(mockedEnforceRateLimit).toHaveBeenCalledWith("guest-video-play:203.0.113.1", {
      name: "video-play",
      limit: 60,
      windowSec: 60,
    });
    // getLessonGate nhận guestToken
    expect(mockedGetLessonGate).toHaveBeenCalledWith("l1", null, { guestToken: "valid-token" });
    // Egress ghi vào chủ khoá
    expect(mockedRecordVideoPlay).toHaveBeenCalledWith({
      ownerId: "owner-1",
      durationSec: 120,
      height: 1080,
    });
  });

  it("khách share token sai ⇒ 404", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null });
    mockedGetLessonGate.mockResolvedValue({
      canView: false,
    } as never);

    const res = await POST(
      makeReq("http://localhost/api/lessons/l1/video-play?share=wrong-token"),
      { params: Promise.resolve({ id: "l1" }) },
    );
    expect(res.status).toBe(404);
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
