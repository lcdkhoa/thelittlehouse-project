import "server-only";
import { timingSafeEqual } from "crypto";

/**
 * Helpers for the QR device-link flow (SEC-H3). The one-time login token is
 * bound to the device that created the request via a `pollSecret` httpOnly
 * cookie — knowing the QR `requestId` alone is never enough to read the token.
 */

/** Per-request cookie name holding the pollSecret on the creating device. */
export function pollCookieName(requestId: string): string {
  return `dl_poll_${requestId}`;
}

/** Constant-time comparison of the presented cookie against the stored secret. */
export function matchesPollSecret(cookieValue: string | undefined, stored: string | null): boolean {
  if (!cookieValue || !stored) return false;
  const a = Buffer.from(cookieValue);
  const b = Buffer.from(stored);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
