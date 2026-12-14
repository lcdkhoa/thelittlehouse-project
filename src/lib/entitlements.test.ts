import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

/**
 * Server entitlement layer over a mocked Prisma catalog. The pure resolver
 * (entitlements-core) is tested separately; here we cover the DB→catalog build,
 * the per-request accessors, and the tier-string variants used by auth hooks.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

vi.mock("@/lib/auth", () => ({ getAuthContext: vi.fn() }));

import {
  getCatalog,
  getEntitlementSnapshot,
  getFeatureValue,
  getFeatureValueForTier,
  getLimit,
  getLimitForTier,
  hasFeatureForTier,
  invalidateEntitlements,
  requireFeature,
  requireFeatureForTier,
  requireWithin,
  requireWithinForTier,
} from "./entitlements";
import { FeatureError, resolveRequiredPlan } from "./entitlements-core";
import { GRACE_DAYS } from "./subscription-core";
import { getAuthContext } from "@/lib/auth";

const mockedGetAuthContext = vi.mocked(getAuthContext);

/** A catalog where free device_limit=2, premium=5, ultra=10; autosave premium+. */
function seedCatalog() {
  prismaMock.plan.findMany.mockResolvedValue([
    {
      key: "free",
      name: "Free",
      rank: 0,
      isActive: true,
      features: [{ enabled: true, value: "2", feature: { key: "device_limit" } }],
    },
    {
      key: "premium",
      name: "Premium",
      rank: 1,
      isActive: true,
      features: [
        { enabled: true, value: null, feature: { key: "autosave" } },
        { enabled: true, value: "5", feature: { key: "device_limit" } },
      ],
    },
    {
      key: "ultra",
      name: "Ultra",
      rank: 2,
      isActive: true,
      features: [
        { enabled: true, value: "10", feature: { key: "device_limit" } },
        { enabled: true, value: "1440p", feature: { key: "video_upload_max_resolution" } },
      ],
    },
  ]);
  prismaMock.feature.findMany.mockResolvedValue([
    { key: "autosave", name: "Autosave", valueType: "boolean", enumOptions: [] },
    { key: "device_limit", name: "Devices", valueType: "number", enumOptions: [] },
    {
      key: "video_upload_max_resolution",
      name: "Max resolution",
      valueType: "enum",
      // Legacy/unused: the option list the resolver trusts comes from
      // FEATURE_REGISTRY, not this DB row. 1440p is the platform ceiling (D-273).
      enumOptions: ["1080p", "1440p"],
    },
  ]);
}

const req = {} as NextRequest;
const future = new Date(Date.now() + 30 * 86_400_000);

function asUser(tier: string, role = "student") {
  mockedGetAuthContext.mockResolvedValue({
    user: { id: "u1", role, tier, tierExpiresAt: tier === "free" ? null : future },
  } as never);
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  invalidateEntitlements();
  seedCatalog();
});

describe("getCatalog", () => {
  it("builds the feature set from the code registry, not the DB rows", async () => {
    const { catalog } = await getCatalog();
    // Registry drives the feature list; a DB that only returns 2 rows still yields
    // the full registry (missing ones degrade to their registry default).
    expect(catalog.features.length).toBeGreaterThan(2);
    expect(catalog.features.find((f) => f.key === "autosave")).toBeDefined();
    expect(catalog.plans.map((p) => p.key)).toEqual(["free", "premium", "ultra"]);
  });

  it("caches within the TTL — a second call does not re-query", async () => {
    await getCatalog();
    await getCatalog();
    expect(prismaMock.plan.findMany).toHaveBeenCalledOnce();
  });

  it("re-queries after invalidateEntitlements", async () => {
    await getCatalog();
    invalidateEntitlements();
    await getCatalog();
    expect(prismaMock.plan.findMany).toHaveBeenCalledTimes(2);
  });
});

describe("requireFeature (boolean gate)", () => {
  it("passes for a plan that has the feature", async () => {
    asUser("premium");
    await expect(requireFeature(req, "autosave")).resolves.toBeUndefined();
  });

  it("throws FeatureError for a plan that lacks it", async () => {
    asUser("free");
    await expect(requireFeature(req, "autosave")).rejects.toBeInstanceOf(FeatureError);
  });

  it("admin bypasses the gate", async () => {
    asUser("free", "admin");
    await expect(requireFeature(req, "autosave")).resolves.toBeUndefined();
  });

  it("treats a user with no session as an anonymous free user, not a throw", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    await expect(requireFeature(req, "autosave")).rejects.toBeInstanceOf(FeatureError);
  });

  it("falls back to the free plan once a paid tier's tierExpiresAt has lapsed", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u1", role: "student", tier: "premium", tierExpiresAt: new Date("2020-01-01") },
    } as never);
    // premium has autosave; an expired premium user must be resolved as free,
    // which lacks it — a stale tier must never leak an entitlement past expiry.
    await expect(requireFeature(req, "autosave")).rejects.toBeInstanceOf(FeatureError);
  });
});

describe("getEntitlementSnapshot", () => {
  it("builds a snapshot for a signed-in user's own tier", async () => {
    const snapshot = await getEntitlementSnapshot({
      id: "u1",
      role: "student",
      tier: "premium",
      tierExpiresAt: future,
    } as never);
    expect(snapshot.planKey).toBe("premium");
    expect(snapshot.isAdmin).toBe(false);
    expect(snapshot.values.autosave).toBe(true);
    expect(snapshot.values.device_limit).toBe(5);
  });

  it("builds a free-tier snapshot for an anonymous (null) user", async () => {
    const snapshot = await getEntitlementSnapshot(null);
    expect(snapshot.planKey).toBe("free");
    expect(snapshot.values.autosave).toBe(false);
    expect(snapshot.values.device_limit).toBe(2);
  });
});

describe("getLimit / getFeatureValue", () => {
  it("resolves the numeric per-plan value", async () => {
    asUser("free");
    expect(await getLimit(req, "device_limit")).toBe(2);
    invalidateEntitlements();
    seedCatalog();
    asUser("premium");
    expect(await getLimit(req, "device_limit")).toBe(5);
  });

  it("returns 0 for a non-number feature", async () => {
    asUser("premium");
    expect(await getLimit(req, "autosave")).toBe(0);
  });

  it("getFeatureValue stringifies a boolean feature value", async () => {
    asUser("premium");
    expect(await getFeatureValue(req, "autosave")).toBe("true");
  });

  it("getFeatureValue passes an enum value straight through (string arm)", async () => {
    asUser("ultra");
    expect(await getFeatureValue(req, "video_upload_max_resolution")).toBe("1440p");
  });
});

describe("requireWithin (quota gate)", () => {
  it("passes below the limit", async () => {
    asUser("premium"); // device_limit = 5
    await expect(requireWithin(req, "device_limit", 4)).resolves.toBeUndefined();
  });

  it("throws FEATURE_LOCKED at or above the limit with limit/current details", async () => {
    asUser("free"); // device_limit = 2
    await expect(requireWithin(req, "device_limit", 2)).rejects.toMatchObject({
      name: "FeatureError",
      limit: 2,
      current: 2,
    });
  });

  it("treats a non-number feature as a zero limit (fallback arm)", async () => {
    asUser("premium"); // autosave is boolean → limit resolves to 0
    await expect(requireWithin(req, "autosave", 0)).rejects.toMatchObject({
      name: "FeatureError",
      limit: 0,
      current: 0,
    });
  });
});

describe("tier-string variants (auth hooks, no request)", () => {
  it("getLimitForTier resolves without a request; unknown tier → free baseline", async () => {
    expect(await getLimitForTier("ultra", "device_limit")).toBe(10);
    expect(await getLimitForTier("ghost", "device_limit")).toBe(2);
    expect(await getLimitForTier(null, "device_limit")).toBe(2);
  });

  it("getLimitForTier returns 0 for a non-number feature (fallback arm)", async () => {
    expect(await getLimitForTier("premium", "autosave")).toBe(0);
  });

  it("requireWithinForTier treats a non-number feature as a zero limit", async () => {
    await expect(requireWithinForTier("premium", "autosave", 0)).rejects.toBeInstanceOf(
      FeatureError,
    );
  });

  it("getFeatureValueForTier stringifies a numeric feature (String(v) arm)", async () => {
    expect(await getFeatureValueForTier("free", "device_limit")).toBe("2");
    expect(await getFeatureValueForTier(null, "device_limit")).toBe("2"); // null → free
  });

  it("hasFeatureForTier is a boolean gate on a tier string", async () => {
    expect(await hasFeatureForTier("premium", "autosave")).toBe(true);
    expect(await hasFeatureForTier("free", "autosave")).toBe(false);
    expect(await hasFeatureForTier(null, "autosave")).toBe(false); // null → free baseline
  });

  it("requireFeatureForTier throws for a tier that lacks the feature", async () => {
    await expect(requireFeatureForTier("premium", "autosave")).resolves.toBeUndefined();
    await expect(requireFeatureForTier("free", "autosave")).rejects.toBeInstanceOf(FeatureError);
    await expect(requireFeatureForTier(null, "autosave")).rejects.toBeInstanceOf(FeatureError);
  });

  it("requireFeatureForTier opts into admin bypass only when { isAdmin: true }", async () => {
    await expect(
      requireFeatureForTier("free", "autosave", { isAdmin: true }),
    ).resolves.toBeUndefined();
    await expect(requireFeatureForTier("free", "autosave")).rejects.toBeInstanceOf(FeatureError);
    await expect(
      requireFeatureForTier("free", "autosave", { isAdmin: false }),
    ).rejects.toBeInstanceOf(FeatureError);
  });

  it("requireWithinForTier gates on the given tier", async () => {
    await expect(requireWithinForTier("ultra", "device_limit", 9)).resolves.toBeUndefined();
    await expect(requireWithinForTier("free", "device_limit", 2)).rejects.toBeInstanceOf(
      FeatureError,
    );
    await expect(requireWithinForTier(null, "device_limit", 2)).rejects.toBeInstanceOf(
      FeatureError,
    );
  });

  it("requireWithinForTier opts into admin bypass only when { isAdmin: true }", async () => {
    await expect(
      requireWithinForTier("free", "device_limit", 2, { isAdmin: true }),
    ).resolves.toBeUndefined();
    await expect(
      requireWithinForTier("free", "device_limit", 10, { isAdmin: true }),
    ).resolves.toBeUndefined();
    await expect(requireWithinForTier("free", "device_limit", 2)).rejects.toBeInstanceOf(
      FeatureError,
    );
    await expect(
      requireWithinForTier("free", "device_limit", 2, { isAdmin: false }),
    ).rejects.toBeInstanceOf(FeatureError);
  });

  it("getFeatureValueForTier resolves an enum on the owner tier (1440p only on ultra)", async () => {
    // ultra has the "1440p" DB value; free/premium degrade to the registry default.
    expect(await getFeatureValueForTier("ultra", "video_upload_max_resolution")).toBe("1440p");
    expect(await getFeatureValueForTier("premium", "video_upload_max_resolution")).toBe("1080p");
    expect(await getFeatureValueForTier("free", "video_upload_max_resolution")).toBe("1080p");
  });

  it("degrades a stale enum DB value that the registry no longer offers", async () => {
    // D-273 dropped 4K from the platform, but rows written before it still say
    // "4k" — an option the registry no longer lists, so it must fall back to the
    // registry default instead of unlocking a resolution the app cannot serve.
    invalidateEntitlements();
    seedCatalog();
    prismaMock.plan.findMany.mockResolvedValue([
      {
        key: "ultra",
        name: "Ultra",
        rank: 2,
        features: [{ enabled: true, value: "4k", feature: { key: "video_upload_max_resolution" } }],
      },
    ]);
    expect(await getFeatureValueForTier("ultra", "video_upload_max_resolution")).toBe("1080p");
  });
});

describe("retired plans (isActive: false)", () => {
  function seedWithRetired() {
    invalidateEntitlements();
    prismaMock.plan.findMany.mockResolvedValue([
      {
        key: "free",
        name: "Free",
        rank: 0,
        isActive: true,
        features: [{ enabled: true, value: "2", feature: { key: "device_limit" } }],
      },
      {
        key: "legacy_pro",
        name: "Legacy Pro",
        rank: 1,
        isActive: false,
        features: [
          { enabled: true, value: null, feature: { key: "autosave" } },
          { enabled: true, value: "25", feature: { key: "device_limit" } },
        ],
      },
      {
        key: "ultra",
        name: "Ultra",
        rank: 2,
        isActive: true,
        features: [
          { enabled: true, value: null, feature: { key: "autosave" } },
          { enabled: true, value: "10", feature: { key: "device_limit" } },
        ],
      },
    ]);
    prismaMock.feature.findMany.mockResolvedValue([
      { key: "autosave", name: "Autosave", valueType: "boolean", enumOptions: [] },
      { key: "device_limit", name: "Devices", valueType: "number", enumOptions: [] },
    ]);
  }

  it("loads all plans (no isActive filter) and keeps only active plans in catalog.plans", async () => {
    seedWithRetired();
    const { catalog } = await getCatalog();

    expect(prismaMock.plan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({ isActive: true }),
      }),
    );
    expect(prismaMock.plan.findMany.mock.calls[0][0]).not.toHaveProperty("where");
    expect(catalog.plans.map((p) => p.key)).toEqual(["free", "ultra"]);
    expect(catalog.cells.legacy_pro?.autosave?.enabled).toBe(true);
  });

  it("serves retired plan values to an active subscriber via requireFeature, getLimit, and getEntitlementSnapshot", async () => {
    seedWithRetired();
    asUser("legacy_pro");

    await expect(requireFeature(req, "autosave")).resolves.toBeUndefined();
    expect(await getLimit(req, "device_limit")).toBe(25);

    const snapshot = await getEntitlementSnapshot({
      id: "u1",
      role: "student",
      tier: "legacy_pro",
      tierExpiresAt: future,
    } as never);
    expect(snapshot.planKey).toBe("legacy_pro");
    expect(snapshot.values.autosave).toBe(true);
    expect(snapshot.values.device_limit).toBe(25);
  });

  it("drops a retired plan subscriber to free values once past tierExpiresAt + GRACE_DAYS", async () => {
    seedWithRetired();
    const expiredPastGrace = new Date(Date.now() - (GRACE_DAYS + 2) * 86_400_000);
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u1", role: "student", tier: "legacy_pro", tierExpiresAt: expiredPastGrace },
    } as never);

    await expect(requireFeature(req, "autosave")).rejects.toBeInstanceOf(FeatureError);
    expect(await getLimit(req, "device_limit")).toBe(2);
  });

  it("resolves owner-tier helpers for a retired plan and falls back to free for an unknown key", async () => {
    seedWithRetired();
    expect(await hasFeatureForTier("legacy_pro", "autosave")).toBe(true);
    expect(await getLimitForTier("legacy_pro", "device_limit")).toBe(25);
    expect(await hasFeatureForTier("no_such_plan", "autosave")).toBe(false);
    expect(await getLimitForTier("no_such_plan", "device_limit")).toBe(2);
  });

  it("never upsells a retired plan in resolveRequiredPlan and ignores it for admin most-generous", async () => {
    seedWithRetired();
    const { catalog } = await getCatalog();

    // legacy_pro has rank 1 and autosave=true, ultra has rank 2 and autosave=true;
    // retired legacy_pro must be skipped so ultra is recommended.
    expect(resolveRequiredPlan(catalog, "autosave")?.key).toBe("ultra");

    // Admin most-generous device_limit must be ultra's 10, not retired legacy_pro's 25.
    asUser("free", "admin");
    expect(await getLimit(req, "device_limit")).toBe(10);
  });
});
