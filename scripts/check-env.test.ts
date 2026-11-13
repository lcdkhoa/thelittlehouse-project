import { describe, expect, it } from "vitest";
import { parseEnvFile, runCheckEnvFile } from "./check-env";

describe("parseEnvFile", () => {
  it("reads KEY=value pairs and ignores comments and blank lines", () => {
    const parsed = parseEnvFile(
      ["# comment", "", "DATABASE_URL=postgres://x", "  ADMIN_EMAIL=a@b.c  "].join("\n"),
    );

    expect(parsed).toEqual({ DATABASE_URL: "postgres://x", ADMIN_EMAIL: "a@b.c" });
  });

  it("keeps '=' inside a value", () => {
    expect(parseEnvFile("DATABASE_URL=postgres://u:p@h/db?a=1&b=2")).toEqual({
      DATABASE_URL: "postgres://u:p@h/db?a=1&b=2",
    });
  });

  it("strips surrounding quotes and an `export ` prefix", () => {
    expect(
      parseEnvFile(['export EMAIL_FROM="Tên <a@b.c>"', "CRON_SECRET='s3'"].join("\n")),
    ).toEqual({ EMAIL_FROM: "Tên <a@b.c>", CRON_SECRET: "s3" });
  });

  it("drops a CRLF carriage return — the file is edited on Windows too", () => {
    expect(parseEnvFile("CRON_SECRET=abc\r\nADMIN_EMAIL=a@b.c\r\n")).toEqual({
      CRON_SECRET: "abc",
      ADMIN_EMAIL: "a@b.c",
    });
  });

  it("trims whitespace on both sides of the '='", () => {
    expect(parseEnvFile("ADMIN_EMAIL = a@b.c")).toEqual({ ADMIN_EMAIL: "a@b.c" });
  });

  it("ignores a line with no '='", () => {
    expect(parseEnvFile("JUST_A_WORD\nCRON_SECRET=x")).toEqual({ CRON_SECRET: "x" });
  });
});

describe("runCheckEnvFile", () => {
  const complete = [
    "NODE_ENV=production",
    "DATABASE_URL=postgres://x",
    "BETTER_AUTH_SECRET=s",
    "BETTER_AUTH_URL=https://e.com",
    "NEXT_PUBLIC_APP_URL=https://e.com",
    "CLOUDFLARE_R2_URL=https://r2",
    "CLOUDFLARE_R2_ACCESS_KEY_ID=k",
    "CLOUDFLARE_R2_SECRET_ACCESS_KEY=s",
    "CLOUDFLARE_R2_BUCKET=b",
    "CLOUDFLARE_R2_PUBLIC_URL=https://cdn",
    "EMAIL_PROVIDER=resend",
    "RESEND_API_KEY=re_x",
    "EMAIL_FROM=a@b.c",
    "ADMIN_EMAIL=a@b.c",
    "CRON_SECRET=c",
    "VIETQR_WEBHOOK_SECRET=v",
    "UPSTASH_REDIS_REST_URL=https://r",
    "UPSTASH_REDIS_REST_TOKEN=t",
    "SUPABASE_JWT_SECRET=j",
    "LOG_DIR=/var/log/littlehouse",
    "ALERT_EMAILS=alerts@example.com",
  ].join("\n");

  it("exits 0 and says so when nothing is missing", () => {
    const out: string[] = [];
    const code = runCheckEnvFile(complete, ".env.local", (line) => out.push(line));

    expect(code).toBe(0);
    expect(out.join("\n")).toMatch(/đủ/i);
  });

  it("exits 1 and names the variable when a critical one is missing", () => {
    const out: string[] = [];
    const withoutAppUrl = complete
      .split("\n")
      .filter((l) => !l.startsWith("NEXT_PUBLIC_APP_URL="))
      .join("\n");

    const code = runCheckEnvFile(withoutAppUrl, ".env.local", (line) => out.push(line));

    expect(code).toBe(1);
    expect(out.join("\n")).toMatch(/NEXT_PUBLIC_APP_URL/);
  });

  it("exits 0 for a feature-level gap but still prints it", () => {
    const out: string[] = [];
    const withoutCron = complete
      .split("\n")
      .filter((l) => !l.startsWith("CRON_SECRET="))
      .join("\n");

    const code = runCheckEnvFile(withoutCron, ".env.local", (line) => out.push(line));

    expect(code).toBe(0);
    expect(out.join("\n")).toMatch(/CRON_SECRET/);
  });

  it("checks the file's own NODE_ENV, not the machine's", () => {
    // Running `npm run check:env` on a dev laptop must still judge a production
    // env file by production rules (EMAIL_PROVIDER defaulting to resend).
    const out: string[] = [];
    const prodFileNoResend = complete
      .split("\n")
      .filter((l) => !l.startsWith("EMAIL_PROVIDER=") && !l.startsWith("RESEND_API_KEY="))
      .join("\n");

    const code = runCheckEnvFile(prodFileNoResend, ".env.local", (line) => out.push(line));

    expect(code).toBe(1);
    expect(out.join("\n")).toMatch(/RESEND_API_KEY/);
  });
});
