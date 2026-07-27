/**
 * Messages `requirePermission` returns when the writer no longer owns the row.
 * A course ownership transfer (D-263) can land while an editor tab is open, so
 * a save that worked a minute ago starts failing with one of these.
 *
 * Matched on the message rather than on the 403 status on purpose: FEATURE_LOCKED
 * upsells and locked modules answer 403 too, and they must keep their own
 * handling instead of being swallowed by a reload.
 */
const OWNERSHIP_LOST_MESSAGES = [
  "You can only modify your own content",
  "Only the course owner can perform this action",
];

export function isOwnershipLost(error: unknown): boolean {
  const message = error instanceof Error ? error.message : "";
  return OWNERSHIP_LOST_MESSAGES.some((m) => message.includes(m));
}
