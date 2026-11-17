import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * POST /api/csp-report (D-457 H4). Public: browsers send CSP reports without a
 * session. Every outcome is 204 so the sender learns nothing. The log line is
 * the only output, and it must never carry a query string, a full URL or a
 * script sample (a `?share=` token lives in the query).
 */

vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {
    constructor(message = "Too many requests") {
      super(message);
      this.name = "RateLimitError";
    }
  }
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

vi.mock("@/lib/observability", () => ({ logEvent: vi.fn() }));

import { logEvent } from "@/lib/observability";
import { enforceRateLimit, RateLimitError } from "@/lib/rate-limit";
import * as route from "./route";

const mockedLog = vi.mocked(logEvent);
const mockedLimit = vi.mocked(enforceRateLimit);

function report(body: string, contentType = "application/csp-report"): Request {
  return new Request("https://app.test/api/csp-report", {
    method: "POST",
    body,
    headers: { "content-type": contentType, "cf-connecting-ip": "203.0.113.5" },
  });
}

const legacy = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    "csp-report": {
      "document-uri": "https://host/courses/x/learn?share=SECRET",
      "blocked-uri": "https://evil.example/a.js?q=1",
      "violated-directive": "script-src-elem",
      "effective-directive": "script-src-elem",
      "script-sample": "alert(SAMPLE_TEXT)",
      ...extra,
    },
  });

const reporting = JSON.stringify([
  {
    type: "csp-violation",
    body: {
      documentURL: "https://host/courses/x/learn?share=SECRET",
      blockedURL: "https://evil.example/a.js?q=1",
      effectiveDirective: "script-src-elem",
      sample: "alert(SAMPLE_TEXT)",
    },
  },
]);

function loggedFields(): Record<string, unknown> {
  expect(mockedLog).toHaveBeenCalledTimes(1);
  return mockedLog.mock.calls[0][3] as Record<string, unknown>;
}

describe("POST /api/csp-report", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedLimit.mockResolvedValue(undefined);
  });

  it("exports POST only — GET falls through to Next's 405", () => {
    expect(route).toHaveProperty("POST");
    expect(route).not.toHaveProperty("GET");
  });

  it("is nodejs and force-dynamic", () => {
    expect(route.runtime).toBe("nodejs");
    expect(route.dynamic).toBe("force-dynamic");
  });

  it("rate-limits by client IP under its own name", async () => {
    await route.POST(report(legacy()));
    expect(mockedLimit).toHaveBeenCalledWith("203.0.113.5", {
      name: "csp-report",
      limit: 30,
      windowSec: 60,
    });
  });

  it("accepts the legacy csp-report shape: 204 and one warn log with origin and path only", async () => {
    const res = await route.POST(report(legacy()));
    expect(res.status).toBe(204);
    expect(mockedLog).toHaveBeenCalledWith("warn", "api", "csp report-only violation", {
      directive: "script-src-elem",
      blocked: "https://evil.example",
      page: "/courses/x/learn",
    });
  });

  it("accepts the Reporting API array shape with the same result", async () => {
    const res = await route.POST(report(reporting, "application/reports+json"));
    expect(res.status).toBe(204);
    expect(loggedFields()).toEqual({
      directive: "script-src-elem",
      blocked: "https://evil.example",
      page: "/courses/x/learn",
    });
  });

  it("prefers the effective directive over the violated one", async () => {
    await route.POST(
      report(
        legacy({ "violated-directive": "script-src", "effective-directive": "script-src-elem" }),
      ),
    );
    expect(loggedFields().directive).toBe("script-src-elem");
  });

  it("falls back to the violated directive when no effective one is given", async () => {
    await route.POST(
      report(legacy({ "violated-directive": "style-src", "effective-directive": undefined })),
    );
    expect(loggedFields().directive).toBe("style-src");
  });

  it("passes keyword sources through as-is (inline, eval)", async () => {
    await route.POST(report(legacy({ "blocked-uri": "inline" })));
    expect(loggedFields().blocked).toBe("inline");
    mockedLog.mockClear();
    await route.POST(report(legacy({ "blocked-uri": "eval" })));
    expect(loggedFields().blocked).toBe("eval");
  });

  it("reduces an opaque scheme (data:) to the scheme name without its payload", async () => {
    await route.POST(report(legacy({ "blocked-uri": "data:text/html,PAYLOAD" })));
    expect(loggedFields().blocked).toBe("data");
  });

  it("logs 'unknown' for an unparseable document or blocked URI", async () => {
    await route.POST(report(legacy({ "document-uri": "not a url", "blocked-uri": "::bad::" })));
    expect(loggedFields()).toMatchObject({ blocked: "unknown", page: "unknown" });
  });

  it("never logs a query string, a full URL, the sample, or the share token", async () => {
    await route.POST(report(legacy()));
    await route.POST(report(reporting, "application/reports+json"));
    const serialized = JSON.stringify(mockedLog.mock.calls);
    expect(serialized).not.toContain("SECRET");
    expect(serialized).not.toContain("SAMPLE_TEXT");
    expect(serialized).not.toContain("?");
    expect(serialized).not.toContain("a.js");
    expect(serialized).not.toContain("q=1");
  });

  it("body longer than 8192 characters: 204 and no log", async () => {
    const big = legacy({ "script-sample": "x".repeat(9000) });
    expect(big.length).toBeGreaterThan(8192);
    const res = await route.POST(report(big));
    expect(res.status).toBe(204);
    expect(mockedLog).not.toHaveBeenCalled();
  });

  it("malformed JSON: 204 and no log", async () => {
    const res = await route.POST(report("{not json"));
    expect(res.status).toBe(204);
    expect(mockedLog).not.toHaveBeenCalled();
  });

  it("a JSON body of an unknown shape: 204 and no log", async () => {
    const res = await route.POST(report(JSON.stringify({ hello: "world" })));
    expect(res.status).toBe(204);
    expect(mockedLog).not.toHaveBeenCalled();
  });

  it("rate-limited: 204 and no log, the sender is not told", async () => {
    mockedLimit.mockRejectedValueOnce(new RateLimitError());
    const res = await route.POST(report(legacy()));
    expect(res.status).toBe(204);
    expect(mockedLog).not.toHaveBeenCalled();
  });

  it("always answers with an empty 204", async () => {
    const res = await route.POST(report(legacy()));
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
  });
});
