import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

vi.mock("./auth", () => {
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
vi.mock("./entitlements", () => ({ requireFeatureForTier: vi.fn() }));
vi.mock("./prisma", () => ({
  prisma: { course: { findUnique: vi.fn() }, courseProctorConfig: { findUnique: vi.fn() } },
}));

import { getProctorPolicy, requireProctorOwner } from "./proctor-config";
import { AuthError } from "./auth";
import { requireAuth } from "./auth";
import { requireFeatureForTier } from "./entitlements";
import { prisma } from "./prisma";
import { FEATURES } from "@/configs/features";

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;
const req = { headers: new Headers() } as unknown as NextRequest;

beforeEach(() => {
  vi.clearAllMocks();
  asMock(requireAuth).mockResolvedValue({ id: "u-owner", role: "teacher" });
});

describe("requireProctorOwner", () => {
  it("gates enabling on the owner's EFFECTIVE tier — an expired paid tier reads as free", async () => {
    // Owner's `tier` column still says premium, but it expired before the daily
    // cron flipped it to free. Enabling proctoring must gate on the effective
    // tier (free), not the stale raw column.
    asMock(prisma.course.findUnique).mockResolvedValue({
      ownerId: "u-owner",
      owner: { tier: "premium", tierExpiresAt: new Date("2020-01-01") },
    });

    await requireProctorOwner(req, "c1", { gate: true });

    expect(requireFeatureForTier).toHaveBeenCalledWith("free", FEATURES.QUIZ_PROCTORING);
  });

  it("does not gate the disable path (a downgraded owner can always turn it off)", async () => {
    asMock(prisma.course.findUnique).mockResolvedValue({
      ownerId: "u-owner",
      owner: { tier: "free", tierExpiresAt: null },
    });

    await requireProctorOwner(req, "c1", { gate: false });

    expect(requireFeatureForTier).not.toHaveBeenCalled();
  });

  it("throws AuthError(403) when the course does not exist", async () => {
    asMock(prisma.course.findUnique).mockResolvedValue(null);
    await expect(requireProctorOwner(req, "missing", { gate: false })).rejects.toMatchObject({
      status: 403,
    });
  });

  it("throws AuthError(403) when a non-owner non-admin tries to modify", async () => {
    asMock(requireAuth).mockResolvedValue({ id: "someone-else", role: "teacher" });
    asMock(prisma.course.findUnique).mockResolvedValue({
      ownerId: "u-owner",
      owner: { tier: "premium", tierExpiresAt: null },
    });
    await expect(requireProctorOwner(req, "c1", { gate: false })).rejects.toBeInstanceOf(AuthError);
  });

  it("lets an admin bypass ownership AND the tier gate", async () => {
    asMock(requireAuth).mockResolvedValue({ id: "an-admin", role: "admin" });
    asMock(prisma.course.findUnique).mockResolvedValue({
      ownerId: "u-owner",
      owner: { tier: "free", tierExpiresAt: null },
    });
    const out = await requireProctorOwner(req, "c1", { gate: true });
    expect(out.ownerId).toBe("u-owner");
    expect(requireFeatureForTier).not.toHaveBeenCalled();
  });

  it("gates on an active paid tier (not expired)", async () => {
    const future = new Date(Date.now() + 30 * 24 * 3600 * 1000);
    asMock(prisma.course.findUnique).mockResolvedValue({
      ownerId: "u-owner",
      owner: { tier: "premium", tierExpiresAt: future },
    });
    await requireProctorOwner(req, "c1", { gate: true });
    expect(requireFeatureForTier).toHaveBeenCalledWith("premium", FEATURES.QUIZ_PROCTORING);
  });
});

describe("getProctorPolicy", () => {
  it("returns the policy when the course is proctored", async () => {
    asMock(prisma.courseProctorConfig.findUnique).mockResolvedValue({
      enabled: true,
      awayGraceSeconds: 15,
      pledgeText: "I will not cheat",
    });
    expect(await getProctorPolicy("c1")).toEqual({
      enabled: true,
      awayGraceSeconds: 15,
      pledgeText: "I will not cheat",
    });
  });

  it("collapses a disabled config to null", async () => {
    asMock(prisma.courseProctorConfig.findUnique).mockResolvedValue({
      enabled: false,
      awayGraceSeconds: 15,
      pledgeText: "x",
    });
    expect(await getProctorPolicy("c1")).toBeNull();
  });

  it("collapses a missing config to null", async () => {
    asMock(prisma.courseProctorConfig.findUnique).mockResolvedValue(null);
    expect(await getProctorPolicy("c1")).toBeNull();
  });
});
