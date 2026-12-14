import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  const getAuthContext = vi.fn();
  const requireAuth = vi.fn(async (req) => {
    const ctx = await getAuthContext(req);
    if (!ctx?.user) throw new AuthError(401, "Authentication required");
    return ctx.user;
  });
  return { AuthError, getAuthContext, requireAuth };
});

vi.mock("@/lib/course-access", () => ({ getLessonGate: vi.fn() }));

import { GET, POST } from "./route";
import { AuthError, getAuthContext, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetLessonGate = vi.mocked(getLessonGate);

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
  fields: null,
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "demo");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/lessons/[id]/discussion", () => {
  it("không phiên + ?share=<token hợp lệ> ⇒ 401, body không có dữ liệu bài", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ canView: true }));
    prismaMock.discussionMessage.findMany.mockResolvedValue([dbMessage]);

    const res = await GET(
      makeReq(undefined, "http://localhost/api/lessons/l1/discussion?share=valid-tok"),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.data).toBeUndefined();
  });
  it("returns the shaped thread", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: student } as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.discussionMessage.findMany.mockResolvedValue([dbMessage]);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.fields).toEqual([]);
    expect(body.data.messages[0]).toMatchObject({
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
    expect(body.data.messages[0].author).toBeNull();
    expect(body.data.messages[0].userId).toBeNull();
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
    const ownImg =
      "https://res.cloudinary.com/demo/image/upload/v1/discussion/u-student/1700000000000-abcd1234.png";
    prismaMock.discussionMessage.create.mockResolvedValue({
      ...dbMessage,
      id: "m2",
      parentId: "p1",
      imageUrl: ownImg,
    });

    const res = await POST(makeReq({ body: "reply", parentId: "p1", imageUrl: ownImg }), params);
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data.parentId).toBe("p1");
    expect(prismaMock.discussionMessage.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          parentId: "p1",
          imageUrl: ownImg,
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
});

describe("POST /api/lessons/[id]/discussion — bài có ô (§7)", () => {
  const declared = [
    { id: "f1", label: "Tên", kind: "TEXT" },
    { id: "f2", label: "Tuổi", kind: "NUMBER" },
  ];

  it("học sinh thiếu ô ⇒ 400, field = id ô", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.lesson.findUnique.mockResolvedValue({ discussionFields: declared });

    const res = await POST(makeReq({ body: "", fields: { f2: "abc" } }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.field).toBe("f1");
    expect(prismaMock.discussionMessage.create).not.toHaveBeenCalled();
  });

  it("học sinh đủ ô ⇒ 201, body ghép nhãn + giá trị, NUMBER là số", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.lesson.findUnique.mockResolvedValue({ discussionFields: declared });
    prismaMock.discussionMessage.create.mockResolvedValue({
      ...dbMessage,
      body: "Tên: An\nTuổi: 20",
      fields: { f1: "An", f2: 20 },
    });

    const res = await POST(makeReq({ body: "", fields: { f1: " An ", f2: "20" } }), params);

    expect(res.status).toBe(201);
    expect(prismaMock.discussionMessage.create.mock.calls[0][0].data).toMatchObject({
      body: "Tên: An\nTuổi: 20",
      fields: { f1: "An", f2: 20 },
      parentId: null,
    });
  });

  it("reply trong bài có ô ⇒ chữ tự do, không lưu fields", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.discussionMessage.findUnique.mockResolvedValue({ lessonId: "l1", parentId: null });
    prismaMock.lesson.findUnique.mockResolvedValue({ discussionFields: declared });
    prismaMock.discussionMessage.create.mockResolvedValue({
      ...dbMessage,
      id: "m2",
      parentId: "m1",
    });

    const res = await POST(
      makeReq({ body: "trả lời", parentId: "m1", fields: { f1: "x" } }),
      params,
    );

    expect(res.status).toBe(201);
    expect(prismaMock.discussionMessage.create.mock.calls[0][0].data).not.toHaveProperty("fields");
  });

  it("chủ khoá / co-teacher (isOwnerOrAdmin) đăng gốc chữ tự do ⇒ 201, fields bỏ qua", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher" } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ isOwnerOrAdmin: true }));
    prismaMock.lesson.findUnique.mockResolvedValue({ discussionFields: declared });
    prismaMock.discussionMessage.create.mockResolvedValue({ ...dbMessage, userId: "u-owner" });

    const res = await POST(makeReq({ body: "Thông báo", fields: { f1: "x" } }), params);

    expect(res.status).toBe(201);
    expect(prismaMock.discussionMessage.create.mock.calls[0][0].data).not.toHaveProperty("fields");
  });

  it("admin đăng gốc chữ tự do ⇒ 201", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-admin", role: "admin" } as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.lesson.findUnique.mockResolvedValue({ discussionFields: declared });
    prismaMock.discussionMessage.create.mockResolvedValue(dbMessage);

    const res = await POST(makeReq({ body: "Ghim", fields: { f1: "x" } }), params);

    expect(res.status).toBe(201);
    expect(prismaMock.discussionMessage.create.mock.calls[0][0].data).not.toHaveProperty("fields");
  });

  it("bài thường gửi kèm fields ⇒ fields bị bỏ qua", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.lesson.findUnique.mockResolvedValue({ discussionFields: null });
    prismaMock.discussionMessage.create.mockResolvedValue(dbMessage);

    const res = await POST(makeReq({ body: "hi", fields: { f1: "x" } }), params);

    expect(res.status).toBe(201);
    expect(prismaMock.discussionMessage.create.mock.calls[0][0].data).not.toHaveProperty("fields");
  });

  it("bài thường: body rỗng chỉ kèm fields ⇒ 400, không tạo tin", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.lesson.findUnique.mockResolvedValue({ discussionFields: null });
    prismaMock.discussionMessage.create.mockResolvedValue(dbMessage);

    const res = await POST(makeReq({ fields: { a: "x" } }), params);

    expect(res.status).toBe(400);
    expect(prismaMock.discussionMessage.create).not.toHaveBeenCalled();
  });

  it.each([
    ["foreign Cloudinary URL", "https://res.cloudinary.com/demo/image/upload/v1/courses/c1/x.png"],
    [
      "another user's discussion image",
      "https://res.cloudinary.com/demo/image/upload/v1/discussion/u-other/x.png",
    ],
    [
      "legacy discussion image without user segment",
      "https://res.cloudinary.com/demo/image/upload/v1/discussion/123-x.png",
    ],
    ["non-Cloudinary URL", "https://cdn.example.com/x.png"],
  ])("rejects %s with 400 field imageUrl and does not create", async (_label, imageUrl) => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());

    const res = await POST(makeReq({ body: "hi", parentId: "p1", imageUrl }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.field).toBe("imageUrl");
    expect(prismaMock.discussionMessage.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.discussionMessage.create).not.toHaveBeenCalled();
  });

  it("rejects foreign imageUrl for admin as well", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-admin", role: "admin" } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ isOwnerOrAdmin: true }));

    const res = await POST(
      makeReq({
        body: "hi",
        imageUrl: "https://res.cloudinary.com/demo/image/upload/v1/discussion/u-student/x.png",
      }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.field).toBe("imageUrl");
    expect(prismaMock.discussionMessage.create).not.toHaveBeenCalled();
  });

  it("allows own discussion image in structured post", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.lesson.findUnique.mockResolvedValue({
      discussionFields: [{ id: "f1", label: "Tên", kind: "TEXT", required: true }],
    });
    const ownImg =
      "https://res.cloudinary.com/demo/image/upload/v1/discussion/u-student/1700000000000-abcd1234.png";
    prismaMock.discussionMessage.create.mockResolvedValue({
      ...dbMessage,
      body: "Tên: An",
      imageUrl: ownImg,
      fields: { f1: "An" },
    });

    const res = await POST(makeReq({ fields: { f1: "An" }, imageUrl: ownImg }), params);

    expect(res.status).toBe(201);
    expect(prismaMock.discussionMessage.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ imageUrl: ownImg }),
      }),
    );
  });
});

describe("GET /api/lessons/[id]/discussion — bài có ô (§7)", () => {
  it("GET trả { messages, fields } và mỗi tin có fields", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: student } as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.discussionMessage.findMany.mockResolvedValue([
      { ...dbMessage, id: "m2", body: "Tên: An", fields: { f1: "An", f2: 20 } },
    ]);
    prismaMock.lesson.findUnique.mockResolvedValue({
      discussionFields: [
        { id: "f1", label: "Tên", kind: "TEXT" },
        { id: "f2", label: "Tuổi", kind: "NUMBER" },
      ],
    });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.fields).toEqual([
      { id: "f1", label: "Tên", kind: "TEXT" },
      { id: "f2", label: "Tuổi", kind: "NUMBER" },
    ]);
    expect(body.data.messages[0].fields).toEqual({ f1: "An", f2: 20 });
  });
});
