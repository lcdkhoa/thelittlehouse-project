import { describe, expect, it } from "vitest";
import { createMemoryLimiter } from "./memory-rate-limit";

function clock(start = 0) {
  let t = start;
  return {
    now: () => t,
    advance: (ms: number) => {
      t += ms;
    },
  };
}

describe("createMemoryLimiter — hit (two-bucket sliding window)", () => {
  it("lets `limit` hits through and rejects the next one", () => {
    const c = clock();
    const l = createMemoryLimiter({ now: c.now });
    for (let i = 0; i < 10; i++) expect(l.hit("k", 10, 10)).toBe(true);
    expect(l.hit("k", 10, 10)).toBe(false);
  });

  it("rejects immediately in the next window", () => {
    const c = clock();
    const l = createMemoryLimiter({ now: c.now });
    for (let i = 0; i < 10; i++) expect(l.hit("k", 10, 10)).toBe(true);
    c.advance(10_000);
    expect(l.hit("k", 10, 10)).toBe(false);
  });

  it("carries a weighted previous window into the next one", () => {
    const c = clock();
    const l = createMemoryLimiter({ now: c.now });
    for (let i = 0; i < 10; i++) expect(l.hit("k", 10, 10)).toBe(true);
    c.advance(15_000);
    for (let i = 0; i < 5; i++) expect(l.hit("k", 10, 10)).toBe(true);
    expect(l.hit("k", 10, 10)).toBe(false);
  });

  it("drops the previous window after a gap of two windows", () => {
    const c = clock();
    const l = createMemoryLimiter({ now: c.now });
    for (let i = 0; i < 10; i++) expect(l.hit("k", 10, 10)).toBe(true);
    c.advance(30_000);
    for (let i = 0; i < 10; i++) expect(l.hit("k", 10, 10)).toBe(true);
    expect(l.hit("k", 10, 10)).toBe(false);
  });

  it("does not count rejected hits", () => {
    const c = clock();
    const l = createMemoryLimiter({ now: c.now });
    for (let i = 0; i < 10; i++) expect(l.hit("k", 10, 10)).toBe(true);
    expect(l.hit("k", 10, 10)).toBe(false);
    expect(l.hit("k", 10, 10)).toBe(false);
    c.advance(15_000);
    for (let i = 0; i < 5; i++) expect(l.hit("k", 10, 10)).toBe(true);
    expect(l.hit("k", 10, 10)).toBe(false);
  });

  it("weights the previous window at a late boundary", () => {
    const c = clock();
    const l = createMemoryLimiter({ now: c.now });
    for (let i = 0; i < 10; i++) expect(l.hit("k", 10, 10)).toBe(true);
    c.advance(19_000);
    for (let i = 0; i < 9; i++) expect(l.hit("k", 10, 10)).toBe(true);
    expect(l.hit("k", 10, 10)).toBe(false);
  });
});

describe("createMemoryLimiter — claim (idempotency)", () => {
  it("first claim true, second false, true again after ttl", () => {
    const c = clock();
    const l = createMemoryLimiter({ now: c.now });
    expect(l.claim("key", 30)).toBe(true);
    expect(l.claim("key", 30)).toBe(false);
    c.advance(29_999);
    expect(l.claim("key", 30)).toBe(false);
    c.advance(1);
    expect(l.claim("key", 30)).toBe(true);
    expect(l.claim("key", 30)).toBe(false);
  });

  it("claim keys do not collide with hit keys", () => {
    const l = createMemoryLimiter({ now: clock().now });
    expect(l.hit("x", 1, 10)).toBe(true);
    expect(l.claim("x", 10)).toBe(true);
  });
});

describe("createMemoryLimiter — bounded memory and sweeping", () => {
  it("sweeps expired keys from the front in batches", () => {
    const c = clock();
    const l = createMemoryLimiter({ maxKeys: 5, sweepBatch: 2, now: c.now });
    for (const key of ["a", "b", "c", "d", "e"]) {
      expect(l.hit(key, 10, 10)).toBe(true);
    }
    c.advance(30_000);
    expect(l.hit("f", 10, 10)).toBe(true);
    expect(l.size()).toBeLessThanOrEqual(5);
    for (let i = 0; i < 10; i++) expect(l.hit("a", 10, 10)).toBe(true);
    expect(l.hit("a", 10, 10)).toBe(false);
  });

  it("observes the sweep removing only the batch of expired front keys", () => {
    const c = clock();
    const l = createMemoryLimiter({ maxKeys: 100, sweepBatch: 2, now: c.now });
    for (const key of ["a", "b", "c", "d", "e"]) {
      expect(l.hit(key, 10, 10)).toBe(true);
    }
    c.advance(30_000);
    expect(l.hit("f", 10, 10)).toBe(true);
    expect(l.size()).toBe(4);
    expect(l.hit("g", 10, 10)).toBe(true);
    expect(l.size()).toBe(3);
  });

  it("drops the previous window after a gap of two windows when sweep is disabled", () => {
    const c = clock();
    const l = createMemoryLimiter({ sweepBatch: 0, now: c.now });
    for (let i = 0; i < 10; i++) expect(l.hit("k", 10, 10)).toBe(true);
    c.advance(20_000);
    for (let i = 0; i < 10; i++) expect(l.hit("k", 10, 10)).toBe(true);
    expect(l.hit("k", 10, 10)).toBe(false);
  });

  it("never sweeps a live key", () => {
    const c = clock();
    const l = createMemoryLimiter({ sweepBatch: 64, now: c.now });
    expect(l.hit("live", 1, 10)).toBe(true);
    expect(l.hit("live", 1, 10)).toBe(false);
    c.advance(5_000);
    for (let i = 0; i < 50; i++) expect(l.hit(`k-${i}`, 1, 10)).toBe(true);
    expect(l.hit("live", 1, 10)).toBe(false);
  });

  it("evicts the oldest key when a new one arrives at capacity", () => {
    const c = clock();
    const l = createMemoryLimiter({ maxKeys: 3, now: c.now });
    expect(l.hit("a", 1, 10)).toBe(true);
    expect(l.hit("b", 1, 10)).toBe(true);
    expect(l.hit("c", 1, 10)).toBe(true);
    expect(l.hit("d", 1, 10)).toBe(true);
    expect(l.size()).toBe(3);
    expect(l.hit("a", 1, 10)).toBe(true);
  });

  it("evicts the key closest to expiry when the sweep cannot free room", () => {
    const c = clock();
    const l = createMemoryLimiter({ maxKeys: 2, sweepBatch: 0, now: c.now });
    expect(l.hit("day", 1, 86_400)).toBe(true);
    expect(l.hit("m1", 1, 60)).toBe(true);
    c.advance(200_000);
    // Store full and sweep disabled: the expired minute entry (expiry 120 000) goes,
    // not the live day entry (expiry far later).
    expect(l.hit("m2", 1, 60)).toBe(true);
    expect(l.hit("day", 1, 86_400)).toBe(false);
  });

  it("never removes a live key in another window's inner map", () => {
    const c = clock();
    const l = createMemoryLimiter({ maxKeys: 71, now: c.now });
    for (let i = 0; i < 70; i++) expect(l.hit(`day-${i}`, 1, 86_400)).toBe(true);
    expect(l.hit("m", 1, 60)).toBe(true);
    expect(l.size()).toBe(71);
    c.advance(120_000);
    // Sweeping the expired minute key from its own inner Map frees the slot, so the
    // 70 live day keys are never evicted and keep enforcing.
    expect(l.hit("m2", 1, 60)).toBe(true);
    for (let i = 0; i < 70; i++) expect(l.hit(`day-${i}`, 1, 86_400)).toBe(false);
  });
});

describe("createMemoryLimiter — separate hit/claim budgets (C1)", () => {
  it("with maxKeys: 3, claim then 10 distinct hits does not evict the claim", () => {
    const c = clock();
    const l = createMemoryLimiter({ maxKeys: 3, now: c.now });
    // Create a claim first
    expect(l.claim("claim-key", 600)).toBe(true);
    expect(l.size()).toBe(1);

    // Flood with 10 distinct hit keys (each hit creates a new key)
    for (let i = 0; i < 10; i++) {
      expect(l.hit(`hit-key-${i}`, 5, 60)).toBe(true);
    }

    // The claim should still be present (not evicted by hit keys)
    expect(l.claim("claim-key", 600)).toBe(false); // still claimed
  });

  it("with maxKeys: 3, 10 distinct claims never evict hit keys", () => {
    const c = clock();
    const l = createMemoryLimiter({ maxKeys: 3, now: c.now });

    // Create hit keys at their limit
    expect(l.hit("hit-a", 1, 60)).toBe(true);
    expect(l.hit("hit-a", 1, 60)).toBe(false); // at limit
    expect(l.hit("hit-b", 1, 60)).toBe(true);
    expect(l.hit("hit-b", 1, 60)).toBe(false); // at limit
    expect(l.hit("hit-c", 1, 60)).toBe(true);
    expect(l.hit("hit-c", 1, 60)).toBe(false); // at limit - 3 hit keys total
    expect(l.size()).toBe(3);

    // Flood with 10 distinct claims
    for (let i = 0; i < 10; i++) {
      expect(l.claim(`claim-key-${i}`, 600)).toBe(true);
    }

    // The hit keys should still be at their limit (not evicted by claims)
    expect(l.hit("hit-a", 1, 60)).toBe(false);
    expect(l.hit("hit-b", 1, 60)).toBe(false);
    expect(l.hit("hit-c", 1, 60)).toBe(false);
  });

  it("claims are untouched by a hit flood", () => {
    const c = clock();
    const l = createMemoryLimiter({ maxKeys: 3, now: c.now });
    expect(l.claim("c1", 60)).toBe(true);
    for (let i = 0; i < 1_000; i++) l.hit(`hit-${i}`, 5, 60);
    expect(l.claim("c1", 60)).toBe(false);
  });
});
