import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for DELETE /api/discussion/[id] — a message is deletable by its author,
 * the course teaching team, or an admin. Mocks prisma + auth; `isCourseTeacher`
 * is mocked to steer the moderation branch.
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
  return { AuthError, requireAuth: vi.fn(), isCourseTeacher: vi.fn() };
});

import { DELETE } from "./route";
import { AuthError, isCourseTeacher, requireAuth } from "@/lib/auth";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedIsCourseTeacher = vi.mocked(isCourseTeacher);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "msg1" }) };

/** A message row with the nested course-id selection the handler reads. */
function message(userId: string) {
  return { userId, lesson: { module: { course: { id: "c1" } } } };
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("DELETE /api/discussion/[id]", () => {
  it("lets the author delete their own message", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.discussionMessage.findUnique.mockResolvedValue(message("u1"));
    prismaMock.discussionMessage.delete.mockResolvedValue({ id: "msg1" });

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { id: "msg1" } });
    expect(prismaMock.discussionMessage.delete).toHaveBeenCalledWith({ where: { id: "msg1" } });
  });

  it("lets the course teaching team moderate someone else's message", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    prismaMock.discussionMessage.findUnique.mockResolvedValue(message("u-other"));
    mockedIsCourseTeacher.mockResolvedValue(true);
    prismaMock.discussionMessage.delete.mockResolvedValue({ id: "msg1" });

    const res = await DELETE(makeReq(), params);

    expect(res.status).toBe(200);
    expect(mockedIsCourseTeacher).toHaveBeenCalledWith("u-teacher", "c1");
    expect(prismaMock.discussionMessage.delete).toHaveBeenCalledOnce();
  });

  it("forbids a non-author, non-teacher (403)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stranger", role: "student" } as never);
    prismaMock.discussionMessage.findUnique.mockResolvedValue(message("u-other"));
    mockedIsCourseTeacher.mockResolvedValue(false);

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.success).toBe(false);
    expect(prismaMock.discussionMessage.delete).not.toHaveBeenCalled();
  });

  it("returns 404 when the message does not exist", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.discussionMessage.findUnique.mockResolvedValue(null);

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
    expect(prismaMock.discussionMessage.delete).not.toHaveBeenCalled();
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(401);
  });
});
