/**
 * In-process rate limit and idempotency store (D-457 H3).
 *
 * The fallback for `rate-limit.ts` when Upstash is not configured. It lives in one
 * process: a restart clears it, and two instances do not share it. It is an abuse
 * brake, not a quota.
 *
 * Memory is bounded: at most `maxKeys` keys are kept. Expired keys go first; if the
 * store is still full, the oldest-inserted key goes.
 */

export type MemoryLimiter = {
  /** Sliding log: true and recorded when fewer than `limit` hits fall in the last `windowSec`. */
  hit(key: string, limit: number, windowSec: number): boolean;
  /** True on the first claim within `ttlSec`; false until that claim expires. */
  claim(key: string, ttlSec: number): boolean;
  size(): number;
};

type Entry =
  { kind: "hit"; times: number[]; expiresAt: number } | { kind: "claim"; expiresAt: number };

export function createMemoryLimiter(
  opts: { maxKeys?: number; now?: () => number } = {},
): MemoryLimiter {
  const maxKeys = opts.maxKeys ?? 50_000;
  const now = opts.now ?? Date.now;
  // Hit and claim keys are prefixed, so the two namespaces never collide.
  const entries = new Map<string, Entry>();

  // Make room for one NEW key. Map iteration order is insertion order.
  function reserve(t: number) {
    if (entries.size < maxKeys) return;
    for (const [k, e] of entries) {
      if (e.expiresAt <= t) entries.delete(k);
    }
    while (entries.size >= maxKeys) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      entries.delete(oldest);
    }
  }

  return {
    hit(key, limit, windowSec) {
      const t = now();
      const windowMs = windowSec * 1000;
      const k = `h:${key}`;
      const existing = entries.get(k);
      const cutoff = t - windowMs;
      const live = existing?.kind === "hit" ? existing.times.filter((x) => x > cutoff) : [];

      if (live.length >= limit) {
        // Rejected: do not record this call. Keep the pruned log if the key exists.
        if (existing?.kind === "hit") {
          existing.times = live;
          existing.expiresAt = live.length ? live[live.length - 1] + windowMs : t;
        }
        return false;
      }

      live.push(t);
      const entry: Entry = { kind: "hit", times: live, expiresAt: t + windowMs };
      if (!existing) reserve(t);
      entries.set(k, entry);
      return true;
    },

    claim(key, ttlSec) {
      const t = now();
      const k = `c:${key}`;
      const existing = entries.get(k);
      if (existing && existing.expiresAt > t) return false;
      if (!existing) reserve(t);
      else entries.delete(k); // renewal moves the key to the newest slot
      entries.set(k, { kind: "claim", expiresAt: t + ttlSec * 1000 });
      return true;
    },

    size() {
      return entries.size;
    },
  };
}
