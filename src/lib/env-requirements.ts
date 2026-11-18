import { CLIENT_BUILD_TIME_ENV, CLIENT_VARS_THAT_BREAK_A_FEATURE } from "./env-build-time";

/**
 * One declared list of the environment variables this app needs at RUN time,
 * plus which user-facing flow dies without each one.
 *
 * Born from D-401: production checkout threw `Missing NEXT_PUBLIC_APP_URL` for
 * paying customers because the var was absent from `.env.local` on the Oracle
 * box. Nothing had ever compared the running environment against what the code
 * reads, so the gap surfaced only when a buyer hit the pay button.
 *
 * Every entry below cites the code that reads the variable. Do not add an entry
 * without that evidence, and do not list a var no runtime path reads.
 *
 * Client-facing `NEXT_PUBLIC_*` vars are NOT in this list — they are baked at
 * build time, so the runtime value proves nothing about them. See
 * `env-build-time.ts`.
 */

export type EnvLike = Record<string, string | undefined>;

export type EnvLevel = "critical" | "feature";

export type EnvRequirement = {
  /** Stable log key; stays the same even if the variable is renamed. */
  id: string;
  /** Satisfied when ANY of these holds a non-blank value. */
  anyOf: string[];
  level: EnvLevel;
  /** What breaks for a real user when this is missing. Written for a deploy log. */
  breaks: string;
  /** Checked only when this returns true. Default: always checked. */
  when?: (env: EnvLike) => boolean;
};

export type ClientEnvGap = {
  name: string;
  /** What the browser loses because the value never reached the bundle. */
  breaks: string;
};

export type EnvCheckResult = {
  ok: boolean;
  missing: EnvRequirement[];
  missingCritical: EnvRequirement[];
  clientGaps: ClientEnvGap[];
};

function has(env: EnvLike, name: string): boolean {
  return (env[name] ?? "").trim().length > 0;
}

/** Mirrors `src/lib/email/index.ts:15` — production defaults to the resend provider. */
function usesResend(env: EnvLike): boolean {
  const fallback = env.NODE_ENV === "production" ? "resend" : "console";
  return (env.EMAIL_PROVIDER ?? fallback).toLowerCase() === "resend";
}

function googleEnabled(env: EnvLike): boolean {
  return (env.NEXT_PUBLIC_AUTH_GOOGLE ?? "").trim() === "true";
}

export const ENV_REQUIREMENTS: EnvRequirement[] = [
  {
    id: "db.url",
    anyOf: ["DATABASE_URL"],
    level: "critical",
    breaks: "Toàn bộ app — src/lib/prisma.ts:24 ném lỗi ngay khi import.",
  },
  {
    id: "auth.secret",
    anyOf: ["BETTER_AUTH_SECRET"],
    level: "critical",
    breaks: "Đăng nhập/đăng ký — src/lib/auth-server.ts:114 ký session bằng khoá này.",
  },
  {
    id: "auth.url",
    anyOf: ["BETTER_AUTH_URL", "NEXT_PUBLIC_APP_URL"],
    level: "critical",
    breaks:
      "Đăng nhập + link trong email xác thực — src/lib/auth-server.ts:37 tụt về http://localhost:3000.",
  },
  {
    id: "app.url",
    anyOf: ["NEXT_PUBLIC_APP_URL"],
    level: "critical",
    breaks:
      "Thanh toán (src/lib/payments/config.ts:18 ném lỗi), link chia sẻ khoá học, QR chứng chỉ, sitemap.",
  },
  {
    id: "r2.endpoint",
    anyOf: ["CLOUDFLARE_R2_URL", "CLOUDFLARE_ACCOUNT_ID"],
    level: "critical",
    breaks: "Nội dung bài học + tệp nộp — src/utils/cloudflare-bucket.ts:41-48.",
  },
  {
    id: "r2.accessKey",
    anyOf: ["CLOUDFLARE_R2_ACCESS_KEY_ID"],
    level: "critical",
    breaks: "Nội dung bài học + tệp nộp — src/utils/cloudflare-bucket.ts:75.",
  },
  {
    id: "r2.secret",
    anyOf: ["CLOUDFLARE_R2_SECRET_ACCESS_KEY", "CLOUDFLARE_API_TOKEN"],
    level: "critical",
    breaks: "Nội dung bài học + tệp nộp — src/utils/cloudflare-bucket.ts:53-61.",
  },
  {
    id: "r2.bucket",
    anyOf: ["CLOUDFLARE_R2_BUCKET"],
    level: "critical",
    breaks: "Nội dung bài học + tệp nộp — src/utils/cloudflare-bucket.ts:85.",
  },
  {
    id: "r2.publicUrl",
    anyOf: ["CLOUDFLARE_R2_PUBLIC_URL"],
    level: "critical",
    breaks: "Ảnh/tệp đã tải lên không hiển thị — src/utils/cloudflare-bucket.ts:163-167.",
  },
  {
    id: "email.apiKey",
    anyOf: ["RESEND_API_KEY"],
    level: "critical",
    breaks:
      "Mọi email (xác thực tài khoản, mời vào lớp) — src/lib/email/providers/resend.ts:12 ném lỗi.",
    when: usesResend,
  },
  {
    id: "email.from",
    anyOf: ["EMAIL_FROM"],
    level: "critical",
    breaks: "Mọi email — src/lib/email/providers/resend.ts:15 ném lỗi.",
    when: usesResend,
  },
  {
    id: "admin.email",
    anyOf: ["ADMIN_EMAIL"],
    level: "feature",
    breaks:
      "Admin không nhận thông báo đơn hàng mới — src/app/api/payments/checkout/route.ts:129 chỉ log cảnh báo.",
  },
  {
    id: "cron.secret",
    anyOf: ["CRON_SECRET"],
    level: "feature",
    breaks: "Mọi cron trả 401: dọn media, quét ASR, tài khoản demo — src/app/api/cron/*/route.ts.",
  },
  {
    id: "payments.vietqrWebhook",
    anyOf: ["VIETQR_WEBHOOK_SECRET"],
    level: "feature",
    breaks:
      "Webhook VietQR không xác thực được, đơn chuyển khoản phải duyệt tay — src/app/api/payments/vietqr/webhook/route.ts:69.",
  },
  {
    id: "rateLimit.redisUrl",
    anyOf: ["UPSTASH_REDIS_REST_URL"],
    level: "feature",
    breaks:
      "Phanh chống lạm dụng (rate limit + idempotency) rơi về bộ nhớ của từng tiến trình: mất khi khởi động lại, không chia sẻ giữa các instance — src/lib/rate-limit.ts:23-29.",
  },
  {
    id: "rateLimit.redisToken",
    anyOf: ["UPSTASH_REDIS_REST_TOKEN"],
    level: "feature",
    breaks:
      "Như trên — thiếu token thì Redis cũng không được khởi tạo và phanh rơi về bộ nhớ của từng tiến trình.",
  },
  {
    id: "realtime.jwtSecret",
    anyOf: ["SUPABASE_JWT_SECRET"],
    level: "feature",
    breaks:
      "Chuông thông báo tụt về polling — src/app/api/notifications/realtime-token/route.ts trả 503.",
  },
  {
    id: "observability.logDir",
    anyOf: ["LOG_DIR"],
    level: "feature",
    breaks:
      "Log không ghi ra file được, admin không xem được lịch sử lỗi — src/lib/observability/index.ts:20.",
  },
  {
    id: "observability.alertEmails",
    anyOf: ["ALERT_EMAILS"],
    level: "feature",
    breaks:
      "Không đặt ⇒ cron health-check không gửi email cảnh báo sự cố và bản tin lỗi — src/lib/health/bulletin.ts.",
  },
  {
    id: "auth.googleId",
    anyOf: ["GOOGLE_CLIENT_ID"],
    level: "critical",
    breaks:
      "Nút đăng nhập Google hiện ra nhưng không có provider — src/lib/auth-server.ts:102 bỏ qua cấu hình.",
    when: googleEnabled,
  },
  {
    id: "auth.googleSecret",
    anyOf: ["GOOGLE_CLIENT_SECRET"],
    level: "critical",
    breaks: "Như trên — src/lib/auth-server.ts:102 cần cả hai biến.",
    when: googleEnabled,
  },
];

const CLIENT_GAP_BREAKS: Record<string, string> = {
  NEXT_PUBLIC_SUPABASE_URL: "Chuông thông báo realtime tụt về polling.",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "Chuông thông báo realtime tụt về polling.",
  NEXT_PUBLIC_AUTH_GOOGLE: "Nút đăng nhập Google không hiện.",
};

/**
 * Compare the running environment against `ENV_REQUIREMENTS`.
 *
 * @param env        runtime environment (defaults to `process.env`)
 * @param buildTime  the values frozen into the bundle (defaults to the real
 *                   build-time snapshot); pass an explicit object in tests
 */
export function checkEnv(
  env: EnvLike = process.env as EnvLike,
  buildTime: EnvLike = CLIENT_BUILD_TIME_ENV,
): EnvCheckResult {
  const missing = ENV_REQUIREMENTS.filter(
    (req) => (req.when ? req.when(env) : true) && !req.anyOf.some((name) => has(env, name)),
  );

  // A client var the container HAS but the bundle does NOT: the browser sees
  // nothing, and no runtime fix can change that — only a rebuild can.
  const clientGaps: ClientEnvGap[] = CLIENT_VARS_THAT_BREAK_A_FEATURE.filter(
    (name) => has(env, name) && !has(buildTime, name),
  ).map((name) => ({ name, breaks: CLIENT_GAP_BREAKS[name] ?? "" }));

  const missingCritical = missing.filter((req) => req.level === "critical");

  return {
    ok: missing.length === 0 && clientGaps.length === 0,
    missing,
    missingCritical,
    clientGaps,
  };
}

/** Multi-line report for a container log. Empty string when nothing is wrong. */
export function formatEnvReport(result: EnvCheckResult): string {
  if (result.ok) return "";

  const lines: string[] = [];
  for (const req of result.missing) {
    const tag = req.level === "critical" ? "CRITICAL" : "feature ";
    lines.push(`  [${tag}] ${req.anyOf.join(" hoặc ")} — ${req.breaks}`);
  }
  for (const gap of result.clientGaps) {
    lines.push(
      `  [CRITICAL] ${gap.name} — có lúc chạy nhưng KHÔNG nhúng vào build (cần --build-arg + rebuild). ${gap.breaks}`,
    );
  }
  return lines.join("\n");
}
