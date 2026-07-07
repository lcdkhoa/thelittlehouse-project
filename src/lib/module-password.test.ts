import { describe, expect, it } from "vitest";
import { hashModulePassword, verifyModulePassword } from "./module-password";

/**
 * Module-password hashing (scrypt, `salt:hash` hex). Not user auth — this is the
 * per-module gate. Uses real crypto; no mocks.
 */

describe("hashModulePassword", () => {
  it("produces a salt:hash hex string", () => {
    const stored = hashModulePassword("open-sesame");
    const [salt, hash] = stored.split(":");
    expect(salt).toMatch(/^[0-9a-f]+$/);
    expect(hash).toMatch(/^[0-9a-f]+$/);
    // 16-byte salt → 32 hex chars; 64-byte key → 128 hex chars.
    expect(salt).toHaveLength(32);
    expect(hash).toHaveLength(128);
  });

  it("uses a random salt so the same password hashes differently each time", () => {
    expect(hashModulePassword("same")).not.toBe(hashModulePassword("same"));
  });
});

describe("verifyModulePassword", () => {
  it("accepts the correct password", () => {
    const stored = hashModulePassword("correct horse");
    expect(verifyModulePassword("correct horse", stored)).toBe(true);
  });

  it("rejects the wrong password", () => {
    const stored = hashModulePassword("correct horse");
    expect(verifyModulePassword("battery staple", stored)).toBe(false);
  });

  it("rejects a malformed stored value", () => {
    expect(verifyModulePassword("x", "")).toBe(false);
    expect(verifyModulePassword("x", "nocolon")).toBe(false);
    expect(verifyModulePassword("x", "onlysalt:")).toBe(false);
  });
});
