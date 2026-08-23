import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The startup env report (D-401). `register()` must NEVER throw: a missing
 * variable is a reason to shout in the log, not to take the whole site down on
 * the next deploy.
 */

const ORIGINAL_RUNTIME = process.env.NEXT_RUNTIME;

async function loadRegister() {
  vi.resetModules();
  const mod = await import("./instrumentation");
  return mod.register;
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  if (ORIGINAL_RUNTIME === undefined) delete process.env.NEXT_RUNTIME;
  else process.env.NEXT_RUNTIME = ORIGINAL_RUNTIME;
});

describe("register", () => {
  it("logs an error naming the missing critical variable", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");

    const register = await loadRegister();
    await register();

    const output = (console.error as unknown as { mock: { calls: unknown[][] } }).mock.calls
      .flat()
      .join("\n");
    expect(output).toMatch(/NEXT_PUBLIC_APP_URL/);
  });

  it("does not throw when the environment is incomplete", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");

    const register = await loadRegister();
    await expect(register()).resolves.toBeUndefined();
  });

  it("stays silent on the edge runtime", async () => {
    // proxy.ts runs on edge; process.env there holds a different, smaller set,
    // so checking it would produce a report that means nothing.
    vi.stubEnv("NEXT_RUNTIME", "edge");

    const register = await loadRegister();
    await register();

    expect(console.error).not.toHaveBeenCalled();
    expect(console.warn).not.toHaveBeenCalled();
    expect(console.info).not.toHaveBeenCalled();
  });

  it("reports a clean environment once, at info level", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    const checkEnv = vi.fn().mockReturnValue({
      ok: true,
      missing: [],
      missingCritical: [],
      clientGaps: [],
    });
    vi.doMock("@/lib/env-requirements", () => ({ checkEnv, formatEnvReport: () => "" }));

    vi.resetModules();
    const { register } = await import("./instrumentation");
    await register();

    expect(console.error).not.toHaveBeenCalled();
    expect(console.info).toHaveBeenCalled();
    vi.doUnmock("@/lib/env-requirements");
  });
});
