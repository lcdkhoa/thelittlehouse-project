import { NextRequest } from "next/server";
import { SignJWT } from "jose";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for POST /api/account/verify-email — the token proves mailbox ownership,
 * the password proves the caller owns the sign-up account. Better Auth's
 * context/API and the rate limiter are mocked; JWTs are real, signed with the
 * secret the mocked context exposes.
 */

const SECRET = "test-secret-0123456789";

const mocks = vi.hoisted(() => ({
  findUserByEmail: vi.fn(),
  passwordVerify: vi.fn(),
  verifyEmail: vi.fn(),
  enforceRateLimit: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

vi.mock("@/lib/auth-server", () => ({
  auth: {
    $context: Promise.resolve({
      secret: "test-secret-0123456789",
      internalAdapter: { findUserByEmail: mocks.findUserByEmail },
      password: { verify: mocks.passwordVerify },
    }),
    api: { verifyEmail: mocks.verifyEmail },
  },
}));

vi.mock("@/lib/rate-limit", async () => {
  const actual = await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit");
  return { ...actual, enforceRateLimit: mocks.enforceRateLimit };
});

import { POST } from "./route";
import { RateLimitError } from "@/lib/rate-limit";

const KEY = new TextEncoder().encode(SECRET);
const OTHER_KEY = new TextEncoder().encode("another-secret-0123456789");
const SESSION_COOKIE = "better-auth.session_token=abc; Path=/; HttpOnly";

async function makeToken(
  payload: Record<string, unknown>,
  opts: { expirationTime?: string | number; secret?: Uint8Array } = {},
) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime(opts.expirationTime ?? "1h")
    .sign(opts.secret ?? KEY);
}

function makeReq(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest("http://localhost/api/account/verify-email", {
    method: "POST",
    body: JSON.stringify(body),
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.7",
      ...headers,
    },
  });
}

function baOk(cookie = SESSION_COOKIE) {
  return new Response("{}", { status: 200, headers: [["set-cookie", cookie]] });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.enforceRateLimit.mockResolvedValue(undefined);
  mocks.findUserByEmail.mockResolvedValue({
    user: { id: "u1", email: "an@x.com", emailVerified: false },
    accounts: [{ providerId: "credential", password: "hashed-password" }],
  });
  mocks.passwordVerify.mockResolvedValue(true);
  mocks.verifyEmail.mockResolvedValue(baOk());
});

describe("POST /api/account/verify-email", () => {
  it("verifies the email, returns next and copies the session cookie", async () => {
    const token = await makeToken({ email: "an@x.com" });

    const res = await POST(makeReq({ token, password: "correct-horse" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { next: "/" } });
    expect(res.headers.get("set-cookie")).toContain("better-auth.session_token");

    expect(mocks.verifyEmail).toHaveBeenCalledTimes(1);
    expect(mocks.verifyEmail.mock.calls[0][0]).toMatchObject({
      query: { token },
      asResponse: true,
    });
    expect(mocks.verifyEmail.mock.calls[0][0].headers).toBeInstanceOf(Headers);
  });

  it("keeps a safe next and falls back to / for an off-site one", async () => {
    const token = await makeToken({ email: "an@x.com" });
    const ok = await POST(makeReq({ token, password: "pw", next: "/courses/abc/learn?share=t" }));
    expect((await ok.json()).data.next).toBe("/courses/abc/learn?share=t");

    const token2 = await makeToken({ email: "an@x.com" });
    const evil = await POST(makeReq({ token: token2, password: "pw", next: "//evil.com" }));
    expect((await evil.json()).data.next).toBe("/");
  });

  it("rejects a wrong password without verifying the email", async () => {
    mocks.passwordVerify.mockResolvedValue(false);
    const token = await makeToken({ email: "an@x.com" });

    const res = await POST(makeReq({ token, password: "nope" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("VERIFY_PASSWORD_WRONG");
    expect(body.field).toBe("password");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(mocks.verifyEmail).not.toHaveBeenCalled();
  });

  it("rejects an account that has no credential password", async () => {
    mocks.findUserByEmail.mockResolvedValue({
      user: { id: "u1", email: "an@x.com", emailVerified: false },
      accounts: [{ providerId: "google", password: null }],
    });
    const token = await makeToken({ email: "an@x.com" });

    const res = await POST(makeReq({ token, password: "any" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("VERIFY_PASSWORD_WRONG");
    expect(body.field).toBe("password");
    expect(mocks.passwordVerify).not.toHaveBeenCalled();
    expect(mocks.verifyEmail).not.toHaveBeenCalled();
  });

  it("rejects expired, forged, email-less and change-email tokens", async () => {
    const expired = await makeToken(
      { email: "an@x.com" },
      { expirationTime: Math.floor(Date.now() / 1000) - 10 },
    );
    const forged = await makeToken({ email: "an@x.com" }, { secret: OTHER_KEY });
    const emailLess = await makeToken({ sub: "u1" });
    const changeEmail = await makeToken({ email: "an@x.com", updateTo: "new@x.com" });

    const cases = [
      { label: "expired", token: expired },
      { label: "forged", token: forged },
      { label: "no email", token: emailLess },
      { label: "change-email", token: changeEmail },
    ];

    for (const { label, token } of cases) {
      const res = await POST(makeReq({ token, password: "pw" }));
      const body = await res.json();
      expect(res.status, label).toBe(400);
      expect(body.error, label).toBe("VERIFY_LINK_INVALID");
    }

    expect(mocks.findUserByEmail).not.toHaveBeenCalled();
    expect(mocks.verifyEmail).not.toHaveBeenCalled();
  });

  it("rejects a token that matches no user", async () => {
    mocks.findUserByEmail.mockResolvedValue(null);
    const token = await makeToken({ email: "ghost@x.com" });

    const res = await POST(makeReq({ token, password: "pw" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("VERIFY_LINK_INVALID");
    expect(mocks.verifyEmail).not.toHaveBeenCalled();
  });

  it("reports an already verified email without verifying again", async () => {
    mocks.findUserByEmail.mockResolvedValue({
      user: { id: "u1", email: "an@x.com", emailVerified: true },
      accounts: [{ providerId: "credential", password: "hashed-password" }],
    });
    const token = await makeToken({ email: "an@x.com" });

    const res = await POST(makeReq({ token, password: "pw" }));
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.error).toBe("ALREADY_VERIFIED");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(mocks.verifyEmail).not.toHaveBeenCalled();
  });

  it("looks the user up by the token email, with accounts", async () => {
    const token = await makeToken({ email: "an@x.com" });
    await POST(makeReq({ token, password: "pw" }));

    expect(mocks.findUserByEmail).toHaveBeenCalledWith("an@x.com", { includeAccounts: true });
  });

  it("forwards only the audit headers, and only the device cookie", async () => {
    const token = await makeToken({ email: "an@x.com" });

    const res = await POST(
      makeReq(
        { token, password: "pw" },
        {
          "user-agent": "UA1",
          "x-forwarded-for": "1.2.3.4",
          cookie: "better-auth.session_token=OTHER; lh_did=dev-1",
        },
      ),
    );
    expect(res.status).toBe(200);

    const headers = mocks.verifyEmail.mock.calls[0][0].headers as Headers;
    expect(headers).toBeInstanceOf(Headers);
    expect(headers.get("user-agent")).toBe("UA1");
    expect(headers.get("x-forwarded-for")).toBe("1.2.3.4");
    expect(headers.get("cookie")).toBe("lh_did=dev-1");
    // The session cookie of another signed-in account is never forwarded.
    expect(headers.get("cookie")).not.toContain("better-auth.session_token");
  });

  it("omits the cookie header when the request carries no device cookie", async () => {
    const token = await makeToken({ email: "an@x.com" });

    await POST(makeReq({ token, password: "pw" }));

    const headers = mocks.verifyEmail.mock.calls[0][0].headers as Headers;
    expect(headers.get("cookie")).toBeNull();
  });

  it("applies the IP then the email bucket with the documented budgets", async () => {
    const token = await makeToken({ email: "an@x.com" });
    await POST(makeReq({ token, password: "pw" }));

    expect(mocks.enforceRateLimit).toHaveBeenNthCalledWith(1, expect.any(String), {
      name: "verify-email-ip",
      limit: 30,
      windowSec: 900,
    });
    expect(mocks.enforceRateLimit).toHaveBeenNthCalledWith(2, "an@x.com", {
      name: "verify-email-email",
      limit: 5,
      windowSec: 900,
    });
  });

  it("429s on the IP bucket before any token work", async () => {
    mocks.enforceRateLimit.mockRejectedValueOnce(new RateLimitError());
    const token = await makeToken({ email: "an@x.com" });

    const res = await POST(makeReq({ token, password: "pw" }));

    expect(res.status).toBe(429);
    expect(mocks.findUserByEmail).not.toHaveBeenCalled();
    expect(mocks.verifyEmail).not.toHaveBeenCalled();
  });

  it("429s on the email bucket before checking the password", async () => {
    mocks.enforceRateLimit
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new RateLimitError());
    const token = await makeToken({ email: "an@x.com" });

    const res = await POST(makeReq({ token, password: "pw" }));

    expect(res.status).toBe(429);
    expect(mocks.passwordVerify).not.toHaveBeenCalled();
  });

  it("requires a password in the body", async () => {
    const res = await POST(makeReq({ token: "any-token" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("errors.validation");
    expect(body.fields).toHaveProperty("password");
    expect(mocks.enforceRateLimit).not.toHaveBeenCalled();
  });

  it("rejects oversized token (>4096), password (>128), or next (>2048) with 400 before rate-limit or JWT work", async () => {
    const rToken = await POST(makeReq({ token: "t".repeat(4097), password: "pw" }));
    expect(rToken.status).toBe(400);
    expect((await rToken.json()).fields).toHaveProperty("token");

    const rPass = await POST(makeReq({ token: "tok", password: "p".repeat(129) }));
    expect(rPass.status).toBe(400);
    expect((await rPass.json()).fields).toHaveProperty("password");

    const rNext = await POST(
      makeReq({ token: "tok", password: "pw", next: "/" + "x".repeat(2048) }),
    );
    expect(rNext.status).toBe(400);
    expect((await rNext.json()).fields).toHaveProperty("next");

    expect(mocks.enforceRateLimit).not.toHaveBeenCalled();
    expect(mocks.findUserByEmail).not.toHaveBeenCalled();
    expect(mocks.verifyEmail).not.toHaveBeenCalled();
  });

  it("rejects when Better Auth refuses the token", async () => {
    mocks.verifyEmail.mockResolvedValue(new Response("{}", { status: 400 }));
    const token = await makeToken({ email: "an@x.com" });

    const res = await POST(makeReq({ token, password: "pw" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("VERIFY_LINK_INVALID");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("propagates 403 TEMP_PASSWORD_EXPIRED when Better Auth rejects session creation due to expired temp password", async () => {
    mocks.verifyEmail.mockResolvedValue(
      Response.json(
        { code: "TEMP_PASSWORD_EXPIRED", message: "TEMP_PASSWORD_EXPIRED" },
        { status: 403 },
      ),
    );
    const token = await makeToken({ email: "an@x.com" });

    const res = await POST(makeReq({ token, password: "pw" }));
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.error).toBe("TEMP_PASSWORD_EXPIRED");
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});
