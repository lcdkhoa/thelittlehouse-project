import { describe, expect, it } from "vitest";
import { createNonce } from "./csp-nonce";

const NONCE_SHAPE = /^[A-Za-z0-9+/=]{16,}$/;

describe("createNonce (D-457 H4)", () => {
  it("returns base64 of 16 random bytes (24 characters)", () => {
    const nonce = createNonce();
    expect(nonce).toHaveLength(24);
    expect(nonce).toMatch(NONCE_SHAPE);
    expect(Buffer.from(nonce, "base64")).toHaveLength(16);
  });

  it("differs between calls", () => {
    const seen = new Set(Array.from({ length: 50 }, () => createNonce()));
    expect(seen.size).toBe(50);
  });
});
