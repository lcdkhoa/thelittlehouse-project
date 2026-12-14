import { describe, expect, it } from "vitest";
import { sessionsToEvict, type LiveSession } from "./device-limit";

describe("sessionsToEvict", () => {
  it("returns [] for admin regardless of session count", () => {
    const sessions: LiveSession[] = Array.from({ length: 20 }, (_, i) => ({
      token: `t-${i}`,
      createdAt: new Date(1000 + i * 1000),
    }));
    expect(sessionsToEvict(sessions, { limit: 2, isAdmin: true, currentToken: "t-19" })).toEqual(
      [],
    );
  });

  it("evicts the oldest real session when limit is exceeded", () => {
    const sessions: LiveSession[] = [
      { token: "t-2", createdAt: "2026-01-02T00:00:00.000Z" },
      { token: "t-1", createdAt: "2026-01-01T00:00:00.000Z" },
      { token: "t-3", createdAt: "2026-01-03T00:00:00.000Z" },
    ];
    expect(sessionsToEvict(sessions, { limit: 2, isAdmin: false, currentToken: "t-3" })).toEqual([
      "t-1",
    ]);
  });

  it.each([0, NaN, -1, 1.7, Infinity, -Infinity])(
    "treats invalid or <1 limit (%s) as 1 (floor for >=1) and keeps currentToken",
    (limit) => {
      const sessions: LiveSession[] = [
        { token: "old-1", createdAt: new Date(1000) },
        { token: "old-2", createdAt: new Date(2000) },
        { token: "curr", createdAt: new Date(3000) },
      ];
      const evicted = sessionsToEvict(sessions, {
        limit,
        isAdmin: false,
        currentToken: "curr",
      });
      expect(evicted).toEqual(["old-1", "old-2"]);
      expect(evicted).not.toContain("curr");
    },
  );

  it("floors fractional limits >= 1 (e.g. 2.9 -> 2)", () => {
    const sessions: LiveSession[] = [
      { token: "t-1", createdAt: new Date(1000) },
      { token: "t-2", createdAt: new Date(2000) },
      { token: "t-3", createdAt: new Date(3000) },
    ];
    expect(sessionsToEvict(sessions, { limit: 2.9, isAdmin: false, currentToken: "t-3" })).toEqual([
      "t-1",
    ]);
  });

  it("never counts or returns impersonation sessions", () => {
    const sessions: LiveSession[] = [
      { token: "imp-1", createdAt: new Date(500), impersonatedBy: "admin-1" },
      { token: "imp-2", createdAt: new Date(600), impersonatedBy: "admin-1" },
      { token: "real-1", createdAt: new Date(1000), impersonatedBy: null },
      { token: "real-2", createdAt: new Date(2000) },
    ];
    expect(sessionsToEvict(sessions, { limit: 2, isAdmin: false, currentToken: "real-2" })).toEqual(
      [],
    );

    const withThirdReal: LiveSession[] = [
      ...sessions,
      { token: "real-3", createdAt: new Date(3000) },
    ];
    const evicted = sessionsToEvict(withThirdReal, {
      limit: 2,
      isAdmin: false,
      currentToken: "real-3",
    });
    expect(evicted).toEqual(["real-1"]);
    expect(evicted).not.toContain("imp-1");
    expect(evicted).not.toContain("imp-2");
  });

  it("sorts mixed ISO string and Date createdAt values", () => {
    const sessions: LiveSession[] = [
      { token: "t-mid", createdAt: new Date("2026-01-02T00:00:00.000Z") },
      { token: "t-old", createdAt: "2026-01-01T00:00:00.000Z" },
      { token: "t-new", createdAt: "2026-01-03T00:00:00.000Z" },
    ];
    expect(sessionsToEvict(sessions, { limit: 1, isAdmin: false, currentToken: "t-new" })).toEqual([
      "t-old",
      "t-mid",
    ]);
  });

  it("keeps currentToken even when it has the oldest createdAt (clock skew)", () => {
    const sessions: LiveSession[] = [
      { token: "curr", createdAt: new Date(1000) },
      { token: "t-2", createdAt: new Date(2000) },
      { token: "t-3", createdAt: new Date(3000) },
    ];
    const evicted = sessionsToEvict(sessions, {
      limit: 2,
      isAdmin: false,
      currentToken: "curr",
    });
    expect(evicted).toEqual(["t-2"]);
    expect(evicted).not.toContain("curr");
  });

  it("keeps one session when limit is 0 and currentToken is not in the list", () => {
    const sessions: LiveSession[] = [
      { token: "a", createdAt: new Date(1000) },
      { token: "b", createdAt: new Date(2000) },
    ];
    expect(sessionsToEvict(sessions, { limit: 0, isAdmin: false, currentToken: "c" })).toEqual([
      "a",
    ]);
  });

  it("returns unique tokens without duplicates", () => {
    const sessions: LiveSession[] = [
      { token: "t-1", createdAt: new Date(1000) },
      { token: "t-1", createdAt: new Date(1500) },
      { token: "t-2", createdAt: new Date(2000) },
      { token: "curr", createdAt: new Date(3000) },
    ];
    expect(sessionsToEvict(sessions, { limit: 1, isAdmin: false, currentToken: "curr" })).toEqual([
      "t-1",
      "t-2",
    ]);
  });
});
