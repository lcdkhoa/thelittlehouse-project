import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { createMemoryLimiter } from "./memory-rate-limit";

/**
 * Lightweight rate limiting + idempotency on top of Upstash Redis.
 *
 * When Upstash isn't configured, both fall back to an in-process store
 * (`memory-rate-limit.ts`, D-457 H3): the brake still works, but the count is lost on
 * restart and is not shared across instances. Routes can call them unconditionally.
 * Identify authenticated callers by user id. Keep windows generous — these are abuse
 * brakes, not quotas.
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

/** R1-10: Pin fallback memory limiter on globalThis to survive hot reloads. */
function getMemoryLimiter(): ReturnType<typeof createMemoryLimiter> {
  const g = globalThis as unknown as {
    __fallbackRateLimiter?: ReturnType<typeof createMemoryLimiter>;
  };
  if (!g.__fallbackRateLimiter) {
    g.__fallbackRateLimiter = createMemoryLimiter();
  }
  return g.__fallbackRateLimiter;
}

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
 * `limit` requests per `windowSec`. Without Redis, counts in process memory.
 */
export async function enforceRateLimit(
  identifier: string,
  opts: { name: string; limit: number; windowSec: number },
): Promise<void> {
  const limiter = getLimiter(opts.name, opts.limit, opts.windowSec);
  const memory = getMemoryLimiter();
  if (!limiter) {
    if (!memory.hit(`${opts.name}:${identifier}`, opts.limit, opts.windowSec)) {
      throw new RateLimitError();
    }
    return;
  }
  const { success } = await limiter.limit(identifier);
  if (!success) throw new RateLimitError();
}

/**
 * Claim an idempotency key. Returns true on first use, false if already seen
 * within the TTL (caller should then reject as a duplicate). Without Redis, the
 * claim lives in process memory (lost on restart, not shared across instances).
 */
export async function claimIdempotencyKey(key: string, ttlSec = 86_400): Promise<boolean> {
  const memory = getMemoryLimiter();
  if (!redis) return memory.claim(`idem:${key}`, ttlSec);
  const res = await redis.set(`idem:${key}`, "1", { nx: true, ex: ttlSec });
  return res === "OK";
}
