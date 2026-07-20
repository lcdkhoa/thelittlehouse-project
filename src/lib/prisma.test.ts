import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `src/lib/prisma.ts` is a module-scope singleton that (a) throws at import
 * time when `DATABASE_URL` is missing and (b) caches the client on
 * `globalThis` outside production to survive Next.js dev hot-reload. Both
 * branches only manifest at IMPORT time, so each test resets the module
 * registry (`vi.resetModules()`) and re-imports dynamically. `@prisma/client`
 * and `@prisma/adapter-pg` are mocked so no real Postgres connection is ever
 * attempted — we assert construction/caching behavior only, never real I/O.
 */

const ORIGINAL_ENV = { ...process.env };

function clearGlobalPrismaCache() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  delete (globalThis as any).prisma;
}

beforeEach(() => {
  vi.resetModules();
  vi.doUnmock("@prisma/adapter-pg");
  vi.doUnmock("@prisma/client");
  process.env = { ...ORIGINAL_ENV };
  delete process.env.DATABASE_URL;
  delete process.env.DATABASE_LOGGING;
  clearGlobalPrismaCache();
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  clearGlobalPrismaCache();
});

describe("prisma singleton", () => {
  it("throws when DATABASE_URL is not set", async () => {
    await expect(import("./prisma")).rejects.toThrow(
      "Missing DATABASE_URL environment variable.",
    );
  });

  it("constructs a new client via the pg adapter and caches it on globalThis outside production", async () => {
    process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/db";
    process.env.NODE_ENV = "test";
    const adapterCtorSpy = vi.fn();
    const clientCtorSpy = vi.fn();
    vi.doMock("@prisma/adapter-pg", () => ({
      PrismaPg: vi.fn().mockImplementation(function (this: unknown, opts: unknown) {
        adapterCtorSpy(opts);
      }),
    }));
    vi.doMock("@prisma/client", () => ({
      PrismaClient: vi.fn().mockImplementation(function (this: unknown, opts: unknown) {
        clientCtorSpy(opts);
      }),
    }));

    const mod = await import("./prisma");

    expect(mod.prisma).toBeDefined();
    expect(adapterCtorSpy).toHaveBeenCalledWith({
      connectionString: "postgres://user:pass@localhost:5432/db",
    });
    // logging defaults off -> only warn/error levels
    expect(clientCtorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ log: ["warn", "error"] }),
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((globalThis as any).prisma).toBe(mod.prisma);
  });

  it("reuses an existing globalThis client instead of constructing a new one", async () => {
    process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/db";
    const sentinel = { id: "cached-client" };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (globalThis as any).prisma = sentinel;
    const clientCtorSpy = vi.fn();
    vi.doMock("@prisma/adapter-pg", () => ({ PrismaPg: vi.fn() }));
    vi.doMock("@prisma/client", () => ({
      PrismaClient: vi.fn().mockImplementation(function (this: unknown, opts: unknown) {
        clientCtorSpy(opts);
      }),
    }));

    const mod = await import("./prisma");

    expect(mod.prisma).toBe(sentinel);
    expect(clientCtorSpy).not.toHaveBeenCalled();
  });

  it("does not cache the client on globalThis in production", async () => {
    process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/db";
    process.env.NODE_ENV = "production";
    vi.doMock("@prisma/adapter-pg", () => ({ PrismaPg: vi.fn() }));
    vi.doMock("@prisma/client", () => ({ PrismaClient: vi.fn() }));

    const mod = await import("./prisma");

    expect(mod.prisma).toBeDefined();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((globalThis as any).prisma).toBeUndefined();
  });

  it("enables query logging when DATABASE_LOGGING=true", async () => {
    process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/db";
    process.env.DATABASE_LOGGING = "true";
    const clientCtorSpy = vi.fn();
    vi.doMock("@prisma/adapter-pg", () => ({ PrismaPg: vi.fn() }));
    vi.doMock("@prisma/client", () => ({
      PrismaClient: vi.fn().mockImplementation(function (this: unknown, opts: unknown) {
        clientCtorSpy(opts);
      }),
    }));

    await import("./prisma");

    expect(clientCtorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ log: ["query", "warn", "error"] }),
    );
  });
});
