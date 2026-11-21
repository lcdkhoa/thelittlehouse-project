import "server-only";

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * H4 / D-464: proof that THIS browser is the one that ran POST /sign-up/email.
 *
 * Better Auth masks a duplicate sign-up as a success (D-239), so the response
 * tells a browser nothing about whether an account was really created. We
 * therefore write the same cookie either way: the value is an HMAC of the
 * created user's id — or, for the masked duplicate, an unguessable filler of
 * exactly the same shape. `emailVerification.beforeEmailVerification`
 * (src/lib/auth-server.ts) compares it against the id in the verification link.
 */

export const SIGNUP_ORIGIN_COOKIE = "lh_signup";
export const SIGNUP_ORIGIN_MAX_AGE = 60 * 60 * 24; // seconds

/** Bytes in a raw HMAC-SHA256 digest — the shape shared by both value kinds. */
const VALUE_BYTES = 32;

interface CachedKey {
  secret: string;
  key: Buffer;
}

let cachedKey: CachedKey | undefined;

/**
 * Mirrors observability/request-meta's `hashIp`: read BETTER_AUTH_SECRET and
 * derive a dedicated HMAC key from it, cached per secret value.
 */
function hmacKey(secret: string): Buffer {
  if (cachedKey && cachedKey.secret === secret) return cachedKey.key;
  const key = createHmac("sha256", secret).update("signup-origin-key").digest();
  cachedKey = { secret, key };
  return key;
}

/** Missing/blank secret ⇒ the value cannot be verified (hashIp's fallback). */
function secretOrNull(): string | null {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (typeof secret !== "string" || secret.trim().length === 0) return null;
  return secret;
}

function randomValue(): string {
  return randomBytes(VALUE_BYTES).toString("base64url");
}

/**
 * HMAC-SHA256(secret, "signup:" + userId), base64url — 43 characters from the
 * urlsafe alphabet. A null/empty id (masked duplicate, or no user in the
 * response) returns the same shape built from 32 random bytes, so the cookie
 * carries no signal. With no secret the value degrades to random, which only
 * makes the verifier treat this browser as foreign — the safe default.
 */
export function makeSignupOriginValue(userId: string | null): string {
  if (typeof userId !== "string" || userId.length === 0) return randomValue();
  const secret = secretOrNull();
  if (!secret) return randomValue();
  return createHmac("sha256", hmacKey(secret)).update(`signup:${userId}`).digest("base64url");
}

/**
 * Constant-time check that `cookieValue` was minted for `userId`. A length
 * mismatch short-circuits (timingSafeEqual throws on unequal buffers); no
 * cookie, an empty value, or another user's id is a non-match.
 */
export function signupOriginMatches(cookieValue: string | undefined, userId: string): boolean {
  if (typeof cookieValue !== "string" || cookieValue.length === 0) return false;
  if (typeof userId !== "string" || userId.length === 0) return false;
  const expected = makeSignupOriginValue(userId);
  const given = Buffer.from(cookieValue, "utf8");
  const want = Buffer.from(expected, "utf8");
  if (given.length !== want.length) return false;
  return timingSafeEqual(given, want);
}

/**
 * Reads one cookie's raw value out of a `Cookie` header. Exact-name match only
 * (never a prefix), and sibling cookies are neither decoded nor returned.
 */
export function readCookie(header: string | null | undefined, name: string): string | undefined {
  if (typeof header !== "string" || header.length === 0) return undefined;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    const raw = part.slice(eq + 1).trim();
    if (raw.length === 0) return undefined;
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return undefined;
}
