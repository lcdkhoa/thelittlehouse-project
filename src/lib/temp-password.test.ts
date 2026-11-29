import { describe, expect, it, vi } from "vitest";

vi.mock("./prisma", () => ({ prisma: {} }));

import { decideTempPasswordSession, tempPasswordExpiry } from "./temp-password";

const NOW = new Date("2026-11-29T12:00:00.000Z");
const FUTURE = new Date("2026-12-02T12:00:00.000Z");
const PAST = new Date("2026-11-28T12:00:00.000Z");

describe("decideTempPasswordSession", () => {
  it("returns 'flag' on /verify-email when mustChangePassword is true and expiry is in the future", () => {
    expect(
      decideTempPasswordSession({
        path: "/verify-email",
        impersonatedBy: null,
        user: { mustChangePassword: true, tempPasswordExpiresAt: FUTURE, isDemo: false },
        now: NOW,
      }),
    ).toBe("flag");
  });

  it("returns 'expired' on /verify-email when tempPasswordExpiresAt is in the past", () => {
    expect(
      decideTempPasswordSession({
        path: "/verify-email",
        impersonatedBy: null,
        user: { mustChangePassword: true, tempPasswordExpiresAt: PAST, isDemo: false },
        now: NOW,
      }),
    ).toBe("expired");
  });

  it("returns 'flag' on /sign-in/email when mustChangePassword is true and expiry is in the future", () => {
    expect(
      decideTempPasswordSession({
        path: "/sign-in/email",
        impersonatedBy: null,
        user: { mustChangePassword: true, tempPasswordExpiresAt: FUTURE, isDemo: false },
        now: NOW,
      }),
    ).toBe("flag");
  });

  it("returns 'expired' when tempPasswordExpiresAt is in the past", () => {
    expect(
      decideTempPasswordSession({
        path: "/sign-in/email",
        impersonatedBy: null,
        user: { mustChangePassword: true, tempPasswordExpiresAt: PAST, isDemo: false },
        now: NOW,
      }),
    ).toBe("expired");
  });

  it("returns 'expired' on the exact expiry instant (tempPasswordExpiresAt === now)", () => {
    expect(
      decideTempPasswordSession({
        path: "/sign-in/email",
        impersonatedBy: null,
        user: { mustChangePassword: true, tempPasswordExpiresAt: new Date(NOW), isDemo: false },
        now: NOW,
      }),
    ).toBe("expired");
  });

  it.each([
    "/callback/google",
    "/callback/:id",
    "/magic-link/verify",
    "/device-link/claim",
    undefined,
  ])(
    "returns 'allow' for non-password login path %s even when mustChangePassword is true",
    (path) => {
      expect(
        decideTempPasswordSession({
          path,
          impersonatedBy: null,
          user: { mustChangePassword: true, tempPasswordExpiresAt: PAST, isDemo: false },
          now: NOW,
        }),
      ).toBe("allow");
    },
  );

  it("returns 'allow' when impersonatedBy is present even on password path", () => {
    expect(
      decideTempPasswordSession({
        path: "/sign-in/email",
        impersonatedBy: "admin-1",
        user: { mustChangePassword: true, tempPasswordExpiresAt: FUTURE, isDemo: false },
        now: NOW,
      }),
    ).toBe("allow");
  });

  it("returns 'allow' when mustChangePassword is false", () => {
    expect(
      decideTempPasswordSession({
        path: "/sign-in/email",
        impersonatedBy: null,
        user: { mustChangePassword: false, tempPasswordExpiresAt: PAST, isDemo: false },
        now: NOW,
      }),
    ).toBe("allow");
  });

  it("returns 'allow' when user is null", () => {
    expect(
      decideTempPasswordSession({
        path: "/sign-in/email",
        impersonatedBy: null,
        user: null,
        now: NOW,
      }),
    ).toBe("allow");
  });

  it("returns 'allow' for demo accounts even if flags are set", () => {
    expect(
      decideTempPasswordSession({
        path: "/sign-in/email",
        impersonatedBy: null,
        user: { mustChangePassword: true, tempPasswordExpiresAt: PAST, isDemo: true },
        now: NOW,
      }),
    ).toBe("allow");
  });

  it("returns 'flag' when mustChangePassword is true and tempPasswordExpiresAt is null", () => {
    expect(
      decideTempPasswordSession({
        path: "/sign-in/email",
        impersonatedBy: null,
        user: { mustChangePassword: true, tempPasswordExpiresAt: null, isDemo: false },
        now: NOW,
      }),
    ).toBe("flag");
  });
});

describe("tempPasswordExpiry", () => {
  it("adds TEMP_PASSWORD_TTL_DAYS (7 days) without mutating the input date", () => {
    const start = new Date("2026-11-29T00:00:00.000Z");
    const result = tempPasswordExpiry(start);
    expect(result.toISOString()).toBe("2026-12-06T00:00:00.000Z");
    expect(start.toISOString()).toBe("2026-11-29T00:00:00.000Z");
  });
});
