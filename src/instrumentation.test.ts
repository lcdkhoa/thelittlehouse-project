import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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

describe("onRequestError", () => {
  let tmpDir: string;
  const originalLogDir = process.env.LOG_DIR;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-instrumentation-test-"));
    process.env.LOG_DIR = tmpDir;
  });

  afterEach(() => {
    if (originalLogDir === undefined) delete process.env.LOG_DIR;
    else process.env.LOG_DIR = originalLogDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("reports render errors with redacted path and status 500 on nodejs runtime", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.resetModules();
    const { onRequestError } = await import("./instrumentation");

    await onRequestError!(
      new Error("RSC render failed"),
      {
        path: "/courses/math?share=secret123&page=1",
        method: "GET",
        headers: { "cf-ray": "ray-render-xyz" },
      },
      {
        routerKind: "App Router",
        routePath: "/courses/[slug]",
        routeType: "render",
        revalidateReason: undefined,
      },
    );

    const logFile = path.join(tmpDir, "error.log");
    expect(fs.existsSync(logFile)).toBe(true);
    const lines = fs.readFileSync(logFile, "utf8").trim().split("\n");
    const last = JSON.parse(lines.at(-1)!);
    expect(last.source).toBe("render");
    expect(last.status).toBe(500);
    expect(last.method).toBe("GET");
    expect(last.route).toBe("/courses/math?share=***&page=1");
    expect(last.requestId).toBe("ray-render-xyz");
  });

  it("ignores errors on edge runtime", async () => {
    vi.stubEnv("NEXT_RUNTIME", "edge");
    vi.resetModules();
    const { onRequestError } = await import("./instrumentation");

    await onRequestError!(
      new Error("Edge failure"),
      {
        path: "/courses",
        method: "GET",
        headers: {},
      },
      {
        routerKind: "App Router",
        routePath: "/courses",
        routeType: "render",
        revalidateReason: undefined,
      },
    );

    const logFile = path.join(tmpDir, "error.log");
    expect(fs.existsSync(logFile)).toBe(false);
  });
});
