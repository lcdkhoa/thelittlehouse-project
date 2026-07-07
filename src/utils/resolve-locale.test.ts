import { describe, expect, it } from "vitest";
import { resolveLocale } from "./resolve-locale";

// Covers the bilingual-field contract: fields may be a plain string or a
// { en, vi } pair, and every read must go through resolveLocale (never index
// the field directly). See CLAUDE.md → "Bilingual content".

describe("resolveLocale", () => {
  it("returns a plain string unchanged, regardless of locale", () => {
    expect(resolveLocale("Hello", "en")).toBe("Hello");
    expect(resolveLocale("Hello", "vi")).toBe("Hello");
  });

  it("picks the requested locale from a localized pair", () => {
    const field = { en: "Course", vi: "Khóa học" };
    expect(resolveLocale(field, "en")).toBe("Course");
    expect(resolveLocale(field, "vi")).toBe("Khóa học");
  });

  it("falls back to en when the requested locale is missing", () => {
    expect(resolveLocale({ en: "Only English" }, "vi")).toBe("Only English");
  });

  it("defaults to en locale when none is passed", () => {
    expect(resolveLocale({ en: "Default", vi: "Mặc định" })).toBe("Default");
  });

  it("returns an empty string for undefined input", () => {
    expect(resolveLocale(undefined)).toBe("");
    expect(resolveLocale(undefined, "vi")).toBe("");
  });
});
