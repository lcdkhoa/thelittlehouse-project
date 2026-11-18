import { describe, expect, it } from "vitest";
import { createMemoryLimiter } from "./memory-rate-limit";

function clock(start = 1_000_000) {
  let t = start;
  return {
    now: () => t,
    advance: (ms: number) => {
      t += ms;
    },
  };
}

describe("createMemoryLimiter — hit (sliding log)", () => {
  it("lets `limit` hits through and rejects the next one", () => {
    const c = clock();
    const l = createMemoryLimiter({ now: c.now });
    expect(l.hit("k", 2, 10)).toBe(true);
    expect(l.hit("k", 2, 10)).toBe(true);
    expect(l.hit("k", 2, 10)).toBe(false);
  });

  it("lets one more through once the first hit slides out of the window", () => {
    const c = clock();
    const l = createMemoryLimiter({ now: c.now });
    expect(l.hit("k", 2, 10)).toBe(true); // t0
    c.advance(1000);
    expect(l.hit("k", 2, 10)).toBe(true); // t0+1s
    c.advance(1000);
    expect(l.hit("k", 2, 10)).toBe(false); // t0+2s, window full
    c.advance(8000); // t0+10s: the t0 hit has left the window
    expect(l.hit("k", 2, 10)).toBe(true);
    expect(l.hit("k", 2, 10)).toBe(false);
  });

  it("keeps keys independent", () => {
    const c = clock();
    const l = createMemoryLimiter({ now: c.now });
    expect(l.hit("a", 1, 10)).toBe(true);
    expect(l.hit("a", 1, 10)).toBe(false);
    expect(l.hit("b", 1, 10)).toBe(true);
  });

  it("does not store a rejected hit: after the window only `limit` pass again", () => {
    const c = clock();
    const l = createMemoryLimiter({ now: c.now });
    expect(l.hit("k", 2, 10)).toBe(true); // t0
    expect(l.hit("k", 2, 10)).toBe(true); // t0
    c.advance(5000);
    expect(l.hit("k", 2, 10)).toBe(false); // rejected at t0+5s
    expect(l.hit("k", 2, 10)).toBe(false);
    c.advance(5000); // t0+10s: both t0 hits expired; a stored rejection would still count
    expect(l.hit("k", 2, 10)).toBe(true);
    expect(l.hit("k", 2, 10)).toBe(true);
    expect(l.hit("k", 2, 10)).toBe(false);
  });

  it("treats limit 0 as always rejected", () => {
    const l = createMemoryLimiter({ now: clock().now });
    expect(l.hit("k", 0, 10)).toBe(false);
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

describe("createMemoryLimiter — bounded memory", () => {
  it("drops expired entries before live ones when full", () => {
    const c = clock();
    const l = createMemoryLimiter({ maxKeys: 3, now: c.now });
    // b is the OLDEST insert but live; a expires first. Expired-first must drop a, not b.
    expect(l.hit("b", 1, 60)).toBe(true); // live until t0+60s
    expect(l.hit("a", 1, 10)).toBe(true); // expires at t0+10s
    expect(l.hit("c", 1, 60)).toBe(true);
    expect(l.size()).toBe(3);

    c.advance(12_000);
    expect(l.hit("d", 1, 60)).toBe(true); // full ⇒ a (expired) goes, not b or c
    expect(l.size()).toBe(3);
    expect(l.hit("b", 1, 60)).toBe(false); // b still counted, so it was not evicted
    expect(l.hit("c", 1, 60)).toBe(false);
  });

  it("when nothing is expired, drops the oldest-inserted key to make room", () => {
    const c = clock();
    const l = createMemoryLimiter({ maxKeys: 3, now: c.now });
    expect(l.hit("b", 1, 60)).toBe(true);
    expect(l.hit("c", 1, 60)).toBe(true);
    expect(l.hit("d", 1, 60)).toBe(true);
    expect(l.hit("e", 1, 60)).toBe(true); // evicts b, the oldest
    expect(l.size()).toBe(3);
    expect(l.hit("b", 1, 60)).toBe(true); // b was forgotten ⇒ fresh allowance
  });

  it("never grows past maxKeys however many keys arrive", () => {
    const c = clock();
    const l = createMemoryLimiter({ maxKeys: 50, now: c.now });
    for (let i = 0; i < 1000; i++) l.hit(`ip-${i}`, 5, 60);
    expect(l.size()).toBeLessThanOrEqual(50);
  });

  it("defaults maxKeys to 50 000 and now to the wall clock", () => {
    const l = createMemoryLimiter();
    expect(l.hit("k", 1, 60)).toBe(true);
    expect(l.hit("k", 1, 60)).toBe(false);
    expect(l.size()).toBe(1);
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
});
