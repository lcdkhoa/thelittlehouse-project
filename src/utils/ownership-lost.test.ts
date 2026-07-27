import { describe, expect, it } from "vitest";
import { isOwnershipLost } from "./ownership-lost";

describe("isOwnershipLost", () => {
  it("matches the ownership RBAC messages from requirePermission", () => {
    expect(isOwnershipLost(new Error("You can only modify your own content"))).toBe(true);
    expect(isOwnershipLost(new Error("Only the course owner can perform this action"))).toBe(true);
    expect(
      isOwnershipLost(new Error("Save failed: You can only modify your own content (retry)")),
    ).toBe(true);
  });

  it("does not treat FEATURE_LOCKED / generic 403 text as ownership loss", () => {
    expect(isOwnershipLost(new Error("FEATURE_LOCKED"))).toBe(false);
    expect(isOwnershipLost(new Error("Feature locked: quiz_media"))).toBe(false);
    expect(isOwnershipLost(new Error("403"))).toBe(false);
    expect(isOwnershipLost(new Error("Module is locked"))).toBe(false);
  });

  it("returns false for non-Error values", () => {
    expect(isOwnershipLost("You can only modify your own content")).toBe(false);
    expect(isOwnershipLost(null)).toBe(false);
    expect(isOwnershipLost({ message: "You can only modify your own content" })).toBe(false);
  });
});
