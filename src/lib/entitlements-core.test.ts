import { describe, expect, it } from "vitest";
import {
  buildOwnerSnapshot,
  buildSnapshot,
  type Catalog,
  FeatureError,
  hasFeature,
  resolveRequiredPlan,
  resolveValue,
} from "./entitlements-core";

/**
 * Migrated from scripts/test-entitlements.ts and expanded to cover every branch
 * of the pure resolver: boolean/number/enum plan values, admin most-generous
 * resolution, fail-closed defaults, and the required-plan / snapshot builders.
 *
 * math = boolean (premium+), retries = number (free 5 / premium 10 / ultra none→default),
 * quality = enum (free 720p / ultra 1080p).
 */
const catalog: Catalog = {
  plans: [
    { key: "free", name: "Free", rank: 0 },
    { key: "premium", name: "Premium", rank: 1 },
    { key: "ultra", name: "Ultra", rank: 2 },
  ],
  features: [
    { key: "math", name: "Math", valueType: "boolean", options: [], default: false },
    { key: "retries", name: "Retries", valueType: "number", options: [], default: 5 },
    {
      key: "quality",
      name: "Quality",
      valueType: "enum",
      options: ["720p", "1080p"],
      default: "720p",
    },
  ],
  cells: {
    free: { retries: { enabled: true, value: "5" }, quality: { enabled: true, value: "720p" } },
    premium: { math: { enabled: true, value: null }, retries: { enabled: true, value: "10" } },
    ultra: { math: { enabled: true, value: null }, quality: { enabled: true, value: "1080p" } },
  },
};

const free = { planKey: "free", isAdmin: false };
const premium = { planKey: "premium", isAdmin: false };
const ultra = { planKey: "ultra", isAdmin: false };

describe("hasFeature (boolean gate)", () => {
  it("free lacks math, premium has it", () => {
    expect(hasFeature(catalog, "math", free)).toBe(false);
    expect(hasFeature(catalog, "math", premium)).toBe(true);
  });

  it("returns false for a number/enum feature (never === true)", () => {
    expect(hasFeature(catalog, "retries", premium)).toBe(false);
  });
});

describe("resolveValue — number features", () => {
  it("reads the per-plan value", () => {
    expect(resolveValue(catalog, "retries", free)).toBe(5);
    expect(resolveValue(catalog, "retries", premium)).toBe(10);
  });

  it("falls back to the default when a plan has no cell", () => {
    expect(resolveValue(catalog, "retries", ultra)).toBe(5);
  });

  it("falls back to the default when the stored value is not a finite number", () => {
    const bad: Catalog = {
      ...catalog,
      cells: { free: { retries: { enabled: true, value: "abc" } } },
    };
    expect(resolveValue(bad, "retries", free)).toBe(5);
  });
});

describe("resolveValue — enum features", () => {
  it("reads the per-plan value; missing cell → default", () => {
    expect(resolveValue(catalog, "quality", free)).toBe("720p");
    expect(resolveValue(catalog, "quality", ultra)).toBe("1080p");
    expect(resolveValue(catalog, "quality", premium)).toBe("720p");
  });

  it("falls back to the default when the stored enum value is not an allowed option", () => {
    const bad: Catalog = {
      ...catalog,
      cells: { free: { quality: { enabled: true, value: "4k" } } },
    };
    expect(resolveValue(bad, "quality", free)).toBe("720p");
  });
});

describe("resolveValue — fallbacks", () => {
  it("unknown plan key falls back to the free baseline", () => {
    expect(resolveValue(catalog, "retries", { planKey: "ghost", isAdmin: false })).toBe(5);
  });

  it("unknown feature key fails closed to false", () => {
    expect(resolveValue(catalog, "nope", free)).toBe(false);
  });
});

describe("resolveValue — admin gets the most-generous value", () => {
  const admin = { planKey: "free", isAdmin: true };
  it("boolean = union across plans, number = max, enum = top-rank plan", () => {
    expect(resolveValue(catalog, "math", admin)).toBe(true);
    expect(resolveValue(catalog, "retries", admin)).toBe(10);
    expect(resolveValue(catalog, "quality", admin)).toBe("1080p");
  });

  it("number admin value is at least the default when no plan beats it", () => {
    const noNumberCells: Catalog = { ...catalog, cells: {} };
    expect(resolveValue(noNumberCells, "retries", admin)).toBe(5);
  });

  it("enum admin value with no plans falls back to the default", () => {
    const noPlans: Catalog = { ...catalog, plans: [] };
    expect(resolveValue(noPlans, "quality", admin)).toBe("720p");
  });
});

describe("resolveRequiredPlan", () => {
  it("returns the cheapest plan that enables the feature", () => {
    expect(resolveRequiredPlan(catalog, "math")).toEqual({ key: "premium", name: "Premium" });
  });

  it("returns null when no plan enables the feature", () => {
    expect(resolveRequiredPlan(catalog, "nope")).toBeNull();
  });
});

describe("buildSnapshot", () => {
  it("carries resolved values and the required-plan catalog", () => {
    const snap = buildSnapshot(catalog, premium);
    expect(snap.planKey).toBe("premium");
    expect(snap.isAdmin).toBe(false);
    expect(snap.values.math).toBe(true);
    expect(snap.values.retries).toBe(10);

    const mathEntry = snap.catalog.find((e) => e.key === "math");
    expect(mathEntry?.requiredPlanKey).toBe("premium");
    expect(mathEntry?.valueType).toBe("boolean");

    // quality is enabled on the free plan, so its cheapest required plan is free.
    const qualityEntry = snap.catalog.find((e) => e.key === "quality");
    expect(qualityEntry?.requiredPlanKey).toBe("free");
  });
});

describe("buildOwnerSnapshot", () => {
  it("admin viewer on a free owner gets true for premium features; teacher and null get false", () => {
    expect(buildOwnerSnapshot(catalog, "free", "admin").values.math).toBe(true);
    expect(buildOwnerSnapshot(catalog, "free", "teacher").values.math).toBe(false);
    expect(buildOwnerSnapshot(catalog, "free", null).values.math).toBe(false);
  });

  it("returns the retired owner plan's paid values for a co-teacher when the plan is in cells but not plans", () => {
    const retiredCatalog: Catalog = {
      ...catalog,
      plans: catalog.plans.filter((p) => p.key !== "premium"),
      cells: {
        ...catalog.cells,
        legacy_pro: {
          math: { enabled: true, value: null },
          retries: { enabled: true, value: "20" },
          quality: { enabled: true, value: "1080p" },
        },
      },
    };
    const snap = buildOwnerSnapshot(retiredCatalog, "legacy_pro", "teacher");
    expect(snap.values.math).toBe(true);
    expect(snap.values.retries).toBe(20);
    expect(snap.values.quality).toBe("1080p");
  });
});

describe("FeatureError", () => {
  it("defaults its message and status, and carries limit/current details", () => {
    const err = new FeatureError(
      "retries",
      { key: "premium", name: "Premium" },
      {
        limit: 10,
        current: 11,
      },
    );
    expect(err.status).toBe(403);
    expect(err.name).toBe("FeatureError");
    expect(err.feature).toBe("retries");
    expect(err.requiredPlan).toEqual({ key: "premium", name: "Premium" });
    expect(err.limit).toBe(10);
    expect(err.current).toBe(11);
    expect(err.message).toBe("This feature requires a higher plan");
  });

  it("uses a custom message when provided", () => {
    const err = new FeatureError("math", null, { message: "nope" });
    expect(err.message).toBe("nope");
    expect(err.requiredPlan).toBeNull();
  });
});
