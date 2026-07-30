import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * API-handler tests for POST /api/modules/[id]/unlock (password unlock).
 *
 * Mocked seams: prisma, auth (real AuthError; requireAuth + assertLearner),
 * course-access (getCourseViewAccess), rate-limit (no-op). The password
 * verification (module-password) is REAL/pure — we store a real hash of the
 * expected password on the mocked module row and drive both branches.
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
  return { AuthError, requireAuth: vi.fn(), assertLearner: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getCourseViewAccess: vi.fn() }));

vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

import { POST } from "./route";
import { AuthError, assertLearner, requireAuth } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { hashModulePassword } from "@/lib/module-password";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedAssertLearner = vi.mocked(assertLearner);
const mockedGetCourseViewAccess = vi.mocked(getCourseViewAccess);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "m1" }) };
const learner = { id: "u1", email: "s@x.com", role: "student" };
const storedHash = hashModulePassword("correct-horse");

function armAccessible() {
  mockedRequireAuth.mockResolvedValue(learner as never);
  mockedAssertLearner.mockReturnValue(undefined);
  prismaMock.module.findUnique.mockResolvedValue({ passwordHash: storedHash, courseId: "c1" });
  mockedGetCourseViewAccess.mockResolvedValue({
    visibility: "PUBLIC",
    ownerId: "u-owner",
    isOwnerOrAdmin: false,
    canView: true,
    canViewContent: true,
  } as never);
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("POST /api/modules/[id]/unlock", () => {
  it("records a ModuleUnlock on the correct password", async () => {
    armAccessible();
    prismaMock.moduleUnlock.upsert.mockResolvedValue({ id: "un1" });

    const res = await POST(makeReq({ password: "correct-horse" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { unlocked: true } });
    expect(prismaMock.moduleUnlock.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { moduleId_userId: { moduleId: "m1", userId: "u1" } },
      }),
    );
  });

  it("returns 403 on the wrong password and records nothing", async () => {
    armAccessible();

    const res = await POST(makeReq({ password: "wrong-guess" }), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.error).toBe("Incorrect password");
    expect(prismaMock.moduleUnlock.upsert).not.toHaveBeenCalled();
  });

  it("returns 404 when the module does not exist", async () => {
    mockedRequireAuth.mockResolvedValue(learner as never);
    mockedAssertLearner.mockReturnValue(undefined);
    prismaMock.module.findUnique.mockResolvedValue(null);

    const res = await POST(makeReq({ password: "x" }), params);
    expect(res.status).toBe(404);
  });

  it("returns 400 when the module is not password protected", async () => {
    mockedRequireAuth.mockResolvedValue(learner as never);
    mockedAssertLearner.mockReturnValue(undefined);
    prismaMock.module.findUnique.mockResolvedValue({ passwordHash: null, courseId: "c1" });
    mockedGetCourseViewAccess.mockResolvedValue({
      visibility: "PUBLIC",
      ownerId: "u-owner",
      isOwnerOrAdmin: false,
      canView: true,
      canViewContent: true,
    } as never);

    const res = await POST(makeReq({ password: "x" }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Module is not password protected");
  });

  it("returns 400 when the password field is missing (zod)", async () => {
    armAccessible();

    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(400);
    expect(prismaMock.moduleUnlock.upsert).not.toHaveBeenCalled();
  });

  it("blocks a teacher via assertLearner (403)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", email: "t@x.com", role: "teacher" } as never);
    mockedAssertLearner.mockImplementation(() => {
      throw new AuthError(403, "Teachers cannot participate in courses as learners");
    });

    const res = await POST(makeReq({ password: "x" }), params);
    expect(res.status).toBe(403);
    expect(prismaMock.module.findUnique).not.toHaveBeenCalled();
  });

  it("returns 401 when unauthenticated", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await POST(makeReq({ password: "x" }), params);
    expect(res.status).toBe(401);
  });
});
