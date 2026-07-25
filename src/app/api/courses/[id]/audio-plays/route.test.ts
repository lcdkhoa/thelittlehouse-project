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
  return { AuthError, requireAuth: vi.fn() };
});
vi.mock("@/lib/course-access", () => ({ getCourseViewAccess: vi.fn() }));

import { GET } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetAccess = vi.mocked(getCourseViewAccess);

function makeReq(search = "?userId=u-student&lessonId=l1"): NextRequest {
  const url = `http://test/api/courses/c1/audio-plays${search}`;
  return { headers: new Headers(), nextUrl: new URL(url), url } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

/** A teacher who may read the report. */
function armTeacher(id = "u-owner", role = "teacher") {
  mockedRequireAuth.mockResolvedValue({ id, role } as never);
  mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: true } as never);
}

function seedLessonAndQuestions() {
  prismaMock.lesson.findFirst.mockResolvedValue({ id: "l1" } as never);
  prismaMock.question.findMany.mockResolvedValue([
    { id: "q1", prompt: "Listen", sortOrder: 0, data: { audioMaxPlays: 3 } },
  ] as never);
  prismaMock.quizAudioPlay.findMany.mockResolvedValue([
    {
      questionId: "q1",
      attemptKey: "",
      plays: 4,
      playedAt: [new Date("2026-07-25T01:00:00Z"), new Date("2026-07-25T01:01:00Z")],
    },
  ] as never);
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/courses/[id]/audio-plays", () => {
  it("returns the per-question timeline for an owner", async () => {
    armTeacher();
    seedLessonAndQuestions();

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.questions).toEqual([
      {
        questionId: "q1",
        prompt: "Listen",
        sortOrder: 0,
        maxPlays: 3,
        entries: [
          {
            attemptKey: "",
            plays: 4,
            exceeded: true,
            playedAt: ["2026-07-25T01:00:00.000Z", "2026-07-25T01:01:00.000Z"],
          },
        ],
      },
    ]);
  });

  it("allows an ACCEPTED co-teacher (resolved as isOwnerOrAdmin)", async () => {
    armTeacher("u-co");
    seedLessonAndQuestions();

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(200);
  });

  it("allows an admin", async () => {
    armTeacher("u-admin", "admin");
    seedLessonAndQuestions();

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(200);
  });

  it("403s an enrolled student — a learner never reads this report", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-student", role: "student" } as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(403);
    expect(prismaMock.quizAudioPlay.findMany).not.toHaveBeenCalled();
  });

  it("403s a pending co-teacher (canView but not isOwnerOrAdmin)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-pending", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(403);
  });

  it("404s an unrelated teacher who cannot view the course", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-other", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ canView: false, isOwnerOrAdmin: false } as never);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(404);
  });

  it("401s a guest", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(401);
  });

  it("404s when the lesson belongs to a different course", async () => {
    armTeacher();
    prismaMock.lesson.findFirst.mockResolvedValue(null as never);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(404);
    expect(prismaMock.question.findMany).not.toHaveBeenCalled();
  });

  it("400s on a missing userId", async () => {
    armTeacher();

    const res = await GET(makeReq("?lessonId=l1"), params);

    expect(res.status).toBe(400);
  });

  it("tolerates a legacy row with an empty timeline", async () => {
    armTeacher();
    prismaMock.lesson.findFirst.mockResolvedValue({ id: "l1" } as never);
    prismaMock.question.findMany.mockResolvedValue([
      { id: "q1", prompt: "Listen", sortOrder: 0, data: { audioMaxPlays: 3 } },
    ] as never);
    prismaMock.quizAudioPlay.findMany.mockResolvedValue([
      { questionId: "q1", attemptKey: "", plays: 2, playedAt: [] },
    ] as never);

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.questions[0].entries[0]).toMatchObject({ plays: 2, exceeded: false });
    expect(body.data.questions[0].entries[0].playedAt).toEqual([]);
  });

  it("lists a budgeted question the learner never played with no entries", async () => {
    armTeacher();
    prismaMock.lesson.findFirst.mockResolvedValue({ id: "l1" } as never);
    prismaMock.question.findMany.mockResolvedValue([
      { id: "q1", prompt: "Listen", sortOrder: 0, data: { audioMaxPlays: 3 } },
    ] as never);
    prismaMock.quizAudioPlay.findMany.mockResolvedValue([] as never);

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.questions[0].entries).toEqual([]);
  });

  it("omits an unlimited question entirely", async () => {
    armTeacher();
    prismaMock.lesson.findFirst.mockResolvedValue({ id: "l1" } as never);
    prismaMock.question.findMany.mockResolvedValue([
      { id: "q1", prompt: "Listen", sortOrder: 0, data: {} },
    ] as never);

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.questions).toEqual([]);
    // No budgeted question ⇒ the counter query never runs.
    expect(prismaMock.quizAudioPlay.findMany).not.toHaveBeenCalled();
  });

  it("scopes the counter query to the requested learner and this lesson's questions", async () => {
    armTeacher();
    seedLessonAndQuestions();

    await GET(makeReq(), params);

    const arg = prismaMock.quizAudioPlay.findMany.mock.calls[0][0] as {
      where: { userId: string; questionId: { in: string[] } };
    };
    expect(arg.where.userId).toBe("u-student");
    expect(arg.where.questionId.in).toEqual(["q1"]);
  });

  it("keeps each attempt's row as its own entry", async () => {
    armTeacher();
    prismaMock.lesson.findFirst.mockResolvedValue({ id: "l1" } as never);
    prismaMock.question.findMany.mockResolvedValue([
      { id: "q1", prompt: "Listen", sortOrder: 0, data: { audioMaxPlays: 3 } },
    ] as never);
    prismaMock.quizAudioPlay.findMany.mockResolvedValue([
      { questionId: "q1", attemptKey: "att_1", plays: 3, playedAt: [] },
      { questionId: "q1", attemptKey: "att_2", plays: 1, playedAt: [] },
    ] as never);

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.questions[0].entries.map((e: { attemptKey: string }) => e.attemptKey)).toEqual(
      ["att_1", "att_2"],
    );
  });
});
