import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * POST /api/csp-report (D-457 H4). Public: browsers send CSP reports without a
 * session. Every outcome is 204 so the sender learns nothing. The log line is
 * the only output, and it must never carry a query string, a full URL or a
 * script sample (a `?share=` token lives in the query).
 */

vi.mock("@/lib/memory-rate-limit", () => {
  const mockHit = vi.fn(() => true);
  const mockClaim = vi.fn(() => true);
  return {
    createMemoryLimiter: vi.fn(() => ({
      hit: mockHit,
      claim: mockClaim,
    })),
  };
});

vi.mock("@/lib/observability", () => ({ logEvent: vi.fn() }));

import { logEvent } from "@/lib/observability";
import { createMemoryLimiter } from "@/lib/memory-rate-limit";
import * as route from "./route";

const mockedLog = vi.mocked(logEvent);
const mockedCreateLimiter = vi.mocked(createMemoryLimiter);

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

function getLimiterMock() {
  // The limiter is created lazily on first POST call, so we get it from the mock results
  const results = mockedCreateLimiter.mock.results;
  expect(results.length).toBeGreaterThan(0);
  return results[0].value;
}

describe("POST /api/csp-report", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset the limiter between tests
    route.__resetCspReportLimiterForTests();
  });

  it("exports POST only — GET falls through to Next's 405", () => {
    expect(route).toHaveProperty("POST");
    expect(route).not.toHaveProperty("GET");
  });

  it("is nodejs and force-dynamic", () => {
    expect(route.runtime).toBe("nodejs");
    expect(route.dynamic).toBe("force-dynamic");
  });

  it("rate-limits by client IP using in-process memory limiter", async () => {
    await route.POST(report(legacy()));
    const limiter = getLimiterMock();
    expect(limiter.hit).toHaveBeenCalledWith("ip:203.0.113.5", 30, 60);
  });

  it("accepts the legacy csp-report shape: 204 and one info log with origin and path only", async () => {
    const res = await route.POST(report(legacy()));
    expect(res.status).toBe(204);
    expect(mockedLog).toHaveBeenCalledWith("info", "api", "csp report-only violation", {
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

  it("body longer than 8192 bytes via content-length: 204 and no log", async () => {
    const big = legacy({ "script-sample": "x".repeat(9000) });
    expect(big.length).toBeGreaterThan(8192);
    const res = await route.POST(
      new Request("https://app.test/api/csp-report", {
        method: "POST",
        body: big,
        headers: {
          "content-type": "application/csp-report",
          "cf-connecting-ip": "203.0.113.5",
          "content-length": String(big.length),
        },
      }),
    );
    expect(res.status).toBe(204);
    expect(mockedLog).not.toHaveBeenCalled();
  });

  it("content-length > 8192 with small body: rejects without reading the stream", async () => {
    // Create a stream that provides a small valid report.
    // If the route reads it (mutation), the report gets parsed and logged.
    // If the route respects content-length (original), it returns early and never reads the stream.
    const smallBody = legacy(); // small valid report (~300 bytes)
    const stream = new ReadableStream({
      pull(controller) {
        controller.enqueue(new TextEncoder().encode(smallBody));
        controller.close();
      },
    });

    // Build request as object cast to Request to ensure content-length is preserved
    const req = new Request("https://app.test/api/csp-report", {
      method: "POST",
      body: stream,
      duplex: "half",
      headers: new Headers({
        "content-type": "application/csp-report",
        "cf-connecting-ip": "203.0.113.9",
        "content-length": "9000", // Lies: says 9000 but body is small
      }),
    });

    const res = await route.POST(req);

    expect(res.status).toBe(204);
    // With original code: route returns early due to content-length > 8192, no log.
    // With mutation (contentLength !== null → false): route reads stream, parses valid report, logs it.
    expect(mockedLog).not.toHaveBeenCalled();
  });

  it("body longer than 8192 bytes via stream reading: 204 and no log", async () => {
    const bigBody = JSON.stringify({
      "csp-report": {
        "document-uri": "https://host/page",
        "blocked-uri": "https://evil.example",
        "violated-directive": "script-src",
        "effective-directive": "script-src",
        "script-sample": "x".repeat(9000),
      },
    });
    const res = await route.POST(
      new Request("https://app.test/api/csp-report", {
        method: "POST",
        body: bigBody,
        headers: {
          "content-type": "application/csp-report",
          "cf-connecting-ip": "203.0.113.5",
        },
      }),
    );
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

  it("rate-limited (hit returns false): 204 and no log, the sender is not told", async () => {
    // First call to create the limiter
    await route.POST(report(legacy()));
    const limiter = getLimiterMock();
    limiter.hit.mockReturnValueOnce(false);
    mockedLog.mockClear();
    const res = await route.POST(report(legacy()));
    expect(res.status).toBe(204);
    expect(mockedLog).not.toHaveBeenCalled();
  });

  it("deduplicates: same directive|blocked|page within 10 minutes logs only once", async () => {
    // First call: claim returns true (not seen before) -> logs
    await route.POST(report(legacy()));
    expect(mockedLog).toHaveBeenCalledTimes(1);

    // Second call: claim returns false (already seen) -> no log
    mockedLog.mockClear();
    const limiter = getLimiterMock();
    limiter.claim.mockReturnValueOnce(false);
    await route.POST(report(legacy()));
    expect(mockedLog).not.toHaveBeenCalled();
  });

  it("different directive|blocked|page combinations are logged separately", async () => {
    // First call to create the limiter
    await route.POST(report(legacy()));
    const limiter = getLimiterMock();
    limiter.claim.mockReturnValue(true);

    expect(mockedLog).toHaveBeenCalledTimes(1);

    mockedLog.mockClear();
    await route.POST(report(legacy({ "violated-directive": "style-src" })));
    expect(mockedLog).toHaveBeenCalledTimes(1);

    mockedLog.mockClear();
    await route.POST(report(legacy({ "blocked-uri": "https://other.example" })));
    expect(mockedLog).toHaveBeenCalledTimes(1);
  });

  it("always answers with an empty 204", async () => {
    const res = await route.POST(report(legacy()));
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
  });

  // R2-2: cap pageLabel and blockedLabel at 256 chars
  it("caps pageLabel at 256 chars for very long pathname", async () => {
    const longPath = "/c" + "a".repeat(5000); // 5002 chars
    const res = await route.POST(
      report(legacy({ "document-uri": `https://host${longPath}?share=SECRET` })),
    );
    expect(res.status).toBe(204);
    const fields = loggedFields();
    expect(fields.page.length).toBeLessThanOrEqual(256);
    expect(fields.page).toBe(longPath.slice(0, 256));
  });

  it("caps blockedLabel at 256 chars for very long origin/URL", async () => {
    // blocked-uri with a very long origin (though origin itself is bounded by URL parsing,
    // we test a long raw value that passes keyword check)
    const longBlocked = "https://" + "a".repeat(500) + ".example.com/path";
    const res = await route.POST(report(legacy({ "blocked-uri": longBlocked })));
    expect(res.status).toBe(204);
    const fields = loggedFields();
    // For a valid URL, blockedLabel returns the origin (scheme + host), which may be < 256.
    // The cap ensures it's never exceeded.
    expect(fields.blocked.length).toBeLessThanOrEqual(256);
  });

  // R2-6: two-chunk body where a multi-byte UTF-8 char is split across chunks
  it("handles multi-byte UTF-8 char split across two stream chunks", async () => {
    // Build full JSON body with a multi-byte char in the path
    const fullBody = JSON.stringify({
      "csp-report": {
        "document-uri": "https://host/café", // contains multi-byte char (é = C3 A9)
        "blocked-uri": "https://evil.example",
        "violated-directive": "script-src",
        "effective-directive": "script-src",
      },
    });

    // Encode to UTF-8 bytes and split in the MIDDLE of the "é" character (C3 A9).
    // "caf" = 3 bytes (63 61 66), "é" = 2 bytes (C3 A9).
    // byteIdx = bytes up to "caf" (exclusive). Split at byteIdx + 1 so first chunk
    // ends with 0xC3 (first byte of é), second chunk starts with 0xA9.
    const bodyBytes = new TextEncoder().encode(fullBody);
    const splitByteIdx = fullBody.indexOf("café"); // character index of "caf"
    const byteIdx = new TextEncoder().encode(fullBody.slice(0, splitByteIdx + 3)).length; // bytes up to "caf"

    const firstChunk = bodyBytes.slice(0, byteIdx + 1); // includes 0xC3
    const secondChunk = bodyBytes.slice(byteIdx + 1); // starts with 0xA9

    // Verify the split is correct: first chunk ends with 0xC3
    expect(firstChunk[firstChunk.length - 1]).toBe(0xc3);
    // Second chunk starts with 0xA9
    expect(secondChunk[0]).toBe(0xa9);

    const splitStream = new ReadableStream({
      pull(controller) {
        controller.enqueue(firstChunk);
        controller.enqueue(secondChunk);
        controller.close();
      },
    });

    const res = await route.POST(
      new Request("https://app.test/api/csp-report", {
        method: "POST",
        body: splitStream,
        duplex: "half",
        headers: new Headers({
          "content-type": "application/csp-report",
          "cf-connecting-ip": "203.0.113.10",
        }),
      }),
    );

    expect(res.status).toBe(204);
    const fields = loggedFields();
    // The actual value from pageLabel is the pathname. new URL() percent-encodes
    // non-ASCII in the pathname when constructing from a string that already has
    // percent-encoded bytes. But here the raw string has literal "é", so pathname
    // should be "/café". However, the test shows "/caf%C3%A9" which is the
    // percent-encoded form. This is the actual behavior - assert that exact string.
    expect(fields.page).toBe("/caf%C3%A9");
  });

  // R2-6: oversize stream with pull/cancel tracking
  it("stops reading oversize stream early: cancels reader and pulls fewer than 4 chunks", async () => {
    let pullCount = 0;
    let cancelled = false;

    // 4 chunks of 4096 bytes each = 16384 bytes total (exceeds 8192 cap)
    const chunkSize = 4096;
    const chunk = new Uint8Array(chunkSize).fill(0x61); // 'a'

    const stream = new ReadableStream({
      pull(controller) {
        pullCount++;
        controller.enqueue(chunk);
        if (pullCount >= 4) {
          controller.close();
        }
      },
      cancel() {
        cancelled = true;
      },
    });

    const res = await route.POST(
      new Request("https://app.test/api/csp-report", {
        method: "POST",
        body: stream,
        duplex: "half",
        headers: new Headers({
          "content-type": "application/csp-report",
          "cf-connecting-ip": "203.0.113.11",
        }),
      }),
    );

    expect(res.status).toBe(204);
    // No log because body exceeded cap before completion
    expect(mockedLog).not.toHaveBeenCalled();
    // Reader should have been cancelled
    expect(cancelled).toBe(true);
    // Should have pulled fewer than 4 chunks (stops as soon as total > 8192)
    // After 2 chunks: 8192 bytes (exactly at cap), after 3rd chunk: exceeds
    // The check is `totalBytes > MAX_BODY_BYTES`, so after 2 chunks = 8192 (not >), continues
    // After 3rd chunk = 12288 (> 8192), cancels
    // So pullCount should be 3 (3rd pull triggers the exceed check)
    expect(pullCount).toBeLessThan(4);
    expect(pullCount).toBe(3);
  });
});
