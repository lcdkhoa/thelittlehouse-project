import { describe, expect, it, vi } from "vitest";
import { createTranslator } from "@/i18n";
import { en } from "@/i18n/messages/en";
import { vi as viMsg } from "@/i18n/messages/vi";
import { resolveFieldError } from "./resolve-field-error";

/**
 * resolveFieldError — never surface a raw i18n key in the UI. translate() returns
 * the key itself when the message is missing (src/i18n/index.ts), so callers must
 * fall back to errors.validation.
 */

function deepKeys(obj: unknown, prefix = ""): string[] {
  if (!obj || typeof obj !== "object") return [];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) return deepKeys(v, path);
    return [path];
  });
}

describe("resolveFieldError", () => {
  it("returns the translated message when the key exists", () => {
    const t = createTranslator("vi");
    expect(resolveFieldError(t, "errors.field.unique")).toBe(viMsg.errors.field.unique);
  });

  it("falls back to errors.validation when the key is missing (does not leak the key)", () => {
    const t = createTranslator("en");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(resolveFieldError(t, "errors.field.doesNotExist")).toBe(en.errors.validation);
    expect(resolveFieldError(t, "errors.field.doesNotExist")).not.toBe("errors.field.doesNotExist");
    warn.mockRestore();
  });
});

describe("errors.field catalog parity", () => {
  it("keeps the same keys in vi and en", () => {
    expect(deepKeys(viMsg.errors.field).sort()).toEqual(deepKeys(en.errors.field).sort());
  });
});
