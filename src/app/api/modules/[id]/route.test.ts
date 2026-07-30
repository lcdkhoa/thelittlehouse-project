import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * API-handler tests for /api/modules/[id] (GET / PATCH / DELETE).
 *
 * Mocked seams: prisma, auth (real AuthError), entitlements (requireFeatureForTier),
 * course-access (context/view-access lookups), and the R2 body deleter.
 * `computeModuleLock` (module-gating), `serializeModule` (get-course), and the
 * password hashing (module-password) are REAL/pure — not mocked.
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

vi.mock("@/lib/entitlements", () => ({ requireFeatureForTier: vi.fn() }));

vi.mock("@/lib/course-access", () => ({
  getCourseViewAccess: vi.fn(),
  getModuleContext: vi.fn(),
}));

vi.mock("@/utils/lesson-content", () => ({ deleteLessonContent: vi.fn() }));

import { DELETE, GET, PATCH } from "./route";
import { AuthError, getAuthContext, requirePermission } from "@/lib/auth";
import { requireFeatureForTier } from "@/lib/entitlements";
import { getCourseViewAccess, getModuleContext } from "@/lib/course-access";
import { deleteLessonContent } from "@/utils/lesson-content";
import { hashModulePassword } from "@/lib/module-password";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedRequireFeature = vi.mocked(requireFeatureForTier);
const mockedGetCourseViewAccess = vi.mocked(getCourseViewAccess);
const mockedGetModuleContext = vi.mocked(getModuleContext);
const mockedDeleteLessonContent = vi.mocked(deleteLessonContent);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "m1" }) };

const moduleCtx = { moduleId: "m1", courseId: "c1", ownerId: "u-owner", ownerTier: "premium" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/modules/[id]", () => {
  it("returns the module with lessons intact when unlocked", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u1", role: "student" } } as never);
    prismaMock.module.findUnique.mockResolvedValue({
      id: "m1",
      courseId: "c1",
      title: "Mod 1",
      passwordHash: null,
      availableFrom: null,
      availableUntil: null,
      sortOrder: 0,
      lessons: [{ id: "l1", videoUrl: "https://v/1", sortOrder: 0 }],
      course: { ownerId: "u-owner" },
      unlocks: [],
    });
    mockedGetCourseViewAccess.mockResolvedValue({
      visibility: "PUBLIC",
      ownerId: "u-owner",
      isOwnerOrAdmin: false,
      canView: true,
      canViewContent: true,
    } as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.locked).toBe(false);
    expect(body.data.hasPassword).toBe(false);
    // videoUrl preserved for an unlocked viewer
    expect(body.data.lessons[0].videoUrl).toBe("https://v/1");
  });

  it("strips lesson videoUrl when the module is password-locked for the viewer", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u1", role: "student" } } as never);
    prismaMock.module.findUnique.mockResolvedValue({
      id: "m1",
      courseId: "c1",
      title: "Mod 1",
      passwordHash: hashModulePassword("secret"),
      availableFrom: null,
      availableUntil: null,
      sortOrder: 0,
      lessons: [{ id: "l1", videoUrl: "https://v/1", sortOrder: 0 }],
      course: { ownerId: "u-owner" },
      unlocks: [],
    });
    mockedGetCourseViewAccess.mockResolvedValue({
      visibility: "PUBLIC",
      ownerId: "u-owner",
      isOwnerOrAdmin: false,
      canView: true,
      canViewContent: true,
    } as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.locked).toBe(true);
    expect(body.data.lockReasons).toContain("password");
    expect(body.data.hasPassword).toBe(true);
    expect(body.data.lessons[0].videoUrl).toBeNull();
  });

  it("returns 404 when the module does not exist", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    prismaMock.module.findUnique.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("returns 404 when the viewer cannot view the course", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    prismaMock.module.findUnique.mockResolvedValue({
      id: "m1",
      courseId: "c1",
      passwordHash: null,
      availableFrom: null,
      availableUntil: null,
      lessons: [],
      course: { ownerId: "u-owner" },
      unlocks: [],
    });
    mockedGetCourseViewAccess.mockResolvedValue({
      visibility: "DRAFT",
      ownerId: "u-owner",
      isOwnerOrAdmin: false,
      canView: false,
      canViewContent: false,
    } as never);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });
});

describe("PATCH /api/modules/[id]", () => {
  it("updates plain fields without invoking the module_access_lock gate", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.module.update.mockResolvedValue({ id: "m1", title: "Renamed", passwordHash: null });

    const res = await PATCH(makeReq({ title: "Renamed" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.hasPassword).toBe(false);
    expect(mockedRequireFeature).not.toHaveBeenCalled();
    expect(prismaMock.module.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "m1" } }),
    );
  });

  it("gates setting a password through module_access_lock and hashes it", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.module.update.mockResolvedValue({ id: "m1", passwordHash: "salt:hash" });

    const res = await PATCH(makeReq({ password: "secret" }), params);

    expect(res.status).toBe(200);
    expect(mockedRequireFeature).toHaveBeenCalledOnce();
    // Password is hashed (never stored plaintext).
    const call = prismaMock.module.update.mock.calls[0][0];
    expect(call.data.passwordHash).toBeTypeOf("string");
    expect(call.data.passwordHash).not.toBe("secret");
  });

  it("gates a scheduled-release window through module_access_lock", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.module.update.mockResolvedValue({ id: "m1", passwordHash: null });

    await PATCH(makeReq({ availableFrom: "2030-01-01T00:00:00.000Z" }), params);

    expect(mockedRequireFeature).toHaveBeenCalledOnce();
  });

  it("clearing the password (null) is never gated", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.module.update.mockResolvedValue({ id: "m1", passwordHash: null });

    await PATCH(makeReq({ password: null }), params);

    expect(mockedRequireFeature).not.toHaveBeenCalled();
    const call = prismaMock.module.update.mock.calls[0][0];
    expect(call.data.passwordHash).toBeNull();
  });

  it("clearing only one bound while resending the other's unchanged value is never gated", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.module.findUnique.mockResolvedValue({
      availableFrom: new Date("2026-01-01T00:00:00.000Z"),
      availableUntil: new Date("2026-02-01T00:00:00.000Z"),
    });
    prismaMock.module.update.mockResolvedValue({ id: "m1", passwordHash: null });

    // The dialog resends the whole form: availableFrom is unchanged (same
    // value it already had) while availableUntil is being cleared to null.
    // Only the clear is happening — nothing NEW is being set — so this must
    // not trip the module_access_lock gate (partial-clear variant of BUG #1).
    await PATCH(
      makeReq({ availableFrom: "2026-01-01T00:00:00.000Z", availableUntil: null }),
      params,
    );

    expect(mockedRequireFeature).not.toHaveBeenCalled();
  });

  it("still gates a fresh schedule bound even when the other bound was already set", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.module.findUnique.mockResolvedValue({
      availableFrom: null,
      availableUntil: new Date("2026-02-01T00:00:00.000Z"),
    });
    prismaMock.module.update.mockResolvedValue({ id: "m1", passwordHash: null });

    // availableFrom is newly being set to non-null (previously null) → gated.
    await PATCH(makeReq({ availableFrom: "2026-01-01T00:00:00.000Z" }), params);

    expect(mockedRequireFeature).toHaveBeenCalledOnce();
  });

  it("returns 404 when the module context is missing", async () => {
    mockedGetModuleContext.mockResolvedValue(null);

    const res = await PATCH(makeReq({ title: "x" }), params);
    expect(res.status).toBe(404);
    expect(mockedRequirePermission).not.toHaveBeenCalled();
  });

  it("maps an AuthError from requirePermission to 403", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await PATCH(makeReq({ title: "x" }), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body).toEqual({ success: false, error: "Forbidden" });
  });

  it("returns 400 on invalid input (empty title)", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);

    const res = await PATCH(makeReq({ title: "" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.module.update).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/modules/[id]", () => {
  it("deletes the module and its lesson bodies, returning filesDeleted:true", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.findMany.mockResolvedValue([{ id: "l1" }, { id: "l2" }]);
    prismaMock.module.delete.mockResolvedValue({ id: "m1" });
    mockedDeleteLessonContent.mockResolvedValue(undefined as never);

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ id: "m1", filesDeleted: true });
    expect(prismaMock.module.delete).toHaveBeenCalledWith({ where: { id: "m1" } });
    expect(mockedDeleteLessonContent).toHaveBeenCalledTimes(2);
  });

  it("reports filesDeleted:false when an R2 delete throws", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.findMany.mockResolvedValue([{ id: "l1" }]);
    prismaMock.module.delete.mockResolvedValue({ id: "m1" });
    mockedDeleteLessonContent.mockRejectedValue(new Error("R2 down"));

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.filesDeleted).toBe(false);
  });

  it("returns 404 when the module context is missing", async () => {
    mockedGetModuleContext.mockResolvedValue(null);

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
    expect(prismaMock.module.delete).not.toHaveBeenCalled();
  });
});
