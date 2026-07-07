import { describe, expect, it } from "vitest";
import { matchesPollSecret, pollCookieName } from "./device-link";

// Uses node `crypto` (timingSafeEqual). Deterministic, no mocks needed.
// (`server-only` is aliased to an empty stub in vitest.config.ts.)

describe("pollCookieName", () => {
  it("derives a per-request cookie name from the requestId", () => {
    expect(pollCookieName("abc123")).toBe("dl_poll_abc123");
    expect(pollCookieName("")).toBe("dl_poll_");
  });
});

describe("matchesPollSecret", () => {
  it("returns true for an exact match", () => {
    expect(matchesPollSecret("s3cret-token", "s3cret-token")).toBe(true);
  });

  it("returns false for a value mismatch of equal length", () => {
    expect(matchesPollSecret("aaaaaa", "bbbbbb")).toBe(false);
  });

  it("returns false when lengths differ (avoids timingSafeEqual throwing)", () => {
    expect(matchesPollSecret("short", "a-longer-secret")).toBe(false);
  });

  it("returns false when the presented cookie is undefined", () => {
    expect(matchesPollSecret(undefined, "stored")).toBe(false);
  });

  it("returns false when the stored secret is null", () => {
    expect(matchesPollSecret("cookie", null)).toBe(false);
  });

  it("returns false when the cookie is an empty string (falsy)", () => {
    expect(matchesPollSecret("", "stored")).toBe(false);
  });
});
