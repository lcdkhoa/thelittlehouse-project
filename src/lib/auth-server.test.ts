import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

/**
 * `auth-server.ts` builds a single `betterAuth(options)` config object; the
 * real Better Auth init/handler machinery isn't ours to test. What IS ours —
 * and previously uncovered — is the config we author: the databaseHooks
 * (role clamping + brand capture on signup, invite→notification backfill, and
 * the per-tier device-session eviction) and the email-brand context helper.
 * We stub `betterAuth` to capture the options object unchanged so we can
 * invoke our own hook functions directly, without going through Better
 * Auth's real adapter/session machinery.
 */

vi.mock("./prisma", () => ({ prisma: prismaMock }));

const { mockGetLimitForTier } = vi.hoisted(() => ({ mockGetLimitForTier: vi.fn() }));
vi.mock("./entitlements", () => ({ getLimitForTier: mockGetLimitForTier }));

const { mockCreateTransactionalNotification } = vi.hoisted(() => ({
  mockCreateTransactionalNotification: vi.fn(),
}));
vi.mock("./notifications", () => ({
  createTransactionalNotification: mockCreateTransactionalNotification,
}));

const { mockSendEmail } = vi.hoisted(() => ({ mockSendEmail: vi.fn() }));
vi.mock("./email", () => ({ sendEmail: mockSendEmail }));

const { mockLogEvent, mockReportError } = vi.hoisted(() => ({
  mockLogEvent: vi.fn(),
  mockReportError: vi.fn(),
}));
vi.mock("./observability", () => ({
  logEvent: mockLogEvent,
  reportError: mockReportError,
}));

const { mockRecordImpersonationAudit } = vi.hoisted(() => ({
  mockRecordImpersonationAudit: vi.fn(),
}));
vi.mock("./impersonation-audit", () => ({
  recordImpersonationAudit: mockRecordImpersonationAudit,
}));

const { mockRefreshUserSessionCache } = vi.hoisted(() => ({
  mockRefreshUserSessionCache: vi.fn(),
}));
vi.mock("./session-cache", () => ({
  refreshUserSessionCache: mockRefreshUserSessionCache,
}));

const { mockVerificationEmail } = vi.hoisted(() => ({
  mockVerificationEmail: vi.fn(() => ({ to: "x" })),
}));
vi.mock("./email/templates", () => ({
  accountExistsEmail: vi.fn((to: string) => ({ to })),
  magicLinkEmail: vi.fn(() => ({ to: "x" })),
  resetPasswordEmail: vi.fn(() => ({ to: "x" })),
  verificationEmail: mockVerificationEmail,
}));

const { mockGetLocale } = vi.hoisted(() => ({ mockGetLocale: vi.fn().mockResolvedValue("vi") }));
vi.mock("../i18n/server", () => ({ getLocale: mockGetLocale }));

const { mockGetRequestBrandOrigin, mockWithOrigin } = vi.hoisted(() => ({
  mockGetRequestBrandOrigin: vi.fn(),
  mockWithOrigin: vi.fn((url: string) => url),
}));
vi.mock("@/brands/server", () => ({
  getRequestBrandOrigin: mockGetRequestBrandOrigin,
  withOrigin: mockWithOrigin,
}));

const { capturedOptions } = vi.hoisted(() => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  capturedOptions: { current: null as any },
}));
vi.mock("better-auth", () => ({
  betterAuth: (options: unknown) => {
    capturedOptions.current = options;
    return { options, $Infer: { Session: undefined } };
  },
}));

vi.mock("better-auth/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("better-auth/api")>();
  class APIError extends Error {
    status: string;
    body: unknown;
    constructor(status: string, body?: { message?: string; code?: string }) {
      super(body?.message ?? body?.code ?? status);
      this.name = "APIError";
      this.status = status;
      this.body = body;
    }
  }
  return {
    ...actual,
    APIError,
    // The real middleware wrapper is not what we test; return the handler so
    // the test can invoke it directly.
    createAuthMiddleware: (fn: unknown) => fn,
  };
});

// The real `magicLink` plugin buries `sendMagicLink` inside an endpoint-handler
// closure (not on the returned plugin object), so it can't be reached the way
// databaseHooks/emailAndPassword/emailVerification can. Stub just this one
// plugin factory to capture its options directly, like `betterAuth` above;
// leave admin/oneTimeToken/nextCookies real (they're inert without a live
// request context, and we never exercise them here).
const { capturedMagicLinkOptions } = vi.hoisted(() => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  capturedMagicLinkOptions: { current: null as any },
}));
vi.mock("better-auth/plugins", async (importOriginal) => {
  const actual = await importOriginal<typeof import("better-auth/plugins")>();
  return {
    ...actual,
    magicLink: (options: unknown) => {
      capturedMagicLinkOptions.current = options;
      return { id: "magic-link" };
    },
  };
});

import { BRANDS, DEFAULT_BRAND_ID } from "@/brands/registry";
import { LEGAL_EFFECTIVE_DATE } from "@/components/Legal/content";

beforeEach(() => {
  resetPrismaMock();
  mockRefreshUserSessionCache.mockReset();
  mockGetLimitForTier.mockReset();
  mockCreateTransactionalNotification.mockReset().mockResolvedValue(undefined);
  mockGetRequestBrandOrigin.mockReset();
  mockLogEvent.mockReset();
  mockReportError.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

async function loadAuthOptions() {
  const mod = await import("./auth-server");
  return (mod.auth as unknown as { options: Record<string, unknown> }).options;
}

function fakeHeaders(values: Record<string, string>) {
  return { get: (k: string) => values[k.toLowerCase()] ?? null };
}

describe("databaseHooks.user.create.before — role clamping + brand capture", () => {
  it("defaults role to student when intendedRole is missing/invalid", async () => {
    const options = await loadAuthOptions();
    const before = (
      options.databaseHooks as {
        user: { create: { before: (u: unknown, ctx: unknown) => Promise<unknown> } };
      }
    ).user.create.before;

    const result = await before(
      { email: "a@test.dev" },
      { body: {}, headers: fakeHeaders({ host: "unknown.example.com" }) },
    );
    expect((result as { data: { role: string } }).data.role).toBe("student");
  });

  it("accepts intendedRole=teacher", async () => {
    const options = await loadAuthOptions();
    const before = (
      options.databaseHooks as {
        user: { create: { before: (u: unknown, ctx: unknown) => Promise<unknown> } };
      }
    ).user.create.before;

    const result = await before(
      { email: "a@test.dev" },
      { body: { intendedRole: "teacher" }, headers: fakeHeaders({ host: "unknown.example.com" }) },
    );
    expect((result as { data: { role: string } }).data.role).toBe("teacher");
  });

  it("never allows intendedRole=admin to self-assign", async () => {
    const options = await loadAuthOptions();
    const before = (
      options.databaseHooks as {
        user: { create: { before: (u: unknown, ctx: unknown) => Promise<unknown> } };
      }
    ).user.create.before;

    const result = await before(
      { email: "a@test.dev" },
      { body: { intendedRole: "admin" }, headers: fakeHeaders({ host: "unknown.example.com" }) },
    );
    expect((result as { data: { role: string } }).data.role).toBe("student");
  });

  it("captures brandId from a known brand host, and nulls it for the default brand", async () => {
    const options = await loadAuthOptions();
    const before = (
      options.databaseHooks as {
        user: { create: { before: (u: unknown, ctx: unknown) => Promise<unknown> } };
      }
    ).user.create.before;

    const defaultHost = BRANDS[DEFAULT_BRAND_ID].hostnames[0];
    const resultDefault = await before(
      { email: "a@test.dev" },
      { body: {}, headers: fakeHeaders({ host: defaultHost }) },
    );
    expect((resultDefault as { data: { brandId: string | null } }).data.brandId).toBeNull();

    const otherBrandId = Object.keys(BRANDS).find((id) => id !== DEFAULT_BRAND_ID);
    if (otherBrandId) {
      const otherHost = BRANDS[otherBrandId].hostnames[0];
      const resultOther = await before(
        { email: "a@test.dev" },
        { body: {}, headers: fakeHeaders({ host: otherHost }) },
      );
      expect((resultOther as { data: { brandId: string | null } }).data.brandId).toBe(otherBrandId);
    }
  });

  it("reads host from x-forwarded-host in preference to host", async () => {
    const options = await loadAuthOptions();
    const before = (
      options.databaseHooks as {
        user: { create: { before: (u: unknown, ctx: unknown) => Promise<unknown> } };
      }
    ).user.create.before;

    const otherBrandId = Object.keys(BRANDS).find((id) => id !== DEFAULT_BRAND_ID);
    if (!otherBrandId) return;
    const otherHost = BRANDS[otherBrandId].hostnames[0];
    const result = await before(
      { email: "a@test.dev" },
      {
        body: {},
        headers: fakeHeaders({
          "x-forwarded-host": otherHost,
          host: "totally-unrelated.example.com",
        }),
      },
    );
    expect((result as { data: { brandId: string | null } }).data.brandId).toBe(otherBrandId);
  });

  it("đóng dấu roleChosenAt khi đăng ký bằng email (form đã hỏi vai trò)", async () => {
    const options = await loadAuthOptions();
    const before = (
      options.databaseHooks as {
        user: { create: { before: (u: unknown, ctx: unknown) => Promise<unknown> } };
      }
    ).user.create.before;

    const result = (await before(
      { email: "a@test.dev" },
      { body: { intendedRole: "teacher" }, headers: fakeHeaders({ host: "unknown.example.com" }) },
    )) as { data: { role: string; roleChosenAt: Date | null } };

    expect(result.data.role).toBe("teacher");
    expect(result.data.roleChosenAt).toBeInstanceOf(Date);
  });

  it("KHÔNG đóng dấu khi không có intendedRole (luồng OAuth) — đây là thứ cổng vai trò bắt", async () => {
    const options = await loadAuthOptions();
    const before = (
      options.databaseHooks as {
        user: { create: { before: (u: unknown, ctx: unknown) => Promise<unknown> } };
      }
    ).user.create.before;

    const result = (await before(
      { email: "a@test.dev" },
      { body: {}, headers: fakeHeaders({ host: "unknown.example.com" }) },
    )) as { data: { role: string; roleChosenAt: Date | null } };

    expect(result.data.role).toBe("student");
    expect(result.data.roleChosenAt).toBeNull();
  });

  it("intendedRole=admin bị kẹp về student NHƯNG vẫn đóng dấu — form đã hỏi, không được đá vào cổng", async () => {
    const options = await loadAuthOptions();
    const before = (
      options.databaseHooks as {
        user: { create: { before: (u: unknown, ctx: unknown) => Promise<unknown> } };
      }
    ).user.create.before;

    const result = (await before(
      { email: "a@test.dev" },
      { body: { intendedRole: "admin" }, headers: fakeHeaders({ host: "unknown.example.com" }) },
    )) as { data: { role: string; roleChosenAt: Date | null } };

    expect(result.data.role).toBe("student");
    expect(result.data.roleChosenAt).toBeInstanceOf(Date);
  });

  it("khai roleChosenAt là input:false — client không được tự đóng dấu để né cổng", async () => {
    const options = await loadAuthOptions();
    const fields = (
      options.user as {
        additionalFields: Record<string, { input?: boolean; type?: string }>;
      }
    ).additionalFields;
    expect(fields.roleChosenAt).toMatchObject({ type: "date", input: false });
  });
});

describe("impersonation audit hook (R-13 / D-466)", () => {
  async function loadAfterHook() {
    const options = await loadAuthOptions();
    return (
      options.hooks as {
        after: (ctx: { path?: string; context?: { returned?: unknown } }) => Promise<unknown>;
      }
    ).after;
  }

  it("records impersonation audits from the after hook", async () => {
    const after = await loadAfterHook();
    expect(typeof after).toBe("function");
    const ctx = { path: "/admin/impersonate-user", context: { returned: {} } };
    await after(ctx);
    expect(mockRecordImpersonationAudit).toHaveBeenCalledWith(ctx);
  });
});

describe("verify-email direct GET moved to the confirm page (S1b / D-466)", () => {
  type HookCtx = {
    path?: string;
    body?: unknown;
    request?: Request;
    query?: { token?: unknown; callbackURL?: unknown };
    redirect?: (url: string) => unknown;
  };

  async function loadBeforeHook() {
    const options = await loadAuthOptions();
    return (options.hooks as { before: (ctx: HookCtx) => Promise<unknown> }).before;
  }

  it("redirects an HTTP call carrying a token to the confirm page", async () => {
    const before = await loadBeforeHook();
    const ctx: HookCtx = {
      path: "/verify-email",
      request: new Request("https://app.test/api/auth/verify-email?token=x"),
      query: { token: "x" },
      redirect: (url) => ({ redirectTo: url }),
    };
    await expect(before(ctx)).rejects.toEqual({ redirectTo: "/verify-email/confirm?token=x" });
  });

  it("carries a safe callbackURL as `next` to the confirm page", async () => {
    const before = await loadBeforeHook();
    await expect(
      before({
        path: "/verify-email",
        request: new Request("https://app.test/api/auth/verify-email?token=x"),
        query: { token: "x", callbackURL: "/courses/abc" },
        redirect: (url) => ({ redirectTo: url }),
      }),
    ).rejects.toEqual({
      redirectTo: "/verify-email/confirm?token=x&next=%2Fcourses%2Fabc",
    });
  });

  it("drops an unsafe callbackURL", async () => {
    const before = await loadBeforeHook();
    await expect(
      before({
        path: "/verify-email",
        request: new Request("https://app.test/api/auth/verify-email?token=x"),
        query: { token: "x", callbackURL: "//evil.com" },
        redirect: (url) => ({ redirectTo: url }),
      }),
    ).rejects.toEqual({ redirectTo: "/verify-email/confirm?token=x" });
  });

  it("drops a root callbackURL", async () => {
    const before = await loadBeforeHook();
    await expect(
      before({
        path: "/verify-email",
        request: new Request("https://app.test/api/auth/verify-email?token=x"),
        query: { token: "x", callbackURL: "/" },
        redirect: (url) => ({ redirectTo: url }),
      }),
    ).rejects.toEqual({ redirectTo: "/verify-email/confirm?token=x" });
  });

  it("blocks an HTTP call without a token with VERIFY_LINK_MOVED", async () => {
    const before = await loadBeforeHook();
    await expect(
      before({
        path: "/verify-email",
        request: new Request("https://app.test/api/auth/verify-email"),
      }),
    ).rejects.toMatchObject({
      status: "BAD_REQUEST",
      body: { code: "VERIFY_LINK_MOVED" },
    });
  });

  it("lets an in-process verifyEmail call (no ctx.request) through", async () => {
    const before = await loadBeforeHook();
    await expect(before({ path: "/verify-email" })).resolves.toBeUndefined();
  });

  it("leaves the sign-up consent gate unchanged", async () => {
    const before = await loadBeforeHook();
    await expect(
      before({ path: "/sign-up/email", body: { acceptTerms: true } }),
    ).resolves.toBeUndefined();
    await expect(before({ path: "/sign-up/email", body: {} })).rejects.toMatchObject({
      body: { code: "TERMS_NOT_ACCEPTED" },
    });
  });
});

describe("sign-up terms consent (R-04 / D-464)", () => {
  type HookCtx = { path?: string; body?: unknown; headers?: unknown };

  async function loadSignUpHook() {
    const options = await loadAuthOptions();
    return (options.hooks as { before: (ctx: HookCtx) => Promise<unknown> }).before;
  }

  async function callCreateBefore(ctx: HookCtx) {
    const options = await loadAuthOptions();
    const before = (
      options.databaseHooks as {
        user: {
          create: {
            before: (u: unknown, ctx: unknown) => Promise<{ data: Record<string, unknown> }>;
          };
        };
      }
    ).user.create.before;
    return before({ email: "a@test.dev" }, ctx);
  }

  it("sign-up hook rejects /sign-up/email without acceptTerms", async () => {
    const before = await loadSignUpHook();
    await expect(before({ path: "/sign-up/email", body: {} })).rejects.toMatchObject({
      status: "BAD_REQUEST",
      body: { code: "TERMS_NOT_ACCEPTED" },
    });
  });

  it('sign-up hook rejects acceptTerms: "true" (string)', async () => {
    const before = await loadSignUpHook();
    await expect(
      before({ path: "/sign-up/email", body: { acceptTerms: "true" } }),
    ).rejects.toMatchObject({ body: { code: "TERMS_NOT_ACCEPTED" } });
  });

  it("sign-up hook passes with acceptTerms: true", async () => {
    const before = await loadSignUpHook();
    await expect(
      before({ path: "/sign-up/email", body: { acceptTerms: true } }),
    ).resolves.toBeUndefined();
  });

  it("ignores other paths", async () => {
    const before = await loadSignUpHook();
    await expect(before({ path: "/sign-in/email" })).resolves.toBeUndefined();
  });

  it("create.before stamps consent on /sign-up/email with acceptTerms true", async () => {
    const result = await callCreateBefore({
      path: "/sign-up/email",
      body: { acceptTerms: true },
      headers: fakeHeaders({ host: "unknown.example.com" }),
    });
    expect(result.data.termsAcceptedAt).toBeInstanceOf(Date);
    expect(result.data.termsVersion).toBe(LEGAL_EFFECTIVE_DATE);
  });

  it("create.before leaves consent null on /sign-up/email when acceptTerms is missing", async () => {
    const result = await callCreateBefore({
      path: "/sign-up/email",
      body: { email: "a@b.c", name: "A" },
      headers: fakeHeaders({ host: "unknown.example.com" }),
    });
    expect(result.data.termsAcceptedAt).toBeNull();
    expect(result.data.termsVersion).toBeNull();
  });

  it('create.before leaves consent null on /sign-up/email when acceptTerms is the string "true"', async () => {
    const result = await callCreateBefore({
      path: "/sign-up/email",
      body: { email: "a@b.c", name: "A", acceptTerms: "true" },
      headers: fakeHeaders({ host: "unknown.example.com" }),
    });
    expect(result.data.termsAcceptedAt).toBeNull();
    expect(result.data.termsVersion).toBeNull();
  });

  it("create.before leaves consent null for OAuth (no body)", async () => {
    const result = await callCreateBefore({
      path: "/callback/google",
      headers: fakeHeaders({ host: "unknown.example.com" }),
    });
    expect(result.data.termsAcceptedAt).toBeNull();
    expect(result.data.termsVersion).toBeNull();
  });

  it("create.before leaves consent null for admin createUser (demo accounts)", async () => {
    const result = await callCreateBefore({
      path: "/admin/create-user",
      body: { email: "demo@test.dev", password: "secret", name: "Demo" },
      headers: fakeHeaders({ host: "unknown.example.com" }),
    });
    expect(result.data.termsAcceptedAt).toBeNull();
    expect(result.data.termsVersion).toBeNull();
  });

  it("create.before leaves consent null when acceptTerms arrives on a non-signup path", async () => {
    const result = await callCreateBefore({
      path: "/sign-in/social",
      body: { acceptTerms: true, provider: "google" },
      headers: fakeHeaders({ host: "unknown.example.com" }),
    });
    expect(result.data.termsAcceptedAt).toBeNull();
    expect(result.data.termsVersion).toBeNull();
  });
});

describe("databaseHooks.user image guard (D-460 H3)", () => {
  async function loadAssertHttpImage() {
    const mod = await import("./auth-server");
    return mod.assertHttpImage;
  }

  it("rejects a javascript: image with the profile-image error", async () => {
    const assertHttpImage = await loadAssertHttpImage();
    expect(() => assertHttpImage({ image: "javascript:x" })).toThrow(
      "errors.field.profileImageInvalid",
    );
  });

  it("accepts http(s), null, empty, and absent image values", async () => {
    const assertHttpImage = await loadAssertHttpImage();
    for (const data of [
      { image: "https://lh3.googleusercontent.com/a" },
      { image: null },
      { image: "" },
      { emailVerified: true },
    ]) {
      expect(() => assertHttpImage(data)).not.toThrow();
    }
  });

  it("guards databaseHooks.user.update.before without changing non-image data", async () => {
    const options = await loadAuthOptions();
    const before = (
      options.databaseHooks as {
        user: { update: { before: (data: unknown, ctx: unknown) => Promise<unknown> } };
      }
    ).user.update.before;

    await expect(before({ image: "javascript:x" }, null)).rejects.toThrow(
      "errors.field.profileImageInvalid",
    );
    await expect(before({ emailVerified: true }, null)).resolves.toBeUndefined();
    await expect(
      before({ image: "https://res.cloudinary.com/x/a.png" }, null),
    ).resolves.toBeUndefined();
  });

  it("guards databaseHooks.user.create.before and preserves OAuth sign-up data", async () => {
    const options = await loadAuthOptions();
    const before = (
      options.databaseHooks as {
        user: { create: { before: (u: unknown, ctx: unknown) => Promise<unknown> } };
      }
    ).user.create.before;

    await expect(
      before(
        { email: "a@test.dev", image: "javascript:x" },
        { body: {}, headers: fakeHeaders({ host: "unknown.example.com" }) },
      ),
    ).rejects.toThrow("errors.field.profileImageInvalid");

    const result = (await before(
      { email: "a@test.dev", image: "https://lh3.googleusercontent.com/a" },
      { body: {}, headers: fakeHeaders({ host: "unknown.example.com" }) },
    )) as { data: { image: string; role: string } };
    expect(result.data.image).toBe("https://lh3.googleusercontent.com/a");
    expect(result.data.role).toBe("student");
  });
});

describe("databaseHooks.user.create.after — invite→notification backfill", () => {
  it("turns pending course invites into notifications for the new user", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as { user: { create: { after: (u: unknown) => Promise<void> } } }
    ).user.create.after;

    prismaMock.courseInvite.findMany.mockResolvedValue([
      {
        id: "inv1",
        courseId: "c1",
        course: { slug: "algebra-101", title: "Algebra 101" },
      },
    ]);

    await after({ id: "u1", email: "a@test.dev" });

    expect(prismaMock.courseInvite.findMany).toHaveBeenCalledWith({
      where: { email: "a@test.dev" },
      select: { id: true, courseId: true, course: { select: { slug: true, title: true } } },
    });
    expect(mockCreateTransactionalNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "u1",
        ctaUrl: "/courses/algebra-101",
        data: { courseId: "c1", inviteId: "inv1" },
      }),
    );
  });

  it("does nothing when there are no matching invites", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as { user: { create: { after: (u: unknown) => Promise<void> } } }
    ).user.create.after;

    prismaMock.courseInvite.findMany.mockResolvedValue([]);
    await after({ id: "u1", email: "a@test.dev" });
    expect(mockCreateTransactionalNotification).not.toHaveBeenCalled();
  });

  it("never throws when the invite lookup fails (best-effort, logs instead)", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as { user: { create: { after: (u: unknown) => Promise<void> } } }
    ).user.create.after;

    prismaMock.courseInvite.findMany.mockRejectedValue(new Error("db down"));
    await expect(after({ id: "u1", email: "a@test.dev" })).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith(
      "[auth-server] invite→notification backfill failed",
      expect.any(Error),
    );
  });
});

describe("databaseHooks.session.create.after — per-tier device-session eviction", () => {
  function makeCtx(
    sessions: Array<{ token: string; createdAt: Date | string; impersonatedBy?: string | null }>,
  ) {
    const deleteSessions = vi.fn().mockResolvedValue(undefined);
    const listSessions = vi.fn().mockResolvedValue(sessions);
    return {
      ctx: { context: { internalAdapter: { listSessions, deleteSessions } } },
      listSessions,
      deleteSessions,
    };
  }

  it("does nothing when the internal adapter is not reachable on the context", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    await after({ userId: "u1" }, {});
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
    expect(mockLogEvent).toHaveBeenCalledWith(
      "warn",
      "auth",
      "session.create.after without endpoint context — device limit and LoginEvent skipped",
    );
    expect(console.error).not.toHaveBeenCalledWith(
      expect.stringContaining("without endpoint context"),
    );
  });

  it("calling the hook with ctx = null logs and does not throw", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    await expect(after({ userId: "u1" }, null)).resolves.toBeUndefined();
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
    expect(mockLogEvent).toHaveBeenCalledWith(
      "warn",
      "auth",
      "session.create.after without endpoint context — device limit and LoginEvent skipped",
    );
    expect(console.error).not.toHaveBeenCalledWith(
      expect.stringContaining("without endpoint context"),
    );
  });

  it("does not evict anything when session count is within the limit", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({ tier: "free", tierExpiresAt: null });
    mockGetLimitForTier.mockResolvedValue(2);
    const { ctx, deleteSessions } = makeCtx([
      { token: "t1", createdAt: new Date("2026-01-01") },
      { token: "t2", createdAt: new Date("2026-01-02") },
    ]);

    await after({ userId: "u1" }, ctx);
    expect(deleteSessions).not.toHaveBeenCalled();
  });

  it("evicts the oldest sessions beyond the limit, exactly at the overflow count", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({ tier: "premium", tierExpiresAt: null });
    mockGetLimitForTier.mockResolvedValue(2);
    const { ctx, deleteSessions } = makeCtx([
      { token: "newest", createdAt: new Date("2026-01-03") },
      { token: "oldest", createdAt: new Date("2026-01-01") },
      { token: "middle", createdAt: new Date("2026-01-02") },
    ]);

    await after({ userId: "u1" }, ctx);
    expect(deleteSessions).toHaveBeenCalledWith(["oldest"]);
  });

  it("exempts admin from device-session eviction even when over the free limit", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({
      role: "admin",
      tier: "free",
      tierExpiresAt: null,
    });
    mockGetLimitForTier.mockResolvedValue(2);
    const { ctx, deleteSessions } = makeCtx([
      { token: "t1", createdAt: new Date("2026-01-01") },
      { token: "t2", createdAt: new Date("2026-01-02") },
      { token: "t3", createdAt: new Date("2026-01-03") },
    ]);

    await after({ userId: "u1", token: "t3" }, ctx);
    expect(deleteSessions).not.toHaveBeenCalled();
  });

  it("evicts oldest real token for student over limit and keeps the new token", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({
      role: "student",
      tier: "free",
      tierExpiresAt: null,
    });
    mockGetLimitForTier.mockResolvedValue(2);
    const { ctx, deleteSessions } = makeCtx([
      { token: "old-1", createdAt: new Date("2026-01-01") },
      { token: "old-2", createdAt: new Date("2026-01-02") },
      { token: "new-tok", createdAt: new Date("2026-01-03") },
    ]);

    await after({ userId: "u1", token: "new-tok" }, ctx);
    expect(deleteSessions).toHaveBeenCalledTimes(1);
    const deleted = deleteSessions.mock.calls[0][0] as string[];
    expect(deleted).toEqual(["old-1"]);
    expect(deleted).not.toContain("new-tok");
  });

  it("treats limit 0 as 1 so only older sessions are deleted and the new token survives", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({
      role: "student",
      tier: "free",
      tierExpiresAt: null,
    });
    mockGetLimitForTier.mockResolvedValue(0);
    const { ctx, deleteSessions } = makeCtx([
      { token: "old-1", createdAt: new Date("2026-01-01") },
      { token: "new-tok", createdAt: new Date("2026-01-02") },
    ]);

    await after({ userId: "u1", token: "new-tok" }, ctx);
    expect(deleteSessions).toHaveBeenCalledTimes(1);
    const deleted = deleteSessions.mock.calls[0][0] as string[];
    expect(deleted).toEqual(["old-1"]);
    expect(deleted).not.toContain("new-tok");
  });

  it("skips listSessions and deleteSessions when new session has impersonatedBy", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({
      role: "student",
      tier: "free",
      tierExpiresAt: null,
    });
    mockGetLimitForTier.mockResolvedValue(1);
    const { ctx, listSessions, deleteSessions } = makeCtx([
      { token: "real-1", createdAt: new Date("2026-01-01") },
      { token: "imp-1", createdAt: new Date("2026-01-02"), impersonatedBy: "admin-1" },
    ]);

    await after({ userId: "u1", token: "imp-1", impersonatedBy: "admin-1" }, ctx);
    expect(listSessions).not.toHaveBeenCalled();
    expect(deleteSessions).not.toHaveBeenCalled();
  });

  it("does not count impersonation sessions during target user's real login", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({
      role: "student",
      tier: "free",
      tierExpiresAt: null,
    });
    mockGetLimitForTier.mockResolvedValue(2);
    const { ctx, deleteSessions } = makeCtx([
      { token: "imp-1", createdAt: new Date("2026-01-01"), impersonatedBy: "admin-1" },
      { token: "real-1", createdAt: new Date("2026-01-02") },
      { token: "real-2", createdAt: new Date("2026-01-03") },
    ]);

    await after({ userId: "u1", token: "real-2" }, ctx);
    expect(deleteSessions).not.toHaveBeenCalled();
  });

  it("keeps the new token even when its createdAt is the oldest in listSessions (clock skew)", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({
      role: "student",
      tier: "free",
      tierExpiresAt: null,
    });
    mockGetLimitForTier.mockResolvedValue(2);
    const { ctx, deleteSessions } = makeCtx([
      { token: "new-tok", createdAt: new Date("2026-01-01") },
      { token: "old-1", createdAt: new Date("2026-01-02") },
      { token: "old-2", createdAt: new Date("2026-01-03") },
    ]);

    await after({ userId: "u1", token: "new-tok" }, ctx);
    expect(deleteSessions).toHaveBeenCalledTimes(1);
    const deleted = deleteSessions.mock.calls[0][0] as string[];
    expect(deleted).toEqual(["old-1"]);
    expect(deleted).not.toContain("new-tok");
  });

  it("falls back to the free tier when the user cannot be found", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue(null);
    mockGetLimitForTier.mockResolvedValue(2);
    const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

    await after({ userId: "u1" }, ctx);
    expect(mockGetLimitForTier).toHaveBeenCalledWith("free", expect.any(String));
  });

  it("resolves effectiveTier using tierExpiresAt (expired premium falls back to free)", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({
      tier: "premium",
      tierExpiresAt: new Date("2020-01-01"),
    });
    mockGetLimitForTier.mockResolvedValue(2);
    const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

    await after({ userId: "u1" }, ctx);
    expect(mockGetLimitForTier).toHaveBeenCalledWith("free", expect.any(String));
  });

  it("stamps demoFirstLoginAt on a demo user's first real login", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({
      tier: "ultra",
      tierExpiresAt: null,
      isDemo: true,
      demoFirstLoginAt: null,
    });
    mockGetLimitForTier.mockResolvedValue(10);
    const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });

    await after({ userId: "u1" }, ctx);

    expect(prismaMock.user.updateMany).toHaveBeenCalledWith({
      where: { id: "u1", demoFirstLoginAt: null },
      data: expect.objectContaining({ demoFirstLoginAt: expect.any(Date) }),
    });
  });

  it("does not re-stamp demoFirstLoginAt on a second login", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({
      tier: "ultra",
      tierExpiresAt: null,
      isDemo: true,
      demoFirstLoginAt: new Date("2026-01-01"),
    });
    mockGetLimitForTier.mockResolvedValue(10);
    const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

    await after({ userId: "u1" }, ctx);

    expect(prismaMock.user.updateMany).not.toHaveBeenCalled();
  });

  it("does not stamp demoFirstLoginAt for an admin-impersonated session", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({
      tier: "ultra",
      tierExpiresAt: null,
      isDemo: true,
      demoFirstLoginAt: null,
    });
    mockGetLimitForTier.mockResolvedValue(10);
    const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

    await after({ userId: "u1", impersonatedBy: "admin1" }, ctx);

    expect(prismaMock.user.updateMany).not.toHaveBeenCalled();
  });

  it("does not stamp demoFirstLoginAt for a non-demo user", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({
      tier: "free",
      tierExpiresAt: null,
      isDemo: false,
      demoFirstLoginAt: null,
    });
    mockGetLimitForTier.mockResolvedValue(2);
    const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

    await after({ userId: "u1" }, ctx);

    expect(prismaMock.user.updateMany).not.toHaveBeenCalled();
  });

  describe("demo teacher Ultra clock", () => {
    const NOW = new Date("2026-11-25T00:00:00.000Z");
    const DEMO_ULTRA_UNTIL = new Date("2026-12-09T00:00:00.000Z");

    async function loadAfter() {
      const options = await loadAuthOptions();
      return (
        options.databaseHooks as {
          session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
        }
      ).session.create.after;
    }

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(NOW);
      mockGetLimitForTier.mockResolvedValue(10);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("extends a shorter Ultra window to 14 days from first login", async () => {
      const after = await loadAfter();
      prismaMock.user.findUnique.mockResolvedValue({
        role: "teacher",
        tier: "ultra",
        tierExpiresAt: new Date("2026-11-30T00:00:00.000Z"),
        isDemo: true,
        demoFirstLoginAt: null,
      });
      prismaMock.user.updateMany.mockResolvedValue({ count: 1 });
      const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

      await after({ userId: "u1" }, ctx);

      expect(prismaMock.user.updateMany).toHaveBeenCalledWith({
        where: { id: "u1", demoFirstLoginAt: null },
        data: {
          demoFirstLoginAt: NOW,
          tier: "ultra",
          tierExpiresAt: DEMO_ULTRA_UNTIL,
          expiryReminderFor: null,
          expiryReminderStage: null,
        },
      });
      expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: "u1",
          type: "GRANT",
          fromTier: "ultra",
          fromExpiresAt: new Date("2026-11-30T00:00:00.000Z"),
          toExpiresAt: DEMO_ULTRA_UNTIL,
        }),
      });
      expect(mockRefreshUserSessionCache).toHaveBeenCalledWith("u1");
    });

    it("grants Ultra to a demo teacher who has already been downgraded", async () => {
      const after = await loadAfter();
      prismaMock.user.findUnique.mockResolvedValue({
        role: "teacher",
        tier: "free",
        tierExpiresAt: null,
        isDemo: true,
        demoFirstLoginAt: null,
      });
      prismaMock.user.updateMany.mockResolvedValue({ count: 1 });
      const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

      await after({ userId: "u1" }, ctx);

      expect(prismaMock.user.updateMany).toHaveBeenCalledWith({
        where: { id: "u1", demoFirstLoginAt: null },
        data: {
          demoFirstLoginAt: NOW,
          tier: "ultra",
          tierStartedAt: NOW,
          tierExpiresAt: DEMO_ULTRA_UNTIL,
          expiryReminderFor: null,
          expiryReminderStage: null,
        },
      });
      expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: "u1",
          type: "GRANT",
          fromTier: "free",
          fromExpiresAt: null,
          toExpiresAt: DEMO_ULTRA_UNTIL,
        }),
      });
      expect(mockRefreshUserSessionCache).toHaveBeenCalledWith("u1");
    });

    it("only stamps a demo teacher whose Ultra already lasts beyond the demo window", async () => {
      const after = await loadAfter();
      prismaMock.user.findUnique.mockResolvedValue({
        role: "teacher",
        tier: "ultra",
        tierExpiresAt: new Date("2027-06-01T00:00:00.000Z"),
        isDemo: true,
        demoFirstLoginAt: null,
      });
      prismaMock.user.updateMany.mockResolvedValue({ count: 1 });
      const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

      await after({ userId: "u1" }, ctx);

      expect(prismaMock.user.updateMany).toHaveBeenCalledWith({
        where: { id: "u1", demoFirstLoginAt: null },
        data: { demoFirstLoginAt: NOW },
      });
      expect(prismaMock.subscriptionEvent.create).not.toHaveBeenCalled();
      expect(mockRefreshUserSessionCache).not.toHaveBeenCalled();
    });

    it("only stamps a demo student", async () => {
      const after = await loadAfter();
      prismaMock.user.findUnique.mockResolvedValue({
        role: "student",
        tier: "free",
        tierExpiresAt: null,
        isDemo: true,
        demoFirstLoginAt: null,
      });
      prismaMock.user.updateMany.mockResolvedValue({ count: 1 });
      const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

      await after({ userId: "u1" }, ctx);

      expect(prismaMock.user.updateMany).toHaveBeenCalledWith({
        where: { id: "u1", demoFirstLoginAt: null },
        data: { demoFirstLoginAt: NOW },
      });
      expect(prismaMock.subscriptionEvent.create).not.toHaveBeenCalled();
      expect(mockRefreshUserSessionCache).not.toHaveBeenCalled();
    });

    it("does not stamp an impersonated demo teacher session", async () => {
      const after = await loadAfter();
      prismaMock.user.findUnique.mockResolvedValue({
        role: "teacher",
        tier: "ultra",
        tierExpiresAt: null,
        isDemo: true,
        demoFirstLoginAt: null,
      });
      const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

      await after({ userId: "u1", impersonatedBy: "admin1" }, ctx);

      expect(prismaMock.user.updateMany).not.toHaveBeenCalled();
      expect(prismaMock.subscriptionEvent.create).not.toHaveBeenCalled();
      expect(mockRefreshUserSessionCache).not.toHaveBeenCalled();
    });

    it("does not grant Ultra when a concurrent login won the claim", async () => {
      const after = await loadAfter();
      prismaMock.user.findUnique.mockResolvedValue({
        role: "teacher",
        tier: "free",
        tierExpiresAt: null,
        isDemo: true,
        demoFirstLoginAt: null,
      });
      prismaMock.user.updateMany.mockResolvedValue({ count: 0 });
      const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

      await after({ userId: "u1" }, ctx);

      expect(prismaMock.subscriptionEvent.create).not.toHaveBeenCalled();
      expect(mockRefreshUserSessionCache).not.toHaveBeenCalled();
    });
  });

  it("records a LoginEvent and logs sign-in info when not impersonated", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({ tier: "free", tierExpiresAt: null });
    prismaMock.loginEvent.create.mockResolvedValue({ id: "le-1" });
    mockGetLimitForTier.mockResolvedValue(2);
    const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);
    (ctx as { path?: string }).path = "/sign-in/email";

    await after(
      {
        userId: "u1",
        ipAddress: "123.45.67.89",
        userAgent: "TestBrowser/1.0",
      },
      ctx,
    );

    expect(prismaMock.loginEvent.create).toHaveBeenCalledWith({
      data: {
        userId: "u1",
        ip: "123.45.67.89",
        userAgent: "TestBrowser/1.0",
        deviceId: null,
        method: "password",
      },
    });
    expect(mockLogEvent).toHaveBeenCalledWith("info", "auth", "sign-in", {
      userId: "u1",
      method: "password",
    });
  });

  it("does not record LoginEvent or log sign-in for admin-impersonated session", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({ tier: "free", tierExpiresAt: null });
    mockGetLimitForTier.mockResolvedValue(2);
    const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

    await after(
      {
        userId: "u1",
        ipAddress: "123.45.67.89",
        userAgent: "TestBrowser/1.0",
        impersonatedBy: "admin-1",
      },
      ctx,
    );

    expect(prismaMock.loginEvent.create).not.toHaveBeenCalled();
    expect(mockLogEvent).not.toHaveBeenCalled();
  });

  it("survives recordLoginEvent failure without throwing", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({ tier: "free", tierExpiresAt: null });
    prismaMock.loginEvent.create.mockRejectedValue(new Error("DB error"));
    mockGetLimitForTier.mockResolvedValue(2);
    const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

    await expect(
      after(
        {
          userId: "u1",
          ipAddress: "123.45.67.89",
          userAgent: "TestBrowser/1.0",
        },
        ctx,
      ),
    ).resolves.toBeUndefined();
  });

  it("records LoginEvent with deviceId extracted from request cookie header", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({ tier: "free", tierExpiresAt: null });
    prismaMock.loginEvent.create.mockResolvedValue({ id: "le-1" });
    mockGetLimitForTier.mockResolvedValue(2);
    const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

    const headers = new Headers();
    headers.set("cookie", "other=1; lh_did=12345678-1234-4234-8234-123456789abc; test=2");
    (ctx as Record<string, unknown>).headers = headers;
    (ctx as Record<string, unknown>).path = "/sign-in/email";

    await after(
      {
        userId: "u1",
        ipAddress: "123.45.67.89",
        userAgent: "TestBrowser/1.0",
      },
      ctx,
    );

    expect(prismaMock.loginEvent.create).toHaveBeenCalledWith({
      data: {
        userId: "u1",
        ip: "123.45.67.89",
        userAgent: "TestBrowser/1.0",
        deviceId: "12345678-1234-4234-8234-123456789abc",
        method: "password",
      },
    });
  });

  it("does not throw when cookie contains malformed URI encoding (e.g. lh_did=%E0) and writes LoginEvent with deviceId null", async () => {
    const options = await loadAuthOptions();
    const after = (
      options.databaseHooks as {
        session: { create: { after: (s: unknown, c: unknown) => Promise<void> } };
      }
    ).session.create.after;

    prismaMock.user.findUnique.mockResolvedValue({ tier: "free", tierExpiresAt: null });
    prismaMock.loginEvent.create.mockResolvedValue({ id: "le-1" });
    mockGetLimitForTier.mockResolvedValue(2);
    const { ctx } = makeCtx([{ token: "t1", createdAt: new Date() }]);

    const headers = new Headers();
    headers.set("cookie", "lh_did=%E0");
    (ctx as Record<string, unknown>).headers = headers;
    (ctx as Record<string, unknown>).path = "/sign-in/email";

    await expect(
      after(
        {
          userId: "u1",
          ipAddress: "123.45.67.89",
          userAgent: "TestBrowser/1.0",
        },
        ctx,
      ),
    ).resolves.toBeUndefined();

    expect(prismaMock.loginEvent.create).toHaveBeenCalledWith({
      data: {
        userId: "u1",
        ip: "123.45.67.89",
        userAgent: "TestBrowser/1.0",
        deviceId: null,
        method: "password",
      },
    });
  });

  it("configures advanced.ipAddress.ipAddressHeaders with cf-connecting-ip and x-forwarded-for", async () => {
    const options = await loadAuthOptions();
    expect(
      (options as { advanced?: { ipAddress?: { ipAddressHeaders?: string[] } } }).advanced
        ?.ipAddress?.ipAddressHeaders,
    ).toEqual(["cf-connecting-ip", "x-forwarded-for"]);
  });
});

describe("emailAndPassword.sendResetPassword / emailVerification.sendVerificationEmail / magicLink.sendMagicLink", () => {
  it("sends the reset-password email on the resolved brand's origin", async () => {
    const options = await loadAuthOptions();
    const brand = BRANDS[DEFAULT_BRAND_ID];
    mockGetRequestBrandOrigin.mockResolvedValue({ brand, origin: "https://custom.brand.test" });
    mockGetLocale.mockResolvedValue("en");

    const sendResetPassword = (
      options.emailAndPassword as {
        sendResetPassword: (args: { user: { email: string }; url: string }) => Promise<void>;
      }
    ).sendResetPassword;

    await sendResetPassword({ user: { email: "a@test.dev" }, url: "https://app.test/reset?t=x" });

    expect(mockWithOrigin).toHaveBeenCalledWith(
      "https://app.test/reset?t=x",
      "https://custom.brand.test",
    );
    expect(mockSendEmail).toHaveBeenCalledWith({ to: "x" });
  });

  type SendVerificationArgs = { user: { email: string }; url: string; token: string };

  async function callSendVerification(args: SendVerificationArgs, request?: Request) {
    const options = await loadAuthOptions();
    const sendVerificationEmail = (
      options.emailVerification as {
        sendVerificationEmail: (args: SendVerificationArgs, request?: Request) => Promise<void>;
      }
    ).sendVerificationEmail;
    return sendVerificationEmail(args, request);
  }

  function lastVerificationArgs(): unknown[] {
    const calls = mockVerificationEmail.mock.calls as unknown as unknown[][];
    return calls[calls.length - 1];
  }

  const CHROME_UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

  it("sends the sign-up verification link to the confirm page on the caller's brand origin", async () => {
    const brand = BRANDS[DEFAULT_BRAND_ID];
    mockGetRequestBrandOrigin.mockResolvedValue({ brand, origin: "https://custom.brand.test" });
    mockGetLocale.mockResolvedValue("vi");

    await callSendVerification(
      {
        user: { email: "a@test.dev" },
        url: "https://app.test/api/auth/verify-email?token=tok&callbackURL=%2F",
        token: "tok",
      },
      new Request("https://app.test/api/auth/sign-up/email", {
        headers: { "user-agent": CHROME_UA },
      }),
    );

    expect(mockVerificationEmail).toHaveBeenCalledWith(
      "a@test.dev",
      "https://custom.brand.test/verify-email/confirm?token=tok",
      "vi",
      brand,
      expect.objectContaining({
        requestedAt: expect.any(Date),
        device: expect.stringContaining("Chrome"),
        expiresInHours: 1,
        unverifiedTtlHours: 72,
        origin: "https://custom.brand.test",
      }),
    );
    expect(mockSendEmail).toHaveBeenCalledWith({ to: "x" });
  });

  it("omits the device label for an unrecognised user agent on sign-up", async () => {
    mockGetRequestBrandOrigin.mockResolvedValue({
      brand: BRANDS[DEFAULT_BRAND_ID],
      origin: "https://custom.brand.test",
    });
    mockGetLocale.mockResolvedValue("vi");

    await callSendVerification(
      {
        user: { email: "a@test.dev" },
        url: "https://app.test/api/auth/verify-email?token=tok",
        token: "tok",
      },
      new Request("https://app.test/api/auth/sign-up/email", {
        headers: { "user-agent": "curl/8.5.0" },
      }),
    );

    const opts = lastVerificationArgs()[4] as Record<string, unknown>;
    expect(opts.device).toBeNull();
  });

  it("sends a resend verification link with no request time or device data", async () => {
    mockGetRequestBrandOrigin.mockResolvedValue({
      brand: BRANDS[DEFAULT_BRAND_ID],
      origin: "https://custom.brand.test",
    });
    mockGetLocale.mockResolvedValue("vi");

    await callSendVerification(
      {
        user: { email: "a@test.dev" },
        url: "https://app.test/api/auth/verify-email?token=tok",
        token: "tok",
      },
      new Request("https://app.test/api/auth/send-verification-email", {
        headers: { "user-agent": CHROME_UA },
      }),
    );

    const opts = lastVerificationArgs()[4] as Record<string, unknown>;
    expect(opts).not.toHaveProperty("requestedAt");
    expect(opts).not.toHaveProperty("device");
  });

  it("falls back to the app base URL and carries no details when there is no request", async () => {
    mockGetRequestBrandOrigin.mockResolvedValue({ brand: BRANDS[DEFAULT_BRAND_ID], origin: null });
    mockGetLocale.mockResolvedValue("vi");

    await callSendVerification({
      user: { email: "a@test.dev" },
      url: "https://app.test/api/auth/verify-email?token=tok",
      token: "tok",
    });

    const args = lastVerificationArgs();
    expect(args[1]).toMatch(/\/verify-email\/confirm\?token=tok$/);
    const opts = args[4] as Record<string, unknown>;
    expect(opts).not.toHaveProperty("requestedAt");
    expect(opts).not.toHaveProperty("device");
  });

  it("keeps a safe internal callbackURL as `next`", async () => {
    mockGetRequestBrandOrigin.mockResolvedValue({ brand: BRANDS[DEFAULT_BRAND_ID], origin: null });
    mockGetLocale.mockResolvedValue("vi");

    await callSendVerification({
      user: { email: "a@test.dev" },
      url: "https://app.test/api/auth/verify-email?token=tok&callbackURL=%2Fcourses%2Fabc%2Flearn%3Fshare%3Dt",
      token: "tok",
    });

    expect(lastVerificationArgs()[1]).toMatch(
      /\/verify-email\/confirm\?token=tok&next=%2Fcourses%2Fabc%2Flearn%3Fshare%3Dt$/,
    );
  });

  it("drops an off-site callbackURL", async () => {
    mockGetRequestBrandOrigin.mockResolvedValue({ brand: BRANDS[DEFAULT_BRAND_ID], origin: null });
    mockGetLocale.mockResolvedValue("vi");

    await callSendVerification({
      user: { email: "a@test.dev" },
      url: "https://app.test/api/auth/verify-email?token=tok&callbackURL=https%3A%2F%2Fevil.com",
      token: "tok",
    });

    expect(lastVerificationArgs()[1]).not.toContain("next=");
  });

  it("falls back to the default brand and a null origin when brand resolution throws (out-of-request-scope)", async () => {
    const options = await loadAuthOptions();
    mockGetRequestBrandOrigin.mockRejectedValue(new Error("no request scope"));
    mockGetLocale.mockResolvedValue("en");

    void options; // magicLink options are captured separately (see mock above).
    const sendMagicLink = (
      capturedMagicLinkOptions.current as {
        sendMagicLink: (args: { email: string; url: string }) => Promise<void>;
      }
    ).sendMagicLink;
    expect(sendMagicLink).toBeDefined();

    await sendMagicLink({ email: "a@test.dev", url: "https://app.test/magic?t=x" });

    // withOrigin still gets called; the fallback path passes origin=null, not a throw.
    expect(mockWithOrigin).toHaveBeenCalledWith("https://app.test/magic?t=x", null);
    expect(mockSendEmail).toHaveBeenCalledWith({ to: "x" });
  });
  it("magicLink is configured with disableSignUp: true", async () => {
    await loadAuthOptions();
    expect(capturedMagicLinkOptions.current.disableSignUp).toBe(true);
  });
});

describe("emailAndPassword.onExistingUserSignUp — duplicate-signup notification", () => {
  async function loadHook() {
    const options = await loadAuthOptions();
    return (
      options.emailAndPassword as {
        onExistingUserSignUp: (data: { user: { email: string } }) => Promise<void>;
      }
    ).onExistingUserSignUp;
  }

  it("notifies the existing account instead of staying silent (the bug: no email on duplicate)", async () => {
    const onExistingUserSignUp = await loadHook();
    const brand = BRANDS[DEFAULT_BRAND_ID];
    mockGetRequestBrandOrigin.mockResolvedValue({ brand, origin: "https://custom.brand.test" });
    mockGetLocale.mockResolvedValue("vi");

    await onExistingUserSignUp({ user: { email: "existing@test.dev" } });

    // An email is actually sent — addressed to the existing user, not swallowed.
    expect(mockSendEmail).toHaveBeenCalledWith({ to: "existing@test.dev" });
  });

  it("points the sign-in link at the resolved brand origin", async () => {
    const onExistingUserSignUp = await loadHook();
    const brand = BRANDS[DEFAULT_BRAND_ID];
    mockGetRequestBrandOrigin.mockResolvedValue({ brand, origin: "https://custom.brand.test" });
    mockGetLocale.mockResolvedValue("en");

    const { accountExistsEmail } = await import("./email/templates");
    await onExistingUserSignUp({ user: { email: "existing@test.dev" } });

    expect(accountExistsEmail).toHaveBeenCalledWith(
      "existing@test.dev",
      "https://custom.brand.test/login",
      "en",
      brand,
    );
  });

  it("falls back to the app URL origin when the request has no brand origin", async () => {
    const onExistingUserSignUp = await loadHook();
    const brand = BRANDS[DEFAULT_BRAND_ID];
    mockGetRequestBrandOrigin.mockResolvedValue({ brand, origin: null });
    mockGetLocale.mockResolvedValue("vi");

    const { accountExistsEmail } = await import("./email/templates");
    await onExistingUserSignUp({ user: { email: "existing@test.dev" } });

    expect(accountExistsEmail).toHaveBeenCalledWith(
      "existing@test.dev",
      "http://localhost:3000/login",
      "vi",
      brand,
    );
  });

  it("never throws when sending fails — anti-enumeration response must stay identical", async () => {
    const onExistingUserSignUp = await loadHook();
    const brand = BRANDS[DEFAULT_BRAND_ID];
    mockGetRequestBrandOrigin.mockResolvedValue({ brand, origin: null });
    mockGetLocale.mockResolvedValue("vi");
    mockSendEmail.mockRejectedValueOnce(new Error("smtp down"));

    await expect(
      onExistingUserSignUp({ user: { email: "existing@test.dev" } }),
    ).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith(
      "[auth-server] existing-user signup notification failed",
      expect.any(Error),
    );
  });
});

describe("auth-server config sanity", () => {
  it("registers trustedOrigins covering every brand hostname", async () => {
    const options = await loadAuthOptions();
    const origins = options.trustedOrigins as string[];
    for (const brand of Object.values(BRANDS)) {
      for (const host of brand.hostnames) {
        expect(origins).toEqual(expect.arrayContaining([`https://${host}`, `http://${host}`]));
      }
    }
  });

  it("captures the same options object betterAuth was called with", async () => {
    await loadAuthOptions();
    expect(capturedOptions.current).not.toBeNull();
  });
});

/**
 * Production regression: Better Auth answered every POST from
 * `www.ngoinhanho.com.vn` with 403 `Invalid origin` (sign-in AND
 * request-password-reset), because `trustedOrigins` was built only from
 * `BRANDS[*].hostnames` — and the default brand deliberately carries none, so
 * the sole trusted origin was the apex `baseURL`. Both spellings of a host
 * resolve in DNS, so both must be trusted, whichever one `BETTER_AUTH_URL` names.
 */
describe("trustedOrigins — www ↔ apex counterpart", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  async function originsForBaseUrl(baseUrl: string) {
    vi.resetModules();
    vi.stubEnv("BETTER_AUTH_URL", baseUrl);
    const mod = await import("./auth-server");
    const options = (mod.auth as unknown as { options: Record<string, unknown> }).options;
    return options.trustedOrigins as string[];
  }

  it("trusts www.<apex> when the base URL is the apex domain", async () => {
    const origins = await originsForBaseUrl("https://ngoinhanho.com.vn");
    expect(origins).toEqual(
      expect.arrayContaining(["https://ngoinhanho.com.vn", "https://www.ngoinhanho.com.vn"]),
    );
  });

  it("trusts the apex when the base URL carries the www prefix", async () => {
    const origins = await originsForBaseUrl("https://www.ngoinhanho.com.vn");
    expect(origins).toEqual(
      expect.arrayContaining(["https://www.ngoinhanho.com.vn", "https://ngoinhanho.com.vn"]),
    );
  });

  it("trusts the www counterpart of every brand hostname, port preserved", async () => {
    const origins = await originsForBaseUrl("https://ngoinhanho.com.vn");
    for (const brand of Object.values(BRANDS)) {
      for (const host of brand.hostnames) {
        expect(origins).toEqual(
          expect.arrayContaining([
            `https://www.${host}`,
            `http://www.${host}`,
            `http://www.${host}:3000`,
          ]),
        );
      }
    }
  });

  it("does not stack a second www prefix onto an already-www host", async () => {
    const origins = await originsForBaseUrl("https://www.ngoinhanho.com.vn");
    expect(origins.some((o) => o.includes("www.www."))).toBe(false);
  });
});

describe("env-driven optional providers (Upstash + social)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.doUnmock("@upstash/redis");
    vi.resetModules();
  });

  it("wires Upstash secondary storage + the Google provider when their env is present", async () => {
    vi.resetModules();
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.test");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "tok");
    vi.stubEnv("GOOGLE_CLIENT_ID", "gid");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "gsecret");
    // Microsoft đã gỡ hẳn (D-326): env còn sót cũng KHÔNG được sinh provider.
    vi.stubEnv("MICROSOFT_CLIENT_ID", "mid");
    vi.stubEnv("MICROSOFT_CLIENT_SECRET", "msecret");

    const redisGet = vi.fn().mockResolvedValue("cached");
    const redisSet = vi.fn().mockResolvedValue(undefined);
    const redisDel = vi.fn().mockResolvedValue(undefined);
    vi.doMock("@upstash/redis", () => ({
      Redis: class {
        get = redisGet;
        set = redisSet;
        del = redisDel;
      },
    }));

    const mod = await import("./auth-server");
    const options = (mod.auth as unknown as { options: Record<string, unknown> }).options;

    // rateLimit switches to shared secondary storage; Google wires up, Microsoft never.
    expect((options.rateLimit as { storage: string }).storage).toBe("secondary-storage");
    const social = options.socialProviders as Record<string, unknown>;
    expect(social.google).toBeDefined();
    expect(Object.keys(social)).toEqual(["google"]);

    // Exercise the secondaryStorage adapter (get / set-with-ttl / set-without-ttl / delete).
    const ss = options.secondaryStorage as {
      get: (k: string) => Promise<string | null>;
      set: (k: string, v: string, ttl?: number) => Promise<void>;
      delete: (k: string) => Promise<void>;
    };
    expect(await ss.get("k")).toBe("cached");
    await ss.set("k", "v", 60);
    await ss.set("k", "v");
    await ss.delete("k");
    expect(redisSet).toHaveBeenCalledWith("k", "v", { ex: 60 });
    expect(redisSet).toHaveBeenCalledWith("k", "v");
    expect(redisDel).toHaveBeenCalledWith("k");
  });

  // Better Auth ≥1.7 requires both methods: secondary-storage rate limiting
  // throws without `increment`, and verification tokens are consumed via
  // `getAndDelete`.
  it("exposes the atomic getAndDelete + increment that Better Auth 1.7 requires", async () => {
    vi.resetModules();
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.test");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "tok");
    const store = new Map<string, unknown>([["verification:t1", { value: "u1" }]]);
    const counters = new Map<string, number>();
    const ttls = new Map<string, number>();
    vi.doMock("@upstash/redis", () => ({
      Redis: class {
        get = vi.fn();
        set = vi.fn();
        del = vi.fn();
        getdel = vi.fn(async (key: string) => {
          const value = store.get(key) ?? null;
          store.delete(key);
          return value;
        });
        // Emulates the Lua script: INCR, and EXPIRE only when the key is new.
        eval = vi.fn(async (_script: string, keys: string[], args: [number]) => {
          const next = (counters.get(keys[0]) ?? 0) + 1;
          counters.set(keys[0], next);
          if (next === 1) ttls.set(keys[0], args[0]);
          return next;
        });
      },
    }));

    const mod = await import("./auth-server");
    const options = (mod.auth as unknown as { options: Record<string, unknown> }).options;
    const ss = options.secondaryStorage as {
      getAndDelete: (k: string) => Promise<unknown>;
      increment: (k: string, ttl: number) => Promise<number>;
    };

    expect(await ss.getAndDelete("verification:t1")).toEqual({ value: "u1" });
    // Single use: the second consume finds nothing.
    expect(await ss.getAndDelete("verification:t1")).toBeNull();

    expect(await ss.increment("rl:/sign-in/email", 60)).toBe(1);
    expect(await ss.increment("rl:/sign-in/email", 60)).toBe(2);
    expect(ttls.get("rl:/sign-in/email")).toBe(60);
  });

  it("returns null from secondary get when redis has no value", async () => {
    vi.resetModules();
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.test");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "tok");
    vi.doMock("@upstash/redis", () => ({
      Redis: class {
        get = vi.fn().mockResolvedValue(null);
        set = vi.fn();
        del = vi.fn();
      },
    }));

    const mod = await import("./auth-server");
    const options = (mod.auth as unknown as { options: Record<string, unknown> }).options;
    const ss = options.secondaryStorage as { get: (k: string) => Promise<string | null> };
    expect(await ss.get("missing")).toBeNull();
  });
});

describe("hardening wave 4 (W1/W2)", () => {
  it("does not register the expo plugin", async () => {
    const options = await loadAuthOptions();
    const plugins = options.plugins as Array<{ id?: string }>;
    expect(Array.isArray(plugins)).toBe(true);
    expect(plugins.some((p) => p.id === "expo")).toBe(false);
    expect(plugins.some((p) => p.id === "one-time-token")).toBe(false);
    expect(plugins.some((p) => p.id === "device-link-claim")).toBe(true);
  });

  it("revokes other sessions on password reset", async () => {
    const options = await loadAuthOptions();
    const emailAndPassword = options.emailAndPassword as {
      revokeSessionsOnPasswordReset?: boolean;
    };
    expect(emailAndPassword.revokeSessionsOnPasswordReset).toBe(true);
  });
});

describe("emailAndPassword.onPasswordReset — reset proves mailbox ownership (H4 / D-464)", () => {
  async function loadHook() {
    const options = await loadAuthOptions();
    return (
      options.emailAndPassword as {
        onPasswordReset: (data: { user: { id: string; emailVerified: boolean } }) => Promise<void>;
      }
    ).onPasswordReset;
  }

  it("onPasswordReset verifies an unverified email", async () => {
    const onPasswordReset = await loadHook();

    await onPasswordReset({ user: { id: "u1", emailVerified: false } });

    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: { emailVerified: true },
    });
  });

  it("onPasswordReset does nothing for an already verified user", async () => {
    const onPasswordReset = await loadHook();

    await onPasswordReset({ user: { id: "u1", emailVerified: true } });

    expect(prismaMock.user.update).not.toHaveBeenCalled();
    expect(prismaMock.user.updateMany).toHaveBeenCalledWith({
      where: { id: "u1", mustChangePassword: true },
      data: { mustChangePassword: false, tempPasswordExpiresAt: null },
    });
  });

  it("onPasswordReset clears mustChangePassword and tempPasswordExpiresAt via updateMany", async () => {
    const onPasswordReset = await loadHook();
    await onPasswordReset({ user: { id: "u1", emailVerified: false } });
    expect(prismaMock.user.updateMany).toHaveBeenCalledWith({
      where: { id: "u1", mustChangePassword: true },
      data: { mustChangePassword: false, tempPasswordExpiresAt: null },
    });
  });
});

describe("databaseHooks.session.create.before — temp password check (D-474)", () => {
  async function loadBeforeHook() {
    const options = await loadAuthOptions();
    return (
      options.databaseHooks as {
        session: {
          create: {
            before: (
              session: { userId: string; impersonatedBy?: string | null },
              ctx?: { path?: string },
            ) => Promise<unknown>;
          };
        };
      }
    ).session.create.before;
  }

  it("returns { data: { forcePasswordChange: true } } when password sign-in has active temp password", async () => {
    const before = await loadBeforeHook();
    prismaMock.user.findUnique.mockResolvedValue({
      mustChangePassword: true,
      tempPasswordExpiresAt: new Date(Date.now() + 86_400_000),
      isDemo: false,
    });

    const res = await before({ userId: "u1" }, { path: "/sign-in/email" });
    expect(res).toEqual({ data: { forcePasswordChange: true } });
    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
      where: { id: "u1" },
      select: { mustChangePassword: true, tempPasswordExpiresAt: true, isDemo: true },
    });
  });

  it("throws FORBIDDEN TEMP_PASSWORD_EXPIRED when temp password is expired", async () => {
    const before = await loadBeforeHook();
    prismaMock.user.findUnique.mockResolvedValue({
      mustChangePassword: true,
      tempPasswordExpiresAt: new Date(Date.now() - 1_000),
      isDemo: false,
    });

    await expect(before({ userId: "u1" }, { path: "/sign-in/email" })).rejects.toMatchObject({
      status: "FORBIDDEN",
      body: { code: "TEMP_PASSWORD_EXPIRED", message: "TEMP_PASSWORD_EXPIRED" },
    });
  });

  it("returns undefined without flagging when mustChangePassword is false", async () => {
    const before = await loadBeforeHook();
    prismaMock.user.findUnique.mockResolvedValue({
      mustChangePassword: false,
      tempPasswordExpiresAt: null,
      isDemo: false,
    });

    const res = await before({ userId: "u1" }, { path: "/sign-in/email" });
    expect(res).toBeUndefined();
  });

  it("skips DB lookup and returns undefined for non-password paths and impersonation", async () => {
    const before = await loadBeforeHook();

    expect(await before({ userId: "u1" }, { path: "/callback/google" })).toBeUndefined();
    expect(await before({ userId: "u1" }, { path: "/magic-link/verify" })).toBeUndefined();
    expect(
      await before({ userId: "u1", impersonatedBy: "admin-1" }, { path: "/sign-in/email" }),
    ).toBeUndefined();
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
  });

  it("treats /verify-email (password-backed verification, D-466) as password login: flags active temp password", async () => {
    const before = await loadBeforeHook();
    prismaMock.user.findUnique.mockResolvedValue({
      mustChangePassword: true,
      tempPasswordExpiresAt: new Date(Date.now() + 86_400_000),
      isDemo: false,
    });

    const res = await before({ userId: "u1" }, { path: "/verify-email" });
    expect(res).toEqual({ data: { forcePasswordChange: true } });
  });

  it("treats /verify-email as password login: throws TEMP_PASSWORD_EXPIRED when expired", async () => {
    const before = await loadBeforeHook();
    prismaMock.user.findUnique.mockResolvedValue({
      mustChangePassword: true,
      tempPasswordExpiresAt: new Date(Date.now() - 1_000),
      isDemo: false,
    });

    await expect(before({ userId: "u1" }, { path: "/verify-email" })).rejects.toMatchObject({
      status: "FORBIDDEN",
      body: { code: "TEMP_PASSWORD_EXPIRED", message: "TEMP_PASSWORD_EXPIRED" },
    });
  });
});

describe("DISABLED_AUTH_PATHS (#114, #100, #109)", () => {
  // Real HTTP methods from node_modules/better-auth/dist/plugins/admin/routes.mjs
  // and dist/api/routes/update-user.mjs — using POST on a GET route would return
  // 404 from method mismatch even without `disabledPaths`.
  const EXPECTED_DISABLED_ENDPOINTS = [
    ["/admin/ban-user", "POST"],
    ["/admin/create-user", "POST"],
    ["/admin/get-user", "GET"],
    ["/admin/has-permission", "POST"],
    ["/admin/list-user-sessions", "POST"],
    ["/admin/list-users", "GET"],
    ["/admin/remove-user", "POST"],
    ["/admin/revoke-user-session", "POST"],
    ["/admin/revoke-user-sessions", "POST"],
    ["/admin/set-role", "POST"],
    ["/admin/set-user-password", "POST"],
    ["/admin/unban-user", "POST"],
    ["/admin/update-user", "POST"],
    ["/change-password", "POST"],
    ["/update-user", "POST"],
  ] as const;
  const EXPECTED_DISABLED_PATHS = EXPECTED_DISABLED_ENDPOINTS.map(([path]) => path);

  async function buildRealAuthHandler() {
    vi.resetModules();
    const { betterAuth: realBetterAuth } =
      await vi.importActual<typeof import("better-auth")>("better-auth");
    const mod = await import("./auth-server");
    const opts = capturedOptions.current;
    const realAuth = realBetterAuth({
      ...opts,
      secret: opts.secret ?? "test-secret-for-real-handler-0123456789abcdef",
    });
    const baseURL = (opts.baseURL as string) ?? "http://localhost:3000";
    return {
      realAuth,
      baseURL,
      DISABLED_AUTH_PATHS: (mod as Record<string, unknown>).DISABLED_AUTH_PATHS,
    };
  }

  function sendAuth(baseURL: string, path: string, method: "GET" | "POST" = "POST") {
    return new Request(`${baseURL}/api/auth${path}`, {
      method,
      ...(method === "POST"
        ? {
            body: "{}",
            headers: {
              "content-type": "application/json",
              origin: baseURL,
            },
          }
        : {
            headers: { origin: baseURL },
          }),
    });
  }

  it.each(EXPECTED_DISABLED_ENDPOINTS)(
    "returns 404 for disabled path %s (%s)",
    async (path, method) => {
      const { realAuth, baseURL } = await buildRealAuthHandler();
      const res = await realAuth.handler(sendAuth(baseURL, path, method));
      expect(res.status).toBe(404);
    },
  );

  it("keeps /admin/impersonate-user and /admin/stop-impersonating enabled (!== 404)", async () => {
    const { realAuth, baseURL } = await buildRealAuthHandler();
    const resImpersonate = await realAuth.handler(sendAuth(baseURL, "/admin/impersonate-user"));
    const resStop = await realAuth.handler(sendAuth(baseURL, "/admin/stop-impersonating"));
    expect(resImpersonate.status).not.toBe(404);
    expect(resStop.status).not.toBe(404);
  });

  it("keeps /sign-in/email enabled (!== 404)", async () => {
    const { realAuth, baseURL } = await buildRealAuthHandler();
    const res = await realAuth.handler(sendAuth(baseURL, "/sign-in/email"));
    expect(res.status).not.toBe(404);
  });

  it("pins DISABLED_AUTH_PATHS to 15 unique paths", async () => {
    const { DISABLED_AUTH_PATHS } = await buildRealAuthHandler();
    expect(DISABLED_AUTH_PATHS).toEqual(EXPECTED_DISABLED_PATHS);
    expect(DISABLED_AUTH_PATHS).toHaveLength(15);
    expect(new Set(DISABLED_AUTH_PATHS as readonly string[]).size).toBe(15);
  });

  it("matches every realAuth.api /admin/* path except impersonation endpoints", async () => {
    const { realAuth, DISABLED_AUTH_PATHS } = await buildRealAuthHandler();
    const IMPERSONATION_PATHS = new Set(["/admin/impersonate-user", "/admin/stop-impersonating"]);
    const apiAdminPaths = Object.values(realAuth.api)
      .map((fn) => (fn as { path?: string }).path)
      .filter((p): p is string => typeof p === "string" && p.startsWith("/admin/"))
      .filter((p) => !IMPERSONATION_PATHS.has(p))
      .sort();
    const disabledAdminPaths = (DISABLED_AUTH_PATHS as readonly string[])
      .filter((p) => p.startsWith("/admin/"))
      .slice()
      .sort();

    expect(disabledAdminPaths).toEqual(apiAdminPaths);
  });
});

describe("User.additionalFields.themeOverrides (Theme 2.0 step 5 review)", () => {
  it("declares themeOverrides without defaultValue so Better Auth Prisma adapter stores SQL NULL", () => {
    const field = capturedOptions.current.user.additionalFields.themeOverrides;
    expect(field).toEqual({ type: "json", required: false, input: false });
    expect(field.defaultValue).toBeUndefined();
  });
});
