import "server-only";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth-server";

/**
 * Refresh the Better Auth session cache after a direct-DB user mutation.
 *
 * When Upstash secondary storage is configured, Better Auth serves getSession
 * from a `{ session, user }` snapshot stored in Redis at sign-in — it does NOT
 * re-read the user from Postgres (disabling cookieCache does not change this).
 * The snapshot is only rewritten when the user is updated THROUGH Better Auth
 * (its internal adapter calls `refreshUserSessions`). Billing code mutates
 * `user.tier` / `tierExpiresAt` via Prisma directly, so without this call every
 * active session keeps returning the old tier until it expires — even across
 * full page reloads.
 *
 * Call this AFTER the mutating transaction commits (never inside it: the Redis
 * write is not transactional and must reflect committed state). Best-effort by
 * design — a cache-refresh failure must never fail the billing operation; the
 * DB is already correct and the session self-heals on next sign-in.
 */
export async function refreshUserSessionCache(userId: string): Promise<void> {
  try {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return;
    const ctx = await auth.$context;
    // The Prisma row is the same shape Better Auth itself caches at session
    // creation (it stores the full user model row); extra columns are harmless.
    await ctx.internalAdapter.refreshUserSessions(user);
  } catch (err) {
    console.error(`[session-cache] failed to refresh session cache for user ${userId}:`, err);
  }
}
