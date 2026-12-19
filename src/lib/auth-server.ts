import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { admin, magicLink } from "better-auth/plugins";
import { deviceLinkClaim } from "@/lib/auth-plugins/device-link-claim";
import { nextCookies } from "better-auth/next-js";
import { Redis } from "@upstash/redis";
import { prisma } from "./prisma";
import { getLimitForTier } from "./entitlements";
import { sessionsToEvict } from "./device-limit";
import { FEATURES } from "@/configs/features";
import { LEGAL_EFFECTIVE_DATE } from "@/components/Legal/content";
import { effectiveTier } from "./subscription-core";
import { demoTeacherTierPatch } from "@/lib/demo-accounts";
import type { SubscriptionEventType } from "@/lib/status-values";
import { createTransactionalNotification } from "./notifications";
import { sendEmail } from "./email";
import { logEvent } from "./observability";
import { recordImpersonationAudit } from "./impersonation-audit";
import {
  DEVICE_COOKIE,
  loginMethodFromPath,
  parseDeviceId,
  recordLoginEvent,
} from "./login-events";
import { decideTempPasswordSession, isPasswordSessionPath } from "./temp-password";
import {
  accountExistsEmail,
  magicLinkEmail,
  resetPasswordEmail,
  verificationEmail,
} from "./email/templates";
import { AUTH } from "@/configs/constants";
import { EMAIL_VERIFICATION_TTL_SEC, UNVERIFIED_TTL_HOURS } from "@/configs/auth-ttl";
import { getLocale } from "../i18n/server";
import { BRANDS, DEFAULT_BRAND_ID, resolveBrandIdFromHost } from "@/brands/registry";
import { getRequestBrandOrigin, withOrigin } from "@/brands/server";
import { isHttpUrl } from "@/utils/http-url";
import { safeNextPath } from "@/lib/safe-next";
import { describeKnownUserAgent } from "@/lib/user-agent";

/**
 * Better Auth server instance — the source of truth for sessions, accounts and
 * credentials. Configuration is driven by env so optional providers (Google,
 * Upstash, Resend) light up only when their keys are present; the
 * core email/password + magic-link flow works with zero external config (emails
 * print to the console — see src/lib/email).
 *
 * Authorization/RBAC is layered on top in src/lib/auth.ts (`requirePermission`).
 * See docs/auth.md.
 */

const appUrl =
  process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

// ── Multi-brand (D-154) ──
// Every white-label brand domain must be a trusted origin, or Better Auth's
// CSRF/origin check blocks sign-in from that domain. Built from the code-owned
// registry (both protocols — brand hosts are HTTPS in prod, HTTP in dev).
const brandOrigins = Object.values(BRANDS)
  .flatMap((b) => b.hostnames)
  .flatMap((h) => [`https://${h}`, `http://${h}`, `http://${h}:3000`]);

/**
 * Adds the `www.` ↔ apex counterpart of every origin. DNS resolves both
 * spellings of the site, but Better Auth 403s any POST whose Origin isn't
 * listed — production `www.ngoinhanho.com.vn` could neither sign in nor request
 * a password reset while the apex worked, because the default brand carries no
 * `hostnames` and only the apex `baseURL` was trusted. Deriving both directions
 * keeps that true no matter which spelling `BETTER_AUTH_URL` names. Port and
 * protocol are preserved; a non-URL string is passed through untouched.
 */
function withWwwCounterparts(origins: string[]): string[] {
  const out = new Set<string>();
  for (const origin of origins) {
    out.add(origin);
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      continue;
    }
    url.hostname = url.hostname.startsWith("www.")
      ? url.hostname.slice("www.".length)
      : `www.${url.hostname}`;
    // `URL` appends a trailing slash to an empty path; origins carry no path.
    out.add(url.origin);
  }
  return [...out];
}

const trustedOrigins = withWwwCounterparts([appUrl, ...brandOrigins]);

/** Brand for the auth email being sent: the validated request host's brand,
 *  with the email's links rewritten onto that brand's origin (the app serves
 *  every brand domain, so tokens verify there and the session cookie lands on
 *  the domain the user is actually using). Falls back to the default brand
 *  outside a request scope (e.g. scripts). */
async function emailBrandContext() {
  try {
    const { brand, origin } = await getRequestBrandOrigin();
    return { brand, origin };
  } catch {
    return { brand: BRANDS[DEFAULT_BRAND_ID], origin: null };
  }
}

// ── Optional Upstash Redis secondary storage (sessions cache / rate-limit) ──
const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({
        url: process.env.UPSTASH_REDIS_REST_URL,
        token: process.env.UPSTASH_REDIS_REST_TOKEN,
      })
    : null;

// ── Optional social providers (enabled only when credentials exist) ──
const socialProviders: Record<string, unknown> = {};
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  socialProviders.google = {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  };
}
// Google là provider OAuth DUY NHẤT. Microsoft đã gỡ hẳn theo quyết định của
// owner (D-326) — không phải tắt bằng env, mà xoá khỏi code. Đừng thêm lại.

/**
 * Extracts deviceId from the endpoint context:
 * - Better-call getCookie helper (node_modules/better-call/dist/context.mjs:33-37)
 * - getHeader helper (node_modules/better-call/dist/context.mjs:29-32)
 * - ctx.headers or ctx.request.headers (node_modules/better-call/dist/context.mjs:12,22,23)
 * Passed to databaseHooks.session.create.after via with-hooks (node_modules/better-auth/dist/db/with-hooks.mjs:8,39).
 */
function extractDeviceIdFromContext(ctx: unknown): string | null {
  try {
    if (!ctx || typeof ctx !== "object") return null;
    const anyCtx = ctx as {
      getCookie?: (key: string) => string | null | undefined;
      getHeader?: (key: string) => string | null | undefined;
      headers?: Headers | Record<string, string | string[] | undefined>;
      request?: Request | { headers?: Headers };
    };

    if (typeof anyCtx.getCookie === "function") {
      const val = anyCtx.getCookie(DEVICE_COOKIE);
      if (val) return parseDeviceId(val);
    }

    let cookieHeader: string | null | undefined;
    if (typeof anyCtx.getHeader === "function") {
      cookieHeader = anyCtx.getHeader("cookie");
    }

    if (!cookieHeader && anyCtx.headers) {
      if (anyCtx.headers instanceof Headers) {
        cookieHeader = anyCtx.headers.get("cookie");
      } else if (
        typeof (anyCtx.headers as unknown as { get?: (k: string) => string | null }).get ===
        "function"
      ) {
        cookieHeader = (anyCtx.headers as unknown as { get: (k: string) => string | null }).get(
          "cookie",
        );
      } else if (typeof anyCtx.headers === "object") {
        const raw = (anyCtx.headers as Record<string, string | string[] | undefined>)["cookie"];
        cookieHeader = Array.isArray(raw) ? raw.join("; ") : (raw ?? null);
      }
    }

    if (!cookieHeader && anyCtx.request?.headers) {
      if (anyCtx.request.headers instanceof Headers) {
        cookieHeader = anyCtx.request.headers.get("cookie");
      } else if (
        typeof (anyCtx.request.headers as unknown as { get?: (k: string) => string | null }).get ===
        "function"
      ) {
        cookieHeader = (
          anyCtx.request.headers as unknown as { get: (k: string) => string | null }
        ).get("cookie");
      }
    }

    if (cookieHeader) {
      const match = cookieHeader.match(/(?:^|;\s*)lh_did=([^;]+)/);
      if (match?.[1]) {
        try {
          return parseDeviceId(decodeURIComponent(match[1].trim()));
        } catch {
          return null;
        }
      }
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * D-460 H3: Better Auth's update-user endpoint bypasses `updateProfileSchema`.
 */
export function assertHttpImage(data: Record<string, unknown>): void {
  const image = data.image;
  if (typeof image !== "string" || image.trim() === "") return;
  if (!isHttpUrl(image.trim())) {
    throw new APIError("BAD_REQUEST", { message: "errors.field.profileImageInvalid" });
  }
}

/**
 * D-495 (#114, #100, #109): Raw Better Auth HTTP endpoints that bypass our
 * audited route handlers, zod schemas, self/last-admin guards, or
 * `mustChangePassword` clearing. `disabledPaths` is enforced only in the HTTP
 * router's `onRequest` (`node_modules/better-auth/dist/api/index.mjs:169-171`,
 * path normalised to the part after `/api/auth`); our routes call these through
 * `auth.api.*` in process, which the router never sees.
 */
export const DISABLED_AUTH_PATHS = [
  "/admin/ban-user",
  "/admin/create-user",
  "/admin/get-user",
  "/admin/has-permission",
  "/admin/list-user-sessions",
  "/admin/list-users",
  "/admin/remove-user",
  "/admin/revoke-user-session",
  "/admin/revoke-user-sessions",
  "/admin/set-role",
  "/admin/set-user-password",
  "/admin/unban-user",
  "/admin/update-user",
  "/change-password",
  "/update-user",
] as const;

export const auth = betterAuth({
  baseURL: appUrl,
  trustedOrigins,
  secret: process.env.BETTER_AUTH_SECRET,
  disabledPaths: [...DISABLED_AUTH_PATHS],
  database: prismaAdapter(prisma, { provider: "postgresql" }),

  advanced: {
    ipAddress: {
      ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"],
    },
  },

  // App-level throttle on auth endpoints (SEC-M3). Enabled in all environments
  // (Better Auth only auto-enables it in production). Uses the Upstash secondary
  // storage when configured so limits hold across serverless instances; falls
  // back to memory otherwise. Tight custom rules on the credential paths brake
  // online password brute-force / signup abuse; other auth routes get a
  // generous default.
  rateLimit: {
    enabled: true,
    window: 60,
    max: 60,
    storage: redis ? "secondary-storage" : "memory",
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 5 },
      "/forget-password": { window: 60, max: 3 },
    },
  },

  // Disable Better Auth's default cookie cache (it freezes user fields into the
  // session cookie at sign-in time). NOTE: this alone is NOT enough to keep
  // tier fresh — when Upstash secondary storage is configured (below), getSession
  // is served from a `{ session, user }` snapshot in Redis, not from Postgres.
  // Any code that mutates session-visible user fields (tier, tierExpiresAt, …)
  // via Prisma directly must call `refreshUserSessionCache` (src/lib/session-cache.ts)
  // after commit, or every active session keeps the stale value until it expires.
  // Updates that go through Better Auth itself (e.g. auth.api.adminUpdateUser)
  // refresh the snapshot automatically.
  session: {
    cookieCache: {
      enabled: false,
    },
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // re-issue session metadata every 24h
    // `options.session.additionalFields` được trải vào bảng `session` của
    // Better Auth (@better-auth/core/dist/db/get-tables.mjs:145), đi qua
    // `getSessionDefaultFields` khi `createSession` và giữ nguyên khi
    // `findSession` đọc lại từ Redis snapshot (`parseSessionOutput`).
    additionalFields: {
      forcePasswordChange: {
        type: "boolean",
        required: false,
        defaultValue: false,
        input: false,
      },
    },
  },

  // Expose custom user columns in the session response so the client can read
  // them via useSession() / get-session without a separate API call.
  user: {
    additionalFields: {
      phone: { type: "string", required: false, defaultValue: null },
      dateOfBirth: { type: "date", required: false, defaultValue: null },
      gender: { type: "string", required: false, defaultValue: null },
      role: { type: "string", required: false, defaultValue: "student" },
      // Server-only: client KHÔNG được tự đóng dấu để né cổng chọn vai trò.
      // input:false ⇒ `auth.api.updateUser` sẽ VỨT BỎ nó (parseUserInput ở
      // better-auth/dist/api/routes/update-user.mjs:54), nên chỗ nào cần ghi
      // phải ghi bằng prisma TRƯỚC rồi mới gọi updateUser — xem
      // src/app/api/account/role/route.ts để biết vì sao thứ tự đó bắt buộc.
      roleChosenAt: { type: "date", required: false, defaultValue: null, input: false },
      // tier / tierExpiresAt are billing-controlled: they must never be
      // settable by the account owner via the public update-user endpoint.
      // Only server billing code (applySubscriptionForOrder, admin APIs) may
      // mutate them. input:false makes Better Auth reject them as write input.
      tier: { type: "string", required: false, defaultValue: "free", input: false },
      tierExpiresAt: { type: "date", required: false, defaultValue: null, input: false },
      // Set server-side from the validated request host at signup (D-154).
      brandId: { type: "string", required: false, defaultValue: null, input: false },
      // Cờ tài khoản demo/marketing (D-343) — chỉ server (route tạo theo lô)
      // ghi được, input:false chặn endpoint update công khai tự bật/tắt.
      isDemo: { type: "boolean", required: false, defaultValue: false, input: false },
      // Mốc đăng nhập thật đầu tiên — cùng lý do input:false; chỉ hook
      // session.create.after (Task 6) ghi.
      demoFirstLoginAt: { type: "date", required: false, defaultValue: null, input: false },
      // User-selectable theme skin (D-181). input:true — the SET is gated only
      // for UX; the authoritative gate is render-time on the owner's tier.
      themePreset: { type: "string", required: false, defaultValue: null, input: true },
      // Độ đậm hoa văn nền (D-360). `input: true` là thứ khiến `updateUser`
      // không ném FIELD_NOT_ALLOWED — cùng khuôn với themePreset ở trên; giá trị
      // được zod chặn ở route nên chuỗi lạ không tới được đây.
      patternIntensity: { type: "string", required: false, defaultValue: null, input: true },
      // Personal shape & layout overrides (Theme 2.0, D-505). `input: false`
      // so Better Auth's own update-user cannot write it unvalidated; written
      // via Prisma in /api/account/theme after zod + tier check.
      themeOverrides: { type: "json", required: false, defaultValue: null, input: false },
      // Mốc chấp nhận điều khoản (D-389). `input: false` là điểm mấu chốt, không
      // phải hình thức: đây là thứ đem ra dùng khi tranh chấp, nên client tuyệt
      // đối không được tự đóng dấu hay tự sửa ngày. Chỉ hook `user.create.before`
      // ghi, và ghi từ đồng hồ server.
      termsAcceptedAt: { type: "date", required: false, defaultValue: null, input: false },
      termsVersion: { type: "string", required: false, defaultValue: null, input: false },
      // Mật khẩu tạm do admin cấp (D-474) — chỉ server ghi; input:false chặn client tự tắt cờ.
      mustChangePassword: { type: "boolean", required: false, defaultValue: false, input: false },
      tempPasswordExpiresAt: { type: "date", required: false, defaultValue: null, input: false },
    },
  },

  // R-04 / D-464: consent must be an explicit tick, and it must be enforced
  // HERE (before the sign-up endpoint) so a duplicate email and a missing tick
  // get the SAME 400. Checking inside create.before would leak which emails
  // exist, because duplicates never reach that hook (D-239).
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // The direct GET link verified the address without proving the password
      // (S1, D-466); the confirm page + `/api/account/verify-email` replace it.
      // Only HTTP callers are blocked — in-process `auth.api.verifyEmail` calls
      // carry no `ctx.request` and must still pass.
      if (ctx.path === "/verify-email" && ctx.request) {
        const token = ctx.query?.token;
        if (typeof token === "string" && token.length > 0) {
          // Emails sent before the confirm page shipped still link here; send them
          // to the confirm page (it still asks for the password, so the link alone
          // reopens nothing) instead of surfacing a raw JSON error.
          const callbackURL = ctx.query?.callbackURL;
          const next = typeof callbackURL === "string" ? safeNextPath(callbackURL) : null;
          const suffix = next && next !== "/" ? `&next=${encodeURIComponent(next)}` : "";
          throw ctx.redirect(`/verify-email/confirm?token=${encodeURIComponent(token)}${suffix}`);
        }
        throw new APIError("BAD_REQUEST", {
          code: "VERIFY_LINK_MOVED",
          message: "VERIFY_LINK_MOVED",
        });
      }
      if (ctx.path !== "/sign-up/email") return;
      if ((ctx.body as { acceptTerms?: unknown } | undefined)?.acceptTerms !== true) {
        throw new APIError("BAD_REQUEST", {
          code: "TERMS_NOT_ACCEPTED",
          message: "TERMS_NOT_ACCEPTED",
        });
      }
    }),
    // Impersonation audits are written on the server here, so an admin calling
    // Better Auth's API directly cannot skip the audit row (R-13, D-466).
    after: createAuthMiddleware(async (ctx) => {
      await recordImpersonationAudit(ctx);
    }),
  },

  // Email verification is required, so signup does not create a session — set the
  // role at creation time rather than via a later authenticated call.
  //
  // The admin plugin guards the literal `role` field (rejects it as signup
  // input), so the student/teacher choice is sent under `intendedRole`, which
  // Better Auth ignores. This hook reads it from the request body and clamps to
  // student/teacher — "admin" is never self-assignable (granted via seed/admin).
  databaseHooks: {
    user: {
      create: {
        before: async (user, ctx) => {
          assertHttpImage(user as Record<string, unknown>);
          const requested = (ctx?.body as { intendedRole?: string } | undefined)?.intendedRole;
          const role = requested === "teacher" ? "teacher" : "student";
          // Chỉ luồng đăng ký bằng email+mật khẩu mới gửi `intendedRole` (trang
          // /signup hỏi bằng RadioGroup). Vòng callback OAuth KHÔNG có body đó,
          // nên `requested` là undefined và mốc để null — đó chính là tín hiệu
          // cho AuthGuard biết người này chưa bao giờ được hỏi (D-326). Đừng
          // "dọn dẹp" thành `new Date()` vô điều kiện: làm thế là vô hiệu hoá cả
          // cổng. Lưu ý mốc bám vào SỰ CÓ MẶT của `intendedRole`, không phải giá
          // trị đã kẹp: `intendedRole=admin` bị kẹp về student nhưng form vẫn đã
          // hỏi, nên vẫn đóng dấu.
          const roleChosenAt = requested ? new Date() : null;
          // White-label brand capture (D-154): resolved ONLY from the request
          // Host against the code-owned allowlist (never client input — the
          // field is input:false, like tier). Unknown hosts → default → null.
          const headers = ctx?.headers ?? ctx?.request?.headers;
          const host = headers?.get?.("x-forwarded-host") ?? headers?.get?.("host");
          const brandId = resolveBrandIdFromHost(host);
          // Chấp nhận điều khoản (R-04 / D-464). KHÔNG còn đóng dấu vô điều
          // kiện: bằng chứng đồng ý chỉ có giá trị khi có một cú tick thật.
          // Tín hiệu là `acceptTerms === true` trên body của CHÍNH đường
          // /sign-up/email; hook `hooks.before` ở trên đã chặn mọi request
          // thiếu tick trên đường đó (kể cả email trùng — nên không lộ email
          // nào đã tồn tại, D-239). Đọc trên server vì cờ do client gửi lên
          // không thể tin nếu không có cổng server kiểm. OAuth (callback không
          // có body) và admin createUser (tài khoản demo) không có tín hiệu
          // này nên để null — người dùng OAuth đồng ý sau ở cổng chọn vai trò.
          const termsAccepted =
            ctx?.path === "/sign-up/email" &&
            (ctx?.body as { acceptTerms?: unknown } | undefined)?.acceptTerms === true;
          return {
            data: {
              ...user,
              role,
              roleChosenAt,
              brandId: brandId === DEFAULT_BRAND_ID ? null : brandId,
              termsAcceptedAt: termsAccepted ? new Date() : null,
              termsVersion: termsAccepted ? LEGAL_EFFECTIVE_DATE : null,
            },
          };
        },
        // After a user signs up, turn any course invites that were sent to their
        // email before they had an account into inbox notifications (best-effort;
        // never blocks signup). See Decision Log D-43.
        after: async (user) => {
          try {
            const invites = await prisma.courseInvite.findMany({
              where: { email: user.email },
              select: { id: true, courseId: true, course: { select: { slug: true, title: true } } },
            });
            for (const invite of invites) {
              await createTransactionalNotification({
                userId: user.id,
                title: `You're invited to ${invite.course.title}`,
                body: `You've been invited to join the course "${invite.course.title}".`,
                ctaUrl: `/courses/${invite.course.slug}`,
                data: { courseId: invite.courseId, inviteId: invite.id },
              });
            }
          } catch (err) {
            console.error("[auth-server] invite→notification backfill failed", err);
          }
        },
      },
      update: {
        before: async (data) => {
          assertHttpImage(data as Record<string, unknown>);
        },
      },
    },
    session: {
      create: {
        // Kiểm tra mật khẩu tạm khi tạo session (D-474). Chạy trong
        // `createWithHooks` (node_modules/better-auth/dist/db/with-hooks.mjs:10-24):
        // trả `{ data }` để gộp field vào session, ném `APIError` để huỷ tạo
        // session và đẩy lỗi lên endpoint. Áp cho CẢ hai đường xác thực bằng mật
        // khẩu (`isPasswordSessionPath`):
        // 1. `/sign-in/email` (sign-in.mjs:331-352): `password.verify` chạy
        //    TRƯỚC `createSession`, nên người không biết mật khẩu không thể suy
        //    ra trạng thái hết hạn.
        // 2. `/verify-email` (email-verification.mjs:218,253,300): bước xác minh
        //    trên `/api/account/verify-email` đòi đúng mật khẩu (D-466) trước
        //    khi `auth.api.verifyEmail` autoSignIn tạo phiên trên path này.
        before: async (session, ctx) => {
          const endpointPath = (ctx as { path?: string } | undefined)?.path;
          const impersonatedBy = (session as { impersonatedBy?: string | null }).impersonatedBy;
          if (!isPasswordSessionPath(endpointPath) || impersonatedBy) {
            return;
          }
          const user = await prisma.user.findUnique({
            where: { id: session.userId },
            select: {
              mustChangePassword: true,
              tempPasswordExpiresAt: true,
              isDemo: true,
            },
          });
          const decision = decideTempPasswordSession({
            path: endpointPath,
            impersonatedBy,
            user,
            now: new Date(),
          });
          if (decision === "expired") {
            throw new APIError("FORBIDDEN", {
              code: "TEMP_PASSWORD_EXPIRED",
              message: "TEMP_PASSWORD_EXPIRED",
            });
          }
          if (decision === "flag") {
            return { data: { forcePasswordChange: true } };
          }
        },
        // Per-tier active-device limit: after a new session is created, evict the
        // oldest sessions beyond the per-plan allowance from FEATURES.DEVICE_LIMIT
        // (values live in the DB PlanFeature table). Uses Better Auth's internal
        // session store (NOT prisma.session directly) so it works whether sessions
        // live in the DB or in Redis secondary storage.
        after: async (session, ctx) => {
          // The hook receives the endpoint context; the session store lives at
          // ctx.context.internalAdapter. Storage-agnostic (DB or Redis secondary
          // storage), unlike querying prisma.session directly.
          const ia = (
            ctx as unknown as {
              context?: {
                internalAdapter?: {
                  listSessions: (userId: string) => Promise<
                    Array<{
                      token: string;
                      createdAt: Date | string;
                      impersonatedBy?: string | null;
                    }>
                  >;
                  deleteSessions: (tokens: string[]) => Promise<unknown>;
                };
              };
            }
          )?.context?.internalAdapter;
          if (!ia) {
            logEvent(
              "warn",
              "auth",
              "session.create.after without endpoint context — device limit and LoginEvent skipped",
            );
            return;
          }

          const user = await prisma.user.findUnique({
            where: { id: session.userId },
            select: {
              role: true,
              tier: true,
              tierExpiresAt: true,
              isDemo: true,
              demoFirstLoginAt: true,
            },
          });
          const impersonatedBy = (session as { impersonatedBy?: string | null }).impersonatedBy;
          // Better Auth internalAdapter.listSessions returns full session rows including
          // impersonatedBy (node_modules/better-auth/dist/db/internal-adapter.mjs:225-258).
          // Impersonated logins skip device-limit eviction and do not count against the target.
          if (!impersonatedBy) {
            const tier = user ? effectiveTier(user.tier, user.tierExpiresAt, new Date()) : "free";
            const limit = await getLimitForTier(tier, FEATURES.DEVICE_LIMIT);
            const stale = sessionsToEvict(await ia.listSessions(session.userId), {
              limit,
              isAdmin: user?.role === "admin",
              currentToken: session.token,
            });
            if (stale.length > 0) {
              await ia.deleteSessions(stale);
            }
          }

          // Đồng hồ 14 ngày của giáo viên demo bắt đầu từ lần đăng nhập THẬT đầu
          // tiên — KHÔNG tính lượt admin bấm Impersonate. `impersonateUser` tạo
          // session qua chính hook này với `impersonatedBy` = id admin (đã đọc
          // node_modules/better-auth/dist/plugins/admin/routes.mjs:594-597), nên
          // phải loại trừ rõ, nếu không admin tự vào xem trước khi phát account
          // sẽ vô tình bấm giờ chạy sớm. Ultra của giáo viên demo được neo lại
          // thành now + 14 ngày ở lần đăng nhập thật đầu tiên; khi hết hạn, cron
          // subscriptions (expireDueSubscriptions) hạ xuống free. Tài khoản demo
          // KHÔNG còn bị ban nữa (D-470).
          if (!impersonatedBy && user?.isDemo && !user.demoFirstLoginAt) {
            const now = new Date();
            const patch = demoTeacherTierPatch(user, now);
            const granted = await prisma.$transaction(async (tx) => {
              const { count } = await tx.user.updateMany({
                // điều kiện demoFirstLoginAt: null ⇒ hai lần đăng nhập đồng thời chỉ ghi một lần
                where: { id: session.userId, demoFirstLoginAt: null },
                data: patch
                  ? {
                      demoFirstLoginAt: now,
                      ...patch,
                      expiryReminderFor: null,
                      expiryReminderStage: null,
                    }
                  : { demoFirstLoginAt: now },
              });
              if (count !== 1 || !patch) return false;
              await tx.subscriptionEvent.create({
                data: {
                  userId: session.userId,
                  type: "GRANT" satisfies SubscriptionEventType,
                  fromTier: user.tier ?? "free",
                  toTier: patch.tier,
                  fromExpiresAt: user.tierExpiresAt ?? null,
                  toExpiresAt: patch.tierExpiresAt,
                },
              });
              return true;
            });
            if (granted) {
              // Redis giữ snapshot user cũ (tier/hạn cũ). Import động: session-cache.ts import auth-server.ts.
              const { refreshUserSessionCache } = await import("@/lib/session-cache");
              await refreshUserSessionCache(session.userId);
            }
          }

          if (!impersonatedBy) {
            const endpointPath = (ctx as { path?: string } | undefined)?.path;
            const sessionData = session as { ipAddress?: string | null; userAgent?: string | null };
            const deviceId = extractDeviceIdFromContext(ctx);
            await recordLoginEvent({
              userId: session.userId,
              ip: sessionData.ipAddress,
              userAgent: sessionData.userAgent,
              deviceId,
              path: endpointPath,
            });
            logEvent("info", "auth", "sign-in", {
              userId: session.userId,
              method: loginMethodFromPath(endpointPath),
            });
          }
        },
      },
    },
  },

  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    // Security (OWASP ASVS 3.3): a reset signs out every other session, evicting an intruder.
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      const locale = await getLocale();
      const { brand, origin } = await emailBrandContext();
      await sendEmail(resetPasswordEmail(user.email, withOrigin(url, origin), locale, brand));
    },
    // H4 / D-464: the reset link was delivered to the mailbox, so a completed
    // reset proves ownership of that address. Better Auth's resetPassword
    // (node_modules/better-auth/dist/api/routes/password.mjs:164) replaces the
    // password but never sets emailVerified, leaving the real owner blocked at
    // sign-in ("verify your email") and unable to link Google (account_not_linked).
    // Sessions were already revoked by revokeSessionsOnPasswordReset, so no
    // session cache refresh is needed.
    onPasswordReset: async ({ user }) => {
      if (!user.emailVerified) {
        await prisma.user.update({ where: { id: user.id }, data: { emailVerified: true } });
      }
      await prisma.user.updateMany({
        where: { id: user.id, mustChangePassword: true },
        data: { mustChangePassword: false, tempPasswordExpiresAt: null },
      });
    },
    // Anti-enumeration recovery. With requireEmailVerification on, Better Auth
    // masks duplicate signups: it returns a generic "success" (no error) and
    // sends NO email, so the real account owner is shown "check your email" but
    // nothing ever arrives (confusing, and looks broken). This hook — the only
    // point Better Auth exposes for the duplicate case — restores a real signal
    // by mailing the EXISTING account that a signup was attempted, guiding them
    // to sign in. The person who submitted the form still learns nothing (the
    // response is unchanged), so enumeration protection holds. Best-effort: a
    // send failure must never surface, or the duplicate response would differ
    // from the new-account one and leak existence.
    onExistingUserSignUp: async ({ user }) => {
      try {
        const locale = await getLocale();
        const { brand, origin } = await emailBrandContext();
        const signInUrl = `${origin ?? appUrl}${AUTH.routes.signIn}`;
        await sendEmail(accountExistsEmail(user.email, signInUrl, locale, brand));
      } catch (err) {
        console.error("[auth-server] existing-user signup notification failed", err);
      }
    },
  },

  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    expiresIn: EMAIL_VERIFICATION_TTL_SEC,
    sendVerificationEmail: async ({ user, url, token }, request) => {
      const locale = await getLocale();
      const { brand, origin } = await emailBrandContext();
      const base = origin ?? appUrl;
      // Better Auth's own `url` points at /api/auth/verify-email, which verifies
      // the address without the password (S1, D-466); the confirm page replaces it.
      // Only a safe, non-root `next` survives, so the link can't bounce off-site.
      let next: string | null = null;
      try {
        const callbackURL = new URL(url).searchParams.get("callbackURL");
        next = callbackURL ? safeNextPath(callbackURL) : null;
      } catch {
        next = null;
      }
      if (next === "/") next = null;
      const link =
        `${base}/verify-email/confirm?token=${encodeURIComponent(token)}` +
        (next ? `&next=${encodeURIComponent(next)}` : "");
      // Only the sign-up mail carries the request time and a coarse device
      // label; a resend mail must not carry device data (legal-compliance).
      let isSignUp = false;
      if (request) {
        try {
          isSignUp = new URL(request.url).pathname.endsWith("/sign-up/email");
        } catch {
          isSignUp = false;
        }
      }
      const ua = request?.headers.get("user-agent") ?? null;
      const details = isSignUp
        ? { requestedAt: new Date(), device: describeKnownUserAgent(ua) }
        : {};
      await sendEmail(
        verificationEmail(user.email, link, locale, brand, {
          ...details,
          expiresInHours: EMAIL_VERIFICATION_TTL_SEC / 3600,
          unverifiedTtlHours: UNVERIFIED_TTL_HOURS,
          origin: base,
        }),
      );
    },
  },

  socialProviders,

  // Upstash Redis as secondary storage when configured (no-op otherwise).
  secondaryStorage: redis
    ? {
        get: async (key) => {
          const value = await redis.get<string>(key);
          return value ?? null;
        },
        // Single-use verification values must be read and removed in one
        // round-trip, or two concurrent requests can both consume the token.
        getAndDelete: async (key) => {
          const value = await redis.getdel<string>(key);
          return value ?? null;
        },
        // INCR + EXPIRE must be atomic: a crash between two separate calls
        // would leave a counter without TTL and lock the key out forever.
        // The TTL is set only when the counter is created, so later hits
        // never extend the window (the contract Better Auth's limiter expects).
        increment: async (key, ttl) => {
          return redis.eval<[number], number>(
            "local v = redis.call('INCR', KEYS[1]) if v == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end return v",
            [key],
            [ttl],
          );
        },
        set: async (key, value, ttl) => {
          if (ttl) await redis.set(key, value, { ex: ttl });
          else await redis.set(key, value);
        },
        delete: async (key) => {
          await redis.del(key);
        },
      }
    : undefined,

  plugins: [
    magicLink({
      // R-04, D-464: account creation only through /signup with a real consent tick.
      disableSignUp: true,
      sendMagicLink: async ({ email, url }) => {
        const locale = await getLocale();
        const { brand, origin } = await emailBrandContext();
        await sendEmail(magicLinkEmail(email, withOrigin(url, origin), locale, brand));
      },
    }),
    // Roles: admin > teacher > student. New accounts default to student; the
    // student/teacher choice at signup is applied via POST /api/account/role.
    // "admin" is privileged and never self-assignable.
    admin({ defaultRole: "student", adminRoles: ["admin"] }),
    // QR scan-to-approve cross-device login mints a NEW session (H1 / D-464).
    deviceLinkClaim(),
    // nextCookies must be the LAST plugin so it can set cookies on responses.
    nextCookies(),
  ],
});

export type Session = typeof auth.$Infer.Session;
