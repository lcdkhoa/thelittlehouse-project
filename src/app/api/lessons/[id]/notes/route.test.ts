import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * API-route tests for /api/lessons/[id]/notes (GET/POST). Per-user notes/
 * highlights, gated like lesson content. `@/lib/rate-limit` is left real — it
 * no-ops without Upstash env, so POST proceeds.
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

import { GET, POST } from "./route";
import { AuthError, assertLearner, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedAssertLearner = vi.mocked(assertLearner);
const mockedGetLessonGate = vi.mocked(getLessonGate);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "l1" }) };
const student = { id: "u-student", email: "s@x.com", role: "student" };

function openGate(over: Record<string, unknown> = {}) {
  return {
    courseId: "c1",
    ownerId: "u-owner",
    canView: true,
    isOwnerOrAdmin: false,
    lock: { locked: false },
    type: "READING",
    completionRule: "MANUAL",
    ...over,
  } as never;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/lessons/[id]/notes", () => {
  it("returns the requesting user's own notes", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.lessonNote.findMany.mockResolvedValue([{ id: "n1" }]);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: [{ id: "n1" }] });
    expect(prismaMock.lessonNote.findMany).toHaveBeenCalledWith({
      where: { lessonId: "l1", userId: "u-student" },
      orderBy: { createdAt: "asc" },
    });
  });

  it("returns 403 when the module is locked for a non-owner", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ lock: { locked: true } }));

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
    expect(prismaMock.lessonNote.findMany).not.toHaveBeenCalled();
  });
});

describe("POST /api/lessons/[id]/notes", () => {
  it("creates a highlight on a reading lesson and returns 201", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.lessonNote.count.mockResolvedValue(0);
    prismaMock.lessonNote.create.mockResolvedValue({ id: "n9" });

    const res = await POST(
      makeReq({ body: "note text", anchor: { exact: "highlighted" }, color: "green" }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data.id).toBe("n9");
    expect(prismaMock.lessonNote.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ courseId: "c1", userId: "u-student", color: "green" }),
      }),
    );
  });

  it("rejects a highlight on a VIDEO lesson (400)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ type: "VIDEO" }));

    const res = await POST(makeReq({ body: "x", anchor: { exact: "quote" } }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.lessonNote.create).not.toHaveBeenCalled();
  });

  it("returns 400 when the per-lesson note cap is reached", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    // lesson count over the 200 cap.
    prismaMock.lessonNote.count.mockResolvedValueOnce(200).mockResolvedValueOnce(0);

    const res = await POST(makeReq({ body: "another note" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.lessonNote.create).not.toHaveBeenCalled();
  });

  it("returns 400 on an invalid body (zod — empty note, no anchor)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());

    const res = await POST(makeReq({ body: "" }), params);
    expect(res.status).toBe(400);
  });

  it("blocks a teacher via assertLearner (403)", async () => {
    mockedRequireAuth.mockResolvedValue({ ...student, role: "teacher" } as never);
    mockedAssertLearner.mockImplementation(() => {
      throw new AuthError(403, "Teachers cannot participate in courses as learners");
    });

    const res = await POST(makeReq({ body: "x" }), params);
    expect(res.status).toBe(403);
    expect(mockedGetLessonGate).not.toHaveBeenCalled();
  });
});
