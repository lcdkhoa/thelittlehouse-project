import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { APIError } from "better-auth/api";
import { admin } from "better-auth/plugins";
import { beforeAll, describe, expect, it, vi } from "vitest";

// `temp-password.ts` chỉ lấy `LOGIN_PATHS` từ `login-events.ts`, nhưng tệp đó
// kéo theo `prisma.ts` (ném khi thiếu DATABASE_URL ở CI). Mock tối thiểu prisma;
// toàn bộ Better Auth và `decideTempPasswordSession` chạy THẬT.
vi.mock("./prisma", () => ({ prisma: {} }));

import { decideTempPasswordSession } from "./temp-password";

interface TempFlags {
  mustChangePassword: boolean;
  tempPasswordExpiresAt: Date | null;
  isDemo: boolean;
}

describe("temp password integration with real Better Auth", () => {
  const store = new Map<string, string>();
  const db: Record<string, unknown[]> = {
    user: [],
    session: [],
    account: [],
    verification: [],
  };
  const userFlags = new Map<string, TempFlags>();

  const auth = betterAuth({
    secret: "integration-secret-0123456789-abcdef",
    baseURL: "http://localhost:3000",
    database: memoryAdapter(db),
    secondaryStorage: {
      get: async (k: string) => store.get(k) ?? null,
      set: async (k: string, v: string) => {
        store.set(k, v);
      },
      delete: async (k: string) => {
        store.delete(k);
      },
      getAndDelete: async (k: string) => {
        const value = store.get(k) ?? null;
        store.delete(k);
        return value;
      },
      increment: async (k: string) => {
        const next = Number(store.get(k) ?? "0") + 1;
        store.set(k, String(next));
        return next;
      },
    },
    emailAndPassword: { enabled: true },
    session: {
      cookieCache: { enabled: false },
      additionalFields: {
        forcePasswordChange: {
          type: "boolean",
          required: false,
          defaultValue: false,
          input: false,
        },
      },
    },
    plugins: [admin()],
    databaseHooks: {
      session: {
        create: {
          before: async (session, ctx) => {
            const endpointPath = (ctx as { path?: string } | undefined)?.path;
            const impersonatedBy = (session as { impersonatedBy?: string | null }).impersonatedBy;
            const flags = userFlags.get(session.userId) ?? null;
            const decision = decideTempPasswordSession({
              path: endpointPath,
              impersonatedBy,
              user: flags,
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
        },
      },
    },
  });

  const email = "integration-user@example.com";
  const tempPassword = "TempPassword123!";
  let userId = "";

  async function signIn(password: string) {
    const res = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ email, password }),
      }),
    );
    const body = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
    const setCookie = res.headers.get("set-cookie") ?? "";
    return { status: res.status, body, setCookie };
  }

  function extractCookieHeader(setCookie: string): string {
    const token = /better-auth\.session_token=([^;]+)/.exec(setCookie)?.[1];
    return token ? `better-auth.session_token=${token}` : "";
  }

  beforeAll(async () => {
    const created = await auth.api.signUpEmail({
      body: { email, password: tempPassword, name: "Integration User" },
    });
    userId = created.user.id;
  });

  it("(a) active temp password sign-in returns 200 and session.forcePasswordChange === true", async () => {
    userFlags.set(userId, {
      mustChangePassword: true,
      tempPasswordExpiresAt: new Date(Date.now() + 86_400_000),
      isDemo: false,
    });

    const res = await signIn(tempPassword);
    expect(res.status).toBe(200);

    const sessionRes = await auth.api.getSession({
      headers: new Headers({ cookie: extractCookieHeader(res.setCookie) }),
    });
    expect(
      (sessionRes?.session as { forcePasswordChange?: boolean } | undefined)?.forcePasswordChange,
    ).toBe(true);
  });

  it("(b) expired temp password + correct password returns 403 TEMP_PASSWORD_EXPIRED with no session cookie", async () => {
    userFlags.set(userId, {
      mustChangePassword: true,
      tempPasswordExpiresAt: new Date(Date.now() - 1_000),
      isDemo: false,
    });

    const res = await signIn(tempPassword);
    expect(res.status).toBe(403);
    expect(res.body?.code).toBe("TEMP_PASSWORD_EXPIRED");
    expect(/session_token=[^;]+/.test(res.setCookie)).toBe(false);
  });

  it("(c) expired temp password + wrong password returns 401 INVALID_EMAIL_OR_PASSWORD (never leaks expiry)", async () => {
    userFlags.set(userId, {
      mustChangePassword: true,
      tempPasswordExpiresAt: new Date(Date.now() - 1_000),
      isDemo: false,
    });

    const res = await signIn("WrongPassword999!");
    expect(res.status).toBe(401);
    expect(res.body?.code).toBe("INVALID_EMAIL_OR_PASSWORD");
    expect(/session_token=[^;]+/.test(res.setCookie)).toBe(false);
  });

  it("(d) changePassword({ revokeOtherSessions: true }) from flagged session issues unflagged session and revokes old one", async () => {
    userFlags.set(userId, {
      mustChangePassword: true,
      tempPasswordExpiresAt: new Date(Date.now() + 86_400_000),
      isDemo: false,
    });

    const signInRes = await signIn(tempPassword);
    expect(signInRes.status).toBe(200);
    const oldCookie = extractCookieHeader(signInRes.setCookie);

    const cp = await auth.api.changePassword({
      headers: new Headers({ cookie: oldCookie }),
      body: {
        currentPassword: tempPassword,
        newPassword: "NewStrongPassword456!",
        revokeOtherSessions: true,
      },
      returnHeaders: true,
    });

    const newCookie = extractCookieHeader(cp.headers.get("set-cookie") ?? "");
    expect(newCookie).not.toBe("");

    const newSession = await auth.api.getSession({
      headers: new Headers({ cookie: newCookie }),
    });
    expect(
      (newSession?.session as { forcePasswordChange?: boolean } | undefined)?.forcePasswordChange,
    ).toBe(false);

    const oldSession = await auth.api.getSession({
      headers: new Headers({ cookie: oldCookie }),
    });
    expect(oldSession).toBeNull();
  });
});
