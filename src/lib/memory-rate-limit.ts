/**
 * In-process rate limit and idempotency store (D-457 H3, D-460 H5).
 *
 * The fallback for `rate-limit.ts` when Upstash is not configured. It lives in one
 * process: a restart clears it, and two instances do not share it. It is an abuse
 * brake, not a quota.
 *
 * Hits use a two-bucket sliding-window counter (constant memory per key), the
 * same estimate Upstash's `slidingWindow` uses. A burst can exceed `limit`
 * slightly at a window edge — the same trade-off in production.
 *
 * Memory is bounded: hits and claims each have their own `maxKeys` budget.
 * Expired entries are swept from the front of each Map in small batches; if the
 * store is still full when a new key arrives, the oldest-inserted key in that
 * namespace goes. The two namespaces never evict each other.
 */

export type MemoryLimiter = {
  /**
   * Two-bucket sliding-window estimate: true and recorded when the estimated
   * hits in the last `windowSec` is below `limit`. A burst can exceed `limit`
   * slightly at a window edge — the same trade-off Upstash's sliding window
   * makes in production (D-460 H5).
   */
  hit(key: string, limit: number, windowSec: number): boolean;
  /** True on the first claim within `ttlSec`; false until that claim expires. */
  claim(key: string, ttlSec: number): boolean;
  size(): number;
};

type HitEntry = { win: number; curr: number; prev: number; expiresAt: number };
type ClaimEntry = { kind: "claim"; expiresAt: number };

export function createMemoryLimiter(
  opts: { maxKeys?: number; now?: () => number; sweepBatch?: number } = {},
): MemoryLimiter {
  // C1: each namespace gets its own maxKeys budget
  const maxKeys = opts.maxKeys ?? 50_000;
  const now = opts.now ?? Date.now;
  const sweepBatch = opts.sweepBatch ?? 64;
  const hitEntries = new Map<string, HitEntry>();
  const claimEntries = new Map<string, ClaimEntry>();

  function hitSize(): number {
    return hitEntries.size;
  }

  function claimSize(): number {
    return claimEntries.size;
  }

  // Delete at most `sweepBatch` entries from the front of `map` if they expired.
  function sweep<T extends { expiresAt: number }>(map: Map<string, T>, t: number) {
    let scanned = 0;
    for (const [k, e] of map) {
      if (scanned >= sweepBatch) break;
      scanned += 1;
      if (e.expiresAt <= t) map.delete(k);
    }
  }

  // Make room for one NEW key in the hit namespace.
  function reserveHit() {
    while (hitSize() >= maxKeys) {
      const oldest = hitEntries.keys().next().value;
      if (oldest === undefined) break;
      hitEntries.delete(oldest);
    }
  }

  // Make room for one NEW key in the claim namespace.
  function reserveClaim() {
    while (claimSize() >= maxKeys) {
      const oldest = claimEntries.keys().next().value;
      if (oldest === undefined) break;
      claimEntries.delete(oldest);
    }
  }

  return {
    hit(key, limit, windowSec) {
      const t = now();
      sweep(hitEntries, t);
      const windowMs = windowSec * 1000;
      const idx = Math.floor(t / windowMs);
      const existing = hitEntries.get(key);
      let entry: HitEntry;

      if (!existing) {
        entry = { win: idx, curr: 0, prev: 0, expiresAt: (idx + 2) * windowMs };
      } else if (existing.win !== idx) {
        entry = {
          win: idx,
          curr: 0,
          prev: idx - existing.win === 1 ? existing.curr : 0,
          expiresAt: (idx + 2) * windowMs,
        };
      } else {
        entry = existing;
      }

      const elapsed = t - idx * windowMs;
      const estimate = entry.prev * (1 - elapsed / windowMs) + entry.curr;
      if (estimate >= limit) {
        // Rejected: do not count this call; persist the shifted entry if it existed.
        if (existing) {
          hitEntries.delete(key);
          hitEntries.set(key, entry);
        }
        return false;
      }

      entry.curr += 1;
      entry.expiresAt = (idx + 2) * windowMs;
      if (existing) {
        hitEntries.delete(key);
      } else {
        reserveHit();
      }
      hitEntries.set(key, entry);
      return true;
    },

    claim(key, ttlSec) {
      const t = now();
      sweep(claimEntries, t);
      const existing = claimEntries.get(key);
      if (existing && existing.expiresAt > t) return false;
      if (!existing) reserveClaim();
      else claimEntries.delete(key); // renewal moves the key to the newest slot
      claimEntries.set(key, { kind: "claim", expiresAt: t + ttlSec * 1000 });
      return true;
    },

    size() {
      return hitSize() + claimSize();
    },
  };
}
