import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * API-route tests for /api/lessons/[id]/discussion (GET/POST). Gated thread;
 * any authenticated viewer may post. Replies must point at a same-lesson root.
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
  return { AuthError, getAuthContext: vi.fn(), requireAuth: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getLessonGate: vi.fn() }));

import { GET, POST } from "./route";
import { AuthError, getAuthContext, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedRequireAuth = vi.mocked(requireAuth);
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
    type: "DISCUSSION",
    completionRule: "MANUAL",
    ...over,
  } as never;
}

const dbMessage = {
  id: "m1",
  body: "hi",
  imageUrl: null,
  parentId: null,
  createdAt: new Date("2026-01-01"),
  userId: "u-student",
  user: { id: "u-student", name: "Stu", image: null, role: "student" },
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/lessons/[id]/discussion", () => {
  it("returns the shaped thread", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: student } as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.discussionMessage.findMany.mockResolvedValue([dbMessage]);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data[0]).toMatchObject({
      id: "m1",
      body: "hi",
      author: { name: "Stu", role: "student" },
    });
  });

  it("returns 403 when locked for a non-owner", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: student } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ lock: { locked: true } }));

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
  });
});

describe("POST /api/lessons/[id]/discussion", () => {
  it("creates a top-level message and returns 201", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.discussionMessage.create.mockResolvedValue(dbMessage);

    const res = await POST(makeReq({ body: "hi" }), params);
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data.id).toBe("m1");
    expect(prismaMock.discussionMessage.create).toHaveBeenCalled();
  });

  it("rejects a reply whose parent is in another lesson (400)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.discussionMessage.findUnique.mockResolvedValue({
      lessonId: "OTHER",
      parentId: null,
    });

    const res = await POST(makeReq({ body: "reply", parentId: "p1" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.discussionMessage.create).not.toHaveBeenCalled();
  });

  it("returns 400 on an empty message with no image (zod)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());

    const res = await POST(makeReq({ body: "" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.discussionMessage.create).not.toHaveBeenCalled();
  });

  it("maps an AuthError from requireAuth to 401", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await POST(makeReq({ body: "hi" }), params);
    expect(res.status).toBe(401);
  });
});
