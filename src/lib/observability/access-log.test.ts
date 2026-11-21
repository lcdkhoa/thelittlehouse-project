import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  buildAccessLine,
  installAccessLog,
  noteRequestUser,
  shouldSkipPath,
  uninstallAccessLog,
} from "./access-log";

type Line = Record<string, unknown>;

const ORIGINAL_LOG_DIR = process.env.LOG_DIR;
const ORIGINAL_SECRET = process.env.BETTER_AUTH_SECRET;
const ORIGINAL_ACCESS_LOG = process.env.ACCESS_LOG;

let tmpDir: string;

function deferredSignal(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const slowRequest = deferredSignal();

function handler(req: http.IncomingMessage, res: http.ServerResponse): void {
  if (req.url?.startsWith("/api/slow")) {
    slowRequest.resolve();
    setTimeout(() => {
      res.statusCode = 200;
      res.end(String(req.headers["x-lh-rid"]));
    }, 300);
    return;
  }
  if (req.url?.startsWith("/api/who")) {
    noteRequestUser(String(req.headers["x-lh-rid"]), { userId: "u1", role: "teacher" });
  }
  if (req.url?.startsWith("/api/impersonated")) {
    noteRequestUser(String(req.headers["x-lh-rid"]), {
      userId: "u2",
      role: "student",
      impBy: "admin-1",
    });
  }
  res.statusCode = req.url?.startsWith("/api/missing") ? 404 : 200;
  res.end(String(req.headers["x-lh-rid"]));
}

interface TestServer {
  base: string;
  close: () => Promise<void>;
}

async function startServer(): Promise<TestServer> {
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

function accessText(): string {
  const file = path.join(tmpDir, "access.log");
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
}

function accessLines(): Line[] {
  return accessText()
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Line);
}

async function waitForLines(count: number): Promise<Line[]> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const lines = accessLines();
    if (lines.length >= count) return lines;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return accessLines();
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 150));
}

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "acc-"));
  process.env.LOG_DIR = tmpDir;
  process.env.BETTER_AUTH_SECRET = "test-secret";
  delete process.env.ACCESS_LOG;
  installAccessLog();
});

afterEach(() => {
  uninstallAccessLog();
  fs.rmSync(tmpDir, { recursive: true, force: true });
  if (ORIGINAL_LOG_DIR === undefined) delete process.env.LOG_DIR;
  else process.env.LOG_DIR = ORIGINAL_LOG_DIR;
  if (ORIGINAL_SECRET === undefined) delete process.env.BETTER_AUTH_SECRET;
  else process.env.BETTER_AUTH_SECRET = ORIGINAL_SECRET;
  if (ORIGINAL_ACCESS_LOG === undefined) delete process.env.ACCESS_LOG;
  else process.env.ACCESS_LOG = ORIGINAL_ACCESS_LOG;
});

describe("access log (real http server)", () => {
  it("writes one redacted line per request, with the noted user", async () => {
    const { base, close } = await startServer();
    try {
      const response = await fetch(`${base}/api/who?email=alice@example.com&token=abc`, {
        headers: { "cf-connecting-ip": "198.51.100.23", "user-agent": "test-ua" },
      });
      expect(response.status).toBe(200);
      await response.text();
      const lines = await waitForLines(1);
      expect(lines).toHaveLength(1);
      const line = lines[0];
      expect(line.source).toBe("access");
      expect(line.kind).toBe("api");
      expect(line.status).toBe(200);
      const durMs = Number(line.durMs);
      expect(Number.isInteger(durMs)).toBe(true);
      expect(durMs).toBeGreaterThanOrEqual(0);
      expect(line.userId).toBe("u1");
      expect(line.role).toBe("teacher");
      expect(line.ip).toBe("198.51.100.0");
      expect(String(line.ipHash)).toMatch(/^[0-9a-f]{16}$/);
      expect(String(line.url)).toContain("token=***");
      expect(String(line.url)).not.toContain("alice@example.com");
      expect(accessText()).not.toContain("198.51.100.23");
    } finally {
      await close();
    }
  });

  it("overwrites a forged rid and logs the rid the handler saw", async () => {
    const { base, close } = await startServer();
    try {
      const response = await fetch(`${base}/api/who`, { headers: { "x-lh-rid": "forged" } });
      const body = (await response.text()).trim();
      expect(body).not.toBe("forged");
      expect(body.length).toBeGreaterThan(0);
      const lines = await waitForLines(1);
      expect(lines[0].rid).toBe(body);
    } finally {
      await close();
    }
  });

  it("uses cf-ray for rid and requestId", async () => {
    const { base, close } = await startServer();
    try {
      const response = await fetch(`${base}/`, { headers: { "cf-ray": "abc123-SJC" } });
      await response.text();
      const lines = await waitForLines(1);
      expect(lines[0].rid).toBe("abc123-SJC");
      expect(lines[0].requestId).toBe("abc123-SJC");
    } finally {
      await close();
    }
  });

  it("marks a 404 API request as warn", async () => {
    const { base, close } = await startServer();
    try {
      const response = await fetch(`${base}/api/missing`);
      expect(response.status).toBe(404);
      await response.text();
      const lines = await waitForLines(1);
      expect(lines[0].status).toBe(404);
      expect(lines[0].level).toBe("warn");
    } finally {
      await close();
    }
  });

  it("writes impBy when the noted user is an impersonation target", async () => {
    const { base, close } = await startServer();
    try {
      await (await fetch(`${base}/api/impersonated`)).text();
      const lines = await waitForLines(1);
      expect(lines).toHaveLength(1);
      expect(lines[0].impBy).toBe("admin-1");
    } finally {
      await close();
    }
  });

  it("marks an aborted request aborted exactly once", async () => {
    const { base, close } = await startServer();
    try {
      const controller = new AbortController();
      const request = fetch(`${base}/api/slow`, { signal: controller.signal }).catch(
        () => undefined,
      );
      await slowRequest.promise;
      controller.abort();
      await request;
      const lines = await waitForLines(1);
      expect(lines).toHaveLength(1);
      expect(lines[0].aborted).toBe(true);
      await settle();
      expect(accessLines()).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("logs an api path with a static-looking extension", async () => {
    const { base, close } = await startServer();
    try {
      await (await fetch(`${base}/api/x/report.xml`)).text();
      const lines = await waitForLines(1);
      expect(lines).toHaveLength(1);
      expect(lines[0].kind).toBe("api");
      expect(lines[0].url).toBe("/api/x/report.xml");
    } finally {
      await close();
    }
  });

  it("skips static assets and the health probe but still logs real requests", async () => {
    const { base, close } = await startServer();
    try {
      await (await fetch(`${base}/api/who`)).text();
      const lines = await waitForLines(1);
      expect(lines).toHaveLength(1);
      await (await fetch(`${base}/_next/static/chunk.js`)).text();
      await (await fetch(`${base}/api/health`)).text();
      await settle();
      expect(accessLines()).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("classifies a server action POST and keeps contentType", async () => {
    const { base, close } = await startServer();
    try {
      const response = await fetch(`${base}/`, {
        method: "POST",
        headers: {
          "next-action": "x",
          "content-type": "application/x-www-form-urlencoded",
        },
        body: "a=1",
      });
      await response.text();
      const lines = await waitForLines(1);
      expect(lines[0].kind).toBe("action");
      expect(lines[0].contentType).toBe("application/x-www-form-urlencoded");
      expect(lines[0].nextAction).toBe(true);
    } finally {
      await close();
    }
  });

  it("skips logging when ACCESS_LOG is off, then logs once restored", async () => {
    process.env.ACCESS_LOG = "off";
    const { base, close } = await startServer();
    try {
      await (await fetch(`${base}/api/who`)).text();
      delete process.env.ACCESS_LOG;
      await (await fetch(`${base}/api/who`)).text();
      const lines = await waitForLines(1);
      expect(lines).toHaveLength(1);
      await settle();
      expect(accessLines()).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("installs once, so a request is logged exactly once", async () => {
    installAccessLog();
    const { base, close } = await startServer();
    try {
      await (await fetch(`${base}/api/who`)).text();
      const lines = await waitForLines(1);
      expect(lines).toHaveLength(1);
      await settle();
      expect(accessLines()).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("drops the user entry once the response finishes", async () => {
    const { base, close } = await startServer();
    try {
      await (await fetch(`${base}/api/who`)).text();
      await waitForLines(1);
      const map = (globalThis as unknown as Record<symbol, Map<string, unknown>>)[
        Symbol.for("lh.access.users")
      ];
      expect(map?.size ?? 0).toBe(0);
    } finally {
      await close();
    }
  });
});

describe("shouldSkipPath", () => {
  it.each([
    "/_next/static/chunks/main.js",
    "/_next/image",
    "/_next/image?url=/hero.png",
    "/favicon.ico",
    "/api/health",
    "/api/health?probe=1",
    "/assets/logo.png",
    "/assets/photo.jpeg",
    "/styles/app.css",
    "/data/points.js",
    "/maps/points.map",
    "/fonts/inter.woff2",
    "/fonts/inter.ttf",
    "/robots.txt",
    "/sitemap.xml",
    "/manifest.webmanifest",
    "/brand/mark.svg",
  ])("skips %s", (candidate) => {
    expect(shouldSkipPath(candidate)).toBe(true);
  });

  it.each(["/", "/api/who", "/courses/abc", "/api/healthz", "/docs/intro", "/api/x/report.xml"])(
    "keeps %s",
    (candidate) => {
      expect(shouldSkipPath(candidate)).toBe(false);
    },
  );
});

describe("buildAccessLine", () => {
  it("classifies /api/ paths and warns on a 4xx api status", () => {
    const line = buildAccessLine({
      method: "GET",
      url: "/api/x?token=abc",
      status: 404,
      durMs: 12,
      headers: { "x-lh-rid": "r1" },
    });
    expect(line.source).toBe("access");
    expect(line.kind).toBe("api");
    expect(line.level).toBe("warn");
    expect(line.msg).toBe("GET /api/x");
    expect(line.url).toBe("/api/x?token=***");
    expect(line.rid).toBe("r1");
    expect(line.durMs).toBe(12);
  });

  it("classifies rsc, action and page requests", () => {
    const rsc = buildAccessLine({
      method: "GET",
      url: "/courses",
      status: 200,
      durMs: 1,
      headers: { rsc: "1" },
    });
    expect(rsc.kind).toBe("rsc");
    expect(rsc.level).toBe("info");

    const action = buildAccessLine({
      method: "POST",
      url: "/courses",
      status: 200,
      durMs: 1,
      headers: { "next-action": "a1", "content-type": "text/plain" },
    });
    expect(action.kind).toBe("action");
    expect(action.contentType).toBe("text/plain");
    expect(action.nextAction).toBe(true);

    const page = buildAccessLine({
      method: "GET",
      url: "/",
      status: 200,
      durMs: 1,
      headers: {},
    });
    expect(page.kind).toBe("page");
    expect(page.contentType).toBeUndefined();
  });

  it("warns on 5xx and keeps info for a 4xx page", () => {
    const serverError = buildAccessLine({
      method: "GET",
      url: "/oops",
      status: 500,
      durMs: 1,
      headers: {},
    });
    expect(serverError.level).toBe("warn");

    const notFound = buildAccessLine({
      method: "GET",
      url: "/missing",
      status: 404,
      durMs: 1,
      headers: {},
    });
    expect(notFound.level).toBe("info");
  });

  it("includes bytes only when they are finite", () => {
    const finite = buildAccessLine({
      method: "GET",
      url: "/",
      status: 200,
      durMs: 1,
      bytes: 12,
      headers: {},
    });
    expect(finite.bytes).toBe(12);

    const missing = buildAccessLine({
      method: "GET",
      url: "/",
      status: 200,
      durMs: 1,
      bytes: Number.NaN,
      headers: {},
    });
    expect(missing.bytes).toBeUndefined();
  });
});
