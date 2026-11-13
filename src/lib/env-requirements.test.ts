import { describe, expect, it } from "vitest";
import { ENV_REQUIREMENTS, checkEnv, formatEnvReport, type EnvLike } from "./env-requirements";

/**
 * A baseline env where EVERY requirement is satisfied. Individual tests delete
 * one key to prove that key is what the gate reacts to — the mutation IS the
 * assertion (D-384: a check nobody can turn red proves nothing).
 */
function fullEnv(): EnvLike {
  return {
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://u:p@h:6543/db",
    BETTER_AUTH_SECRET: "s3cret",
    BETTER_AUTH_URL: "https://example.com",
    NEXT_PUBLIC_APP_URL: "https://example.com",
    CLOUDFLARE_R2_URL: "https://acc.r2.cloudflarestorage.com",
    CLOUDFLARE_R2_ACCESS_KEY_ID: "key-id",
    CLOUDFLARE_R2_SECRET_ACCESS_KEY: "secret",
    CLOUDFLARE_R2_BUCKET: "bucket",
    CLOUDFLARE_R2_PUBLIC_URL: "https://cdn.example.com",
    EMAIL_PROVIDER: "resend",
    RESEND_API_KEY: "re_x",
    EMAIL_FROM: "Ngôi Nhà Nhỏ <no-reply@example.com>",
    ADMIN_EMAIL: "admin@example.com",
    CRON_SECRET: "cron",
    VIETQR_WEBHOOK_SECRET: "hook",
    UPSTASH_REDIS_REST_URL: "https://redis.example.com",
    UPSTASH_REDIS_REST_TOKEN: "token",
    SUPABASE_JWT_SECRET: "jwt",
    LOG_DIR: "/var/log/littlehouse",
    ALERT_EMAILS: "alerts@example.com",
  };
}

/** Build-time snapshot matching `fullEnv()` for the client-facing vars. */
function fullBuildTime(): EnvLike {
  return {
    NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
  };
}

describe("checkEnv", () => {
  it("reports ok when every requirement is satisfied", () => {
    const result = checkEnv(fullEnv(), fullBuildTime());
    expect(result.missing).toEqual([]);
    expect(result.missingCritical).toEqual([]);
    expect(result.clientGaps).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("flags a missing NEXT_PUBLIC_APP_URL as critical", () => {
    const env = fullEnv();
    delete env.NEXT_PUBLIC_APP_URL;

    const result = checkEnv(env, fullBuildTime());

    expect(result.ok).toBe(false);
    expect(result.missingCritical.map((r) => r.id)).toContain("app.url");
    // The report must name the user-facing flow, not just the variable — the
    // person reading a deploy log has to know checkout is down.
    expect(formatEnvReport(result)).toMatch(/NEXT_PUBLIC_APP_URL/);
    expect(formatEnvReport(result)).toMatch(/thanh toán/i);
  });

  it("treats a whitespace-only value as missing", () => {
    const env = fullEnv();
    env.NEXT_PUBLIC_APP_URL = "   ";

    expect(checkEnv(env, fullBuildTime()).missingCritical.map((r) => r.id)).toContain("app.url");
  });

  it("accepts either alternative of an anyOf requirement", () => {
    const env = fullEnv();
    delete env.CLOUDFLARE_R2_URL;
    env.CLOUDFLARE_ACCOUNT_ID = "acc-id";

    expect(checkEnv(env, fullBuildTime()).missing.map((r) => r.id)).not.toContain("r2.endpoint");
  });

  it("flags an anyOf requirement only when EVERY alternative is absent", () => {
    const env = fullEnv();
    delete env.CLOUDFLARE_R2_SECRET_ACCESS_KEY;

    const withToken = checkEnv({ ...env, CLOUDFLARE_API_TOKEN: "cfat_x" }, fullBuildTime());
    const without = checkEnv(env, fullBuildTime());

    expect(withToken.missing.map((r) => r.id)).not.toContain("r2.secret");
    expect(without.missingCritical.map((r) => r.id)).toContain("r2.secret");
  });

  it("does not demand Resend credentials when EMAIL_PROVIDER is console", () => {
    const env = fullEnv();
    env.EMAIL_PROVIDER = "console";
    delete env.RESEND_API_KEY;
    delete env.EMAIL_FROM;

    expect(checkEnv(env, fullBuildTime()).missing.map((r) => r.id)).not.toContain("email.apiKey");
  });

  it("demands Resend credentials in production when EMAIL_PROVIDER is unset", () => {
    const env = fullEnv();
    delete env.EMAIL_PROVIDER;
    delete env.RESEND_API_KEY;

    // src/lib/email/index.ts:15 — production falls back to the resend provider,
    // whose factory throws without the key.
    expect(checkEnv(env, fullBuildTime()).missing.map((r) => r.id)).toContain("email.apiKey");
  });

  it("demands Google OAuth credentials only when the button is enabled", () => {
    const env = fullEnv();
    const off = checkEnv(env, fullBuildTime());
    const on = checkEnv({ ...env, NEXT_PUBLIC_AUTH_GOOGLE: "true" }, fullBuildTime());

    expect(off.missing.map((r) => r.id)).not.toContain("auth.googleId");
    expect(on.missing.map((r) => r.id)).toEqual(
      expect.arrayContaining(["auth.googleId", "auth.googleSecret"]),
    );
  });

  it("separates feature-level gaps from critical ones", () => {
    const env = fullEnv();
    delete env.CRON_SECRET;

    const result = checkEnv(env, fullBuildTime());

    expect(result.missing.map((r) => r.id)).toContain("cron.secret");
    expect(result.missingCritical.map((r) => r.id)).not.toContain("cron.secret");
    expect(result.ok).toBe(false);
  });

  it("treats LOG_DIR and ALERT_EMAILS as non-critical feature variables", () => {
    const env = fullEnv();
    delete env.LOG_DIR;
    delete env.ALERT_EMAILS;

    const result = checkEnv(env, fullBuildTime());

    expect(result.missing.map((r) => r.id)).toContain("observability.logDir");
    expect(result.missing.map((r) => r.id)).toContain("observability.alertEmails");
    expect(result.missingCritical.map((r) => r.id)).not.toContain("observability.logDir");
    expect(result.missingCritical.map((r) => r.id)).not.toContain("observability.alertEmails");

    const alertReq = result.missing.find((r) => r.id === "observability.alertEmails");
    expect(alertReq?.breaks).toBe(
      "Không đặt ⇒ cron health-check không gửi email cảnh báo sự cố và bản tin lỗi — src/lib/health/bulletin.ts.",
    );
  });

  it("reports a client var present at runtime but absent from the build", () => {
    // The Docker build gets no .env* (.dockerignore:13-15), so NEXT_PUBLIC_*
    // vars the BROWSER reads are baked as undefined even though the container
    // has them at runtime. Reading process.env on the server would hide this.
    const result = checkEnv(
      { ...fullEnv(), NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co" },
      { NEXT_PUBLIC_SUPABASE_URL: undefined },
    );

    expect(result.clientGaps.map((g) => g.name)).toContain("NEXT_PUBLIC_SUPABASE_URL");
    expect(result.ok).toBe(false);
    expect(formatEnvReport(result)).toMatch(/build/i);
  });

  it("does not report a client gap when the var is unset everywhere", () => {
    const env = fullEnv();
    // Nothing to bake and nothing at runtime: that is a deliberate opt-out
    // (realtime degrades to polling), not a build/runtime mismatch.
    const result = checkEnv(env, {});

    expect(result.clientGaps).toEqual([]);
  });

  it("defaults to reading process.env when no env is passed", () => {
    // Smoke: the real process.env under vitest lacks almost everything, so the
    // gate must produce findings rather than throw.
    expect(() => checkEnv()).not.toThrow();
  });
});

describe("ENV_REQUIREMENTS", () => {
  it("has a unique id per requirement", () => {
    const ids = ENV_REQUIREMENTS.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("names at least one variable and one broken surface per requirement", () => {
    for (const req of ENV_REQUIREMENTS) {
      expect(req.anyOf.length).toBeGreaterThan(0);
      expect(req.breaks.length).toBeGreaterThan(0);
    }
  });
});

describe("formatEnvReport", () => {
  it("returns an empty string when nothing is missing", () => {
    expect(formatEnvReport(checkEnv(fullEnv(), fullBuildTime()))).toBe("");
  });

  it("marks critical gaps apart from feature gaps", () => {
    const env = fullEnv();
    delete env.DATABASE_URL;
    delete env.CRON_SECRET;

    const report = formatEnvReport(checkEnv(env, fullBuildTime()));

    expect(report).toMatch(/DATABASE_URL/);
    expect(report).toMatch(/CRON_SECRET/);
    expect(report).toMatch(/critical/i);
  });
});
