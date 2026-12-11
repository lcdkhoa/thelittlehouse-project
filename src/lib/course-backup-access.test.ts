import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

/**
 * Tests for requireCourseBackupAccess — owner-only + Ultra gate shared by all
 * three backup/restore routes. Auth (requireAuth) and the entitlement gate
 * (requireFeatureForTier) are mocked; prisma.course.findUnique is mocked via
 * prismaMock. Mirrors patterns in src/lib/course-access.test.ts.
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

vi.mock("@/lib/subscription-core", () => ({ effectiveTier: vi.fn() }));

import { requireCourseBackupAccess } from "./course-backup-access";
import { AuthError, requireAuth } from "@/lib/auth";
import { requireFeatureForTier } from "@/lib/entitlements";
import { effectiveTier } from "@/lib/subscription-core";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRequireFeature = vi.mocked(requireFeatureForTier);
const mockedEffectiveTier = vi.mocked(effectiveTier);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}

const owner = { id: "u-owner", email: "o@x.com", role: "teacher" as const };
const admin = { id: "u-admin", email: "a@x.com", role: "admin" as const };
const stranger = { id: "u-stranger", email: "s@x.com", role: "teacher" as const };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedEffectiveTier.mockReturnValue("ultra");
  mockedRequireFeature.mockResolvedValue(undefined);
});

describe("requireCourseBackupAccess", () => {
  it("allows the course owner when the feature gate passes", async () => {
    mockedRequireAuth.mockResolvedValue(owner as never);
    prismaMock.course.findUnique.mockResolvedValue({
      id: "c1",
      title: "Khóa A",
      ownerId: "u-owner",
      owner: { tier: "ultra", tierExpiresAt: null },
    });

    const result = await requireCourseBackupAccess(makeReq(), "c1");

    expect(result.user).toBe(owner);
    expect(result.course).toEqual({ id: "c1", title: "Khóa A", ownerId: "u-owner" });
    expect(mockedRequireFeature).toHaveBeenCalledWith("ultra", expect.any(String), {
      isAdmin: false,
    });
  });

  it("allows an admin even when not the owner", async () => {
    mockedRequireAuth.mockResolvedValue(admin as never);
    prismaMock.course.findUnique.mockResolvedValue({
      id: "c1",
      title: "Khóa A",
      ownerId: "u-owner",
      owner: { tier: "ultra", tierExpiresAt: null },
    });

    const result = await requireCourseBackupAccess(makeReq(), "c1");
    expect(result.user).toBe(admin);
  });

  it("throws 403 when the course does not exist", async () => {
    mockedRequireAuth.mockResolvedValue(owner as never);
    prismaMock.course.findUnique.mockResolvedValue(null);

    await expect(requireCourseBackupAccess(makeReq(), "missing")).rejects.toMatchObject({
      status: 403,
    });
    expect(mockedRequireFeature).not.toHaveBeenCalled();
  });

  it("throws 403 when the requester is a non-owner, non-admin (a co-teacher is not enough)", async () => {
    mockedRequireAuth.mockResolvedValue(stranger as never);
    prismaMock.course.findUnique.mockResolvedValue({
      id: "c1",
      title: "Khóa A",
      ownerId: "u-owner",
      owner: { tier: "ultra", tierExpiresAt: null },
    });

    await expect(requireCourseBackupAccess(makeReq(), "c1")).rejects.toMatchObject({
      status: 403,
    });
    expect(mockedRequireFeature).not.toHaveBeenCalled();
  });

  it("propagates a feature-gate rejection (e.g. non-Ultra owner)", async () => {
    mockedRequireAuth.mockResolvedValue(owner as never);
    prismaMock.course.findUnique.mockResolvedValue({
      id: "c1",
      title: "Khóa A",
      ownerId: "u-owner",
      owner: { tier: "free", tierExpiresAt: null },
    });
    mockedEffectiveTier.mockReturnValue("free");
    mockedRequireFeature.mockRejectedValue(new AuthError(403, "Ultra required"));

    await expect(requireCourseBackupAccess(makeReq(), "c1")).rejects.toMatchObject({
      status: 403,
    });
  });

  it("admin bypasses course_backup_restore on a free-tier owner's course; owner gets 403", async () => {
    const { FeatureError } = await import("@/lib/entitlements-core");
    prismaMock.course.findUnique.mockResolvedValue({
      id: "c1",
      title: "Khóa A",
      ownerId: "u-owner",
      owner: { tier: "free", tierExpiresAt: null },
    });
    mockedEffectiveTier.mockReturnValue("free");
    mockedRequireFeature.mockImplementation(async (tier, feature, opts) => {
      if (tier === "free" && !opts?.isAdmin) throw new FeatureError(feature, "ultra");
    });

    mockedRequireAuth.mockResolvedValue(admin as never);
    const result = await requireCourseBackupAccess(makeReq(), "c1");
    expect(result.user).toBe(admin);

    mockedRequireAuth.mockResolvedValue(owner as never);
    await expect(requireCourseBackupAccess(makeReq(), "c1")).rejects.toMatchObject({
      status: 403,
    });
  });

  it("propagates AuthError from requireAuth (unauthenticated)", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Unauthorized"));

    await expect(requireCourseBackupAccess(makeReq(), "c1")).rejects.toMatchObject({
      status: 401,
    });
    expect(prismaMock.course.findUnique).not.toHaveBeenCalled();
  });
});
