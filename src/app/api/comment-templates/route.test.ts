import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const lockKeys = vi.hoisted(() => [] as string[]);

// Stub advisory lock: chạy callback với chính prismaMock và ghi lại key (D-441).
vi.mock("@/lib/advisory-lock", () => ({
  withAdvisoryLock: vi.fn(async (key: string, fn: (tx: unknown) => Promise<unknown>) => {
    lockKeys.push(key);
    return fn(prismaMock);
  }),
}));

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
    requireAuth: vi.fn(),
    requirePermission: vi.fn(),
  };
});

import { GET, POST } from "./route";
import { AuthError, requireAuth, requirePermission } from "@/lib/auth";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRequirePermission = vi.mocked(requirePermission);

function makeReq(body?: unknown): NextRequest {
  return {
    headers: new Headers(),
    nextUrl: new URL("http://x/api/comment-templates"),
    json: async () => body,
  } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  lockKeys.length = 0;
  prismaMock.commentTemplate.findFirst.mockResolvedValue(null);
  mockedRequirePermission.mockImplementation(async (req, action, resource, opts) => {
    const user = await mockedRequireAuth(req);
    if (user.role === "student") {
      throw new AuthError(403, "You do not have permission to perform this action");
    }
    if (user.role === "teacher" && opts?.ownerId && opts.ownerId !== user.id) {
      throw new AuthError(403, "You can only modify your own content");
    }
    return { user } as never;
  });
});

describe("GET /api/comment-templates", () => {
  it("khách ⇒ 401", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await GET(makeReq());
    expect(res.status).toBe(401);
  });

  it("student ⇒ 403", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "s1", role: "student" } as never);

    const res = await GET(makeReq());
    expect(res.status).toBe(403);
  });

  it("teacher chỉ thấy mẫu của mình", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    prismaMock.commentTemplate.findMany.mockResolvedValue([
      { id: "tmpl1", ownerId: "t1", text: "Bài làm tốt" },
    ]);

    const res = await GET(makeReq());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual([{ id: "tmpl1", ownerId: "t1", text: "Bài làm tốt" }]);
    expect(prismaMock.commentTemplate.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ownerId: "t1" },
        orderBy: { createdAt: "desc" },
      }),
    );
  });

  it("admin thao tác mẫu của chính mình (chỉ thấy mẫu admin tạo)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "a1", role: "admin" } as never);
    prismaMock.commentTemplate.findMany.mockResolvedValue([
      { id: "tmpl2", ownerId: "a1", text: "Admin mẫu" },
    ]);

    const res = await GET(makeReq());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual([{ id: "tmpl2", ownerId: "a1", text: "Admin mẫu" }]);
    expect(prismaMock.commentTemplate.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ownerId: "a1" } }),
    );
  });
});

describe("POST /api/comment-templates", () => {
  it("khách ⇒ 401", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await POST(makeReq({ text: "Tốt" }));
    expect(res.status).toBe(401);
  });

  it("student ⇒ 403", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "s1", role: "student" } as never);

    const res = await POST(makeReq({ text: "Tốt" }));
    expect(res.status).toBe(403);
  });

  it("teacher tạo được mẫu hợp lệ", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    prismaMock.commentTemplate.count.mockResolvedValue(5);
    prismaMock.commentTemplate.create.mockResolvedValue({
      id: "tmpl1",
      ownerId: "t1",
      text: "Bài viết rõ ràng, lập luận chặt chẽ.",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await POST(makeReq({ text: "Bài viết rõ ràng, lập luận chặt chẽ." }));
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data.id).toBe("tmpl1");
    expect(prismaMock.commentTemplate.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          ownerId: "t1",
          text: "Bài viết rõ ràng, lập luận chặt chẽ.",
        },
      }),
    );
  });

  it("admin tạo mẫu của chính mình", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "a1", role: "admin" } as never);
    prismaMock.commentTemplate.count.mockResolvedValue(0);
    prismaMock.commentTemplate.create.mockResolvedValue({
      id: "tmpl-admin",
      ownerId: "a1",
      text: "Mẫu của admin",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await POST(makeReq({ text: "Mẫu của admin" }));
    expect(res.status).toBe(201);
    expect(prismaMock.commentTemplate.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { ownerId: "a1", text: "Mẫu của admin" },
      }),
    );
  });

  it("text đã tồn tại ⇒ trả mẫu cũ với 200, không tạo mới", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    prismaMock.commentTemplate.findFirst.mockResolvedValue({
      id: "tmpl-old",
      ownerId: "t1",
      text: "Bài viết rõ ràng",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await POST(makeReq({ text: "Bài viết rõ ràng" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.id).toBe("tmpl-old");
    expect(prismaMock.commentTemplate.create).not.toHaveBeenCalled();
    expect(prismaMock.commentTemplate.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ownerId: "t1", text: "Bài viết rõ ràng" } }),
    );
  });

  it("khoá advisory lock theo user khi tạo mẫu", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    prismaMock.commentTemplate.count.mockResolvedValue(1);
    prismaMock.commentTemplate.create.mockResolvedValue({
      id: "tmpl1",
      ownerId: "t1",
      text: "Mẫu mới",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await POST(makeReq({ text: "Mẫu mới" }));

    expect(res.status).toBe(201);
    expect(lockKeys).toContain("comment_template:t1");
  });

  it("POST mẫu thứ 51 ⇒ lỗi nghiệp vụ (khoá i18n)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    prismaMock.commentTemplate.count.mockResolvedValue(50);

    const res = await POST(makeReq({ text: "Mẫu thứ 51" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.code ?? body.error).toBe("COMMENT_TEMPLATE_LIMIT_REACHED");
    expect(prismaMock.commentTemplate.create).not.toHaveBeenCalled();
  });

  it("text rỗng hoặc chỉ khoảng trắng ⇒ 400 có field text", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);

    const res = await POST(makeReq({ text: "   " }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.fields?.text ?? body.field).toBeTruthy();
  });

  it("text > 500 ký tự ⇒ 400 có field text", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);

    const res = await POST(makeReq({ text: "a".repeat(501) }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.fields?.text ?? body.field).toBeTruthy();
  });
});
