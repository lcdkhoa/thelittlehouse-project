import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * API-route tests for /api/lessons/[id]/discussion (GET/POST). Gated thread;
 * any authenticated viewer may post. Replies must point at a same-lesson root.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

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
import { enforceRateLimit } from "@/lib/rate-limit";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetLessonGate = vi.mocked(getLessonGate);
const mockedEnforceRateLimit = vi.mocked(enforceRateLimit);

function makeReq(
  body?: unknown,
  url = "http://localhost/api/lessons/l1/discussion",
  headers: Record<string, string> = {},
): NextRequest {
  const u = new URL(url);
  return {
    headers: new Headers(headers),
    nextUrl: u,
    url,
    json: async () => body,
  } as unknown as NextRequest;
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

  it("returns 404 when the lesson gate is missing", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: student } as never);
    mockedGetLessonGate.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("returns 404 when the viewer cannot view the lesson", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: student } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ canView: false }));

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("500s when the DB read fails", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: student } as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.discussionMessage.findMany.mockRejectedValue(new Error("db down"));

    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(500);
    expect(body.success).toBe(false);
  });

  it("shapes a message from a deleted/anonymous author with author: null", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: student } as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.discussionMessage.findMany.mockResolvedValue([
      { ...dbMessage, userId: null, user: null },
    ]);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data[0].author).toBeNull();
    expect(body.data[0].userId).toBeNull();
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

  it("rejects a reply whose parentId does not exist (400)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.discussionMessage.findUnique.mockResolvedValue(null);

    const res = await POST(makeReq({ body: "reply", parentId: "missing" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.discussionMessage.create).not.toHaveBeenCalled();
  });

  it("rejects a reply-to-a-reply (nested thread stays one level deep, 400)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.discussionMessage.findUnique.mockResolvedValue({
      lessonId: "l1",
      parentId: "p0", // the target is itself a reply
    });

    const res = await POST(makeReq({ body: "reply", parentId: "p1" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.discussionMessage.create).not.toHaveBeenCalled();
  });

  it("creates a valid one-level reply and includes an imageUrl when provided", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.discussionMessage.findUnique.mockResolvedValue({
      lessonId: "l1",
      parentId: null,
    });
    prismaMock.discussionMessage.create.mockResolvedValue({
      ...dbMessage,
      id: "m2",
      parentId: "p1",
      imageUrl: "https://cdn.example.com/x.png",
    });

    const res = await POST(
      makeReq({ body: "reply", parentId: "p1", imageUrl: "https://cdn.example.com/x.png" }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data.parentId).toBe("p1");
    expect(prismaMock.discussionMessage.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          parentId: "p1",
          imageUrl: "https://cdn.example.com/x.png",
        }),
      }),
    );
  });

  it("returns 404 when the lesson gate is missing", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(null);

    const res = await POST(makeReq({ body: "hi" }), params);
    expect(res.status).toBe(404);
  });

  it("returns 404 when the poster cannot view the lesson", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ canView: false }));

    const res = await POST(makeReq({ body: "hi" }), params);
    expect(res.status).toBe(404);
  });

  it("returns 403 when the module is locked for a non-owner", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ lock: { locked: true } }));

    const res = await POST(makeReq({ body: "hi" }), params);
    expect(res.status).toBe(403);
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

  describe("Guest mode (D-443 #4)", () => {
    it("returns anonymous-shaped messages without userId, name, image, or email in JSON payload", async () => {
      mockedGetAuthContext.mockResolvedValue({ user: null } as never);
      mockedGetLessonGate.mockResolvedValue(openGate());
      prismaMock.discussionMessage.findMany.mockResolvedValue([
        {
          id: "m1",
          body: "Hello class",
          imageUrl: null,
          parentId: null,
          createdAt: new Date("2026-02-01"),
          user: { role: "student" },
        } as never,
        {
          id: "m2",
          body: "Hello student",
          imageUrl: "https://img.example/1.png",
          parentId: "m1",
          createdAt: new Date("2026-02-01T01:00:00Z"),
          user: { role: "teacher" },
        } as never,
      ]);

      const res = await GET(
        makeReq(undefined, "http://localhost/api/lessons/l1/discussion?share=valid-token", {
          "x-forwarded-for": "198.51.100.5",
        }),
        params,
      );
      const jsonText = await res.text();
      const body = JSON.parse(jsonText);

      expect(res.status).toBe(200);
      expect(body.success).toBe(true);
      expect(body.data).toHaveLength(2);

      // Verify guest shape: only author.role ("STUDENT" / "TEACHER")
      expect(body.data[0].author).toEqual({ role: "STUDENT" });
      expect(body.data[1].author).toEqual({ role: "TEACHER" });

      // Scan entire JSON text: must NOT contain personal identifiers or sensitive keys
      expect(jsonText).not.toContain('"userId"');
      expect(jsonText).not.toContain('"name"');
      expect(jsonText).not.toContain('"email"');
      expect(jsonText).not.toContain('"image"'); // note: imageUrl is a field of message, not user avatar "image"

      // Rate limit check
      expect(mockedEnforceRateLimit).toHaveBeenCalledWith(
        "guest-discussion:198.51.100.5",
        expect.objectContaining({ name: "discussion", limit: 60, windowSec: 60 }),
      );

      // Verify NO DB writes occurred
      expect(prismaMock.discussionMessage.create).not.toHaveBeenCalled();
      expect(prismaMock.discussionMessage.update).not.toHaveBeenCalled();
      expect(prismaMock.discussionMessage.delete).not.toHaveBeenCalled();
    });

    // ── Đợt 4 (D-444): Người xem không phiên chỉ xem bài học thử hoặc có share ──
    it("khách không token + bài học thử: 200 shapeGuest, rate limit IP, không ghi DB", async () => {
      mockedGetAuthContext.mockResolvedValue({ user: null } as never);
      mockedGetLessonGate.mockResolvedValue(openGate({ canView: true }));
      prismaMock.discussionMessage.findMany.mockResolvedValue([dbMessage]);

      const req = makeReq();
      req.headers.set("x-forwarded-for", "198.51.100.99");
      const res = await GET(req, params);
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data[0].author).toEqual({ role: "STUDENT" });
      expect(mockedEnforceRateLimit).toHaveBeenCalledWith(
        "guest-discussion:198.51.100.99",
        expect.objectContaining({ name: "discussion", limit: 60, windowSec: 60 }),
      );
      expect(mockedGetLessonGate).toHaveBeenCalledWith("l1", null, {
        guestToken: undefined,
      });
      expect(prismaMock.discussionMessage.create).not.toHaveBeenCalled();
      expect(prismaMock.discussionMessage.update).not.toHaveBeenCalled();
      expect(prismaMock.discussionMessage.delete).not.toHaveBeenCalled();
    });

    it("khách không token + bài thứ hai PUBLIC: 404 bị từ chối", async () => {
      mockedGetAuthContext.mockResolvedValue({ user: null } as never);
      mockedGetLessonGate.mockResolvedValue(openGate({ canView: false }));

      const res = await GET(makeReq(), params);
      expect(res.status).toBe(404);
    });

    it("khách share hợp lệ + bài thứ hai PUBLIC: 200 shapeGuest", async () => {
      mockedGetAuthContext.mockResolvedValue({ user: null } as never);
      mockedGetLessonGate.mockResolvedValue(openGate({ canView: true }));
      prismaMock.discussionMessage.findMany.mockResolvedValue([dbMessage]);

      const res = await GET(
        makeReq(undefined, "http://localhost/api/lessons/l1/discussion?share=valid-tok"),
        params,
      );
      const body = await res.json();
      expect(res.status).toBe(200);
      expect(body.data[0].author).toEqual({ role: "STUDENT" });
      expect(mockedGetLessonGate).toHaveBeenCalledWith("l1", null, {
        guestToken: "valid-tok",
      });
    });

    it("học sinh ghi danh: 200 như cũ, full author, không gọi rate limit khách", async () => {
      mockedGetAuthContext.mockResolvedValue({ user: student } as never);
      mockedGetLessonGate.mockResolvedValue(openGate({ canView: true }));
      prismaMock.discussionMessage.findMany.mockResolvedValue([dbMessage]);

      const res = await GET(makeReq(), params);
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data[0].author).toEqual({ name: "Stu", role: "student", image: null });
      expect(mockedEnforceRateLimit).not.toHaveBeenCalled();
    });

    it("ẩn danh không token trên khoá PUBLIC trả shapeGuest không chứa thông tin cá nhân (D-443 M2)", async () => {
      mockedGetAuthContext.mockResolvedValue({ user: null } as never);
      mockedGetLessonGate.mockResolvedValue(openGate());
      prismaMock.discussionMessage.findMany.mockResolvedValue([
        {
          id: "m1",
          body: "Hello publicly",
          imageUrl: null,
          parentId: null,
          createdAt: new Date("2026-02-01T00:00:00Z"),
          user: {
            id: "u-student",
            name: "Leaky Student",
            email: "leak@example.com",
            image: "https://img/avatar.png",
            role: "student",
          },
        } as never,
      ]);

      const res = await GET(
        makeReq(undefined, "http://localhost/api/lessons/l1/discussion"),
        params,
      );
      const jsonText = await res.text();
      const body = JSON.parse(jsonText);

      expect(res.status).toBe(200);
      expect(body.success).toBe(true);
      expect(body.data[0].author).toEqual({ role: "STUDENT" });
      expect(jsonText).not.toContain('"userId"');
      expect(jsonText).not.toContain('"name"');
      expect(jsonText).not.toContain('"email"');
      expect(jsonText).not.toContain('"image"');
    });

    it("returns 404 when guest share token fails gate", async () => {
      mockedGetAuthContext.mockResolvedValue({ user: null } as never);
      mockedGetLessonGate.mockResolvedValue(null);

      const res = await GET(
        makeReq(undefined, "http://localhost/api/lessons/l1/discussion?share=bad-token"),
        params,
      );
      expect(res.status).toBe(404);
    });

    it("does not rate limit or anonymize when an authenticated user provides share token", async () => {
      mockedGetAuthContext.mockResolvedValue({ user: student } as never);
      mockedGetLessonGate.mockResolvedValue(openGate());
      prismaMock.discussionMessage.findMany.mockResolvedValue([dbMessage]);

      const res = await GET(
        makeReq(undefined, "http://localhost/api/lessons/l1/discussion?share=token"),
        params,
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data[0].author).toEqual({ name: "Stu", image: null, role: "student" });
      expect(mockedEnforceRateLimit).not.toHaveBeenCalled();
    });

    it("rejects guest POST with 401", async () => {
      mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

      const res = await POST(
        makeReq(
          { body: "guest trying to post" },
          "http://localhost/api/lessons/l1/discussion?share=token",
        ),
        params,
      );
      expect(res.status).toBe(401);
      expect(prismaMock.discussionMessage.create).not.toHaveBeenCalled();
    });
  });
});
