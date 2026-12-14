import { beforeEach, describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { mintSupabaseToken } from "./supabase-token";

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("mintSupabaseToken", () => {
  it("returns null when SUPABASE_JWT_SECRET is not configured", () => {
    delete process.env.SUPABASE_JWT_SECRET;
    expect(mintSupabaseToken("u1")).toBeNull();
  });

  it("mints a 3-part JWT-shaped token when the secret is configured", () => {
    process.env.SUPABASE_JWT_SECRET = "s3cr3t";
    const token = mintSupabaseToken("u1", 60);
    expect(token).not.toBeNull();
    const parts = token!.split(".");
    expect(parts).toHaveLength(3);
  });

  it("encodes aud=authenticated, sub, role=authenticated, iat, and exp in the payload", () => {
    process.env.SUPABASE_JWT_SECRET = "s3cr3t";
    const before = Math.floor(Date.now() / 1000);
    const token = mintSupabaseToken("u1", 100)!;
    const [, payloadB64] = token.split(".");
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString());
    expect(payload.aud).toBe("authenticated");
    expect(payload.sub).toBe("u1");
    expect(payload.role).toBe("authenticated");
    expect(payload.iat).toBeGreaterThanOrEqual(before);
    expect(payload.exp - payload.iat).toBe(100);
  });

  it("defaults ttlSeconds to 3600 when not provided", () => {
    process.env.SUPABASE_JWT_SECRET = "s3cr3t";
    const token = mintSupabaseToken("u1")!;
    const [, payloadB64] = token.split(".");
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString());
    expect(payload.exp - payload.iat).toBe(3600);
  });

  it("signs the header.payload with HMAC-SHA256 of the secret", () => {
    process.env.SUPABASE_JWT_SECRET = "s3cr3t";
    const token = mintSupabaseToken("u1", 60)!;
    const [headerB64, payloadB64, sig] = token.split(".");
    const expectedSig = createHmac("sha256", "s3cr3t")
      .update(`${headerB64}.${payloadB64}`)
      .digest("base64url");
    expect(sig).toBe(expectedSig);
  });

  it("produces a different signature for a different secret", () => {
    process.env.SUPABASE_JWT_SECRET = "s3cr3t";
    const token1 = mintSupabaseToken("u1", 60)!;
    process.env.SUPABASE_JWT_SECRET = "other-secret";
    const token2 = mintSupabaseToken("u1", 60)!;
    expect(token1.split(".")[2]).not.toBe(token2.split(".")[2]);
  });
});
