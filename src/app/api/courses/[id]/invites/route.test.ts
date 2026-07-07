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
  return { AuthError, requirePermission: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getCourseOwner: vi.fn() }));
vi.mock("@/lib/notifications", () => ({ createTransactionalNotification: vi.fn() }));

import { GET, POST } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
import { getCourseOwner } from "@/lib/course-access";

const mockedRequirePermission = vi.mocked(requirePermission);
const mockedGetCourseOwner = vi.mocked(getCourseOwner);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/courses/[id]/invites", () => {
  it("returns the invite allowlist for the owner", async () => {
    mockedGetCourseOwner.mockResolvedValue({ courseId: "c1", ownerId: "u-owner" });
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-owner" } } as never);
    prismaMock.courseInvite.findMany.mockResolvedValue([{ id: "i1", email: "a@b.com" }]);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: [{ id: "i1", email: "a@b.com" }] });
  });

  it("returns 404 for an unknown course", async () => {
    mockedGetCourseOwner.mockResolvedValue(null);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("maps an RBAC denial to 403", async () => {
    mockedGetCourseOwner.mockResolvedValue({ courseId: "c1", ownerId: "u-owner" });
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
  });
});

describe("POST /api/courses/[id]/invites", () => {
  it("creates an invite and returns 201", async () => {
    mockedGetCourseOwner.mockResolvedValue({ courseId: "c1", ownerId: "u-owner" });
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-owner" } } as never);
    prismaMock.courseInvite.upsert.mockResolvedValue({ id: "i2", email: "new@b.com" });
    prismaMock.user.findUnique.mockResolvedValue(null); // invitee has no account yet
    prismaMock.course.findUnique.mockResolvedValue({ slug: "s", title: "T" });

    const res = await POST(makeReq({ email: "new@b.com" }), params);
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data.id).toBe("i2");
    expect(prismaMock.courseInvite.upsert).toHaveBeenCalledOnce();
  });

  it("returns 400 on an invalid email (zod validation)", async () => {
    mockedGetCourseOwner.mockResolvedValue({ courseId: "c1", ownerId: "u-owner" });
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-owner" } } as never);

    const res = await POST(makeReq({ email: "not-an-email" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.courseInvite.upsert).not.toHaveBeenCalled();
  });

  it("maps an RBAC denial to 403", async () => {
    mockedGetCourseOwner.mockResolvedValue({ courseId: "c1", ownerId: "u-owner" });
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await POST(makeReq({ email: "new@b.com" }), params);
    expect(res.status).toBe(403);
  });
});
