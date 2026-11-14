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
  return {
    AuthError,
    requireAuth: vi.fn(),
    requirePermission: vi.fn(),
  };
});

import { DELETE } from "./route";
import { AuthError, requireAuth, requirePermission } from "@/lib/auth";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRequirePermission = vi.mocked(requirePermission);

function makeReq(): NextRequest {
  return {
    headers: new Headers(),
    nextUrl: new URL("http://x/api/comment-templates/tmpl1"),
  } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "tmpl1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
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

describe("DELETE /api/comment-templates/[id]", () => {
  it("khách ⇒ 401", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(401);
  });

  it("student ⇒ 403", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "s1", role: "student" } as never);

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("không tìm thấy mẫu ⇒ 404", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    prismaMock.commentTemplate.findUnique.mockResolvedValue(null);

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("DELETE mẫu của người khác ⇒ 403", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    prismaMock.commentTemplate.findUnique.mockResolvedValue({
      id: "tmpl1",
      ownerId: "other-teacher",
    });

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(403);
    expect(prismaMock.commentTemplate.delete).not.toHaveBeenCalled();
  });

  it("admin xoá mẫu của người khác ⇒ 403 (mẫu là cá nhân)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "a1", role: "admin" } as never);
    prismaMock.commentTemplate.findUnique.mockResolvedValue({
      id: "tmpl1",
      ownerId: "other-teacher",
    });

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(403);
    expect(prismaMock.commentTemplate.delete).not.toHaveBeenCalled();
  });

  it("teacher xoá mẫu của chính mình ⇒ 200", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    prismaMock.commentTemplate.findUnique.mockResolvedValue({
      id: "tmpl1",
      ownerId: "t1",
    });
    prismaMock.commentTemplate.delete.mockResolvedValue({ id: "tmpl1" });

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect(prismaMock.commentTemplate.delete).toHaveBeenCalledWith({
      where: { id: "tmpl1" },
    });
  });

  it("admin xoá mẫu của chính mình ⇒ 200", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "a1", role: "admin" } as never);
    prismaMock.commentTemplate.findUnique.mockResolvedValue({
      id: "tmpl1",
      ownerId: "a1",
    });
    prismaMock.commentTemplate.delete.mockResolvedValue({ id: "tmpl1" });

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect(prismaMock.commentTemplate.delete).toHaveBeenCalledWith({
      where: { id: "tmpl1" },
    });
  });
});
