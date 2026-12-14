import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for the edge middleware (`src/proxy.ts`): the optimistic auth gate,
 * public-path allowlist (D-147), payment-redirect interception, and the
 * per-request brand header (D-154). `NextResponse` is mocked to identifiable
 * plain objects; `nextUrl` is a real `URL` so `.clone()`/`searchParams.set`
 * behave like production.
 */

vi.mock("next/server", () => {
  class MockResponseCookies {
    private map = new Map<string, { value: string; options?: unknown }>();
    set(name: string, value: string, options?: unknown) {
      this.map.set(name, { value, options });
      return this;
    }
    get(name: string) {
      return this.map.get(name);
    }
    has(name: string) {
      return this.map.has(name);
    }
    delete(name: string) {
      this.map.delete(name);
    }
  }
  return {
    NextResponse: {
      redirect: vi.fn((url: URL, status?: number) => ({
        kind: "redirect",
        url,
        status,
        cookies: new MockResponseCookies(),
        headers: new Headers(),
      })),
      next: vi.fn((opts?: unknown) => ({
        kind: "next",
        opts,
        cookies: new MockResponseCookies(),
        headers: new Headers(),
      })),
    },
  };
});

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
  cookies?: Record<string, string>;
  method?: string;
  ip?: string;
}): NextRequest {
  const {
    path = "/",
    search = "",
    query = {},
    headers = {},
    cookies = {},
    method = "GET",
    ip,
  } = opts ?? {};
  const url = new URL(`https://app.test${path}${search}`);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  const cookieMap = new Map<string, { name: string; value: string }>(
    Object.entries(cookies).map(([k, v]) => [k, { name: k, value: v }]),
  );
  const req: Record<string, unknown> = {
    method,
    headers: new Headers(headers),
    cookies: {
      get: (name: string) => cookieMap.get(name),
      getAll: () => Array.from(cookieMap.values()),
      has: (name: string) => cookieMap.has(name),
    },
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

  /**
   * D-299: one canonical host. `www.` and the apex both resolve in DNS and both
   * served the app, and the session cookie is scoped to the host it was set on —
   * so a user who signed in on one spelling looked signed out on the other.
   * The redirect runs FIRST, before the auth gate, so a protected path on `www.`
   * doesn't bounce through /login on the wrong host. `/api/*` is outside the
   * matcher, so auth POSTs are never redirected (they stay trusted via D-298).
   */
  describe("canonical host (www → apex)", () => {
    it("308-redirects a www host to the apex, preserving path and query", () => {
      proxy(
        makeReq({
          path: "/courses/abc",
          query: { tab: "syllabus" },
          headers: { "x-forwarded-host": "www.ngoinhanho.com.vn" },
        }),
      );
      expect(mockedRedirect).toHaveBeenCalledTimes(1);
      const [url, status] = mockedRedirect.mock.calls[0];
      expect(url.host).toBe("ngoinhanho.com.vn");
      expect(url.pathname).toBe("/courses/abc");
      expect(url.searchParams.get("tab")).toBe("syllabus");
      // 308, not 301: a 301 lets the browser downgrade a POST (server action)
      // to GET and silently drop its body.
      expect(status).toBe(308);
    });

    it("leaves the apex host alone", () => {
      proxy(makeReq({ path: "/", headers: { "x-forwarded-host": "ngoinhanho.com.vn" } }));
      expect(mockedRedirect).not.toHaveBeenCalled();
      expect(mockedNext).toHaveBeenCalledTimes(1);
    });

    it("matches the www prefix case-insensitively and never re-adds it", () => {
      proxy(makeReq({ path: "/", headers: { "x-forwarded-host": "WWW.NgoiNhaNho.com.vn" } }));
      const [url] = mockedRedirect.mock.calls[0];
      expect(url.host).toBe("ngoinhanho.com.vn");
      expect(url.host.startsWith("www.")).toBe(false);
    });

    it("falls back to the host header and keeps port + forwarded protocol", () => {
      proxy(
        makeReq({
          path: "/login",
          headers: { host: "www.localhost:3000", "x-forwarded-proto": "http" },
        }),
      );
      const [url] = mockedRedirect.mock.calls[0];
      expect(url.protocol).toBe("http:");
      expect(url.host).toBe("localhost:3000");
      expect(url.pathname).toBe("/login");
    });

    it("redirects before the auth gate — a protected www path goes to the apex, not /login", () => {
      proxy(makeReq({ path: "/teach", headers: { "x-forwarded-host": "www.ngoinhanho.com.vn" } }));
      expect(mockedRedirect).toHaveBeenCalledTimes(1);
      const [url] = mockedRedirect.mock.calls[0];
      expect(url.host).toBe("ngoinhanho.com.vn");
      expect(url.pathname).toBe("/teach");
    });

    it("does nothing when there is no Host header at all", () => {
      proxy(makeReq({ path: "/" }));
      expect(mockedRedirect).not.toHaveBeenCalled();
      expect(mockedNext).toHaveBeenCalledTimes(1);
    });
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
    const publicStatic = [
      "/",
      "/login",
      "/signup",
      "/pricing",
      "/help",
      "/verify-email",
      "/teaching",
      "/learning",
      "/sitemap.xml",
      "/robots.txt",
    ];
    it.each(publicStatic)("allows anonymous access to %s", (path) => {
      const res = proxy(makeReq({ path }));
      expect(mockedRedirect).not.toHaveBeenCalled();
      expect((res as { kind: string }).kind).toBe("next");
    });

    it("allows /courses, /courses/[slug], /courses/category/[slug], and /courses/level/[level] for guests, but gates /learn", () => {
      // D-443: Thư viện mở cho khách: /courses, /courses/[slug], môn, cấp học
      proxy(makeReq({ path: "/courses" }));
      expect(mockedRedirect).not.toHaveBeenCalled();

      vi.clearAllMocks();
      mockedGetSessionCookie.mockReturnValue(null);
      proxy(makeReq({ path: "/courses/intro-to-x" }));
      expect(mockedRedirect).not.toHaveBeenCalled();

      vi.clearAllMocks();
      mockedGetSessionCookie.mockReturnValue(null);
      proxy(makeReq({ path: "/courses/category/toan" }));
      expect(mockedRedirect).not.toHaveBeenCalled();

      vi.clearAllMocks();
      mockedGetSessionCookie.mockReturnValue(null);
      proxy(makeReq({ path: "/courses/level/tieu-hoc" }));
      expect(mockedRedirect).not.toHaveBeenCalled();

      // /learn KHÔNG mở cho khách nếu không có link chia sẻ
      vi.clearAllMocks();
      mockedGetSessionCookie.mockReturnValue(null);
      proxy(makeReq({ path: "/courses/intro-to-x/learn" }));
      expect(mockedRedirect).toHaveBeenCalledTimes(1);
      expect(mockedRedirect.mock.calls[0][0].pathname).toBe("/login");
      expect(mockedRedirect.mock.calls[0][0].searchParams.get("next")).toBe(
        "/courses/intro-to-x/learn",
      );
    });

    it("lets ANYONE check a certificate — that is what the QR on it is for", () => {
      // Chứng chỉ được quảng cáo là "quét mã QR tra cứu công khai". Trước D-388
      // đường này bị cổng phiên chặn, nên người quét mà chưa đăng nhập bị đá về
      // /login — tính năng hỏng đúng ở chỗ nó tồn tại để phục vụ.
      proxy(makeReq({ path: "/verify/LH-7K3D-9QX2" }));
      expect(mockedRedirect).not.toHaveBeenCalled();
    });

    it("lets anyone open the code-entry page for a paper certificate", () => {
      proxy(makeReq({ path: "/verify" }));
      expect(mockedRedirect).not.toHaveBeenCalled();
    });

    it.each(["/terms", "/privacy"])("lets anyone read %s before signing up", (path) => {
      // Điều khoản mà phải đăng nhập mới đọc được thì không ràng buộc được ai:
      // người ta chấp nhận nó TRƯỚC khi có tài khoản.
      proxy(makeReq({ path }));
      expect(mockedRedirect).not.toHaveBeenCalled();
    });

    it("still gates the account's own email-verification page", () => {
      // `/verify-email` là trang của người ĐÃ đăng ký, khác hẳn `/verify/[code]`.
      // Nó vốn công khai; đây là chốt để việc mở `/verify/*` không vô tình đổi nó.
      const res = proxy(makeReq({ path: "/verify-email" }));
      expect((res as { kind: string }).kind).toBe("next");
    });

    it("allows /instructor/[id] and /help/[slug]", () => {
      proxy(makeReq({ path: "/instructor/u123" }));
      proxy(makeReq({ path: "/help/getting-started" }));
      expect(mockedRedirect).not.toHaveBeenCalled();
    });

    it("không phiên + /learn?share=<t> ⇒ redirect login, next giữ nguyên query", () => {
      proxy(makeReq({ path: "/courses/my-course/learn", query: { share: "tok123" } }));
      expect(mockedRedirect).toHaveBeenCalledTimes(1);
      expect(mockedRedirect.mock.calls[0][0].pathname).toBe("/login");
      expect(mockedRedirect.mock.calls[0][0].searchParams.get("next")).toBe(
        "/courses/my-course/learn?share=tok123",
      );
    });

    it("không phiên + /learn?lesson=l&trial=1 ⇒ redirect login, next giữ nguyên query", () => {
      proxy(
        makeReq({
          path: "/courses/my-course/learn",
          query: { lesson: "l1", trial: "1" },
        }),
      );
      expect(mockedRedirect).toHaveBeenCalledTimes(1);
      expect(mockedRedirect.mock.calls[0][0].pathname).toBe("/login");
      expect(mockedRedirect.mock.calls[0][0].searchParams.get("next")).toBe(
        "/courses/my-course/learn?lesson=l1&trial=1",
      );
    });

    it("still redirects anonymous /learn with no share token or trial parameter", () => {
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

    it("extracts IP and Geo info from Cloudflare headers for visit logging", () => {
      const consoleSpy = vi.spyOn(console, "log");
      proxy(
        makeReq({
          path: "/",
          headers: {
            "cf-connecting-ip": "203.0.113.195",
            "cf-ipcountry": "VN",
            "cf-region-code": "HC",
            "cf-ipcity": "Ho Chi Minh City",
          },
        }),
      );
      expect(consoleSpy).toHaveBeenCalledWith(
        JSON.stringify({
          type: "visit",
          method: "GET",
          path: "/",
          ip: "203.0.113.195",
          ua: "",
          geo: { country: "VN", region: "HC", city: "Ho Chi Minh City" },
        }),
      );
    });

    it("logs the last x-forwarded-for entry when cf-connecting-ip is absent", () => {
      const consoleSpy = vi.spyOn(console, "log");
      proxy(
        makeReq({
          path: "/",
          headers: {
            "x-forwarded-for": "6.6.6.6, 203.0.113.9",
          },
        }),
      );
      expect(consoleSpy).toHaveBeenCalledWith(
        JSON.stringify({
          type: "visit",
          method: "GET",
          path: "/",
          ip: "203.0.113.9",
          ua: "",
          geo: { country: "", region: "", city: "" },
        }),
      );
    });
  });

  describe("script nonce + Report-Only CSP (D-457 H4)", () => {
    const REPORT_ONLY = "content-security-policy-report-only";
    function forwardedHeaders(): Headers {
      const opts = mockedNext.mock.calls[0][0] as { request: { headers: Headers } };
      return opts.request.headers;
    }

    it("passes the policy to Next as a request header and echoes it on the response", () => {
      mockedGetSessionCookie.mockReturnValue("s" as never);
      const res = proxy(makeReq({ path: "/account" })) as unknown as { headers: Headers };
      const policy = forwardedHeaders().get(REPORT_ONLY);
      expect(policy).toMatch(/^script-src 'nonce-/);
      expect(res.headers.get("Content-Security-Policy-Report-Only")).toBe(policy);
    });

    it("x-nonce and the policy carry the same nonce", () => {
      mockedGetSessionCookie.mockReturnValue("s" as never);
      proxy(makeReq({ path: "/account" }));
      const headers = forwardedHeaders();
      const nonce = headers.get("x-nonce");
      expect(nonce).toMatch(/^[A-Za-z0-9+/=]{16,}$/);
      const inPolicy = /'nonce-([A-Za-z0-9+/=]{16,})'/.exec(headers.get(REPORT_ONLY) ?? "");
      expect(inPolicy?.[1]).toBe(nonce);
    });

    it("gives two requests two different nonces", () => {
      mockedGetSessionCookie.mockReturnValue("s" as never);
      proxy(makeReq({ path: "/account" }));
      const first = forwardedHeaders().get("x-nonce");
      vi.clearAllMocks();
      mockedGetSessionCookie.mockReturnValue("s" as never);
      proxy(makeReq({ path: "/account" }));
      const second = forwardedHeaders().get("x-nonce");
      expect(first).toBeTruthy();
      expect(second).toBeTruthy();
      expect(second).not.toBe(first);
    });

    it("sets the pair on the public-path pass-through too", () => {
      const res = proxy(makeReq({ path: "/pricing" })) as unknown as { headers: Headers };
      expect(forwardedHeaders().get("x-nonce")).toBeTruthy();
      expect(res.headers.get("Content-Security-Policy-Report-Only")).toBe(
        forwardedHeaders().get(REPORT_ONLY),
      );
    });

    it("the www canonical redirect carries no CSP header", () => {
      const res = proxy(
        makeReq({ path: "/", headers: { "x-forwarded-host": "www.ngoinhanho.com.vn" } }),
      ) as unknown as { headers: Headers };
      expect(mockedRedirect).toHaveBeenCalledTimes(1);
      expect(res.headers.get("Content-Security-Policy-Report-Only")).toBeNull();
    });

    it("the payment redirect carries no CSP header", () => {
      const res = proxy(makeReq({ path: "/courses", query: { orderId: "o1" } })) as unknown as {
        headers: Headers;
      };
      expect(mockedRedirect).toHaveBeenCalledTimes(1);
      expect(res.headers.get("Content-Security-Policy-Report-Only")).toBeNull();
    });

    it("the login redirect carries no CSP header", () => {
      const res = proxy(makeReq({ path: "/teach" })) as unknown as { headers: Headers };
      expect(mockedRedirect).toHaveBeenCalledTimes(1);
      expect(res.headers.get("Content-Security-Policy-Report-Only")).toBeNull();
    });
  });

  describe("CSP header sanitization (R1-5)", () => {
    it("deletes incoming content-security-policy header from request headers (replaced by proxy's own)", () => {
      mockedGetSessionCookie.mockReturnValue("s" as never);
      proxy(
        makeReq({
          path: "/account",
          headers: { "content-security-policy": "default-src 'self'" },
        }),
      );
      const opts = mockedNext.mock.calls[0][0] as { request: { headers: Headers } };
      // The proxy doesn't set content-security-policy (only report-only), so it should be null
      expect(opts.request.headers.get("content-security-policy")).toBeNull();
    });

    it("replaces incoming content-security-policy-report-only header with proxy's own generated policy", () => {
      mockedGetSessionCookie.mockReturnValue("s" as never);
      proxy(
        makeReq({
          path: "/account",
          headers: { "content-security-policy-report-only": "script-src 'self'" },
        }),
      );
      const opts = mockedNext.mock.calls[0][0] as { request: { headers: Headers } };
      // The proxy sets its own report-only policy with a nonce
      const policy = opts.request.headers.get("content-security-policy-report-only");
      expect(policy).toMatch(/^script-src 'nonce-/);
      expect(policy).not.toBe("script-src 'self'");
    });

    it("deletes incoming x-content-security-policy header from request headers", () => {
      mockedGetSessionCookie.mockReturnValue("s" as never);
      proxy(
        makeReq({
          path: "/account",
          headers: { "x-content-security-policy": "default-src 'self'" },
        }),
      );
      const opts = mockedNext.mock.calls[0][0] as { request: { headers: Headers } };
      expect(opts.request.headers.get("x-content-security-policy")).toBeNull();
    });

    it("deletes incoming x-webkit-csp header from request headers", () => {
      mockedGetSessionCookie.mockReturnValue("s" as never);
      proxy(
        makeReq({
          path: "/account",
          headers: { "x-webkit-csp": "default-src 'self'" },
        }),
      );
      const opts = mockedNext.mock.calls[0][0] as { request: { headers: Headers } };
      expect(opts.request.headers.get("x-webkit-csp")).toBeNull();
    });

    it("deletes all incoming CSP headers at once, replacing report-only with proxy's own", () => {
      mockedGetSessionCookie.mockReturnValue("s" as never);
      proxy(
        makeReq({
          path: "/account",
          headers: {
            "content-security-policy": "default-src 'self'",
            "content-security-policy-report-only": "script-src 'self'",
            "x-content-security-policy": "default-src 'self'",
            "x-webkit-csp": "default-src 'self'",
          },
        }),
      );
      const opts = mockedNext.mock.calls[0][0] as { request: { headers: Headers } };
      expect(opts.request.headers.get("content-security-policy")).toBeNull();
      // report-only is replaced by proxy's generated policy
      expect(opts.request.headers.get("content-security-policy-report-only")).toMatch(
        /^script-src 'nonce-/,
      );
      expect(opts.request.headers.get("x-content-security-policy")).toBeNull();
      expect(opts.request.headers.get("x-webkit-csp")).toBeNull();
    });
  });

  describe("device cookie (lh_did)", () => {
    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    it("sets lh_did cookie with UUID when missing on page request", () => {
      const res = proxy(makeReq({ path: "/courses" })) as unknown as {
        cookies: { get: (name: string) => { value: string; options: unknown } | undefined };
      };
      const cookie = res.cookies.get("lh_did");
      expect(cookie).toBeDefined();
      expect(cookie?.value).toMatch(UUID_REGEX);
      expect(cookie?.options).toMatchObject({
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 400 * 24 * 60 * 60,
      });
    });

    it("does NOT set lh_did cookie when a valid UUID cookie is already present", () => {
      const validUuid = "12345678-1234-4234-8234-123456789abc";
      const res = proxy(
        makeReq({
          path: "/courses",
          cookies: { lh_did: validUuid },
        }),
      ) as unknown as {
        cookies: { get: (name: string) => { value: string; options: unknown } | undefined };
      };
      expect(res.cookies.get("lh_did")).toBeUndefined();
    });

    it("replaces garbage or non-UUID lh_did cookie with a new valid UUID", () => {
      const res = proxy(
        makeReq({
          path: "/courses",
          cookies: { lh_did: "not-a-valid-uuid" },
        }),
      ) as unknown as {
        cookies: { get: (name: string) => { value: string; options: unknown } | undefined };
      };
      const cookie = res.cookies.get("lh_did");
      expect(cookie).toBeDefined();
      expect(cookie?.value).toMatch(UUID_REGEX);
      expect(cookie?.value).not.toBe("not-a-valid-uuid");
    });

    it("sets lh_did cookie on auth-gate redirect to /login", () => {
      const res = proxy(makeReq({ path: "/teach" })) as unknown as {
        cookies: { get: (name: string) => { value: string; options: unknown } | undefined };
      };
      expect(mockedRedirect).toHaveBeenCalledTimes(1);
      const cookie = res.cookies.get("lh_did");
      expect(cookie).toBeDefined();
      expect(cookie?.value).toMatch(UUID_REGEX);
    });
  });
});

it("does not redirect a signed-out visitor opening the verification link", () => {
  mockedGetSessionCookie.mockReturnValue(null);
  const req = {
    nextUrl: new URL("http://localhost/verify-email/confirm?token=x"),
    headers: new Headers(),
    cookies: { get: () => undefined, has: () => false },
  } as unknown as NextRequest;
  const res = proxy(req) as unknown as { kind: string };
  expect(res.kind).toBe("next");
});
