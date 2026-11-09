import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const lockKeys = vi.hoisted(() => [] as string[]);

// Stub advisory lock: chạy callback với chính prismaMock và ghi lại key (D-441).
vi.mock("@/lib/advisory-lock", () => ({
  withAdvisoryLock: vi.fn(async (key: string, fn: (tx: unknown) => Promise<unknown>) => {
    lockKeys.push(key);
    return fn(prismaMock);
  }),
}));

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
    requireAuth: vi.fn(),
    requirePermission: vi.fn(),
    courseTeamRole: vi.fn(),
  };
});

vi.mock("@/lib/teacher-hub", () => ({
  getOverdueStudentsForLesson: vi.fn(),
}));

vi.mock("@/lib/notifications", () => ({
  createTransactionalNotification: vi.fn(),
}));

import { POST } from "./route";
import { AuthError, requireAuth, requirePermission } from "@/lib/auth";
import { getOverdueStudentsForLesson } from "@/lib/teacher-hub";
import { createTransactionalNotification } from "@/lib/notifications";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedGetOverdue = vi.mocked(getOverdueStudentsForLesson);
const mockedNotify = vi.mocked(createTransactionalNotification);

function makeReq(body?: unknown): NextRequest {
  return {
    headers: new Headers(),
    nextUrl: new URL("http://x/api/lessons/l1/reminders"),
    json: async () => body,
  } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "l1" }) };

const mockLesson = {
  id: "l1",
  title: "Bài tập 1",
  type: "ASSIGNMENT",
  assignment: { id: "a1" },
  module: {
    courseId: "c1",
    course: { id: "c1", title: "Khoá học 1", slug: "khoa-hoc-1" },
  },
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  lockKeys.length = 0;
  prismaMock.lesson.findUnique.mockResolvedValue(mockLesson);
  prismaMock.notification.findMany.mockResolvedValue([]);
  mockedRequirePermission.mockResolvedValue({
    user: { id: "teacher1", role: "teacher" },
  } as never);
});

describe("POST /api/lessons/[id]/reminders", () => {
  it("khách ⇒ 401", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));
    mockedRequirePermission.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await POST(makeReq(), params);
    expect(res.status).toBe(401);
  });

  it("student ⇒ 403", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "s1", role: "student" } as never);
    mockedRequirePermission.mockRejectedValue(
      new AuthError(403, "You do not have permission to perform this action"),
    );

    const res = await POST(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("co-teacher PENDING ⇒ 403", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "ct-pending", role: "teacher" } as never);
    mockedRequirePermission.mockRejectedValue(
      new AuthError(403, "You can only modify your own content"),
    );

    const res = await POST(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("giáo viên khoá khác ⇒ 403", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t-other", role: "teacher" } as never);
    mockedRequirePermission.mockRejectedValue(
      new AuthError(403, "You can only modify your own content"),
    );

    const res = await POST(makeReq(), params);
    expect(res.status).toBe(403);
    expect(mockedRequirePermission).toHaveBeenCalledWith(
      expect.anything(),
      "update",
      "submission",
      { courseId: "c1" },
    );
  });

  it("chủ khoá / co-teacher ACCEPTED / admin ⇒ gửi thông báo cho học sinh quá hạn", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    mockedGetOverdue.mockResolvedValue([
      { userId: "u1", name: "An", dueAt: new Date("2026-11-01T00:00:00Z") },
      { userId: "u2", name: "Bình", dueAt: new Date("2026-11-01T00:00:00Z") },
    ]);

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data).toEqual({ sent: 2, skipped: 0 });
    expect(mockedRequirePermission).toHaveBeenCalledWith(
      expect.anything(),
      "update",
      "submission",
      { courseId: "c1" },
    );
    expect(mockedNotify).toHaveBeenCalledTimes(2);
    const [firstNotifyCall] = mockedNotify.mock.calls;
    expect(firstNotifyCall?.[0]).toMatchObject({
      userId: "u1",
      data: { kind: "submission_reminder", lessonId: "l1" },
      ctaUrl: "/courses/khoa-hoc-1/learn?lesson=l1",
    });
    // tx của advisory lock (D-441) — so sánh danh tính, không deep-equal mock.
    expect(firstNotifyCall?.[1]).toBe(prismaMock);
  });

  it("gửi nhắc thành công đi qua advisory lock theo bài học", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    mockedGetOverdue.mockResolvedValue([
      { userId: "u1", name: "An", dueAt: new Date("2026-11-01T00:00:00Z") },
    ]);

    const res = await POST(makeReq(), params);
    await res.json();

    expect(res.status).toBe(200);
    expect(lockKeys).toContain("reminder:l1");
    expect(prismaMock.notification.findMany).toHaveBeenCalledTimes(1);
    expect(mockedNotify).toHaveBeenCalledTimes(1);
    const [notifyCall] = mockedNotify.mock.calls;
    expect(notifyCall?.[0]).toMatchObject({ userId: "u1" });
    // tx của advisory lock (D-441) — so sánh danh tính, không deep-equal mock.
    expect(notifyCall?.[1]).toBe(prismaMock);
  });

  it("gửi lần hai trong 24 giờ ⇒ skipped (chống nhắc lặp)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    mockedGetOverdue.mockResolvedValue([
      { userId: "u1", name: "An", dueAt: new Date("2026-11-01T00:00:00Z") },
    ]);
    prismaMock.notification.findMany.mockResolvedValue([
      {
        userId: "u1",
        data: { kind: "submission_reminder", lessonId: "l1" },
        createdAt: new Date(),
      },
    ]);

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ sent: 0, skipped: 1 });
    expect(mockedNotify).not.toHaveBeenCalled();
  });

  it("userIds gửi lên chỉ thu hẹp danh sách; id không quá hạn bị bỏ qua", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    mockedGetOverdue.mockResolvedValue([
      { userId: "u1", name: "An", dueAt: new Date("2026-11-01T00:00:00Z") },
      { userId: "u2", name: "Bình", dueAt: new Date("2026-11-01T00:00:00Z") },
    ]);

    // Gửi nhắc cho u1 và u_not_overdue (u_not_overdue không nằm trong danh sách quá hạn)
    const res = await POST(makeReq({ userIds: ["u1", "u_not_overdue"] }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ sent: 1, skipped: 0 });
    expect(mockedNotify).toHaveBeenCalledTimes(1);
    const [notifyCall] = mockedNotify.mock.calls;
    expect(notifyCall?.[0]).toMatchObject({ userId: "u1" });
    // tx của advisory lock (D-441) — so sánh danh tính, không deep-equal mock.
    expect(notifyCall?.[1]).toBe(prismaMock);
  });

  it("bài không có assignment hoặc không tìm thấy ⇒ 404", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    prismaMock.lesson.findUnique.mockResolvedValue(null);

    const res = await POST(makeReq(), params);
    expect(res.status).toBe(404);
  });
});
