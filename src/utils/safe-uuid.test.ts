import { afterEach, describe, expect, it, vi } from "vitest";
import { safeRandomUUID } from "./safe-uuid";

describe("safeRandomUUID", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("returns a valid UUID v4 format using native crypto.randomUUID when available", () => {
    const uuid = safeRandomUUID();
    expect(uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  });

  it("falls back to manual generator when crypto.randomUUID is undefined (N3)", () => {
    const originalCrypto = globalThis.crypto;
    // Stub crypto without randomUUID
    vi.stubGlobal("crypto", {
      ...originalCrypto,
      randomUUID: undefined,
    });

    const uuid = safeRandomUUID();
    expect(uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  });
});
