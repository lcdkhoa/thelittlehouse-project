import { describe, expect, it } from "vitest";

import { deriveStatus, needsAttention } from "./issue-status";

const lastSeen = new Date("2025-03-10T10:00:00.000Z");

describe("deriveStatus", () => {
  it("không có issue ⇒ new", () => {
    expect(deriveStatus(null, lastSeen)).toBe("new");
  });

  it("OPEN ⇒ new", () => {
    expect(deriveStatus({ status: "OPEN", resolvedAt: null }, lastSeen)).toBe("new");
  });

  it("RESOLVED với resolvedAt sau lastSeen ⇒ resolved", () => {
    const resolvedAt = new Date("2025-03-10T11:00:00.000Z");
    expect(deriveStatus({ status: "RESOLVED", resolvedAt }, lastSeen)).toBe("resolved");
  });

  it("RESOLVED với lastSeen sau resolvedAt ⇒ regressed", () => {
    const resolvedAt = new Date("2025-03-09T10:00:00.000Z");
    expect(deriveStatus({ status: "RESOLVED", resolvedAt }, lastSeen)).toBe("regressed");
  });

  it("IGNORED ⇒ ignored", () => {
    expect(deriveStatus({ status: "IGNORED", resolvedAt: null }, lastSeen)).toBe("ignored");
  });
});

describe("needsAttention", () => {
  it("chỉ new và regressed cần chú ý", () => {
    expect(needsAttention("new")).toBe(true);
    expect(needsAttention("regressed")).toBe(true);
    expect(needsAttention("resolved")).toBe(false);
    expect(needsAttention("ignored")).toBe(false);
  });
});
