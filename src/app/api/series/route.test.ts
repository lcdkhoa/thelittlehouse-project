import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../test/prisma-mock";

/**
 * Tests for GET|POST /api/series. Mocks the prisma + auth seams and drives the
 * handlers with a fake NextRequest, asserting the JSON envelope + status. The
 * `@/lib/auth` mock re-exports a real `AuthError` so `handleApiError`'s
 * instanceof-mapping still resolves 401/403.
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
  return { AuthError, requireAuth: vi.fn(), requirePermission: vi.fn() };
});

import { GET, POST } from "./route";
import { AuthError, requireAuth, requirePermission } from "@/lib/auth";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRequirePermission = vi.mocked(requirePermission);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

const teacherCtx = { user: { id: "u-teacher", role: "teacher" } };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/series", () => {
  it("returns the caller's own series", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher" } as never);
    prismaMock.courseSeries.findMany.mockResolvedValue([{ id: "s1", slug: "algebra" }]);

    const res = await GET(makeReq());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: [{ id: "s1", slug: "algebra" }] });
    expect(prismaMock.courseSeries.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ownerId: "u-teacher" } }),
    );
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));

    const res = await GET(makeReq());
    expect(res.status).toBe(401);
    expect(prismaMock.courseSeries.findMany).not.toHaveBeenCalled();
  });
});

describe("POST /api/series", () => {
  it("creates a series owned by the caller", async () => {
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.courseSeries.create.mockResolvedValue({ id: "s9", slug: "dai-so", title: "Đại số" });

    const res = await POST(makeReq({ title: "Đại số" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe("s9");
    // slug is derived Vietnamese-safe from the title, owner stamped from ctx.
    expect(prismaMock.courseSeries.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ slug: "dai-so", ownerId: "u-teacher" }),
      }),
    );
  });

  it("retries with a suffixed slug on a P2002 collision", async () => {
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.courseSeries.create
      .mockRejectedValueOnce({ code: "P2002" })
      .mockResolvedValueOnce({ id: "s10", slug: "algebra-2" });

    const res = await POST(makeReq({ title: "Algebra" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.slug).toBe("algebra-2");
    expect(prismaMock.courseSeries.create).toHaveBeenCalledTimes(2);
    // First attempt = bare slug, second = numeric suffix.
    expect(prismaMock.courseSeries.create.mock.calls[0][0].data.slug).toBe("algebra");
    expect(prismaMock.courseSeries.create.mock.calls[1][0].data.slug).toBe("algebra-2");
  });

  it("returns 400 on an empty title (zod)", async () => {
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);

    const res = await POST(makeReq({ title: "  " }));
    expect(res.status).toBe(400);
    expect(prismaMock.courseSeries.create).not.toHaveBeenCalled();
  });

  it("maps an AuthError from requirePermission to 403", async () => {
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await POST(makeReq({ title: "X" }));
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body).toEqual({ success: false, error: "Forbidden" });
  });
});
