import { describe, expect, it } from "vitest";

import { ticketVariant } from "./ticket-variant";

describe("ticketVariant", () => {
  it("is role-only when billing is off, even for a premium teacher", () => {
    expect(ticketVariant({ role: "teacher", billing: false, planKey: "premium" })).toBe(
      "role-only",
    );
  });

  it("is role-only when billing is off for a student", () => {
    expect(ticketVariant({ role: "student", billing: false, planKey: "free" })).toBe("role-only");
  });

  it("is admin for an admin account", () => {
    expect(ticketVariant({ role: "admin", billing: true, planKey: "premium" })).toBe("admin");
  });

  it("is student for a student account", () => {
    expect(ticketVariant({ role: "student", billing: true, planKey: "premium" })).toBe("student");
  });

  it("is paid for a premium teacher", () => {
    expect(ticketVariant({ role: "teacher", billing: true, planKey: "premium" })).toBe("paid");
  });

  it("is free for a teacher on the free plan", () => {
    expect(ticketVariant({ role: "teacher", billing: true, planKey: "free" })).toBe("free");
  });
});
