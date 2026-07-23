import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for the edge middleware (`src/proxy.ts`): the optimistic auth gate,
 * public-path allowlist (D-147), payment-redirect interception, and the
 * per-request brand header (D-154). `NextResponse` is mocked to identifiable
 * plain objects; `nextUrl` is a real `URL` so `.clone()`/`searchParams.set`
 * behave like production.
 */

vi.mock("next/server", () => ({
  NextResponse: {
    redirect: vi.fn((url: URL) => ({ kind: "redirect", url })),
    next: vi.fn((opts?: unknown) => ({ kind: "next", opts })),
  },
}));

vi.mock("better-auth/cookies", () => ({
  getSessionCookie: vi.fn(),
}));

import { proxy } from "./proxy";
import { NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

const mockedGetSessionCookie = vi.mocked(getSessionCookie);
const mockedRedirect = vi.mocked(NextResponse.redirect);
const mockedNext = vi.mocked(NextResponse.next);

function makeReq(opts?: {
  path?: string;
  search?: string;
  query?: Record<string, string>;
  headers?: Record<string, string>;
  method?: string;
  ip?: string;
}): NextRequest {
  const { path = "/", search = "", query = {}, headers = {}, method = "GET", ip } = opts ?? {};
  const url = new URL(`https://app.test${path}${search}`);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  const req: Record<string, unknown> = {
    method,
    headers: new Headers(headers),
    nextUrl: {
      pathname: url.pathname,
      search: url.search,
      searchParams: url.searchParams,
      clone: () => new URL(url.toString()),
    },
  };
  if (ip !== undefined) req.ip = ip;
  return req as unknown as NextRequest;
}

describe("proxy middleware", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => {});
    mockedGetSessionCookie.mockReturnValue(null);
  });

  describe("payment-redirect interception", () => {
    it("redirects a vnp_TxnRef callback on any route to /payment/result", () => {
      proxy(makeReq({ path: "/courses", query: { vnp_TxnRef: "abc" } }));
      expect(mockedRedirect).toHaveBeenCalledTimes(1);
      expect(mockedRedirect.mock.calls[0][0].pathname).toBe("/payment/result");
    });

    it("redirects an orderId callback on any route to /payment/result", () => {
      proxy(makeReq({ path: "/", query: { orderId: "o1" } }));
      expect(mockedRedirect.mock.calls[0][0].pathname).toBe("/payment/result");
    });

    it("does NOT re-redirect when already on /payment/result", () => {
      const res = proxy(makeReq({ path: "/payment/result", query: { orderId: "o1" } }));
      // /payment/result is public → falls through to NextResponse.next, no redirect.
      expect(mockedRedirect).not.toHaveBeenCalled();
      expect((res as { kind: string }).kind).toBe("next");
    });
  });

  describe("public-path allowlist", () => {
    const publicStatic = ["/", "/login", "/signup", "/pricing", "/help", "/verify-email"];
    it.each(publicStatic)("allows anonymous access to %s", (path) => {
      const res = proxy(makeReq({ path }));
      expect(mockedRedirect).not.toHaveBeenCalled();
      expect((res as { kind: string }).kind).toBe("next");
    });

    it("allows /courses/[slug] overview but gates /courses index and /learn", () => {
      proxy(makeReq({ path: "/courses/intro-to-x" }));
      expect(mockedRedirect).not.toHaveBeenCalled();

      vi.clearAllMocks();
      mockedGetSessionCookie.mockReturnValue(null);
      proxy(makeReq({ path: "/courses" }));
      expect(mockedRedirect).toHaveBeenCalledTimes(1);

      vi.clearAllMocks();
      mockedGetSessionCookie.mockReturnValue(null);
      proxy(makeReq({ path: "/courses/intro-to-x/learn" }));
      expect(mockedRedirect).toHaveBeenCalledTimes(1);
    });

    it("allows /instructor/[id] and /help/[slug]", () => {
      proxy(makeReq({ path: "/instructor/u123" }));
      proxy(makeReq({ path: "/help/getting-started" }));
      expect(mockedRedirect).not.toHaveBeenCalled();
    });

    it("lets an anonymous /learn?share= request through (guest link)", () => {
      const res = proxy(makeReq({ path: "/courses/my-course/learn", query: { share: "tok123" } }));
      expect(mockedRedirect).not.toHaveBeenCalled();
      expect((res as { kind: string }).kind).toBe("next");
    });

    it("still redirects anonymous /learn with no share token", () => {
      proxy(makeReq({ path: "/courses/my-course/learn" }));
      expect(mockedRedirect).toHaveBeenCalledTimes(1);
    });
  });

  describe("optimistic auth gate", () => {
    it("redirects a protected route with no session cookie to /login?next=", () => {
      proxy(makeReq({ path: "/teach", search: "?tab=courses" }));
      expect(mockedRedirect).toHaveBeenCalledTimes(1);
      const url = mockedRedirect.mock.calls[0][0];
      expect(url.pathname).toBe("/login");
      expect(url.searchParams.get("next")).toBe("/teach?tab=courses");
    });

    it("passes through a protected route when a session cookie is present", () => {
      mockedGetSessionCookie.mockReturnValue("session-token" as never);
      const res = proxy(makeReq({ path: "/teach" }));
      expect(mockedRedirect).not.toHaveBeenCalled();
      expect((res as { kind: string }).kind).toBe("next");
    });
  });

  describe("brand + pathname headers", () => {
    it("forwards x-pathname and x-brand on a passed-through request", () => {
      mockedGetSessionCookie.mockReturnValue("s" as never);
      proxy(makeReq({ path: "/account", search: "?x=1" }));
      const opts = mockedNext.mock.calls[0][0] as { request: { headers: Headers } };
      expect(opts.request.headers.get("x-pathname")).toBe("/account?x=1");
      // Unknown host → default brand.
      expect(opts.request.headers.get("x-brand")).toBe("nha-nho");
    });

    it("prefers x-forwarded-host over host when resolving the brand", () => {
      mockedGetSessionCookie.mockReturnValue("s" as never);
      proxy(makeReq({ path: "/", headers: { "x-forwarded-host": "unknown.example.com" } }));
      const opts = mockedNext.mock.calls[0][0] as { request: { headers: Headers } };
      expect(opts.request.headers.get("x-brand")).toBe("nha-nho");
    });
  });
});
