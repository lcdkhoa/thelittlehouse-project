import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/brands/server", () => ({
  getRequestBrand: vi.fn(async () => ({ id: "nha-nho" })),
}));
const hasFeatureForTier = vi.fn();
vi.mock("@/lib/entitlements", () => ({
  hasFeatureForTier: (...args: unknown[]) => hasFeatureForTier(...args),
}));
const resolveSkinId = vi.fn(() => "skin-x");
vi.mock("@/themes/registry", () => ({
  resolveSkinId: (...args: unknown[]) => resolveSkinId(...args),
}));

import { resolvePlayerChrome } from "./player-chrome";

const OWNER = { tier: "premium", tierExpiresAt: null, themePreset: "ocean" };

beforeEach(() => {
  resetPrismaMock();
  hasFeatureForTier.mockReset().mockResolvedValue(true);
  resolveSkinId.mockClear().mockReturnValue("skin-x");
  prismaMock.courseSetting.findUnique.mockResolvedValue(null);
  prismaMock.user.findUnique.mockResolvedValue(OWNER);
});

describe("resolvePlayerChrome", () => {
  it("resolves the owner-tier skin and passes the owner's theme preset through", async () => {
    const chrome = await resolvePlayerChrome("c1", "owner-1", {
      id: "student-1",
      role: "student",
    });
    expect(chrome.skinId).toBe("skin-x");
    expect(resolveSkinId).toHaveBeenCalledWith(
      expect.objectContaining({ themePreset: "ocean", canUse: true, hostBrandId: "nha-nho" }),
    );
  });

  it("looks up BOTH the viewer's and the owner's settings row for a non-owner learner", async () => {
    await resolvePlayerChrome("c1", "owner-1", { id: "student-1", role: "student" });
    expect(prismaMock.courseSetting.findUnique).toHaveBeenCalledTimes(2);
  });

  it("reuses the viewer's row as the owner row when the viewer IS the owner (one lookup)", async () => {
    await resolvePlayerChrome("c1", "owner-1", { id: "owner-1", role: "teacher" });
    expect(prismaMock.courseSetting.findUnique).toHaveBeenCalledTimes(1);
  });

  it("skips the viewer lookup for an anonymous visitor but still resolves the owner's row", async () => {
    await resolvePlayerChrome("c1", "owner-1", null);
    // Only the owner row is fetched (no viewer id to look up).
    expect(prismaMock.courseSetting.findUnique).toHaveBeenCalledTimes(1);
  });

  it("gates background customization on the owner's tier for a normal learner", async () => {
    hasFeatureForTier.mockResolvedValue(false);
    const chrome = await resolvePlayerChrome("c1", "owner-1", { id: "s", role: "student" });
    expect(chrome.canCustomizeBg).toBe(false);
  });

  it("lets an admin customize the background even when the owner's tier can't", async () => {
    hasFeatureForTier.mockResolvedValue(false);
    const chrome = await resolvePlayerChrome("c1", "owner-1", { id: "a", role: "admin" });
    expect(chrome.canCustomizeBg).toBe(true);
  });

  it("returns settings for a course with no owner without hitting the user table", async () => {
    const chrome = await resolvePlayerChrome("c1", null, { id: "s", role: "student" });
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
    expect(chrome.initialSettings).toBeTruthy();
    expect(chrome.resetDefaults).toBeTruthy();
  });
});
