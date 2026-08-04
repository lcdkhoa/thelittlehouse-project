import { describe, expect, it, vi } from "vitest";
import { createTranslator } from "@/i18n";
import { en } from "@/i18n/messages/en";
import { vi as viMsg } from "@/i18n/messages/vi";
import { resolveFieldError, serverErrorMessage } from "./resolve-field-error";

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

  /**
   * A tier-1 error can arrive as a `DomainError` CODE, not just an
   * `errors.field.*` key: `handleApiError` puts `error.message` — the code — into
   * `error`, and the client routes it onto the field named by `field`. Without
   * the `errors.domain.*` lookup that `serverErrorText` already does, every such
   * code painted the field with the generic "Invalid data", throwing away the one
   * thing the server bothered to say.
   */
  it("resolves a DomainError code through errors.domain", () => {
    const t = createTranslator("vi");
    expect(resolveFieldError(t, "INVALID_PASSWORD")).toBe(viMsg.errors.domain.INVALID_PASSWORD);
  });

  it("falls back to errors.validation for a code with no errors.domain entry", () => {
    const t = createTranslator("en");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const msg = resolveFieldError(t, "TOTALLY_UNKNOWN_CODE");
    expect(msg).toBe(en.errors.validation);
    expect(msg).not.toBe("TOTALLY_UNKNOWN_CODE");
    expect(msg).not.toBe("errors.domain.TOTALLY_UNKNOWN_CODE");
    warn.mockRestore();
  });
});

/**
 * serverErrorMessage — the stopgap for surfaces that still render a caught
 * `err.message` (D-318 G1). Since handleApiError returns KEYS and DomainError
 * CODES, those surfaces printed raw strings like "errors.validation" on screen.
 */
describe("serverErrorMessage", () => {
  it("resolves a server i18n key instead of showing it raw", () => {
    const t = createTranslator("vi");
    const msg = serverErrorMessage(t, new Error("errors.validation"), "fallback");
    expect(msg).toBe(viMsg.errors.validation);
    expect(msg).not.toBe("errors.validation");
  });

  it("falls back to the CALLER's contextual message for an unknown code", () => {
    const t = createTranslator("en");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // A DomainError code with no i18n entry must not become the generic
    // "Invalid data" — the caller knows which action failed.
    expect(serverErrorMessage(t, new Error("ADMIN_GRANT_MONTHS_REQUIRED"), "Could not save")).toBe(
      "Could not save",
    );
    expect(
      serverErrorMessage(t, new Error("ADMIN_GRANT_MONTHS_REQUIRED"), "Could not save"),
    ).not.toBe(en.errors.validation);
    warn.mockRestore();
  });

  it("passes SERVER PROSE through untouched", () => {
    const t = createTranslator("en");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // handleApiError forwards error.message verbatim for AuthError,
    // RateLimitError, FeatureError and Better Auth APIError. That text is
    // written for the user — swapping it for a generic fallback loses info.
    expect(
      serverErrorMessage(t, new Error("Too many attempts, try again in 60s"), "fallback"),
    ).toBe("Too many attempts, try again in 60s");
    expect(serverErrorMessage(t, new Error("Audit failed"), "fallback")).toBe("Audit failed");
    // Prose must not even reach translate() — no missing-message warning.
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("falls back for an empty, missing, or non-Error rejection", () => {
    const t = createTranslator("en");
    expect(serverErrorMessage(t, new Error(""), "fallback")).toBe("fallback");
    expect(serverErrorMessage(t, undefined, "fallback")).toBe("fallback");
    expect(serverErrorMessage(t, { weird: true }, "fallback")).toBe("fallback");
    // A thrown bare string must NOT be surfaced — same as before D-319.
    expect(serverErrorMessage(t, "boom", "fallback")).toBe("fallback");
  });
});

/**
 * DomainError codes get an i18n home under `errors.domain.<CODE>` (D-323).
 * Before this, EVERY code fell through to the caller's contextual fallback, so
 * a learner told "the class is full" and one told "this invite isn't yours"
 * read the exact same sentence — the code carried the distinction and the UI
 * threw it away.
 */
describe("serverErrorMessage — DomainError codes", () => {
  it("resolves a code that has an errors.domain entry", () => {
    const t = createTranslator("vi");
    const msg = serverErrorMessage(t, new Error("CLASS_FULL"), "fallback");
    expect(msg).toBe(viMsg.errors.domain.CLASS_FULL);
    expect(msg).not.toBe("fallback");
    expect(msg).not.toBe("CLASS_FULL");
  });

  it("still falls back to the caller's message for a code with no entry", () => {
    const t = createTranslator("en");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(serverErrorMessage(t, new Error("ADMIN_GRANT_MONTHS_REQUIRED"), "Could not save")).toBe(
      "Could not save",
    );
    warn.mockRestore();
  });

  it("never leaks the raw code onto the screen", () => {
    const t = createTranslator("en");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const code of ["CLASS_FULL", "TOTALLY_UNKNOWN_CODE"]) {
      expect(serverErrorMessage(t, new Error(code), "fallback")).not.toBe(code);
      expect(serverErrorMessage(t, new Error(code), "fallback")).not.toBe(`errors.domain.${code}`);
    }
    warn.mockRestore();
  });
});

describe("errors.field catalog parity", () => {
  it("keeps the same keys in vi and en", () => {
    expect(deepKeys(viMsg.errors.field).sort()).toEqual(deepKeys(en.errors.field).sort());
  });

  it("keeps the same errors.domain keys in vi and en", () => {
    expect(deepKeys(viMsg.errors.domain).sort()).toEqual(deepKeys(en.errors.domain).sort());
  });
});
