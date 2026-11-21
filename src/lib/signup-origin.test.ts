import { beforeEach, describe, expect, it, vi } from "vitest";

// signup-origin is a server lib (`import "server-only"` first, like the rest).
vi.mock("server-only", () => ({}));

import {
  SIGNUP_ORIGIN_COOKIE,
  makeSignupOriginValue,
  readCookie,
  signupOriginMatches,
} from "./signup-origin";

describe("signup-origin (H4 / D-464)", () => {
  beforeEach(() => {
    process.env.BETTER_AUTH_SECRET = "signup-origin-test-secret";
  });

  it("matches the same user", () => {
    const value = makeSignupOriginValue("u1");
    expect(signupOriginMatches(value, "u1")).toBe(true);
    // HMAC, not a fresh random per call.
    expect(makeSignupOriginValue("u1")).toBe(value);
  });

  it("rejects another user", () => {
    expect(signupOriginMatches(makeSignupOriginValue("u1"), "u2")).toBe(false);
  });

  it("rejects undefined/empty", () => {
    expect(signupOriginMatches(undefined, "u1")).toBe(false);
    expect(signupOriginMatches("", "u1")).toBe(false);
  });

  it("null user value has the same length and alphabet as a real one", () => {
    const real = makeSignupOriginValue("u1");
    const filler = makeSignupOriginValue(null);
    expect(filler).toHaveLength(real.length);
    expect(real).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(filler).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(signupOriginMatches(filler, "u1")).toBe(false);
  });

  it("readCookie finds a cookie among several and decodes nothing else", () => {
    const value = makeSignupOriginValue("u1");
    const header = `a=1; lh_signup_old=bogus; ${SIGNUP_ORIGIN_COOKIE}=${value}; z=2`;
    expect(readCookie(header, SIGNUP_ORIGIN_COOKIE)).toBe(value);
    expect(readCookie(header, "lh_signup_old")).toBe("bogus");
    expect(readCookie(header, "missing")).toBeUndefined();
    expect(readCookie(null, SIGNUP_ORIGIN_COOKIE)).toBeUndefined();
    expect(readCookie(undefined, SIGNUP_ORIGIN_COOKIE)).toBeUndefined();
  });
});
