import "server-only";

import { prisma } from "./prisma";
import { reportError } from "./observability";

export const DEVICE_COOKIE = "lh_did";

const DEVICE_ID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseDeviceId(raw: string | undefined | null): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!DEVICE_ID_REGEX.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

export type LoginMethod =
  "password" | "google" | "magic-link" | "email-verification" | "one-time-token" | "other";

/**
 * Endpoints in Better Auth that establish or authenticate a user session:
 * - EMAIL_PASSWORD: node_modules/better-auth/dist/api/routes/sign-in.mjs:240
 * - GOOGLE_CALLBACK: node_modules/better-auth/dist/api/routes/callback.mjs:23
 * - MAGIC_LINK_VERIFY: node_modules/better-auth/dist/plugins/magic-link/index.mjs:131
 * - EMAIL_VERIFICATION: node_modules/better-auth/dist/api/routes/email-verification.mjs:125
 * - DEVICE_LINK_CLAIM: src/lib/auth-plugins/device-link-claim.ts (the one-time-token plugin is gone)
 * - ONE_TIME_TOKEN_VERIFY: node_modules/better-auth/dist/plugins/one-time-token/index.mjs:74 (legacy)
 */
export const LOGIN_PATHS = {
  EMAIL_PASSWORD: "/sign-in/email",
  GOOGLE_CALLBACK: "/callback/google",
  GOOGLE_CALLBACK_PATTERN: "/callback/:id",
  MAGIC_LINK_VERIFY: "/magic-link/verify",
  EMAIL_VERIFICATION: "/verify-email",
  DEVICE_LINK_CLAIM: "/device-link/claim",
  ONE_TIME_TOKEN_VERIFY: "/one-time-token/verify",
} as const;

export function loginMethodFromPath(path: string | undefined): LoginMethod {
  if (!path) return "other";
  if (path === LOGIN_PATHS.EMAIL_PASSWORD) return "password";
  if (
    path === LOGIN_PATHS.GOOGLE_CALLBACK ||
    path === LOGIN_PATHS.GOOGLE_CALLBACK_PATTERN ||
    path.startsWith("/callback/")
  ) {
    return "google";
  }
  if (path === LOGIN_PATHS.MAGIC_LINK_VERIFY) return "magic-link";
  if (path === LOGIN_PATHS.EMAIL_VERIFICATION) return "email-verification";
  if (path === LOGIN_PATHS.DEVICE_LINK_CLAIM || path === LOGIN_PATHS.ONE_TIME_TOKEN_VERIFY) {
    return "one-time-token";
  }
  return "other";
}

export function normalizeLoginIp(ip: string | null | undefined): string | null {
  if (typeof ip !== "string") return null;
  const trimmed = ip.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function recordLoginEvent(input: {
  userId: string;
  ip?: string | null;
  userAgent?: string | null;
  deviceId?: string | null;
  path?: string;
}): Promise<void> {
  try {
    await prisma.loginEvent.create({
      data: {
        userId: input.userId,
        ip: normalizeLoginIp(input.ip),
        userAgent: input.userAgent ?? null,
        deviceId: parseDeviceId(input.deviceId),
        method: loginMethodFromPath(input.path),
      },
    });
  } catch (err) {
    reportError(err, { source: "auth", level: "warn" });
  }
}
