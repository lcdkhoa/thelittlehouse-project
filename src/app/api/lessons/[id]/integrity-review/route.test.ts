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
    requireAuth: vi.fn(),
    requirePermission: vi.fn(),
    courseTeamRole: vi.fn(),
  };
});

import { POST } from "./route";
import { AuthError, requireAuth, requirePermission } from "@/lib/auth";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRequirePermission = vi.mocked(requirePermission);

function makeReq(body: unknown = {}): NextRequest {
  return {
    headers: new Headers(),
    nextUrl: new URL("http://x/api/lessons/l1/integrity-review"),
    json: async () => body,
  } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "l1" }) };

const mockLesson = {
  id: "l1",
  type: "QUIZ",
  module: { courseId: "c1" },
};

type UpdateManyArgs = {
  where: Record<string, unknown>;
  data: Record<string, unknown>;
};

function lastUpdateManyArgs(): UpdateManyArgs {
  const calls = prismaMock.quizAttempt.updateMany.mock.calls;
  return calls[calls.length - 1][0] as unknown as UpdateManyArgs;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  prismaMock.lesson.findUnique.mockResolvedValue(mockLesson as never);
  prismaMock.quizAttempt.updateMany.mockResolvedValue({ count: 2 });
  mockedRequireAuth.mockResolvedValue({ id: "teacher1", role: "teacher" } as never);
  mockedRequirePermission.mockResolvedValue({
    user: { id: "teacher1", role: "teacher" },
  } as never);
});

describe("POST /api/lessons/[id]/integrity-review", () => {
  it("giáo viên chủ khoá ⇒ 200 và đánh dấu đúng cảnh báo được chọn", async () => {
    const res = await POST(makeReq({ attemptIds: ["a1", "a2"] }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ reviewed: 2 });

    const args = lastUpdateManyArgs();
    expect(args.where.id).toEqual({ in: ["a1", "a2"] });
    expect(args.where.lessonId).toBe("l1");
    expect(args.where.integrityReviewedAt).toBeNull();
    expect(args.data.integrityReviewedById).toBe("teacher1");
    expect(args.data.integrityReviewedAt).toBeInstanceOf(Date);
    expect(mockedRequirePermission).toHaveBeenCalledWith(
      expect.anything(),
      "update",
      "submission",
      { courseId: "c1" },
    );
  });

  it("co-teacher ACCEPTED ⇒ 200", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "co-teacher1", role: "teacher" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "co-teacher1", role: "teacher" },
    } as never);

    const res = await POST(makeReq({ attemptIds: ["a1", "a2"] }), params);

    expect(res.status).toBe(200);
    expect(lastUpdateManyArgs().where.id).toEqual({ in: ["a1", "a2"] });
    expect(lastUpdateManyArgs().where.lessonId).toBe("l1");
    expect(lastUpdateManyArgs().data.integrityReviewedById).toBe("co-teacher1");
  });

  it("admin ⇒ 200", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "admin1", role: "admin" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "admin1", role: "admin" },
    } as never);

    const res = await POST(makeReq({ attemptIds: ["a1", "a2"] }), params);

    expect(res.status).toBe(200);
    expect(lastUpdateManyArgs().where.id).toEqual({ in: ["a1", "a2"] });
    expect(lastUpdateManyArgs().where.lessonId).toBe("l1");
    expect(lastUpdateManyArgs().data.integrityReviewedById).toBe("admin1");
  });

  it("co-teacher PENDING ⇒ 403 và không cập nhật gì", async () => {
    mockedRequirePermission.mockRejectedValue(
      new AuthError(403, "You can only modify your own content"),
    );

    const res = await POST(makeReq({ attemptIds: ["a1", "a2"] }), params);

    expect(res.status).toBe(403);
    expect(prismaMock.quizAttempt.updateMany).not.toHaveBeenCalled();
  });

  it("student ⇒ 403 và không cập nhật gì", async () => {
    mockedRequirePermission.mockRejectedValue(
      new AuthError(403, "You do not have permission to perform this action"),
    );

    const res = await POST(makeReq({ attemptIds: ["a1", "a2"] }), params);

    expect(res.status).toBe(403);
    expect(prismaMock.quizAttempt.updateMany).not.toHaveBeenCalled();
  });

  it("khách (không có phiên) ⇒ 401 và không cập nhật gì", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await POST(makeReq({ attemptIds: ["a1", "a2"] }), params);

    expect(res.status).toBe(401);
    expect(mockedRequirePermission).not.toHaveBeenCalled();
    expect(prismaMock.lesson.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.quizAttempt.updateMany).not.toHaveBeenCalled();
  });

  it("khách + bài không tồn tại ⇒ 401 (không phải 404)", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));
    prismaMock.lesson.findUnique.mockResolvedValue(null);

    const res = await POST(makeReq({ attemptIds: ["a1", "a2"] }), params);

    expect(res.status).toBe(401);
    expect(prismaMock.lesson.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.quizAttempt.updateMany).not.toHaveBeenCalled();
  });

  it("không tìm thấy bài ⇒ 404", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(null);

    const res = await POST(makeReq({ attemptIds: ["a1", "a2"] }), params);

    expect(res.status).toBe(404);
    expect(prismaMock.quizAttempt.updateMany).not.toHaveBeenCalled();
  });

  it("bài không phải QUIZ ⇒ 404", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue({
      id: "l1",
      type: "ASSIGNMENT",
      module: { courseId: "c1" },
    } as never);

    const res = await POST(makeReq({ attemptIds: ["a1", "a2"] }), params);

    expect(res.status).toBe(404);
    expect(prismaMock.quizAttempt.updateMany).not.toHaveBeenCalled();
  });

  it("không còn cảnh báo chưa xem ⇒ 200 { reviewed: 0 }", async () => {
    prismaMock.quizAttempt.updateMany.mockResolvedValue({ count: 0 });

    const res = await POST(makeReq({ attemptIds: ["a1", "a2"] }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ reviewed: 0 });
    expect(lastUpdateManyArgs().where.id).toEqual({ in: ["a1", "a2"] });
    expect(lastUpdateManyArgs().where.lessonId).toBe("l1");
  });

  it("body rỗng ⇒ 400", async () => {
    const res = await POST(makeReq({}), params);

    expect(res.status).toBe(400);
    expect(prismaMock.quizAttempt.updateMany).not.toHaveBeenCalled();
  });

  it("attemptIds rỗng ⇒ 400", async () => {
    const res = await POST(makeReq({ attemptIds: [] }), params);

    expect(res.status).toBe(400);
    expect(prismaMock.quizAttempt.updateMany).not.toHaveBeenCalled();
  });

  it("học sinh + bài không phải QUIZ ⇒ 403 (không phải 404) và không cập nhật gì", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue({
      id: "l1",
      type: "ASSIGNMENT",
      module: { courseId: "c1" },
    } as never);
    mockedRequirePermission.mockRejectedValue(
      new AuthError(403, "You do not have permission to perform this action"),
    );

    const res = await POST(makeReq({ attemptIds: ["a1", "a2"] }), params);

    expect(res.status).toBe(403);
    expect(mockedRequirePermission).toHaveBeenCalledWith(
      expect.anything(),
      "update",
      "submission",
      { courseId: "c1" },
    );
    expect(prismaMock.quizAttempt.updateMany).not.toHaveBeenCalled();
  });
});
