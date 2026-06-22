import "server-only";
import { randomBytes, scryptSync, timingSafeEqual } from "crypto";

/**
 * Hashing for the per-module password gate (docs/learning-platform-redesign.md
 * §5). This is NOT user auth — Better Auth handles credentials. Uses Node scrypt
 * (no extra dependency); stored format is `salt:hash` (both hex).
 */

const KEYLEN = 64;

export function hashModulePassword(plain: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(plain, salt, KEYLEN).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyModulePassword(plain: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = scryptSync(plain, salt, KEYLEN);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
