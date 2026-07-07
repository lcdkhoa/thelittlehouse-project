import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for /api/courses/[id]/settings (GET / PUT). The owner-tier
 * customize_appearance gate, DB, and auth are mocked; the pure
 * course-settings + subscription-core helpers and zod validation run for real.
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

vi.mock("@/lib/entitlements", () => ({ requireFeatureForTier: vi.fn() }));

import { GET, PUT } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { requireFeatureForTier } from "@/lib/entitlements";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRequireFeatureForTier = vi.mocked(requireFeatureForTier);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/courses/[id]/settings", () => {
  it("returns normalized defaults when no row is saved", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    prismaMock.courseSetting.findUnique.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({ bgType: "none", fontScale: 100 });
  });

  it("maps an AuthError (401) from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Unauthorized"));
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(401);
  });
});

describe("PUT /api/courses/[id]/settings", () => {
  it("upserts settings that need no gate and returns 200", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      id: "c1",
      ownerId: "u1",
      owner: { tier: "free", tierExpiresAt: null },
    });
    prismaMock.courseSetting.upsert.mockResolvedValue({ fontScale: 120 });

    const res = await PUT(makeReq({ fontScale: 120 }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.fontScale).toBe(120);
    expect(mockedRequireFeatureForTier).not.toHaveBeenCalled();
    expect(prismaMock.courseSetting.upsert).toHaveBeenCalledOnce();
  });

  it("gates a custom background on the OWNER's tier (customize_appearance)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "learner", role: "student" } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      id: "c1",
      ownerId: "owner1",
      owner: { tier: "free", tierExpiresAt: null },
    });
    mockedRequireFeatureForTier.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await PUT(makeReq({ bgType: "color", bgColor: "#fff" }), params);

    expect(res.status).toBe(403);
    expect(mockedRequireFeatureForTier).toHaveBeenCalledOnce();
    expect(prismaMock.courseSetting.upsert).not.toHaveBeenCalled();
  });

  it("lets an admin bypass the customize_appearance gate", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "admin1", role: "admin" } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      id: "c1",
      ownerId: "owner1",
      owner: { tier: "free", tierExpiresAt: null },
    });
    prismaMock.courseSetting.findUnique.mockResolvedValue(null);
    prismaMock.courseSetting.upsert.mockResolvedValue({ bgType: "color", bgColor: "#fff" });

    const res = await PUT(makeReq({ bgType: "color", bgColor: "#fff" }), params);

    expect(res.status).toBe(200);
    expect(mockedRequireFeatureForTier).not.toHaveBeenCalled();
  });

  it("returns 404 when the course does not exist", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.course.findUnique.mockResolvedValue(null);

    const res = await PUT(makeReq({ fontScale: 120 }), params);
    expect(res.status).toBe(404);
  });

  it("returns 400 on an out-of-range fontScale (zod validation)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.course.findUnique.mockResolvedValue({
      id: "c1",
      ownerId: "u1",
      owner: { tier: "free", tierExpiresAt: null },
    });

    const res = await PUT(makeReq({ fontScale: 999 }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.courseSetting.upsert).not.toHaveBeenCalled();
  });
});
