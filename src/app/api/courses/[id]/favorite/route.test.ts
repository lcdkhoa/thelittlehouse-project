import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for /api/courses/[id]/favorite (POST / DELETE). Auth + course-access
 * (view-access guard) are mocked.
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
  return { AuthError, requireAuth: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getCourseViewAccess: vi.fn() }));

import { DELETE, POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetCourseViewAccess = vi.mocked(getCourseViewAccess);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("POST /api/courses/[id]/favorite", () => {
  it("favorites a viewable course and returns 200", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    mockedGetCourseViewAccess.mockResolvedValue({ canView: true } as never);
    prismaMock.courseFavorite.upsert.mockResolvedValue({});

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { favorited: true } });
    expect(prismaMock.courseFavorite.upsert).toHaveBeenCalledOnce();
  });

  it("returns 404 when the course is not viewable", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    mockedGetCourseViewAccess.mockResolvedValue({ canView: false } as never);

    const res = await POST(makeReq(), params);
    expect(res.status).toBe(404);
    expect(prismaMock.courseFavorite.upsert).not.toHaveBeenCalled();
  });

  it("maps an AuthError (401) from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Unauthorized"));
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(401);
  });
});

describe("DELETE /api/courses/[id]/favorite", () => {
  it("removes the caller's bookmark and returns 200", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    prismaMock.courseFavorite.deleteMany.mockResolvedValue({ count: 1 });

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { favorited: false } });
    expect(prismaMock.courseFavorite.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1", courseId: "c1" },
    });
  });

  it("maps an AuthError (401) from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Unauthorized"));
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(401);
  });
});
