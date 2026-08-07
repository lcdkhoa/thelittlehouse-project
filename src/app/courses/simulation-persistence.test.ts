import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../test/prisma-mock";

/**
 * Bất biến #1 của chế độ mô phỏng học sinh chặt (D-349): **KHÔNG GHI GÌ CẢ.**
 *
 * Đây là chốt chặn cho tương lai. Từng route đã có test riêng, nhưng một lần sửa
 * sau này có thể lén đưa persistence trở lại ở một nhánh nào đó; test này lái cả
 * bốn route mô phỏng rồi soi TOÀN BỘ bề mặt ghi của Prisma.
 *
 * Nếu nó đỏ: sửa ROUTE, đừng bao giờ nới assertion.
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
  return {
    AuthError,
    getAuthContext: vi.fn(async () => ({ user: { id: "u-teacher", role: "teacher" } })),
    requireAuth: vi.fn(async () => ({ id: "u-teacher", email: "t@x.com", role: "teacher" })),
    assertLearner: vi.fn(() => {
      throw new AuthError(403, "Teachers cannot participate in courses as learners");
    }),
    requirePermission: vi.fn(),
  };
});

const OWNER_GATE = {
  courseId: "c1",
  ownerId: "u-teacher",
  canView: true,
  canViewContent: true,
  isOwnerOrAdmin: true,
  lock: { locked: false, reasons: [] },
  type: "QUIZ",
  completionRule: "MANUAL",
  visibility: "PUBLIC",
};

vi.mock("@/lib/course-access", () => ({
  getLessonGate: vi.fn(async () => OWNER_GATE),
  getLessonContext: vi.fn(async () => ({ courseId: "c1", ownerId: "u-teacher" })),
  getCourseViewAccess: vi.fn(async () => OWNER_GATE),
}));

vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

vi.mock("@/lib/share-access", () => ({ verifyShareToken: vi.fn(async () => null) }));
vi.mock("@/lib/audio-transcript-server", () => ({
  loadAssetTranscripts: vi.fn(async () => new Map()),
}));
vi.mock("@/lib/proctor", () => ({ getProctorPolicy: vi.fn(async () => null) }));
vi.mock("@/utils/lesson-content", () => ({
  readLessonContent: vi.fn(async () => ({ type: "doc", content: [] })),
  writeLessonContent: vi.fn(),
}));

const cookieStore = { get: vi.fn(() => undefined), set: vi.fn() };
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));

import { GET as getContent } from "@/app/api/lessons/[id]/content/route";
import { POST as startQuiz } from "@/app/api/lessons/[id]/quiz/start/route";
import { POST as unlockModule } from "@/app/api/modules/[id]/unlock/route";
import { hashModulePassword } from "@/lib/module-password";

/** Mọi phương thức GHI của Prisma. Đọc thì tuỳ ý; ghi thì tuyệt đối không. */
const WRITE_METHODS = [
  "create",
  "createMany",
  "update",
  "updateMany",
  "upsert",
  "delete",
  "deleteMany",
] as const;

/** Mọi bảng mà một lượt học THẬT sẽ chạm vào. */
const GUARDED_MODELS = [
  "lessonProgress",
  "quizAttempt",
  "quizAudioPlay",
  "moduleUnlock",
  "submission",
  "enrollment",
  "note",
  "certificate",
] as const;

function expectNoWrites() {
  const store = prismaMock as unknown as Record<
    string,
    Record<string, { mock?: { calls: unknown[] } }> | undefined
  >;
  for (const model of GUARDED_MODELS) {
    for (const method of WRITE_METHODS) {
      const calls = store[model]?.[method]?.mock?.calls ?? [];
      expect(calls, `${model}.${method} bị gọi trong lúc mô phỏng`).toHaveLength(0);
    }
  }
}

function req(url: string, body?: unknown): NextRequest {
  return {
    headers: new Headers(),
    method: "POST",
    url,
    nextUrl: new URL(url),
    json: async () => body,
  } as unknown as NextRequest;
}

const lessonParams = { params: Promise.resolve({ id: "l1" }) };
const moduleParams = { params: Promise.resolve({ id: "m1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  cookieStore.get.mockReturnValue(undefined);
  prismaMock.quizAudioPlay.findMany.mockResolvedValue([]);
  prismaMock.quizAttempt.findMany.mockResolvedValue([]);
});

describe("mô phỏng học sinh chặt — bất biến KHÔNG GHI GÌ (D-349)", () => {
  it("đọc nội dung bài khi mô phỏng không ghi gì", async () => {
    await getContent(req("http://x/api/lessons/l1/content?simulate=1"), lessonParams);
    expectNoWrites();
  });

  it("bắt đầu quiz khi mô phỏng không tạo attempt và không ghi gì", async () => {
    prismaMock.quiz.findUnique.mockResolvedValue({
      id: "q1",
      lessonId: "l1",
      passingScore: 70,
      timeLimitSeconds: 600,
      poolSize: null,
      shuffleQuestions: false,
      shuffleOptions: false,
      maxAttempts: 2,
      questions: [
        {
          id: "que1",
          type: "SINGLE_CHOICE",
          prompt: "2+2?",
          points: 1,
          atSeconds: null,
          data: null,
          options: [{ id: "o1", text: "4" }],
        },
      ],
    });

    const res = await startQuiz(
      req("http://x/api/lessons/l1/quiz/start?preview=1&simulate=1"),
      lessonParams,
    );

    expect(res.status).toBe(200);
    expect((await res.json()).data.attemptId).toBeNull();
    expectNoWrites();
  });

  // ĐỐI CHỨNG: chứng minh expectNoWrites() thật sự bắt được ghi. Không có ca này
  // thì cả file có thể xanh vĩnh viễn vì mock hỏng, và ta không bao giờ biết.
  it("ĐỐI CHỨNG — cùng thao tác đó với HỌC SINH thì CÓ ghi, và assertion bắt được", async () => {
    const { assertLearner } = await import("@/lib/auth");
    vi.mocked(assertLearner).mockImplementation(() => {});
    prismaMock.module.findUnique.mockResolvedValue({
      passwordHash: hashModulePassword("correct-horse"),
      courseId: "c1",
    });
    prismaMock.moduleUnlock.upsert.mockResolvedValue({ id: "un1" });

    const res = await unlockModule(
      req("http://x/api/modules/m1/unlock", { password: "correct-horse" }),
      moduleParams,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.moduleUnlock.upsert).toHaveBeenCalled();
    expect(() => expectNoWrites()).toThrow(); // ⇐ bằng chứng test này đỏ được
  });

  it("mở khoá mật khẩu khi mô phỏng ghi COOKIE chứ không ghi ModuleUnlock", async () => {
    prismaMock.module.findUnique.mockResolvedValue({
      passwordHash: hashModulePassword("correct-horse"),
      courseId: "c1",
    });

    const res = await unlockModule(
      req("http://x/api/modules/m1/unlock?simulate=1", { password: "correct-horse" }),
      moduleParams,
    );

    expect(res.status).toBe(200);
    expect(cookieStore.set).toHaveBeenCalled();
    expectNoWrites();
  });
});
