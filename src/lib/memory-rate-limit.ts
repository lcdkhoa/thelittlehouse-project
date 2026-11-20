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
 * Hit entries live in one inner Map per window size, so inside a Map expiry is
 * non-decreasing in insertion order and the front sweep is exact: expired
 * entries leave the front, a live entry is never scanned past. When a new hit
 * key arrives at the budget, the entry closest to expiry across all inner Maps
 * goes. Claims keep a single Map swept the same way. The two namespaces never
 * evict each other.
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
  // One inner Map per window size: inside a Map `expiresAt` is non-decreasing
  // in insertion order, so the front sweep stops exactly at the first live entry.
  const hitEntries = new Map<number, Map<string, HitEntry>>();
  const claimEntries = new Map<string, ClaimEntry>();

  function hitSize(): number {
    let total = 0;
    for (const windowMap of hitEntries.values()) total += windowMap.size;
    return total;
  }

  function claimSize(): number {
    return claimEntries.size;
  }

  // Delete expired entries from the front of every inner hit Map, stopping at the
  // first live entry of a Map or after `sweepBatch` deletions in total.
  function sweepHits(t: number): void {
    let deleted = 0;
    for (const [windowMs, windowMap] of hitEntries) {
      if (deleted >= sweepBatch) break;
      for (const [k, e] of windowMap) {
        if (deleted >= sweepBatch || e.expiresAt > t) break;
        windowMap.delete(k);
        deleted += 1;
      }
      if (windowMap.size === 0) hitEntries.delete(windowMs);
    }
  }

  // Claims share one ttl-ordered Map: expired front entries go, a live one stops it.
  function sweepClaims(t: number): void {
    let deleted = 0;
    for (const [k, e] of claimEntries) {
      if (deleted >= sweepBatch || e.expiresAt > t) break;
      claimEntries.delete(k);
      deleted += 1;
    }
  }

  // Make room for one NEW key in the hit namespace: evict the front entry of the
  // inner Map whose front entry expires first (undefined front = empty Map).
  function reserveHit(): void {
    while (hitSize() >= maxKeys) {
      let victimWindow: number | undefined;
      let victimExpiry = Number.POSITIVE_INFINITY;
      for (const [windowMs, windowMap] of hitEntries) {
        const front = windowMap.keys().next().value;
        if (front === undefined) {
          hitEntries.delete(windowMs);
          continue;
        }
        const entry = windowMap.get(front);
        if (entry && entry.expiresAt < victimExpiry) {
          victimExpiry = entry.expiresAt;
          victimWindow = windowMs;
        }
      }
      if (victimWindow === undefined) break;
      const victimMap = hitEntries.get(victimWindow);
      const front = victimMap?.keys().next().value;
      if (!victimMap || front === undefined) {
        hitEntries.delete(victimWindow);
        continue;
      }
      victimMap.delete(front);
      if (victimMap.size === 0) hitEntries.delete(victimWindow);
    }
  }

  // Make room for one NEW key in the claim namespace.
  function reserveClaim(): void {
    while (claimSize() >= maxKeys) {
      const oldest = claimEntries.keys().next().value;
      if (oldest === undefined) break;
      claimEntries.delete(oldest);
    }
  }

  return {
    hit(key, limit, windowSec) {
      const t = now();
      sweepHits(t);
      const windowMs = windowSec * 1000;
      const idx = Math.floor(t / windowMs);
      const windowMap = hitEntries.get(windowMs);
      const existing = windowMap?.get(key);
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
        // Rejected: do not count this call; persist the shifted entry if it existed
        // at the back of its Map so insertion order stays in expiry order.
        if (windowMap && existing) {
          windowMap.delete(key);
          windowMap.set(key, entry);
        }
        return false;
      }

      entry.curr += 1;
      entry.expiresAt = (idx + 2) * windowMs;
      if (windowMap && existing) {
        windowMap.delete(key);
        windowMap.set(key, entry);
        return true;
      }
      reserveHit();
      const target = hitEntries.get(windowMs) ?? new Map<string, HitEntry>();
      hitEntries.set(windowMs, target);
      target.set(key, entry);
      return true;
    },

    claim(key, ttlSec) {
      const t = now();
      sweepClaims(t);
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
