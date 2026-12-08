import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

/**
 * `src/lib/auth.ts` is the single RBAC chokepoint every write route flows
 * through (see its own header comment) — every API route test mocks it away
 * wholesale, so its own branches (ownership, team-aware course access, the
 * capability matrix) had no direct coverage. This tests the real module,
 * mocking only its two side-effect seams: the Better Auth session lookup
 * (`auth-server.ts`) and Prisma (`courseTeamRole`'s course/CourseTeacher reads).
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const { mockGetSession, mockHeaders } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockHeaders: vi.fn(),
}));
vi.mock("./auth-server", () => ({
  auth: { api: { getSession: mockGetSession } },
}));

const { mockNoteRequestUser } = vi.hoisted(() => ({ mockNoteRequestUser: vi.fn() }));
vi.mock("@/lib/observability/access-log", () => ({ noteRequestUser: mockNoteRequestUser }));

vi.mock("next/headers", () => ({ headers: mockHeaders }));

import {
  assertLearner,
  AuthError,
  can,
  getAuthContext,
  getCurrentUser,
  isCourseTeacher,
  requireAdmin,
  requireAuth,
  requirePermission,
  type AuthUser,
  type Role,
} from "./auth";

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}

function sessionUser(overrides: Record<string, unknown> = {}) {
  return {
    id: "u1",
    email: "u1@test.dev",
    role: "teacher",
    tier: "premium",
    tierExpiresAt: "2026-08-01T00:00:00.000Z",
    themePreset: "sunrise",
    ...overrides,
  };
}

beforeEach(() => {
  resetPrismaMock();
  mockGetSession.mockReset();
  mockNoteRequestUser.mockReset();
  mockHeaders.mockReset();
  mockHeaders.mockResolvedValue(new Headers());
});

describe("can (capability matrix)", () => {
  it("admin and teacher can do everything; student can only read", () => {
    for (const action of ["read", "create", "update", "delete"] as const) {
      expect(can("admin", action)).toBe(true);
      expect(can("teacher", action)).toBe(true);
    }
    expect(can("student", "read")).toBe(true);
    expect(can("student", "create")).toBe(false);
    expect(can("student", "update")).toBe(false);
    expect(can("student", "delete")).toBe(false);
  });

  it("defensively returns false for a role outside the known matrix", () => {
    // ROLE_CAPABILITIES is keyed by the closed Role union; a value smuggled past
    // the type system (e.g. from an unvalidated external source) must fail closed.
    expect(can("bogus" as Role, "read")).toBe(false);
  });
});

describe("getAuthContext", () => {
  it("returns a null user when there is no session", async () => {
    mockGetSession.mockResolvedValue(null);
    expect(await getAuthContext(makeReq())).toEqual({ user: null });
  });

  it("returns a null user when the user is banned", async () => {
    mockGetSession.mockResolvedValue({ user: sessionUser({ banned: true }) });
    expect(await getAuthContext(makeReq())).toEqual({ user: null });
  });

  it("notes the resolved user against the request rid for the access log", async () => {
    mockGetSession.mockResolvedValue({ user: sessionUser({ id: "u1", role: "teacher" }) });
    const req = { headers: new Headers({ "x-lh-rid": "r1" }) } as unknown as NextRequest;
    await getAuthContext(req);
    expect(mockNoteRequestUser).toHaveBeenCalledWith("r1", { userId: "u1", role: "teacher" });
  });

  it("does not note a user when there is no session", async () => {
    mockGetSession.mockResolvedValue(null);
    await getAuthContext(makeReq());
    expect(mockNoteRequestUser).not.toHaveBeenCalled();
  });

  it("maps a session, defaulting tier to free and parsing tierExpiresAt", async () => {
    mockGetSession.mockResolvedValue({ user: sessionUser({ tier: undefined }) });
    const ctx = await getAuthContext(makeReq());
    expect(ctx.user?.tier).toBe("free");
    expect(ctx.user?.tierExpiresAt).toEqual(new Date("2026-08-01T00:00:00.000Z"));
  });

  it("normalizes an unrecognized/missing role down to student", async () => {
    mockGetSession.mockResolvedValue({ user: sessionUser({ role: "superadmin" }) });
    expect((await getAuthContext(makeReq())).user?.role).toBe("student");
    mockGetSession.mockResolvedValue({ user: sessionUser({ role: undefined }) });
    expect((await getAuthContext(makeReq())).user?.role).toBe("student");
  });

  it("null tierExpiresAt and themePreset pass through as null, not crash", async () => {
    mockGetSession.mockResolvedValue({
      user: sessionUser({ tierExpiresAt: null, themePreset: null }),
    });
    const ctx = await getAuthContext(makeReq());
    expect(ctx.user?.tierExpiresAt).toBeNull();
    expect(ctx.user?.themePreset).toBeNull();
  });

  it("sets forcePasswordChange=true when session carries forcePasswordChange without impersonatedBy", async () => {
    mockGetSession.mockResolvedValue({
      user: sessionUser(),
      session: { forcePasswordChange: true },
    });
    const ctx = await getAuthContext(makeReq());
    expect(ctx.user?.forcePasswordChange).toBe(true);
  });

  it("sets forcePasswordChange=false when session is impersonated even if forcePasswordChange=true", async () => {
    mockGetSession.mockResolvedValue({
      user: sessionUser(),
      session: { forcePasswordChange: true, impersonatedBy: "admin-1" },
    });
    const ctx = await getAuthContext(makeReq());
    expect(ctx.user?.forcePasswordChange).toBe(false);
  });

  it("defaults forcePasswordChange to false when absent on session", async () => {
    mockGetSession.mockResolvedValue({ user: sessionUser() });
    const ctx = await getAuthContext(makeReq());
    expect(ctx.user?.forcePasswordChange).toBe(false);
    expect(ctx.user?.impersonatedBy).toBeNull();
  });

  it("populates impersonatedBy from session when impersonated", async () => {
    mockGetSession.mockResolvedValue({
      user: sessionUser(),
      session: { impersonatedBy: "admin-1" },
    });
    const ctx = await getAuthContext(makeReq());
    expect(ctx.user?.impersonatedBy).toBe("admin-1");
  });
});

describe("requirePermission — reads stay public", () => {
  it("returns the context for a read even with no session", async () => {
    mockGetSession.mockResolvedValue(null);
    const ctx = await requirePermission(makeReq(), "read", "course");
    expect(ctx.user).toBeNull();
  });
});

describe("requirePermission — authentication and capability", () => {
  it("throws 401 when unauthenticated and the action is a write", async () => {
    mockGetSession.mockResolvedValue(null);
    await expect(requirePermission(makeReq(), "create", "course")).rejects.toMatchObject({
      status: 401,
    });
  });

  it("throws 403 for a student attempting a write", async () => {
    mockGetSession.mockResolvedValue({ user: sessionUser({ role: "student" }) });
    await expect(requirePermission(makeReq(), "update", "note")).rejects.toMatchObject({
      status: 403,
    });
  });

  it("allows a teacher write with no ownership constraint given", async () => {
    mockGetSession.mockResolvedValue({ user: sessionUser({ role: "teacher" }) });
    const ctx = await requirePermission(makeReq(), "create", "course");
    expect(ctx.user?.id).toBe("u1");
  });
});

describe("requirePermission — legacy per-row ownership (ownerId)", () => {
  it("allows a teacher to modify their own row", async () => {
    mockGetSession.mockResolvedValue({ user: sessionUser({ role: "teacher", id: "u1" }) });
    await expect(
      requirePermission(makeReq(), "update", "note", { ownerId: "u1" }),
    ).resolves.toBeTruthy();
  });

  it("blocks a teacher from modifying someone else's row", async () => {
    mockGetSession.mockResolvedValue({ user: sessionUser({ role: "teacher", id: "u1" }) });
    await expect(
      requirePermission(makeReq(), "update", "note", { ownerId: "someone-else" }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("admin bypasses per-row ownership entirely", async () => {
    mockGetSession.mockResolvedValue({ user: sessionUser({ role: "admin", id: "u1" }) });
    await expect(
      requirePermission(makeReq(), "delete", "note", { ownerId: "someone-else" }),
    ).resolves.toBeTruthy();
  });
});

describe("requirePermission — update/delete fail closed without an owner scope (D-455 F7)", () => {
  const teacher = () => ({ user: sessionUser({ role: "teacher", id: "u1" }) });

  it.each(["update", "delete"] as const)(
    "%s with no options: a teacher is refused with 'Ownership scope required'",
    async (action) => {
      mockGetSession.mockResolvedValue(teacher());
      await expect(requirePermission(makeReq(), action, "note")).rejects.toMatchObject({
        status: 403,
        message: "Ownership scope required",
      });
    },
  );

  it.each(["update", "delete"] as const)(
    "%s with no options: an admin still passes (bypass)",
    async (action) => {
      mockGetSession.mockResolvedValue({ user: sessionUser({ role: "admin", id: "u1" }) });
      await expect(requirePermission(makeReq(), action, "note")).resolves.toBeTruthy();
    },
  );

  it.each(["update", "delete"] as const)(
    "%s with no options: a student is refused by capability (403)",
    async (action) => {
      mockGetSession.mockResolvedValue({ user: sessionUser({ role: "student" }) });
      await expect(requirePermission(makeReq(), action, "note")).rejects.toMatchObject({
        status: 403,
      });
    },
  );

  it.each(["update", "delete"] as const)(
    "%s with no options: a signed-out caller is refused (401)",
    async (action) => {
      mockGetSession.mockResolvedValue(null);
      await expect(requirePermission(makeReq(), action, "note")).rejects.toMatchObject({
        status: 401,
      });
    },
  );

  it.each(["update", "delete"] as const)(
    "%s with ownerId null: a teacher is refused, an admin passes",
    async (action) => {
      mockGetSession.mockResolvedValue(teacher());
      await expect(
        requirePermission(makeReq(), action, "course", { ownerId: null }),
      ).rejects.toMatchObject({ status: 403, message: "You can only modify your own content" });

      mockGetSession.mockResolvedValue({ user: sessionUser({ role: "admin", id: "u1" }) });
      await expect(
        requirePermission(makeReq(), action, "course", { ownerId: null }),
      ).resolves.toBeTruthy();
    },
  );

  it.each(["update", "delete"] as const)(
    "%s with ownerId undefined: a teacher is refused (same as null)",
    async (action) => {
      mockGetSession.mockResolvedValue(teacher());
      await expect(
        requirePermission(makeReq(), action, "course", { ownerId: undefined }),
      ).rejects.toMatchObject({ status: 403 });
    },
  );

  it.each(["update", "delete"] as const)(
    "%s with ownerId = self passes; ownerId = someone else is refused",
    async (action) => {
      mockGetSession.mockResolvedValue(teacher());
      await expect(
        requirePermission(makeReq(), action, "note", { ownerId: "u1" }),
      ).resolves.toBeTruthy();
      await expect(
        requirePermission(makeReq(), action, "note", { ownerId: "someone-else" }),
      ).rejects.toMatchObject({ status: 403 });
    },
  );

  it.each(["update", "delete"] as const)(
    "%s with courseId null: a teacher is refused (403), it is not a course scope (D-455 R5)",
    async (action) => {
      mockGetSession.mockResolvedValue(teacher());
      await expect(
        requirePermission(makeReq(), action, "lesson", { courseId: null }),
      ).rejects.toMatchObject({
        status: 403,
        message: "You can only modify your own content",
      });
      expect(prismaMock.course.findUnique).not.toHaveBeenCalled();
    },
  );

  it.each(["update", "delete"] as const)(
    "%s with courseId undefined: a teacher is refused (403) (D-455 R5)",
    async (action) => {
      mockGetSession.mockResolvedValue(teacher());
      await expect(
        requirePermission(makeReq(), action, "lesson", { courseId: undefined }),
      ).rejects.toMatchObject({
        status: 403,
        message: "You can only modify your own content",
      });
      expect(prismaMock.course.findUnique).not.toHaveBeenCalled();
    },
  );

  it("delete with courseId: an accepted co-teacher passes (D-455 R5)", async () => {
    mockGetSession.mockResolvedValue(teacher());
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "someone-else" });
    prismaMock.courseTeacher.findUnique.mockResolvedValue({ status: "ACCEPTED" });
    await expect(
      requirePermission(makeReq(), "delete", "lesson", { courseId: "c1" }),
    ).resolves.toBeTruthy();
  });

  it("create with no options still passes for a teacher (unchanged)", async () => {
    mockGetSession.mockResolvedValue(teacher());
    await expect(requirePermission(makeReq(), "create", "course")).resolves.toBeTruthy();
  });

  it("create with ownerId = self passes for a teacher (unchanged)", async () => {
    mockGetSession.mockResolvedValue(teacher());
    await expect(
      requirePermission(makeReq(), "create", "bank_question", { ownerId: "u1" }),
    ).resolves.toBeTruthy();
  });

  it("update with courseId = a course the teacher owns still passes (scope path unchanged)", async () => {
    mockGetSession.mockResolvedValue(teacher());
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "u1" });
    prismaMock.courseTeacher.findUnique.mockResolvedValue(null);
    await expect(
      requirePermission(makeReq(), "update", "lesson", { courseId: "c1" }),
    ).resolves.toBeTruthy();
  });
});

describe("requirePermission — team-aware course ownership (courseId, D-139/13b)", () => {
  const teacher = () => ({ user: sessionUser({ role: "teacher", id: "u1" }) });

  it("allows the course owner", async () => {
    mockGetSession.mockResolvedValue(teacher());
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "u1" });
    prismaMock.courseTeacher.findUnique.mockResolvedValue(null);
    await expect(
      requirePermission(makeReq(), "update", "module", { courseId: "c1" }),
    ).resolves.toBeTruthy();
  });

  it("allows an accepted co-teacher", async () => {
    mockGetSession.mockResolvedValue(teacher());
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "someone-else" });
    prismaMock.courseTeacher.findUnique.mockResolvedValue({ status: "ACCEPTED" });
    await expect(
      requirePermission(makeReq(), "update", "module", { courseId: "c1" }),
    ).resolves.toBeTruthy();
  });

  it("blocks a co-teacher invite that is still PENDING (not yet accepted)", async () => {
    mockGetSession.mockResolvedValue(teacher());
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "someone-else" });
    prismaMock.courseTeacher.findUnique.mockResolvedValue({ status: "PENDING" });
    await expect(
      requirePermission(makeReq(), "update", "module", { courseId: "c1" }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("blocks a user with no relationship to the course", async () => {
    mockGetSession.mockResolvedValue(teacher());
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "someone-else" });
    prismaMock.courseTeacher.findUnique.mockResolvedValue(null);
    await expect(
      requirePermission(makeReq(), "update", "module", { courseId: "c1" }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("blocks a deleted/nonexistent course (fails closed, not open)", async () => {
    mockGetSession.mockResolvedValue(teacher());
    prismaMock.course.findUnique.mockResolvedValue(null);
    prismaMock.courseTeacher.findUnique.mockResolvedValue(null);
    await expect(
      requirePermission(makeReq(), "update", "module", { courseId: "c1" }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("requireOwner: an accepted co-teacher is NOT sufficient for owner-only actions", async () => {
    mockGetSession.mockResolvedValue(teacher());
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "someone-else" });
    prismaMock.courseTeacher.findUnique.mockResolvedValue({ status: "ACCEPTED" });
    await expect(
      requirePermission(makeReq(), "delete", "course", { courseId: "c1", requireOwner: true }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("requireOwner: the owner still passes", async () => {
    mockGetSession.mockResolvedValue(teacher());
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "u1" });
    prismaMock.courseTeacher.findUnique.mockResolvedValue(null);
    await expect(
      requirePermission(makeReq(), "delete", "course", { courseId: "c1", requireOwner: true }),
    ).resolves.toBeTruthy();
  });

  it("admin bypasses the course-team check entirely (no Prisma lookup)", async () => {
    mockGetSession.mockResolvedValue({ user: sessionUser({ role: "admin", id: "u1" }) });
    await expect(
      requirePermission(makeReq(), "delete", "course", { courseId: "c1", requireOwner: true }),
    ).resolves.toBeTruthy();
    expect(prismaMock.course.findUnique).not.toHaveBeenCalled();
  });
});

describe("isCourseTeacher", () => {
  it("is true for the owner", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "u1" });
    prismaMock.courseTeacher.findUnique.mockResolvedValue(null);
    expect(await isCourseTeacher("u1", "c1")).toBe(true);
  });
  it("is true for an accepted co-teacher", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "other" });
    prismaMock.courseTeacher.findUnique.mockResolvedValue({ status: "ACCEPTED" });
    expect(await isCourseTeacher("u1", "c1")).toBe(true);
  });
  it("is false otherwise", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "other" });
    prismaMock.courseTeacher.findUnique.mockResolvedValue(null);
    expect(await isCourseTeacher("u1", "c1")).toBe(false);
  });
});

describe("assertLearner (D-150: teachers cannot learn)", () => {
  const userWith = (role: AuthUser["role"]): AuthUser => ({
    id: "u1",
    email: "u1@test.dev",
    role,
    tier: "free",
    tierExpiresAt: null,
    themePreset: null,
  });

  it("throws for a teacher", () => {
    expect(() => assertLearner(userWith("teacher"))).toThrow(AuthError);
  });
  it("does not throw for a student or admin", () => {
    expect(() => assertLearner(userWith("student"))).not.toThrow();
    expect(() => assertLearner(userWith("admin"))).not.toThrow();
  });
});

describe("requireAuth / requireAdmin", () => {
  it("requireAuth throws 401 with no session", async () => {
    mockGetSession.mockResolvedValue(null);
    await expect(requireAuth(makeReq())).rejects.toMatchObject({ status: 401 });
  });
  it("requireAuth returns the user when authenticated", async () => {
    mockGetSession.mockResolvedValue({ user: sessionUser() });
    expect((await requireAuth(makeReq())).id).toBe("u1");
  });
  it("requireAdmin throws 403 for a non-admin", async () => {
    mockGetSession.mockResolvedValue({ user: sessionUser({ role: "teacher" }) });
    await expect(requireAdmin(makeReq())).rejects.toMatchObject({ status: 403 });
  });
  it("requireAdmin returns the user for an admin", async () => {
    mockGetSession.mockResolvedValue({ user: sessionUser({ role: "admin" }) });
    expect((await requireAdmin(makeReq())).role).toBe("admin");
  });
});

describe("getCurrentUser (Server Component / server action, no NextRequest)", () => {
  it("returns null when there is no session", async () => {
    mockGetSession.mockResolvedValue(null);
    expect(await getCurrentUser()).toBeNull();
  });

  it("returns null when the session carries no user", async () => {
    mockGetSession.mockResolvedValue({ user: null });
    expect(await getCurrentUser()).toBeNull();
  });

  it("returns null when the user is banned", async () => {
    mockGetSession.mockResolvedValue({ user: sessionUser({ banned: true }) });
    expect(await getCurrentUser()).toBeNull();
  });

  it("maps a full session, parsing tierExpiresAt and passing themePreset through", async () => {
    mockGetSession.mockResolvedValue({ user: sessionUser() });
    const user = await getCurrentUser();
    expect(user).toMatchObject({
      id: "u1",
      email: "u1@test.dev",
      role: "teacher",
      tier: "premium",
      themePreset: "sunrise",
    });
    expect(user?.tierExpiresAt).toEqual(new Date("2026-08-01T00:00:00.000Z"));
  });

  it("notes the user against the rid from headers() for the access log", async () => {
    mockHeaders.mockResolvedValue(new Headers({ "x-lh-rid": "r2" }));
    mockGetSession.mockResolvedValue({ user: sessionUser({ id: "u1", role: "teacher" }) });
    await getCurrentUser();
    expect(mockNoteRequestUser).toHaveBeenCalledWith("r2", { userId: "u1", role: "teacher" });
  });

  it("passes impersonatedBy through as impBy for the access log", async () => {
    mockHeaders.mockResolvedValue(new Headers({ "x-lh-rid": "r3" }));
    mockGetSession.mockResolvedValue({
      user: sessionUser({ id: "u1", role: "teacher" }),
      session: { impersonatedBy: "admin-1" },
    });
    await getCurrentUser();
    expect(mockNoteRequestUser).toHaveBeenCalledWith("r3", {
      userId: "u1",
      role: "teacher",
      impBy: "admin-1",
    });
  });

  it("defaults tier to free, tierExpiresAt to null, and themePreset to null when absent", async () => {
    mockGetSession.mockResolvedValue({
      user: sessionUser({ tier: undefined, tierExpiresAt: null, themePreset: undefined }),
    });
    const user = await getCurrentUser();
    expect(user?.tier).toBe("free");
    expect(user?.tierExpiresAt).toBeNull();
    expect(user?.themePreset).toBeNull();
  });

  it("sets forcePasswordChange=true when session carries forcePasswordChange without impersonatedBy", async () => {
    mockGetSession.mockResolvedValue({
      user: sessionUser(),
      session: { forcePasswordChange: true },
    });
    const user = await getCurrentUser();
    expect(user?.forcePasswordChange).toBe(true);
  });

  it("sets forcePasswordChange=false when session is impersonated even if forcePasswordChange=true", async () => {
    mockGetSession.mockResolvedValue({
      user: sessionUser(),
      session: { forcePasswordChange: true, impersonatedBy: "admin-1" },
    });
    const user = await getCurrentUser();
    expect(user?.forcePasswordChange).toBe(false);
  });

  it("defaults forcePasswordChange to false when absent on session", async () => {
    mockGetSession.mockResolvedValue({ user: sessionUser() });
    const user = await getCurrentUser();
    expect(user?.forcePasswordChange).toBe(false);
    expect(user?.impersonatedBy).toBeNull();
  });

  it("populates impersonatedBy from session when impersonated", async () => {
    mockGetSession.mockResolvedValue({
      user: sessionUser(),
      session: { impersonatedBy: "admin-1" },
    });
    const user = await getCurrentUser();
    expect(user?.impersonatedBy).toBe("admin-1");
  });
});
