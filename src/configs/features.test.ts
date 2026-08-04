import { describe, expect, it } from "vitest";
import {
  FEATURE_CATEGORY_ORDER,
  FEATURE_REGISTRY,
  FEATURES,
  FeatureCategory,
  type FeatureDef,
  featureDef,
  PLAN_KEYS,
  registryDefault,
} from "./features";

describe("FEATURE_REGISTRY invariants", () => {
  // Widen from the narrow `satisfies` literal types so the enum branch below is
  // type-checkable even while no registry entry is currently of type "enum".
  const entries = Object.entries(FEATURE_REGISTRY) as [string, FeatureDef][];

  it("every entry's map key equals its declared key", () => {
    for (const [mapKey, def] of entries) {
      expect(def.key).toBe(mapKey);
    }
  });

  it("every entry has a valid value type", () => {
    for (const [, def] of entries) {
      expect(["boolean", "number", "enum"]).toContain(def.type);
    }
  });

  it("defaults match their declared value type (fail-closed baseline)", () => {
    for (const [, def] of entries) {
      if (def.type === "boolean") expect(typeof def.default).toBe("boolean");
      if (def.type === "number") expect(typeof def.default).toBe("number");
      if (def.type === "enum") expect(typeof def.default).toBe("string");
    }
  });

  it("boolean features fail closed to false", () => {
    for (const [, def] of entries) {
      if (def.type === "boolean") expect(def.default).toBe(false);
    }
  });

  it("enum features declare options that include their default", () => {
    for (const [, def] of entries) {
      if (def.type === "enum") {
        expect(def.options).toBeDefined();
        expect(def.options).toContain(def.default as string);
      }
    }
  });

  it("every category is a known FeatureCategory", () => {
    const known = new Set(Object.values(FeatureCategory));
    for (const [, def] of entries) {
      expect(known.has(def.category)).toBe(true);
    }
  });
});

describe("external_embed (D-<n> — khối nhúng nội dung ngoài)", () => {
  it("là boolean, fail-closed false, nhóm Authoring", () => {
    const def = FEATURE_REGISTRY.external_embed;
    expect(def.type).toBe("boolean");
    expect(def.default).toBe(false);
    expect(def.category).toBe(FeatureCategory.Authoring);
  });

  it("có nhãn i18n ở CẢ vi và en (D-200)", async () => {
    const { vi } = await import("@/i18n/messages/vi");
    const { en } = await import("@/i18n/messages/en");
    expect(vi.features.names.external_embed).toBeTruthy();
    expect(en.features.names.external_embed).toBeTruthy();
  });
});

describe("FEATURE_CATEGORY_ORDER", () => {
  it("lists every category exactly once", () => {
    const all = Object.values(FeatureCategory);
    expect([...FEATURE_CATEGORY_ORDER].sort()).toEqual([...all].sort());
    expect(FEATURE_CATEGORY_ORDER.length).toBe(all.length);
  });
});

describe("FEATURES back-compat map", () => {
  it("maps UPPER_CASE aliases to the lower-case key", () => {
    expect(FEATURES.RICH_EDITOR_MATH).toBe("rich_editor_math");
    expect(FEATURES.AUTOSAVE).toBe("autosave");
    expect(FEATURES.DEVICE_LIMIT).toBe("device_limit");
  });

  it("has one alias per registry entry", () => {
    expect(Object.keys(FEATURES).length).toBe(Object.keys(FEATURE_REGISTRY).length);
  });
});

describe("featureDef / registryDefault", () => {
  it("featureDef returns the def for a known key, undefined otherwise", () => {
    expect(featureDef("autosave")?.type).toBe("boolean");
    expect(featureDef("does_not_exist")).toBeUndefined();
  });

  it("registryDefault returns the registered default, or false for unknown keys", () => {
    expect(registryDefault("device_limit")).toBe(1);
    expect(registryDefault("autosave")).toBe(false);
    expect(registryDefault("does_not_exist")).toBe(false);
  });
});

describe("PLAN_KEYS", () => {
  it("is the hierarchical free → premium → ultra ordering", () => {
    expect(PLAN_KEYS).toEqual(["free", "premium", "ultra"]);
  });
});
