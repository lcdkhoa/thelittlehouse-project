import { describe, expect, it } from "vitest";
import { DomainError } from "./domain-error";

/**
 * DomainError — stable code + optional field for tier-1 routing. The third
 * constructor argument must stay optional so the existing 62 throw sites that
 * pass (code) or (code, status) keep compiling unchanged.
 */

describe("DomainError", () => {
  it("defaults status to 400 and omits field when only a code is given", () => {
    const err = new DomainError("DISCOUNT_IN_USE");
    expect(err.message).toBe("DISCOUNT_IN_USE");
    expect(err.status).toBe(400);
    expect(err.field).toBeUndefined();
  });

  it("accepts status without a field (2-arg form used by existing call sites)", () => {
    const err = new DomainError("DOWNGRADE_NOT_LOWER", 409);
    expect(err.status).toBe(409);
    expect(err.field).toBeUndefined();
  });

  it("stores an optional field for tier-1 routing", () => {
    const err = new DomainError("DISCOUNT_CODE_TAKEN", 409, "code");
    expect(err.field).toBe("code");
    expect(err.status).toBe(409);
  });
});
