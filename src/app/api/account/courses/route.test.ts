import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for GET /api/account/courses — the caller's enrollments joined with
 * certificate status. Mocks prisma + auth.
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

import { GET } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";

const mockedRequireAuth = vi.mocked(requireAuth);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/account/courses", () => {
  it("joins enrollments with an earned certificate", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.enrollment.findMany.mockResolvedValue([
      { enrolledAt: new Date("2026-01-01"), course: { id: "c1", title: "A", slug: "a" } },
    ]);
    prismaMock.certificate.findMany.mockResolvedValue([
      { courseId: "c1", code: "CERT-1", issuedAt: new Date("2026-02-01"), revoked: false },
    ]);

    const res = await GET(makeReq());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data[0]).toMatchObject({ id: "c1", code: "CERT-1", revoked: false });
  });

  it("reports a revoked certificate as not-earned (no code)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.enrollment.findMany.mockResolvedValue([
      { enrolledAt: new Date(), course: { id: "c1", title: "A", slug: "a" } },
    ]);
    prismaMock.certificate.findMany.mockResolvedValue([
      { courseId: "c1", code: "CERT-1", issuedAt: new Date(), revoked: true },
    ]);

    const res = await GET(makeReq());
    const body = await res.json();

    expect(body.data[0].code).toBeNull();
    expect(body.data[0].revoked).toBe(true);
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await GET(makeReq());
    expect(res.status).toBe(401);
    expect(prismaMock.enrollment.findMany).not.toHaveBeenCalled();
  });
});
