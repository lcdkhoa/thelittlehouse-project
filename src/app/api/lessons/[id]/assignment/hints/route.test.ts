import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

/**
 * GET /api/lessons/[id]/assignment/hints — sample answers + explanations for
 * multi-question writing assignments. Gated on module unlock and hint-unlock rules.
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
  const requireAuth = vi.fn();
  const getAuthContext = vi.fn(async () => {
    try {
      const user = await requireAuth();
      return { user: user ?? null };
    } catch {
      return { user: null };
    }
  });
  return { AuthError, requireAuth, getAuthContext };
});

vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getLessonGate: vi.fn() }));

import { GET } from "./route";
import { requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { enforceRateLimit } from "@/lib/rate-limit";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetLessonGate = vi.mocked(getLessonGate);
const mockedEnforceRateLimit = vi.mocked(enforceRateLimit);

const params = { params: Promise.resolve({ id: "l1" }) };

const sampleQuestions = [
  { id: "q1", prompt: "P", inputKind: "SHORT", maxPoints: 5, sample: "secret", explanation: "why" },
];

function makeReq(
  url = "http://localhost/api/lessons/l1/assignment/hints",
  headers: Record<string, string> = {},
): NextRequest {
  const u = new URL(url);
  return {
    headers: new Headers(headers),
    nextUrl: u,
    url,
  } as unknown as NextRequest;
}

function openGate(over: Record<string, unknown> = {}) {
  return {
    courseId: "c1",
    ownerId: "u-owner",
    canView: true,
    isOwnerOrAdmin: false,
    lock: { locked: false },
    ...over,
  } as never;
}

function assignment(over: Record<string, unknown> = {}) {
  return {
    id: "a1",
    lessonId: "l1",
    questions: sampleQuestions,
    dueAt: null,
    allowLate: true,
    ...over,
  };
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue({ id: "u-student" } as never);
});

describe("GET /api/lessons/[id]/assignment/hints", () => {
  it("locks hints for a student with no submission while due is open", async () => {
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    prismaMock.submission.findUnique.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ available: true, locked: true, hints: [] });
  });

  it("unlocks hints for a student who has submitted", async () => {
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    prismaMock.submission.findUnique.mockResolvedValue({ id: "s1" });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({
      available: true,
      locked: false,
      hints: [
        {
          questionId: "q1",
          prompt: "P",
          sample: "secret",
          explanation: "why",
        },
      ],
    });
  });

  // Review #8: `hint` (D-420) is PUBLIC and shown before submitting; this route
  // serves the SECRET answer key (`sample`/`explanation`). Same word, opposite
  // secrecy — these pin that the two never mix.
  it("review #8: a question with only a public `hint` does not make the answer key available", async () => {
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.assignment.findUnique.mockResolvedValue(
      assignment({
        questions: [{ id: "q1", prompt: "P", inputKind: "SHORT", maxPoints: 5, hint: "Gợi ý" }],
      }),
    );

    const body = await (await GET(makeReq(), params)).json();
    expect(body.data).toEqual({ available: false, locked: true, hints: [] });
  });

  it("review #8: an unlocked answer key carries sample/explanation only, never the public `hint`", async () => {
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.assignment.findUnique.mockResolvedValue(
      assignment({ questions: [{ ...sampleQuestions[0], hint: "Gợi ý" }] }),
    );
    prismaMock.submission.findUnique.mockResolvedValue({ id: "s1" });

    const body = await (await GET(makeReq(), params)).json();
    expect(body.data.hints).toEqual([
      { questionId: "q1", prompt: "P", sample: "secret", explanation: "why" },
    ]);
  });

  it("unlocks for teacher/owner without a submission lookup", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher" } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ isOwnerOrAdmin: true }));
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.locked).toBe(false);
    expect(body.data.hints[0]).toMatchObject({ sample: "secret", explanation: "why" });
    expect(prismaMock.submission.findUnique).not.toHaveBeenCalled();
  });

  it("returns unavailable when there is no assignment or no hint-bearing questions", async () => {
    mockedGetLessonGate.mockResolvedValue(openGate());

    prismaMock.assignment.findUnique.mockResolvedValue(null);
    let res = await GET(makeReq(), params);
    let body = await res.json();
    expect(body.data).toEqual({ available: false, locked: true, hints: [] });

    prismaMock.assignment.findUnique.mockResolvedValue(
      assignment({
        questions: [{ id: "q1", prompt: "P", inputKind: "SHORT", maxPoints: 5 }],
      }),
    );
    res = await GET(makeReq(), params);
    body = await res.json();
    expect(body.data).toEqual({ available: false, locked: true, hints: [] });
  });

  it("returns 403 when the module is locked for a non-owner", async () => {
    mockedGetLessonGate.mockResolvedValue(
      openGate({ isOwnerOrAdmin: false, lock: { locked: true } }),
    );

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("returns 404 when the gate is missing or canView is false", async () => {
    mockedGetLessonGate.mockResolvedValue(null);

    let res = await GET(makeReq(), params);
    expect(res.status).toBe(404);

    mockedGetLessonGate.mockResolvedValue(openGate({ canView: false }));
    res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("unlocks for a student without submission when submissions are permanently closed", async () => {
    mockedGetLessonGate.mockResolvedValue(openGate());
    const pastDue = new Date("2020-01-01T00:00:00.000Z");
    prismaMock.assignment.findUnique.mockResolvedValue(
      assignment({ dueAt: pastDue, allowLate: false }),
    );
    prismaMock.submission.findUnique.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.locked).toBe(false);
    expect(body.data.hints[0]).toMatchObject({ sample: "secret", explanation: "why" });
  });

  it("P3-2: lớp gia hạn ⇒ đáp án mẫu vẫn khoá dù hạn khoá đã qua", async () => {
    mockedGetLessonGate.mockResolvedValue(
      openGate({
        lessonOverride: {
          windowSet: false,
          availableFrom: null,
          availableUntil: null,
          dueSet: true,
          dueAt: new Date("2999-01-01T00:00:00.000Z"),
          passwordSet: false,
          passwordHash: null,
        },
      }),
    );
    prismaMock.assignment.findUnique.mockResolvedValue(
      assignment({ dueAt: new Date("2020-01-01T00:00:00.000Z"), allowLate: false }),
    );
    prismaMock.submission.findUnique.mockResolvedValue(null);
    const body = await (await GET(makeReq(), params)).json();
    expect(body.data.locked).toBe(true);
  });

  describe("Guest mode (D-443 #3, D-444)", () => {
    it("trial guest without token on trial lesson: locks hints if deadline not passed, rate limit IP, NO DB writes", async () => {
      mockedRequireAuth.mockRejectedValue(new Error("unauthorized"));
      mockedGetLessonGate.mockResolvedValue(openGate()); // canView: true (trial lesson)
      prismaMock.assignment.findUnique.mockResolvedValue(
        assignment({ dueAt: new Date("2999-01-01"), allowLate: false }),
      );

      const res = await GET(
        makeReq("http://localhost/api/lessons/l1/assignment/hints", {
          "x-forwarded-for": "203.0.113.1",
        }),
        params,
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data).toEqual({ available: true, locked: true, hints: [] });
      expect(mockedEnforceRateLimit).toHaveBeenCalledWith(
        "guest-hints:203.0.113.1",
        expect.objectContaining({ name: "hints", limit: 60, windowSec: 60 }),
      );
      // Ensure no submission query or DB write
      expect(prismaMock.submission.findUnique).not.toHaveBeenCalled();
      expect(prismaMock.submission.create).not.toHaveBeenCalled();
    });

    it("returns 401 when unauthenticated and without share token on non-trial lesson (canView: false)", async () => {
      mockedRequireAuth.mockRejectedValue(new Error("unauthorized"));
      mockedGetLessonGate.mockResolvedValue(openGate({ canView: false }));

      const res = await GET(makeReq(), params);
      expect(res.status).toBe(401);
    });

    it("locks hints for guest when deadline has not passed or late submissions allowed", async () => {
      mockedRequireAuth.mockRejectedValue(new Error("unauthorized"));
      mockedGetLessonGate.mockResolvedValue(openGate());
      prismaMock.assignment.findUnique.mockResolvedValue(
        assignment({ dueAt: new Date("2999-01-01"), allowLate: false }),
      );

      const res = await GET(
        makeReq("http://localhost/api/lessons/l1/assignment/hints?share=valid-token", {
          "x-forwarded-for": "203.0.113.1",
        }),
        params,
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data).toEqual({ available: true, locked: true, hints: [] });
      expect(mockedEnforceRateLimit).toHaveBeenCalledWith(
        "guest-hints:203.0.113.1",
        expect.objectContaining({ name: "hints", limit: 60, windowSec: 60 }),
      );
      // Ensure no submission query or DB write
      expect(prismaMock.submission.findUnique).not.toHaveBeenCalled();
      expect(prismaMock.submission.create).not.toHaveBeenCalled();
    });

    it("unlocks hints for guest when past dueAt and late submissions not allowed", async () => {
      mockedRequireAuth.mockRejectedValue(new Error("unauthorized"));
      mockedGetLessonGate.mockResolvedValue(openGate());
      prismaMock.assignment.findUnique.mockResolvedValue(
        assignment({ dueAt: new Date("2020-01-01"), allowLate: false }),
      );

      const res = await GET(
        makeReq("http://localhost/api/lessons/l1/assignment/hints?share=valid-token"),
        params,
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.locked).toBe(false);
      expect(body.data.hints).toEqual([
        {
          questionId: "q1",
          prompt: "P",
          sample: "secret",
          explanation: "why",
        },
      ]);
      expect(prismaMock.submission.findUnique).not.toHaveBeenCalled();
    });

    it("does not upgrade an authenticated user passing a share token", async () => {
      mockedRequireAuth.mockResolvedValue({ id: "u-student" } as never);
      mockedGetLessonGate.mockResolvedValue(openGate());
      prismaMock.assignment.findUnique.mockResolvedValue(
        assignment({ dueAt: new Date("2020-01-01"), allowLate: false }),
      );
      prismaMock.submission.findUnique.mockResolvedValue(null);

      // Authenticated student with no submission: if deadline has passed & allowLate=false,
      // hintsUnlocked returns true because it's permanently closed.
      // But rate limit should NOT be called for authenticated user!
      const res = await GET(
        makeReq("http://localhost/api/lessons/l1/assignment/hints?share=token"),
        params,
      );
      expect(res.status).toBe(200);
      expect(mockedEnforceRateLimit).not.toHaveBeenCalled();
    });
  });
});
