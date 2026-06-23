import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

/**
 * Lightweight rate limiting + idempotency on top of Upstash Redis.
 *
 * Both degrade to a no-op when Upstash isn't configured (local dev / no env), so
 * routes can call them unconditionally. Identify authenticated callers by user
 * id. Keep windows generous — these are abuse brakes, not quotas.
 */

export class RateLimitError extends Error {
  constructor(message = "Too many requests") {
    super(message);
    this.name = "RateLimitError";
  }
}

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({
        url: process.env.UPSTASH_REDIS_REST_URL,
        token: process.env.UPSTASH_REDIS_REST_TOKEN,
      })
    : null;

const limiters = new Map<string, Ratelimit>();

function getLimiter(name: string, limit: number, windowSec: number): Ratelimit | null {
  if (!redis) return null;
  const key = `${name}:${limit}:${windowSec}`;
  let limiter = limiters.get(key);
  if (!limiter) {
    limiter = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(limit, `${windowSec} s`),
      prefix: `rl:${name}`,
      analytics: false,
    });
    limiters.set(key, limiter);
  }
  return limiter;
}

/**
 * Throw `RateLimitError` (→ 429 via handleApiError) when `identifier` exceeds
 * `limit` requests per `windowSec`. No-op when Redis is unconfigured.
 */
export async function enforceRateLimit(
  identifier: string,
  opts: { name: string; limit: number; windowSec: number },
): Promise<void> {
  const limiter = getLimiter(opts.name, opts.limit, opts.windowSec);
  if (!limiter) return;
  const { success } = await limiter.limit(identifier);
  if (!success) throw new RateLimitError();
}

/**
 * Claim an idempotency key. Returns true on first use, false if already seen
 * within the TTL (caller should then reject as a duplicate). No Redis → always
 * true (idempotency unavailable, but the request proceeds).
 */
export async function claimIdempotencyKey(key: string, ttlSec = 86_400): Promise<boolean> {
  if (!redis) return true;
  const res = await redis.set(`idem:${key}`, "1", { nx: true, ex: ttlSec });
  return res === "OK";
}
