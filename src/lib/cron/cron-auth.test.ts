import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isCronAuthorized } from "./cron-auth";

function reqWithAuth(auth: string | null): Request {
  const headers = new Headers();
  if (auth !== null) headers.set("authorization", auth);
  return new Request("https://example.test/api/cron/x", { headers });
}

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret-value");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("isCronAuthorized", () => {
  it("accepts the exact Bearer header for the configured secret", () => {
    expect(isCronAuthorized(reqWithAuth("Bearer s3cret-value"))).toBe(true);
  });

  it("refuses everything when CRON_SECRET is unset", () => {
    const previous = process.env.CRON_SECRET;
    delete process.env.CRON_SECRET;
    try {
      expect(isCronAuthorized(reqWithAuth("Bearer "))).toBe(false);
      expect(isCronAuthorized(reqWithAuth("Bearer undefined"))).toBe(false);
    } finally {
      if (previous === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = previous;
    }
  });

  it("refuses everything when CRON_SECRET is empty, even an empty Bearer", () => {
    vi.stubEnv("CRON_SECRET", "");
    expect(isCronAuthorized(reqWithAuth("Bearer "))).toBe(false);
    expect(isCronAuthorized(reqWithAuth("Bearer"))).toBe(false);
  });

  it("refuses a wrong secret", () => {
    expect(isCronAuthorized(reqWithAuth("Bearer s3cret-valuX"))).toBe(false);
  });

  it("refuses a secret that is only a prefix of the configured one", () => {
    expect(isCronAuthorized(reqWithAuth("Bearer s3cret"))).toBe(false);
  });

  it("refuses a missing Authorization header", () => {
    expect(isCronAuthorized(reqWithAuth(null))).toBe(false);
  });

  it("refuses a lowercase bearer scheme", () => {
    expect(isCronAuthorized(reqWithAuth("bearer s3cret-value"))).toBe(false);
  });

  it("refuses the bare secret without the Bearer scheme", () => {
    expect(isCronAuthorized(reqWithAuth("s3cret-value"))).toBe(false);
  });

  it("refuses the Bearer scheme with a trailing character", () => {
    expect(isCronAuthorized(reqWithAuth("Bearer s3cret-value!"))).toBe(false);
  });
});
