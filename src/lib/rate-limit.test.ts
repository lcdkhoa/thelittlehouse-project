import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * rate-limit.ts resolves its Redis client from env vars at module import time,
 * so each scenario (configured vs unconfigured) needs a fresh module instance
 * via vi.resetModules() + dynamic import, with env vars set beforehand.
 */

const limitMock = vi.fn();
const slidingWindowMock = vi.fn(() => "sliding-window-config");
const RatelimitCtor = vi.fn().mockImplementation(function RatelimitMock() {
  return { limit: limitMock };
});
// static member must be attached to the mock constructor
(RatelimitCtor as unknown as { slidingWindow: typeof slidingWindowMock }).slidingWindow =
  slidingWindowMock;

const redisSetMock = vi.fn();
const RedisCtor = vi.fn().mockImplementation(function RedisMock() {
  return { set: redisSetMock };
});

vi.mock("@upstash/ratelimit", () => ({ Ratelimit: RatelimitCtor }));
vi.mock("@upstash/redis", () => ({ Redis: RedisCtor }));

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  process.env = { ...ORIGINAL_ENV };
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("without Upstash configured (in-process fallback, D-457 H3)", () => {
  it("enforceRateLimit allows `limit` calls then throws RateLimitError", async () => {
    const { enforceRateLimit, RateLimitError } = await import("./rate-limit");
    const opts = { name: "test", limit: 2, windowSec: 60 };
    await expect(enforceRateLimit("u1", opts)).resolves.toBeUndefined();
    await expect(enforceRateLimit("u1", opts)).resolves.toBeUndefined();
    await expect(enforceRateLimit("u1", opts)).rejects.toBeInstanceOf(RateLimitError);
    expect(RedisCtor).not.toHaveBeenCalled();
    expect(limitMock).not.toHaveBeenCalled();
  });

  it("enforceRateLimit does not share a count between names for one identifier", async () => {
    const { enforceRateLimit, RateLimitError } = await import("./rate-limit");
    const a = { name: "a", limit: 1, windowSec: 60 };
    const b = { name: "b", limit: 1, windowSec: 60 };
    await expect(enforceRateLimit("u1", a)).resolves.toBeUndefined();
    await expect(enforceRateLimit("u1", b)).resolves.toBeUndefined();
    await expect(enforceRateLimit("u1", a)).rejects.toBeInstanceOf(RateLimitError);
  });

  it("claimIdempotencyKey is true on first claim and false on a repeat (no Redis call)", async () => {
    const { claimIdempotencyKey } = await import("./rate-limit");
    expect(await claimIdempotencyKey("key1")).toBe(true);
    expect(await claimIdempotencyKey("key1")).toBe(false);
    expect(await claimIdempotencyKey("key2")).toBe(true);
    expect(redisSetMock).not.toHaveBeenCalled();
  });
});

describe("with Upstash configured", () => {
  beforeEach(() => {
    process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "token";
  });

  it("enforceRateLimit passes through when under the limit", async () => {
    limitMock.mockResolvedValue({ success: true });
    const { enforceRateLimit } = await import("./rate-limit");

    await expect(
      enforceRateLimit("u1", { name: "test", limit: 5, windowSec: 60 }),
    ).resolves.toBeUndefined();
    expect(limitMock).toHaveBeenCalledWith("u1");
  });

  it("enforceRateLimit throws RateLimitError when over the limit", async () => {
    limitMock.mockResolvedValue({ success: false });
    const { enforceRateLimit, RateLimitError } = await import("./rate-limit");

    await expect(
      enforceRateLimit("u1", { name: "test", limit: 5, windowSec: 60 }),
    ).rejects.toBeInstanceOf(RateLimitError);
  });

  it("RateLimitError defaults to a 'Too many requests' message", async () => {
    const { RateLimitError } = await import("./rate-limit");
    expect(new RateLimitError().message).toBe("Too many requests");
    expect(new RateLimitError("custom").message).toBe("custom");
  });

  it("reuses the same limiter instance for the same name/limit/window", async () => {
    limitMock.mockResolvedValue({ success: true });
    const { enforceRateLimit } = await import("./rate-limit");

    await enforceRateLimit("u1", { name: "test", limit: 5, windowSec: 60 });
    await enforceRateLimit("u2", { name: "test", limit: 5, windowSec: 60 });

    expect(RatelimitCtor).toHaveBeenCalledOnce();
  });

  it("creates a distinct limiter for a different name/limit/window", async () => {
    limitMock.mockResolvedValue({ success: true });
    const { enforceRateLimit } = await import("./rate-limit");

    await enforceRateLimit("u1", { name: "a", limit: 5, windowSec: 60 });
    await enforceRateLimit("u1", { name: "b", limit: 5, windowSec: 60 });

    expect(RatelimitCtor).toHaveBeenCalledTimes(2);
  });

  it("claimIdempotencyKey returns true on first claim (SET NX succeeds)", async () => {
    redisSetMock.mockResolvedValue("OK");
    const { claimIdempotencyKey } = await import("./rate-limit");

    expect(await claimIdempotencyKey("key1")).toBe(true);
    expect(redisSetMock).toHaveBeenCalledWith("idem:key1", "1", { nx: true, ex: 86_400 });
  });

  it("claimIdempotencyKey returns false when the key was already claimed", async () => {
    redisSetMock.mockResolvedValue(null);
    const { claimIdempotencyKey } = await import("./rate-limit");

    expect(await claimIdempotencyKey("key1")).toBe(false);
  });

  it("claimIdempotencyKey honors a custom ttlSec", async () => {
    redisSetMock.mockResolvedValue("OK");
    const { claimIdempotencyKey } = await import("./rate-limit");

    await claimIdempotencyKey("key1", 30);
    expect(redisSetMock).toHaveBeenCalledWith("idem:key1", "1", { nx: true, ex: 30 });
  });
});
