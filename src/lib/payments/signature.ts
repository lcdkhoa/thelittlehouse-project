import crypto from "node:crypto";

/**
 * Constant-time comparison of two hex-encoded HMAC signatures. Used on the
 * unauthenticated IPN/return verification path, where a plain `===` leaks a
 * timing side-channel an attacker could use to forge a gateway signature.
 * Returns false (never throws) on length mismatch or non-hex input.
 */
export function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
