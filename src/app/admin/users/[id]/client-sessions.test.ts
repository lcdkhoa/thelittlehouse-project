import { describe, expect, it } from "vitest";
import { toClientSessions } from "./client-sessions";

describe("toClientSessions (#113)", () => {
  it("strips token, ipAddress, userId and keeps only id, userAgent, createdAt", () => {
    const out = toClientSessions([
      {
        id: "sess-1",
        token: "secret-session-token",
        ipAddress: "203.0.113.1",
        userId: "u1",
        userAgent: "Chrome/120",
        createdAt: new Date("2026-01-01T12:00:00.000Z"),
      } as never,
    ]);

    expect(out).toHaveLength(1);
    expect(Object.keys(out[0]).sort()).toEqual(["createdAt", "id", "userAgent"]);
    expect(out[0]).toEqual({
      id: "sess-1",
      userAgent: "Chrome/120",
      createdAt: "2026-01-01T12:00:00.000Z",
    });
  });

  it("normalizes undefined or null userAgent to null", () => {
    const out = toClientSessions([
      { id: "s1", createdAt: "2026-02-01T00:00:00.000Z" },
      { id: "s2", userAgent: null, createdAt: "2026-02-02T00:00:00.000Z" },
    ]);

    expect(out[0].userAgent).toBeNull();
    expect(out[1].userAgent).toBeNull();
  });

  it("converts both Date and string createdAt to ISO strings", () => {
    const out = toClientSessions([
      { id: "s1", userAgent: "UA1", createdAt: new Date("2026-03-01T08:30:00.000Z") },
      { id: "s2", userAgent: "UA2", createdAt: "2026-03-02T09:45:00.000Z" },
    ]);

    expect(out[0].createdAt).toBe("2026-03-01T08:30:00.000Z");
    expect(out[1].createdAt).toBe("2026-03-02T09:45:00.000Z");
  });

  it("returns [] for empty input", () => {
    expect(toClientSessions([])).toEqual([]);
  });
});
