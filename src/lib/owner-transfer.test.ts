import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

vi.mock("@/lib/entitlements", () => ({
  getLimitForTier: vi.fn(async () => 100),
  hasFeatureForTier: vi.fn(async () => true),
}));

vi.mock("@/lib/subscription-core", () => ({
  effectiveTier: vi.fn(() => "premium"),
}));

import { evaluateForCourse, getCooldown, resolveRecipient } from "./owner-transfer";
import { INTERACTIVE_CLASSIFICATION_TYPES, TRANSFER_COOLDOWN_MS } from "./owner-transfer-core";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("resolveRecipient", () => {
  it("returns NOT_TEACHER when the user is missing, not a teacher, banned, or unverified", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce(null);
    expect(await resolveRecipient("a@x.com")).toEqual({ ok: false, code: "NOT_TEACHER" });

    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: "u1",
      email: "a@x.com",
      name: "A",
      role: "admin",
      banned: false,
      emailVerified: true,
      tier: "ultra",
      tierExpiresAt: null,
      themePreset: null,
      brandId: null,
    });
    expect(await resolveRecipient("a@x.com")).toEqual({ ok: false, code: "NOT_TEACHER" });

    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: "u1",
      email: "a@x.com",
      name: "A",
      role: "teacher",
      banned: true,
      emailVerified: true,
      tier: null,
      tierExpiresAt: null,
      themePreset: null,
      brandId: null,
    });
    expect(await resolveRecipient("a@x.com")).toEqual({ ok: false, code: "NOT_TEACHER" });

    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: "u1",
      email: "a@x.com",
      name: "A",
      role: "teacher",
      banned: false,
      emailVerified: false,
      tier: null,
      tierExpiresAt: null,
      themePreset: null,
      brandId: null,
    });
    expect(await resolveRecipient("a@x.com")).toEqual({ ok: false, code: "NOT_TEACHER" });
  });

  it("returns the teacher profile without role/banned/emailVerified fields", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "t1",
      email: "t@x.com",
      name: "Tara",
      role: "teacher",
      banned: false,
      emailVerified: true,
      tier: "premium",
      tierExpiresAt: null,
      themePreset: "pine",
      brandId: "nha-nho",
    });
    const result = await resolveRecipient("t@x.com");
    expect(result).toEqual({
      ok: true,
      user: {
        id: "t1",
        email: "t@x.com",
        name: "Tara",
        tier: "premium",
        tierExpiresAt: null,
        themePreset: "pine",
        brandId: "nha-nho",
      },
    });
  });
});

describe("getCooldown", () => {
  it("is not blocked when the course has never had an ACCEPTED transfer", async () => {
    prismaMock.courseOwnerTransfer.findFirst.mockResolvedValue(null);
    expect(await getCooldown("c1")).toEqual({
      blocked: false,
      availableAt: null,
      lastFromUserId: null,
    });
  });

  it("is blocked inside the cooldown window and exposes the previous owner", async () => {
    const respondedAt = new Date(Date.now() - 60_000);
    prismaMock.courseOwnerTransfer.findFirst.mockResolvedValue({
      respondedAt,
      fromUserId: "old-owner",
    });
    const result = await getCooldown("c1");
    expect(result.blocked).toBe(true);
    expect(result.lastFromUserId).toBe("old-owner");
    expect(result.availableAt?.getTime()).toBe(respondedAt.getTime() + TRANSFER_COOLDOWN_MS);
  });

  it("is not blocked after the cooldown window", async () => {
    const respondedAt = new Date(Date.now() - TRANSFER_COOLDOWN_MS - 1_000);
    prismaMock.courseOwnerTransfer.findFirst.mockResolvedValue({
      respondedAt,
      fromUserId: "old-owner",
    });
    const result = await getCooldown("c1");
    expect(result.blocked).toBe(false);
    expect(result.availableAt?.getTime()).toBe(respondedAt.getTime() + TRANSFER_COOLDOWN_MS);
  });
});

describe("evaluateForCourse / collectAdvancedContent (C-10b)", () => {
  it("counts ORDERING with CLASSIFICATION under interactiveClassification", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      visibility: "PUBLIC",
      seriesId: null,
      shareToken: null,
      ownerId: "o1",
      owner: { themePreset: null },
      certConfig: null,
    });
    prismaMock.enrollment.count.mockResolvedValue(0);
    prismaMock.courseTeacher.count.mockResolvedValue(0);
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 0 } });
    prismaMock.module.count.mockResolvedValue(0);
    prismaMock.courseSetting.findUnique.mockResolvedValue(null);
    prismaMock.course.count.mockResolvedValue(0);
    prismaMock.courseTeacher.findUnique.mockResolvedValue(null);
    prismaMock.quiz.count.mockResolvedValue(0);
    // media, chart, classification|ordering, group — four question.count calls
    prismaMock.question.count
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(0);

    const evaluation = await evaluateForCourse(
      "c1",
      { id: "t2", tier: "free", tierExpiresAt: null, themePreset: null },
      true,
    );
    expect(evaluation).not.toBeNull();

    const typeFilters = prismaMock.question.count.mock.calls.map(
      (call: [{ where?: { type?: unknown } }]) => call[0]?.where?.type,
    );
    expect(typeFilters).toContainEqual({ in: [...INTERACTIVE_CLASSIFICATION_TYPES] });
    expect(typeFilters).not.toContain("CLASSIFICATION");
  });
});
