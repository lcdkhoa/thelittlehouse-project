import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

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

import { DELETE } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
import { getCourseOwner } from "@/lib/course-access";

const mockedRequirePermission = vi.mocked(requirePermission);
const mockedGetCourseOwner = vi.mocked(getCourseOwner);

function makeReq(): NextRequest {
  return { headers: new Headers(), json: async () => ({}) } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "c1", inviteId: "i1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("DELETE /api/courses/[id]/invites/[inviteId]", () => {
  it("revokes an invite scoped by courseId and returns it", async () => {
    mockedGetCourseOwner.mockResolvedValue({ courseId: "c1", ownerId: "u-owner" });
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-owner" } } as never);
    prismaMock.courseInvite.deleteMany.mockResolvedValue({ count: 1 });

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { id: "i1" } });
    expect(prismaMock.courseInvite.deleteMany).toHaveBeenCalledWith({
      where: { id: "i1", courseId: "c1" },
    });
  });

  it("returns 404 when the invite is not found", async () => {
    mockedGetCourseOwner.mockResolvedValue({ courseId: "c1", ownerId: "u-owner" });
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-owner" } } as never);
    prismaMock.courseInvite.deleteMany.mockResolvedValue({ count: 0 });

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("returns 404 for an unknown course", async () => {
    mockedGetCourseOwner.mockResolvedValue(null);
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("maps an RBAC denial to 403", async () => {
    mockedGetCourseOwner.mockResolvedValue({ courseId: "c1", ownerId: "u-owner" });
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(403);
  });
});
