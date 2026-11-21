import "server-only";
import { APIError, createAuthEndpoint } from "better-auth/api";
import type { BetterAuthPlugin } from "better-auth";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";
import { matchesPollSecret, pollCookieName } from "@/lib/device-link";
import { prisma } from "@/lib/prisma";

type AuthUser = Parameters<typeof setSessionCookie>[1]["user"];
type AuthSession = Parameters<typeof setSessionCookie>[1]["session"];
type CookieContext = Parameters<typeof setSessionCookie>[0];

export type ClaimDeps = {
  findRequest: (requestId: string) => Promise<{
    status: string;
    pollSecret: string | null;
    approvedById: string | null;
    expiresAt: Date;
  } | null>;
  consume: (requestId: string, now: Date) => Promise<number>; // updateMany APPROVED&&!expired -> CONSUMED, returns count
  findUser: (userId: string) => Promise<AuthUser | null>;
  createSessionFor: (user: AuthUser) => Promise<void>; // creates session + sets cookie
};

export async function claimDeviceLink(
  requestId: string,
  cookieValue: string | undefined,
  now: Date,
  deps: ClaimDeps,
): Promise<"ok" | "invalid"> {
  const r = await deps.findRequest(requestId);
  if (!r) return "invalid";

  if (!matchesPollSecret(cookieValue, r.pollSecret)) return "invalid";

  if (r.status !== "APPROVED" || !r.approvedById || r.expiresAt <= now) {
    return "invalid";
  }

  const consumedCount = await deps.consume(requestId, now);
  if (consumedCount !== 1) {
    return "invalid";
  }

  const user = await deps.findUser(r.approvedById);
  if (!user) {
    return "invalid";
  }

  await deps.createSessionFor(user);
  return "ok";
}

export type DeviceLinkClaimContext = CookieContext & {
  body: {
    requestId: string;
  };
  getCookie: (name: string) => string | undefined | null;
  setCookie: (name: string, value: string, options: { path: string; maxAge: number }) => void;
  json: (data: { ok: true }) => unknown;
  context: {
    internalAdapter: {
      findUserById: (userId: string) => Promise<AuthUser | null>;
      createSession: (userId: string) => Promise<AuthSession | null>;
    };
  };
};

export async function handleDeviceLinkClaim(ctx: DeviceLinkClaimContext) {
  const { requestId } = ctx.body;
  const cookieName = pollCookieName(requestId);
  const cookieValue = ctx.getCookie(cookieName) ?? undefined;
  const now = new Date();

  const deps: ClaimDeps = {
    findRequest: (id) =>
      prisma.deviceLoginRequest.findUnique({
        where: { requestId: id },
        select: {
          status: true,
          pollSecret: true,
          approvedById: true,
          expiresAt: true,
        },
      }),
    consume: async (id, n) => {
      const res = await prisma.deviceLoginRequest.updateMany({
        where: { requestId: id, status: "APPROVED", expiresAt: { gt: n } },
        data: { status: "CONSUMED", token: null },
      });
      return res.count;
    },
    findUser: (userId) => ctx.context.internalAdapter.findUserById(userId),
    createSessionFor: async (user) => {
      const session = await ctx.context.internalAdapter.createSession(user.id);
      if (!session) {
        throw new APIError("INTERNAL_SERVER_ERROR", {
          message: "Failed to create session",
        });
      }
      await setSessionCookie(ctx, { session, user });
    },
  };

  const result = await claimDeviceLink(requestId, cookieValue, now, deps);
  if (result === "ok") {
    ctx.setCookie(cookieName, "", { path: "/api/auth/device-link", maxAge: 0 });
    return ctx.json({ ok: true });
  }

  throw new APIError("BAD_REQUEST", { message: "device_link_invalid" });
}

export const deviceLinkClaim = () =>
  ({
    id: "device-link-claim",
    endpoints: {
      deviceLinkClaim: createAuthEndpoint(
        "/device-link/claim",
        {
          method: "POST",
          body: z.object({
            requestId: z.string().min(1).max(200),
          }),
        },
        async (ctx) => handleDeviceLinkClaim(ctx),
      ),
    },
  }) satisfies BetterAuthPlugin;
