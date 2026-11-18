/**
 * In-process rate limit and idempotency store (D-457 H3).
 *
 * The fallback for `rate-limit.ts` when Upstash is not configured. It lives in one
 * process: a restart clears it, and two instances do not share it. It is an abuse
 * brake, not a quota.
 *
 * Memory is bounded: hits and claims each have their own `maxKeys` budget.
 * Expired keys go first; if the store is still full, the oldest-inserted key in
 * that namespace goes. The two namespaces never evict each other.
 */

export type MemoryLimiter = {
  /** Sliding log: true and recorded when fewer than `limit` hits fall in the last `windowSec`. */
  hit(key: string, limit: number, windowSec: number): boolean;
  /** True on the first claim within `ttlSec`; false until that claim expires. */
  claim(key: string, ttlSec: number): boolean;
  size(): number;
};

type HitEntry = { kind: "hit"; times: number[]; expiresAt: number };
type ClaimEntry = { kind: "claim"; expiresAt: number };

export function createMemoryLimiter(
  opts: { maxKeys?: number; now?: () => number } = {},
): MemoryLimiter {
  // C1: each namespace gets its own maxKeys budget
  const maxKeys = opts.maxKeys ?? 50_000;
  const now = opts.now ?? Date.now;
  const hitEntries = new Map<string, HitEntry>();
  const claimEntries = new Map<string, ClaimEntry>();

  function hitSize(): number {
    return hitEntries.size;
  }

  function claimSize(): number {
    return claimEntries.size;
  }

  // Make room for one NEW key in the hit namespace.
  function reserveHit(t: number) {
    if (hitSize() < maxKeys) return;
    // First pass: drop expired hit entries.
    for (const [k, e] of hitEntries) {
      if (e.expiresAt <= t) hitEntries.delete(k);
    }
    // Second pass: if still full, drop oldest-inserted hit entry.
    while (hitSize() >= maxKeys) {
      const hitOldest = hitEntries.keys().next().value;
      if (hitOldest !== undefined) {
        hitEntries.delete(hitOldest);
      } else {
        break;
      }
    }
  }

  // Make room for one NEW key in the claim namespace.
  function reserveClaim(t: number) {
    if (claimSize() < maxKeys) return;
    // First pass: drop expired claim entries.
    for (const [k, e] of claimEntries) {
      if (e.expiresAt <= t) claimEntries.delete(k);
    }
    // Second pass: if still full, drop oldest-inserted claim entry.
    while (claimSize() >= maxKeys) {
      const claimOldest = claimEntries.keys().next().value;
      if (claimOldest !== undefined) {
        claimEntries.delete(claimOldest);
      } else {
        break;
      }
    }
  }

  return {
    hit(key, limit, windowSec) {
      const t = now();
      const windowMs = windowSec * 1000;
      const existing = hitEntries.get(key);
      const cutoff = t - windowMs;
      const live = existing ? existing.times.filter((x) => x > cutoff) : [];

      if (live.length >= limit) {
        // Rejected: do not record this call. Keep the pruned log if the key exists.
        if (existing) {
          existing.times = live;
          existing.expiresAt = live.length ? live[live.length - 1] + windowMs : t;
        }
        return false;
      }

      live.push(t);
      const entry: HitEntry = { kind: "hit", times: live, expiresAt: t + windowMs };
      if (!existing) reserveHit(t);
      hitEntries.set(key, entry);
      return true;
    },

    claim(key, ttlSec) {
      const t = now();
      const existing = claimEntries.get(key);
      if (existing && existing.expiresAt > t) return false;
      if (!existing) reserveClaim(t);
      else claimEntries.delete(key); // renewal moves the key to the newest slot
      claimEntries.set(key, { kind: "claim", expiresAt: t + ttlSec * 1000 });
      return true;
    },

    size() {
      return hitSize() + claimSize();
    },
  };
}
