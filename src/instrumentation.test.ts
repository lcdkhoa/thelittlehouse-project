import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uninstallAccessLog } from "@/lib/observability/access-log";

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
  uninstallAccessLog();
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

  it("groups render errors on different slugs under the same routePath fingerprint and records fields.path", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.resetModules();
    const { onRequestError } = await import("./instrumentation");

    const makeError = () => {
      const err = new Error("render crash");
      err.stack =
        "Error: render crash\n    at node_modules/next/dist/compiled/react/index.js:10:20";
      return err;
    };

    await onRequestError!(
      makeError(),
      {
        path: "/courses/a?share=secret123",
        method: "GET",
        headers: { "cf-ray": "ray-1" },
      },
      {
        routerKind: "App Router",
        routePath: "/courses/[slug]",
        routeType: "render",
        revalidateReason: undefined,
      },
    );

    await onRequestError!(
      makeError(),
      {
        path: "/courses/b",
        method: "GET",
        headers: { "cf-ray": "ray-2" },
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
    expect(lines).toHaveLength(2);
    const line1 = JSON.parse(lines[0]);
    const line2 = JSON.parse(lines[1]);

    expect(line1.route).toBe("GET /courses/[slug]");
    expect(line2.route).toBe("GET /courses/[slug]");
    expect(line1.fp).toBeDefined();
    expect(line1.fp).toBe(line2.fp);
    expect(line1.fields?.path).toBe("/courses/a?share=***");
    expect(line1.fields?.routeType).toBe("render");
    expect(line2.fields?.path).toBe("/courses/b");
    expect(line2.fields?.routeType).toBe("render");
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

  it("adds redacted request metadata to reportError fields", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    const reportError = vi.fn();
    vi.doMock("@/lib/observability", () => ({ reportError }));

    vi.resetModules();
    const { onRequestError } = await import("./instrumentation");

    await onRequestError!(
      new Error("boom"),
      {
        path: "/",
        method: "POST",
        headers: {
          "user-agent": "curl/8",
          "cf-connecting-ip": "198.51.100.23",
          "content-type": "application/x-www-form-urlencoded",
          "next-action": "x",
          "cf-ipcountry": "US",
        },
      },
      {
        routerKind: "App Router",
        routePath: "/",
        routeType: "action",
        revalidateReason: undefined,
      },
    );

    expect(reportError).toHaveBeenCalledTimes(1);
    const args = reportError.mock.calls[0]?.[1] as { fields?: Record<string, unknown> };
    expect(args.fields).toMatchObject({
      ua: "curl/8",
      ip: "198.51.100.0",
      contentType: "application/x-www-form-urlencoded",
      nextAction: true,
      country: "US",
    });
    expect(JSON.stringify(reportError.mock.calls)).not.toContain("198.51.100.23");

    vi.doUnmock("@/lib/observability");
  });
});

describe("register — access log", () => {
  it("installs the http access log on the node runtime", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    const installAccessLog = vi.fn();
    vi.doMock("@/lib/observability/access-log", () => ({ installAccessLog }));
    vi.doMock("@/lib/env-requirements", () => ({
      checkEnv: () => ({ ok: true, missing: [], missingCritical: [], clientGaps: [] }),
      formatEnvReport: () => "",
    }));

    vi.resetModules();
    const { register } = await import("./instrumentation");
    await register();

    expect(installAccessLog).toHaveBeenCalledTimes(1);
    vi.doUnmock("@/lib/observability/access-log");
    vi.doUnmock("@/lib/env-requirements");
  });

  it("never loads the access log on the edge runtime", async () => {
    vi.stubEnv("NEXT_RUNTIME", "edge");
    const installAccessLog = vi.fn();
    vi.doMock("@/lib/observability/access-log", () => ({ installAccessLog }));

    vi.resetModules();
    const { register } = await import("./instrumentation");
    await register();

    expect(installAccessLog).not.toHaveBeenCalled();
    vi.doUnmock("@/lib/observability/access-log");
  });
});
