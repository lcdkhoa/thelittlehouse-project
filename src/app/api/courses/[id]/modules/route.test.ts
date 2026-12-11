import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for POST /api/courses/[id]/modules. Auth, course-access, the
 * module_access_lock gate, and get-course's serializeModule are mocked;
 * zod validation + hashModulePassword run for real.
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
  return { AuthError, requirePermission: vi.fn() };
});

vi.mock("@/lib/entitlements", () => ({ requireFeatureForTier: vi.fn() }));
vi.mock("@/lib/course-access", () => ({ getCourseOwner: vi.fn() }));
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));
vi.mock("@/utils/get-course", () => ({
  serializeModule: (m: { passwordHash: string | null }) => {
    const { passwordHash, ...rest } = m;
    return { ...rest, hasPassword: passwordHash != null };
  },
}));

import { POST } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
import { requireFeatureForTier } from "@/lib/entitlements";
import { FeatureError } from "@/lib/entitlements-core";
import { getCourseOwner } from "@/lib/course-access";
import { recordCourseEdit } from "@/lib/course-edit-log";

const mockedRequirePermission = vi.mocked(requirePermission);
const mockedRequireFeature = vi.mocked(requireFeatureForTier);
const mockedGetCourseOwner = vi.mocked(getCourseOwner);
const mockedRecordCourseEdit = vi.mocked(recordCourseEdit);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };
const teacherCtx = { user: { id: "u-teacher", role: "teacher" } };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("POST /api/courses/[id]/modules", () => {
  it("creates a module (no lock) and returns 201", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u-teacher", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.module.create.mockResolvedValue({ id: "m1", passwordHash: null });

    const res = await POST(makeReq({ title: "Intro module" }), params);
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.success).toBe(true);
    expect(body.data.hasPassword).toBe(false);
    expect(prismaMock.module.create).toHaveBeenCalledOnce();
    expect(mockedRequireFeature).not.toHaveBeenCalled();
  });

  it("gates a password-locked module through module_access_lock", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u-teacher", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.module.create.mockResolvedValue({ id: "m2", passwordHash: "hashed" });

    const res = await POST(makeReq({ title: "Locked", password: "secret" }), params);

    expect(res.status).toBe(201);
    expect(mockedRequireFeature).toHaveBeenCalledOnce();
    // The plaintext password is hashed, never stored raw.
    expect(prismaMock.module.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ passwordHash: expect.any(String) }),
      }),
    );
  });

  it("on a free-tier owner: admin bypasses module_access_lock (201 + write); owner/co-teacher get 403 FEATURE_LOCKED", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u-owner", ownerTier: "free" } as never);
    mockedRequireFeature.mockImplementation(async (tier, _key, opts) => {
      if (tier === "free" && !opts?.isAdmin) {
        throw new FeatureError("module_access_lock", "premium");
      }
    });
    prismaMock.module.create.mockResolvedValue({ id: "m2", passwordHash: "hashed" });

    mockedRequirePermission.mockResolvedValue({ user: { id: "a1", role: "admin" } } as never);
    const adminRes = await POST(makeReq({ title: "Locked", password: "secret" }), params);
    expect(adminRes.status).toBe(201);
    expect(prismaMock.module.create).toHaveBeenCalledTimes(1);

    for (const user of [
      { id: "u-owner", role: "teacher" },
      { id: "u-co", role: "teacher" },
    ]) {
      mockedRequirePermission.mockResolvedValue({ user } as never);
      const res = await POST(makeReq({ title: "Locked", password: "secret" }), params);
      const body = await res.json();
      expect(res.status).toBe(403);
      expect(body.code).toBe("FEATURE_LOCKED");
    }
    expect(prismaMock.module.create).toHaveBeenCalledTimes(1);
  });

  it("returns 400 on an empty title (zod validation)", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u-teacher", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);

    const res = await POST(makeReq({ title: "" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.module.create).not.toHaveBeenCalled();
  });

  it("maps an AuthError from requirePermission to 403", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u-teacher", ownerTier: "premium" } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await POST(makeReq({ title: "x" }), params);
    expect(res.status).toBe(403);
    expect(prismaMock.module.create).not.toHaveBeenCalled();
  });

  it("returns 404 when the course does not exist", async () => {
    mockedGetCourseOwner.mockResolvedValue(null as never);
    const res = await POST(makeReq({ title: "x" }), params);
    expect(res.status).toBe(404);
  });

  it("records CREATE MODULE edit log", async () => {
    mockedGetCourseOwner.mockResolvedValue({ ownerId: "u-teacher", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-teacher", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.module.create.mockResolvedValue({ id: "m1", title: "Chương 1", passwordHash: null });

    const res = await POST(makeReq({ title: "Chương 1" }), params);
    expect(res.status).toBe(201);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-teacher", impersonatedBy: null },
      targetType: "MODULE",
      targetId: "m1",
      targetLabel: "Chương 1",
      action: "CREATE",
    });
  });
});
