import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../test/prisma-mock";

/**
 * Sample API-route test with a mocked data + auth layer (no real DB — see the
 * "Mock DB" decision in docs/testing-strategy.md). We mock the three side-effect
 * modules the handler touches and drive the handler directly with a fake
 * NextRequest, asserting on the JSON envelope and HTTP status.
 *
 * `@/lib/auth` is fully mocked but re-exports a real `AuthError` class so the
 * `handleApiError` instanceof-mapping still works end to end.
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
  return {
    AuthError,
    getAuthContext: vi.fn(),
    requirePermission: vi.fn(),
  };
});

vi.mock("@/lib/entitlements", () => ({ requireWithin: vi.fn() }));

// Imported AFTER the mocks are declared (vi.mock is hoisted regardless).
import { GET, POST } from "./route";
import { AuthError, getAuthContext, requirePermission } from "@/lib/auth";
import { requireWithin } from "@/lib/entitlements";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedRequireWithin = vi.mocked(requireWithin);

/** Build a minimal fake NextRequest carrying an optional JSON body. */
function makeReq(body?: unknown): NextRequest {
  return {
    headers: new Headers(),
    json: async () => body,
  } as unknown as NextRequest;
}

const teacherCtx = { user: { id: "u-teacher", role: "teacher" } };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/courses", () => {
  it("returns the visible course list for an anonymous viewer", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    prismaMock.course.findMany.mockResolvedValue([{ id: "c1", slug: "intro" }]);

    const res = await GET(makeReq());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: [{ id: "c1", slug: "intro" }] });
    expect(prismaMock.course.findMany).toHaveBeenCalledOnce();
  });
});

describe("POST /api/courses", () => {
  it("creates a public course and returns 201", async () => {
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.course.create.mockResolvedValue({ id: "c9", slug: "new-course" });

    const res = await POST(
      makeReq({
        slug: "new-course",
        title: "New Course",
        excerpt: "An excerpt",
        visibility: "PUBLIC",
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe("c9");
    // ownerId is stamped from the authenticated user
    expect(prismaMock.course.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ ownerId: "u-teacher" }) }),
    );
    // Public course → no private-quota gate
    expect(mockedRequireWithin).not.toHaveBeenCalled();
  });

  it("gates a PRIVATE course through the max_private_courses quota", async () => {
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.course.count.mockResolvedValue(0);
    prismaMock.course.create.mockResolvedValue({ id: "c10", slug: "secret" });

    await POST(
      makeReq({ slug: "secret", title: "Secret", excerpt: "hidden", visibility: "PRIVATE" }),
    );

    expect(prismaMock.course.count).toHaveBeenCalledWith({
      where: { ownerId: "u-teacher", visibility: "PRIVATE" },
    });
    expect(mockedRequireWithin).toHaveBeenCalledOnce();
  });

  it("returns 400 on an invalid slug (zod validation)", async () => {
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);

    const res = await POST(makeReq({ slug: "Not A Slug", title: "X", excerpt: "y" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(prismaMock.course.create).not.toHaveBeenCalled();
  });

  it("maps an AuthError from requirePermission to its HTTP status", async () => {
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await POST(makeReq({ slug: "x", title: "X", excerpt: "y" }));
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body).toEqual({ success: false, error: "Forbidden" });
  });
});
