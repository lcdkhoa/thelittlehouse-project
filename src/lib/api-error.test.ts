import { describe, expect, it } from "vitest";
import { classifyApiError, type ApiErrorBody } from "./api-error";

/**
 * classifyApiError — routes a status + body into the 3-tier form-error model.
 * Asserts observable tier / field / fields, not call internals.
 */

describe("classifyApiError", () => {
  it("routes a single field to tier 1", () => {
    const body: ApiErrorBody = {
      success: false,
      error: "errors.field.unique",
      field: "code",
    };
    expect(classifyApiError(409, body)).toEqual({
      tier: 1,
      error: "errors.field.unique",
      field: "code",
      status: 409,
    });
  });

  it("routes a fields map to tier 1 (each field paints red; no toast)", () => {
    const body: ApiErrorBody = {
      success: false,
      error: "errors.validation",
      fields: { minOrderAmount: "errors.field.minOrderMin", code: "errors.field.unique" },
    };
    const parsed = classifyApiError(400, body);
    expect(parsed.tier).toBe(1);
    expect(parsed.fields).toEqual(body.fields);
    expect(parsed.error).toBe("errors.validation");
  });

  it("routes FEATURE_LOCKED to tier 2 (form banner), preserving code", () => {
    const body: ApiErrorBody = {
      success: false,
      error: "Upgrade needed",
      code: "FEATURE_LOCKED",
      feature: "autosave",
    };
    const parsed = classifyApiError(403, body);
    expect(parsed.tier).toBe(2);
    expect(parsed.code).toBe("FEATURE_LOCKED");
    expect(parsed.field).toBeUndefined();
  });

  it("routes a DomainError-style body without field to tier 2", () => {
    const parsed = classifyApiError(409, {
      success: false,
      error: "DISCOUNT_IN_USE",
    });
    expect(parsed.tier).toBe(2);
    expect(parsed.error).toBe("DISCOUNT_IN_USE");
  });

  it("routes 500 to tier 3 (system toast)", () => {
    expect(classifyApiError(500, { success: false, error: "errors.generic" }).tier).toBe(3);
  });

  it("routes an unparseable / empty body to tier 3", () => {
    expect(classifyApiError(400, null).tier).toBe(3);
    expect(classifyApiError(400, "nope").tier).toBe(3);
  });

  it("never treats AuthError (401/403 without FEATURE_LOCKED) as tier 1", () => {
    expect(classifyApiError(401, { success: false, error: "Unauthorized" }).tier).toBe(2);
    expect(classifyApiError(403, { success: false, error: "Forbidden" }).tier).toBe(2);
  });
});
