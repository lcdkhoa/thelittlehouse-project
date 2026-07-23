import { describe, it, expect } from "vitest";
import { SCOPED_MODELS, isScopedModel } from "./scoped-models";

describe("scoped models", () => {
  it("has exactly 34 models", () => {
    expect(SCOPED_MODELS.size).toBe(34);
  });

  it("includes scoped models", () => {
    for (const m of [
      "User",
      "Course",
      "Enrollment",
      "Lesson",
      "LiveSession",
    ]) {
      expect(isScopedModel(m)).toBe(true);
    }
  });

  it("excludes global + auth-infra models", () => {
    for (const m of [
      "Order",
      "Discount",
      "Plan",
      "Account",
      "Session",
      "Verification",
      "Tenant",
      "TenantDomain",
    ]) {
      expect(isScopedModel(m)).toBe(false);
    }
  });
});
