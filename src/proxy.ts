import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";
import { resolveBrandIdFromHost } from "@/brands/registry";
import { buildScriptPolicy } from "@/lib/csp";
import { createNonce } from "@/lib/csp-nonce";

const DEVICE_COOKIE = "lh_did";
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function withDeviceCookie(request: NextRequest, response: NextResponse): NextResponse {
  const existing = request.cookies?.get?.(DEVICE_COOKIE)?.value;
  if (!existing || !UUID_REGEX.test(existing)) {
    response.cookies.set(DEVICE_COOKIE, crypto.randomUUID(), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 400 * 24 * 60 * 60,
    });
  }
  return response;
}

// Public, signed-out-accessible routes. Everything else under the matcher
// requires a session. The public read surface (D-147) additionally covers the
// course overview + instructor profile pages below; row-level access (PRIVATE/
// DRAFT → 404) is enforced server-side by their loaders.
const PUBLIC_PATHS = new Set<string>([
  "/",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/link-device",
  "/payment/result",
  // Pricing is marketing content — anonymous visitors compare plans before
  // signing up; checkout itself (/upgrade) stays session-gated.
  "/pricing",
  // Teacher help guide — a prospective teacher should be able to read it
  // before signing up (2026-07-13 design spec).
  "/help",
  // Điều khoản + chính sách bảo mật phải đọc được TRƯỚC khi có tài khoản: người
  // ta chấp nhận chúng lúc đăng ký (D-388).
  "/terms",
  "/privacy",
  // Ô nhập mã chứng chỉ, cho người cầm tờ chứng chỉ in ra (D-388).
  "/verify",
  // Thư viện khoá học mở cho khách (D-443).
  "/courses",
  // Hai cánh cửa landing cho khách (D-444).
  "/teaching",
  "/learning",
  // Metadata cho bot và công cụ tìm kiếm (D-444 F5).
  "/sitemap.xml",
  "/robots.txt",
]);

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_PATHS.has(pathname)) return true;
  // D-147: /courses/[slug] (overview) + /instructor/[id] are public. The
  // /courses/[slug]/learn has an extra segment, so it doesn't match
  // ([^/]+ can't span a "/") and stays session-gated.
  // D-443: mở thêm thư viện khoá học (/courses, /courses/category/[slug],
  // /courses/level/[level]) cho khách chưa đăng nhập.
  // /help/[slug] (one page per teacher-guide group) is public for the same
  // reason the /help overview is: readable before signing up.
  // `/verify/[code]`: chứng chỉ được quảng cáo là "quét mã QR tra cứu công
  // khai". Trước D-388 đường này bị cổng phiên chặn, nên người quét mà chưa
  // đăng nhập bị đá về /login — tính năng hỏng đúng ở chỗ nó tồn tại để phục vụ.
  // Trang đó chỉ đọc một hàng `Certificate` theo mã và in ra thứ vốn nằm sẵn
  // trên tờ chứng chỉ, nên mở ra không lộ thêm gì.
  return (
    /^\/courses\/[^/]+$/.test(pathname) ||
    /^\/courses\/(category|level)\/[^/]+$/.test(pathname) ||
    /^\/instructor\/[^/]+$/.test(pathname) ||
    /^\/help\/[^/]+$/.test(pathname) ||
    /^\/verify\/[^/]+$/.test(pathname)
  );
}

/**
 * One canonical host (D-299). `www.` and the apex both resolve in DNS and both
 * served the app, but the session cookie is scoped to the host that set it — so
 * signing in on one spelling looked signed out on the other. Strip the `www.`
 * prefix and send the browser to the apex.
 *
 * Built from the forwarded Host header rather than `nextUrl` because on Vercel
 * `nextUrl` can carry the internal deployment host, not the domain the user
 * typed. 308 (not 301) so a browser can't downgrade a POST to GET and drop its
 * body — page-level Server Actions POST through this middleware. `/api/*` is
 * outside the matcher, so auth POSTs from a stale `www.` tab are never
 * redirected; they keep working because `www.` is a trusted origin (D-298).
 *
 * NOTE: this assumes the apex serves the app for every host we answer on. If a
 * future white-label domain is reachable ONLY at `www.`, exempt it here — a
 * blind strip would take that brand offline.
 */
function canonicalHostRedirect(request: NextRequest): URL | null {
  const { headers } = request;
  const host = (headers.get("x-forwarded-host") ?? headers.get("host"))?.trim().toLowerCase();
  if (!host || !host.startsWith("www.")) return null;

  const proto = headers.get("x-forwarded-proto") ?? "https";
  const { pathname, search } = request.nextUrl;
  try {
    return new URL(`${proto}://${host.slice("www.".length)}${pathname}${search}`);
  } catch {
    return null;
  }
}

// Middleware: canonicalises the host, logs visitors, optimistically gates
// protected routes, and exposes the current path to Server Components
// (consumed by <AuthGuard>).
export function proxy(request: NextRequest) {
  const { nextUrl, headers, method } = request;
  const { pathname, search } = nextUrl;

  // Before anything else, so every later rule (payment interception, auth gate,
  // brand header) runs on the canonical host and never bounces twice.
  const canonical = canonicalHostRedirect(request);
  if (canonical) return withDeviceCookie(request, NextResponse.redirect(canonical, 308));

  // Intercept payment gateway redirects on any route and forward to /payment/result page
  const hasPaymentQuery =
    nextUrl.searchParams.has("vnp_TxnRef") || nextUrl.searchParams.has("orderId");
  if (hasPaymentQuery && pathname !== "/payment/result") {
    const url = nextUrl.clone();
    url.pathname = "/payment/result";
    return withDeviceCookie(request, NextResponse.redirect(url));
  }

  // Extract real client IP and Geo metadata from Cloudflare / proxy headers.
  const ip =
    headers.get("cf-connecting-ip") ||
    (request as unknown as { ip?: string }).ip ||
    headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    "unknown";

  const userAgent = headers.get("user-agent") || "";
  const country = headers.get("cf-ipcountry") || headers.get("x-vercel-ip-country") || "";
  const region =
    headers.get("cf-region-code") ||
    headers.get("cf-region") ||
    headers.get("x-vercel-ip-region") ||
    "";
  const city = headers.get("cf-ipcity") || headers.get("x-vercel-ip-city") || "";

  // Lightweight visit log (outputs structured JSON to server stdout / docker logs).
  console.log(
    JSON.stringify({
      type: "visit",
      method,
      path: pathname,
      ip,
      ua: userAgent,
      geo: { country, region, city },
    }),
  );

  // Optimistic auth gate: a protected route with no session cookie redirects to
  // sign-in, remembering the destination. This only checks for cookie presence
  // (edge-safe); <AuthGuard> does the authoritative session/role validation.
  // A shared course link (D-233) or trial parameter (D-444) lets an
  // anonymous guest into the player. The token is only VALIDATED in the loader
  // — middleware just widens the gate.
  const sharedLearn =
    /^\/courses\/[^/]+\/learn$/.test(pathname) &&
    (nextUrl.searchParams.has("share") || nextUrl.searchParams.has("trial"));

  if (!isPublicPath(pathname) && !sharedLearn && !getSessionCookie(request)) {
    const url = nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", `${pathname}${search}`);
    return withDeviceCookie(request, NextResponse.redirect(url));
  }

  // Forward the current path so Server Components can build the post-login
  // return URL (Next strips request URL from the RSC headers otherwise).
  const requestHeaders = new Headers(headers);
  requestHeaders.set("x-pathname", `${pathname}${search}`);

  // The request header `content-security-policy` (or report-only) is
  // client-controlled; Next reads it to pick the nonce
  // (`parse-request-headers.js`), so a client could choose the nonce stamped on
  // scripts. We drop them and set our own below.
  requestHeaders.delete("content-security-policy");
  requestHeaders.delete("content-security-policy-report-only");
  requestHeaders.delete("x-content-security-policy");
  requestHeaders.delete("x-webkit-csp");
  // White-label brand for this request (D-154), resolved ONLY from the Host
  // header against the code-owned allowlist — unknown hosts → default brand.
  // Informational for logs/debugging; server code re-resolves from Host via
  // getRequestBrand() (API routes bypass this middleware).
  requestHeaders.set(
    "x-brand",
    resolveBrandIdFromHost(headers.get("x-forwarded-host") ?? headers.get("host")),
  );
  // Script policy, Report-Only (D-457 H4). A fresh nonce per request: Next reads
  // the request header below and stamps the nonce on its own scripts. Only this
  // final pass-through carries it; redirects do not.
  const nonce = createNonce();
  const scriptPolicy = buildScriptPolicy(nonce, {
    dev: process.env.NODE_ENV !== "production",
  });
  requestHeaders.set("content-security-policy-report-only", scriptPolicy);
  requestHeaders.set("x-nonce", nonce);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy-Report-Only", scriptPolicy);
  return withDeviceCookie(request, response);
}

// Run middleware for all non-static, non-API frontend paths.
export const config = {
  matcher: [
    // Exclude Next.js internals and common static paths (brands/ = per-brand
    // logo/mascot assets, D-154 — they must load on the signed-out landing).
    "/((?!_next/|favicon.ico|icon.ico|fonts/|images/|clips/|brands/|public/|api/).*)",
  ],
};
