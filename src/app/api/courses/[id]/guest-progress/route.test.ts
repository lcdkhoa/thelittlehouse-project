import type { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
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
  return { AuthError, requireAuth: vi.fn(), assertLearner: vi.fn() };
});
vi.mock("@/lib/share-access", () => ({ verifyShareToken: vi.fn() }));

import { POST } from "./route";
import { AuthError, assertLearner, requireAuth } from "@/lib/auth";
import { verifyShareToken } from "@/lib/share-access";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedAssertLearner = vi.mocked(assertLearner);
const mockedVerify = vi.mocked(verifyShareToken);

const student = { id: "u-s", role: "student", email: "s@x.com" };
const params = { params: Promise.resolve({ id: "c1" }) };

function makeReq(body: unknown): NextRequest {
  return {
    headers: new Headers(),
    url: "http://test/api/courses/c1/guest-progress",
    json: async () => body,
  } as unknown as NextRequest;
}

const NOW = new Date("2026-08-16T00:00:00Z");
const baseLesson = {
  type: "READING",
  completionRule: "MANUAL",
  completionEnforced: true,
  quiz: null,
};

/** m1 mở, m2 khoá theo lịch (chưa tới hạn) — bài trong m2 không được nhận. */
function courseWithLessons() {
  return {
    modules: [
      {
        id: "m1",
        passwordHash: null,
        availableFrom: null,
        availableUntil: null,
        sections: [],
        lessons: [
          { ...baseLesson, id: "l1", sectionId: null },
          { ...baseLesson, id: "l2", sectionId: null },
        ],
      },
      {
        id: "m2",
        passwordHash: null,
        availableFrom: new Date("2099-01-01T00:00:00Z"),
        availableUntil: null,
        sections: [],
        lessons: [{ ...baseLesson, id: "l9", sectionId: null }],
      },
    ],
  };
}

function createdLessonIds(): string[] {
  const call = prismaMock.lessonProgress.createMany.mock.calls[0];
  if (!call) return [];
  return (call[0] as { data: { lessonId: string }[] }).data.map((d) => d.lessonId);
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  mockedRequireAuth.mockResolvedValue(student as never);
  mockedVerify.mockResolvedValue(true);
  prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
  prismaMock.course.findUnique.mockResolvedValue(courseWithLessons());
  prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
  prismaMock.sectionUnlock.findMany.mockResolvedValue([]);
  prismaMock.lessonUnlock.findMany.mockResolvedValue([]);
  prismaMock.lessonProgress.createMany.mockResolvedValue({ count: 1 });
});

afterAll(() => {
  vi.useRealTimers();
});

describe("POST /api/courses/[id]/guest-progress", () => {
  it("ghi tiến độ đã hoàn thành, KHÔNG đè lên bản ghi có sẵn", async () => {
    const res = await POST(
      makeReq({
        token: "tok",
        completedLessonIds: ["l1"],
        quizScores: { l1: { score: 3, total: 4 } },
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ data: { migrated: 1 } });
    // `skipDuplicates` CHÍNH LÀ luật "không đè lên tiến độ đã có": ràng buộc
    // @@unique([userId, lessonId]) chặn mọi dòng đã tồn tại. Mất cờ này là lời
    // khai từ localStorage ghi đè bản ghi thật trên server.
    expect(prismaMock.lessonProgress.createMany).toHaveBeenCalledWith({
      data: [
        {
          userId: "u-s",
          lessonId: "l1",
          status: "COMPLETED",
          completedAt: NOW,
        },
      ],
      skipDuplicates: true,
    });
  });

  it("trả về SỐ DÒNG THẬT SỰ ghi mới, không phải số bài đã gửi lên", async () => {
    // Học viên khai 2 bài nhưng 1 bài đã có tiến độ trên server ⇒ chỉ 1 dòng mới.
    prismaMock.lessonProgress.createMany.mockResolvedValue({ count: 1 });
    const res = await POST(
      makeReq({ token: "tok", completedLessonIds: ["l1", "l2"], quizScores: {} }),
      params,
    );
    expect(await res.json()).toMatchObject({ data: { migrated: 1 } });
    expect(createdLessonIds()).toEqual(["l1", "l2"]);
  });

  it("bài khoá theo lịch khoá nhưng lớp đã mở ⇒ migrated tính cả bài đó (P3-2)", async () => {
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([
      {
        moduleId: "m2",
        sectionId: null,
        lessonId: null,
        windowSet: true,
        availableFrom: null,
        availableUntil: null,
        dueSet: false,
        dueAt: null,
        passwordSet: false,
        passwordHash: null,
      },
    ]);
    await POST(makeReq({ token: "tok", completedLessonIds: ["l9"], quizScores: {} }), params);
    expect(createdLessonIds()).toEqual(["l9"]);
  });

  it("bỏ bài thuộc module đang bị khoá", async () => {
    await POST(makeReq({ token: "tok", completedLessonIds: ["l1", "l9"], quizScores: {} }), params);
    expect(createdLessonIds()).toEqual(["l1"]);
  });

  it("nhận bài của module bị khoá bằng mật khẩu KHI học viên đã mở khoá", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      modules: [
        {
          id: "m1",
          passwordHash: "hash",
          availableFrom: null,
          availableUntil: null,
          sections: [],
          lessons: [{ ...baseLesson, id: "l1", sectionId: null }],
        },
      ],
    });
    prismaMock.moduleUnlock.findMany.mockResolvedValue([{ moduleId: "m1" }]);

    await POST(makeReq({ token: "tok", completedLessonIds: ["l1"], quizScores: {} }), params);

    expect(createdLessonIds()).toEqual(["l1"]);
  });

  it("migrates only claimable lessons and never a score", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      modules: [
        {
          id: "m1",
          passwordHash: null,
          availableFrom: null,
          availableUntil: null,
          sections: [],
          lessons: [
            { ...baseLesson, id: "reading", sectionId: null },
            {
              ...baseLesson,
              id: "quiz",
              sectionId: null,
              type: "QUIZ",
              completionRule: "PASS_QUIZ",
            },
            {
              ...baseLesson,
              id: "assignment",
              sectionId: null,
              type: "ASSIGNMENT",
              completionRule: "SUBMIT_ASSIGNMENT",
            },
            {
              ...baseLesson,
              id: "video",
              sectionId: null,
              type: "VIDEO",
              completionRule: "WATCH_END",
              quiz: { required: true },
            },
          ],
        },
      ],
    });

    await POST(
      makeReq({
        token: "tok",
        completedLessonIds: ["reading", "quiz", "assignment", "video"],
        quizScores: { reading: { score: 3, total: 4 } },
      }),
      params,
    );

    expect(prismaMock.lessonProgress.createMany).toHaveBeenCalledWith({
      data: [
        {
          userId: "u-s",
          lessonId: "reading",
          status: "COMPLETED",
          completedAt: NOW,
        },
      ],
      skipDuplicates: true,
    });
    const call = prismaMock.lessonProgress.createMany.mock.calls[0];
    const row = (call![0] as { data: Record<string, unknown>[] }).data[0];
    expect(row).not.toHaveProperty("score");
  });

  describe("khoá nhóm / bài (D-410)", () => {
    const open = { passwordHash: null, availableFrom: null, availableUntil: null };
    function tree(over: { section?: object; lesson?: object } = {}) {
      return {
        modules: [
          {
            id: "m1",
            ...open,
            sections: [{ id: "s1", ...open, ...over.section }],
            lessons: [
              { ...baseLesson, id: "l1", sectionId: "s1", ...open },
              { ...baseLesson, id: "l2", sectionId: null, ...open, ...over.lesson },
              { ...baseLesson, id: "l3", sectionId: null, ...open },
            ],
          },
        ],
      };
    }
    const send = (ids: string[]) =>
      POST(makeReq({ token: "tok", completedLessonIds: ids, quizScores: {} }), params);

    it("bỏ bài thuộc NHÓM đang khoá, nhận bài ngoài nhóm", async () => {
      prismaMock.course.findUnique.mockResolvedValue(tree({ section: { passwordHash: "h" } }));
      await send(["l1", "l3"]);
      expect(createdLessonIds()).toEqual(["l3"]);
    });

    it("bỏ bài có khoá lịch RIÊNG", async () => {
      prismaMock.course.findUnique.mockResolvedValue(
        tree({ lesson: { availableFrom: new Date("2099-01-01T00:00:00Z") } }),
      );
      await send(["l2", "l3"]);
      expect(createdLessonIds()).toEqual(["l3"]);
    });

    it("nhận bài trong nhóm khi học viên đã mở mật khẩu nhóm", async () => {
      prismaMock.course.findUnique.mockResolvedValue(tree({ section: { passwordHash: "h" } }));
      prismaMock.sectionUnlock.findMany.mockResolvedValue([{ sectionId: "s1" }]);
      await send(["l1"]);
      expect(createdLessonIds()).toEqual(["l1"]);
    });

    it("nhận bài khoá mật khẩu khi học viên đã mở mật khẩu BÀI đó", async () => {
      prismaMock.course.findUnique.mockResolvedValue(tree({ lesson: { passwordHash: "h" } }));
      prismaMock.lessonUnlock.findMany.mockResolvedValue([{ lessonId: "l2" }]);
      await send(["l2"]);
      expect(createdLessonIds()).toEqual(["l2"]);
    });
  });

  it("token sai ⇒ 403, không ghi gì và KHÔNG hỏi tới ghi danh", async () => {
    mockedVerify.mockResolvedValue(false);
    const res = await POST(
      makeReq({ token: "sai", completedLessonIds: ["l1"], quizScores: {} }),
      params,
    );
    expect(res.status).toBe(403);
    expect(prismaMock.enrollment.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.lessonProgress.createMany).not.toHaveBeenCalled();
  });

  it("chưa ghi danh ⇒ 403, không ghi gì", async () => {
    prismaMock.enrollment.findUnique.mockResolvedValue(null);
    const res = await POST(
      makeReq({ token: "tok", completedLessonIds: ["l1"], quizScores: {} }),
      params,
    );
    expect(res.status).toBe(403);
    expect(prismaMock.lessonProgress.createMany).not.toHaveBeenCalled();
  });

  it("vai teacher bị assertLearner chặn ⇒ 403", async () => {
    mockedAssertLearner.mockImplementationOnce(() => {
      throw new AuthError(403, "Teachers cannot participate in courses as learners");
    });
    const res = await POST(
      makeReq({ token: "tok", completedLessonIds: ["l1"], quizScores: {} }),
      params,
    );
    expect(res.status).toBe(403);
    expect(prismaMock.lessonProgress.createMany).not.toHaveBeenCalled();
  });

  it("chưa đăng nhập ⇒ 401", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));
    const res = await POST(
      makeReq({ token: "tok", completedLessonIds: ["l1"], quizScores: {} }),
      params,
    );
    expect(res.status).toBe(401);
  });

  it("bỏ id không thuộc khoá này", async () => {
    const res = await POST(
      makeReq({ token: "tok", completedLessonIds: ["ke-la"], quizScores: {} }),
      params,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ data: { migrated: 0 } });
    expect(prismaMock.lessonProgress.createMany).not.toHaveBeenCalled();
  });

  it("payload rác ⇒ 200 với migrated 0, không nổ", async () => {
    const res = await POST(makeReq({ token: "tok", completedLessonIds: "he" }), params);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ data: { migrated: 0 } });
  });

  it("khoá không tồn tại ⇒ 404", async () => {
    prismaMock.course.findUnique.mockResolvedValue(null);
    const res = await POST(
      makeReq({ token: "tok", completedLessonIds: ["l1"], quizScores: {} }),
      params,
    );
    expect(res.status).toBe(404);
  });
});
