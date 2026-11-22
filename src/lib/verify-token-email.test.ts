import { describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";
import { emailFromVerifyToken } from "@/lib/verify-token-email";

// The real helper imports `server-only` (a Next.js marker) and better-auth's
// server instance — both are stubbed for the unit test.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth-server", () => ({
  auth: { $context: Promise.resolve({ secret: "s-0123456789" }) },
}));

const SECRET = "s-0123456789";

/** Sign a verification-style token with the given claims. */
const sign = (
  claims: Record<string, unknown>,
  { secret = SECRET, exp = Math.floor(Date.now() / 1000) + 300 } = {},
) =>
  new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(new TextEncoder().encode(secret));

describe("emailFromVerifyToken", () => {
  it("returns the address the token was issued for", async () => {
    const token = await sign({ email: "jane@example.com" });
    expect(await emailFromVerifyToken(token)).toBe("jane@example.com");
  });

  it("returns null for an expired token", async () => {
    const token = await sign(
      { email: "jane@example.com" },
      { exp: Math.floor(Date.now() / 1000) - 60 },
    );
    expect(await emailFromVerifyToken(token)).toBeNull();
  });

  it("returns null when the signature does not verify", async () => {
    const token = await sign({ email: "jane@example.com" }, { secret: "other-secret-abcdef" });
    expect(await emailFromVerifyToken(token)).toBeNull();
  });

  it("returns null when the token verifies a NEW address (updateTo)", async () => {
    const token = await sign({ email: "old@example.com", updateTo: "new@example.com" });
    expect(await emailFromVerifyToken(token)).toBeNull();
  });

  it("returns null for a token without an address", async () => {
    const token = await sign({ sub: "user-1" });
    expect(await emailFromVerifyToken(token)).toBeNull();
  });

  it("returns null for missing or empty input", async () => {
    expect(await emailFromVerifyToken(null)).toBeNull();
    expect(await emailFromVerifyToken(undefined)).toBeNull();
    expect(await emailFromVerifyToken("")).toBeNull();
  });
});
