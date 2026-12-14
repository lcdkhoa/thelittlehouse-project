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

vi.mock("@/lib/discussion-image", () => ({
  destroyUnreferencedDiscussionImages: vi.fn().mockResolvedValue(undefined),
}));

import { DELETE } from "./route";
import { AuthError, isCourseTeacher, requireAuth } from "@/lib/auth";
import { destroyUnreferencedDiscussionImages } from "@/lib/discussion-image";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedIsCourseTeacher = vi.mocked(isCourseTeacher);
const mockedDestroy = vi.mocked(destroyUnreferencedDiscussionImages);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "msg1" }) };

/** A message row with the nested course-id selection the handler reads. */
function message(
  userId: string,
  over: { parentId?: string | null; fields?: Record<string, string> | null } = {},
) {
  return {
    userId,
    parentId: over.parentId ?? null,
    fields: over.fields ?? null,
    lesson: { module: { course: { id: "c1" } } },
  };
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  prismaMock.discussionMessage.findMany.mockResolvedValue([]);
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
    expect(prismaMock.discussionMessage.findMany).not.toHaveBeenCalled();
    expect(prismaMock.discussionMessage.delete).not.toHaveBeenCalled();
    expect(mockedDestroy).not.toHaveBeenCalled();
  });

  it("returns 404 when the message does not exist", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.discussionMessage.findUnique.mockResolvedValue(null);

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
    expect(prismaMock.discussionMessage.findMany).not.toHaveBeenCalled();
    expect(prismaMock.discussionMessage.delete).not.toHaveBeenCalled();
    expect(mockedDestroy).not.toHaveBeenCalled();
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(401);
  });

  it("học sinh xoá tin gốc có ô của mình ⇒ 403, không gọi delete", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    mockedIsCourseTeacher.mockResolvedValue(false);
    prismaMock.discussionMessage.findUnique.mockResolvedValue(
      message("u1", { fields: { f1: "An" } }),
    );

    const res = await DELETE(makeReq(), params);

    expect(res.status).toBe(403);
    expect(prismaMock.discussionMessage.findMany).not.toHaveBeenCalled();
    expect(prismaMock.discussionMessage.delete).not.toHaveBeenCalled();
    expect(mockedDestroy).not.toHaveBeenCalled();
  });

  it("học sinh xoá reply của mình ⇒ 200", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    mockedIsCourseTeacher.mockResolvedValue(false);
    prismaMock.discussionMessage.findUnique.mockResolvedValue(
      message("u1", { parentId: "m-root" }),
    );
    prismaMock.discussionMessage.delete.mockResolvedValue({ id: "msg1" });

    const res = await DELETE(makeReq(), params);

    expect(res.status).toBe(200);
  });

  it("học sinh xoá tin thường của mình ⇒ 200", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    mockedIsCourseTeacher.mockResolvedValue(false);
    prismaMock.discussionMessage.findUnique.mockResolvedValue(message("u1"));
    prismaMock.discussionMessage.delete.mockResolvedValue({ id: "msg1" });

    const res = await DELETE(makeReq(), params);

    expect(res.status).toBe(200);
  });

  it("chủ khoá (isCourseTeacher) xoá tin có ô ⇒ 200", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher" } as never);
    mockedIsCourseTeacher.mockResolvedValue(true);
    prismaMock.discussionMessage.findUnique.mockResolvedValue(
      message("u-other", { fields: { f1: "An" } }),
    );
    prismaMock.discussionMessage.delete.mockResolvedValue({ id: "msg1" });

    const res = await DELETE(makeReq(), params);

    expect(res.status).toBe(200);
    expect(prismaMock.discussionMessage.delete).toHaveBeenCalled();
  });

  it("admin xoá tin có ô ⇒ 200", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-admin", role: "admin" } as never);
    prismaMock.discussionMessage.findUnique.mockResolvedValue(
      message("u-other", { fields: { f1: "An" } }),
    );
    prismaMock.discussionMessage.delete.mockResolvedValue({ id: "msg1" });

    const res = await DELETE(makeReq(), params);

    expect(res.status).toBe(200);
  });

  it("author deleting a reply with an own image passes that URL to destroyUnreferencedDiscussionImages", async () => {
    const img = "https://res.cloudinary.com/demo/image/upload/v1/discussion/u1/reply.png";
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    mockedIsCourseTeacher.mockResolvedValue(false);
    prismaMock.discussionMessage.findUnique.mockResolvedValue(
      message("u1", { parentId: "m-root" }),
    );
    prismaMock.discussionMessage.findMany.mockResolvedValue([{ imageUrl: img }]);
    prismaMock.discussionMessage.delete.mockResolvedValue({ id: "msg1" });

    const res = await DELETE(makeReq(), params);

    expect(res.status).toBe(200);
    expect(prismaMock.discussionMessage.findMany).toHaveBeenCalledWith({
      where: { OR: [{ id: "msg1" }, { parentId: "msg1" }] },
      select: { imageUrl: true },
    });
    expect(prismaMock.discussionMessage.findMany.mock.invocationCallOrder[0]).toBeLessThan(
      prismaMock.discussionMessage.delete.mock.invocationCallOrder[0],
    );
    expect(mockedDestroy).toHaveBeenCalledWith([img]);
  });

  it.each([
    { label: "owner", user: { id: "u-owner", role: "teacher" }, teacherCheck: true },
    { label: "co-teacher ACCEPTED", user: { id: "u-co", role: "teacher" }, teacherCheck: true },
    { label: "admin", user: { id: "u-admin", role: "admin" }, teacherCheck: false },
  ])(
    "moderator ($label) deleting a top-level message with two image replies passes all three URLs",
    async ({ user, teacherCheck }) => {
      const urls = [
        "https://res.cloudinary.com/demo/image/upload/v1/discussion/u-other/root.png",
        "https://res.cloudinary.com/demo/image/upload/v1/discussion/u-r1/r1.png",
        "https://res.cloudinary.com/demo/image/upload/v1/discussion/u-r2/r2.png",
      ];
      mockedRequireAuth.mockResolvedValue(user as never);
      mockedIsCourseTeacher.mockResolvedValue(teacherCheck);
      prismaMock.discussionMessage.findUnique.mockResolvedValue(message("u-other"));
      prismaMock.discussionMessage.findMany.mockResolvedValue(
        urls.map((imageUrl) => ({ imageUrl })),
      );
      prismaMock.discussionMessage.delete.mockResolvedValue({ id: "msg1" });

      const res = await DELETE(makeReq(), params);

      expect(res.status).toBe(200);
      expect(mockedDestroy).toHaveBeenCalledWith(urls);
    },
  );
});
