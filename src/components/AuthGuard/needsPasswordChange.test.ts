import { describe, expect, it } from "vitest";
import { needsPasswordChange, ONBOARDING_PASSWORD_PATH } from "./needsPasswordChange";

describe("needsPasswordChange", () => {
  it("exports /onboarding/password as the gate path", () => {
    expect(ONBOARDING_PASSWORD_PATH).toBe("/onboarding/password");
  });

  it("returns true when forcePasswordChange is true", () => {
    expect(needsPasswordChange({ forcePasswordChange: true })).toBe(true);
  });

  it("returns false when forcePasswordChange is false", () => {
    expect(needsPasswordChange({ forcePasswordChange: false })).toBe(false);
  });
});
