import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Cron routes accept only `Authorization: Bearer <CRON_SECRET>` (D-455 F6).
 *
 * Refuses everything when CRON_SECRET is unset or empty. The two values are hashed to
 * SHA-256 first so `timingSafeEqual` gets equal-length inputs and the comparison time does
 * not depend on how much of the secret a caller guessed.
 */
export function isCronAuthorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;

  const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
  const actual = createHash("sha256")
    .update(req.headers.get("authorization") ?? "")
    .digest();
  return timingSafeEqual(expected, actual);
}
