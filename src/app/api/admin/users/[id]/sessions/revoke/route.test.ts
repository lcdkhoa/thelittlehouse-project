import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../../test/prisma-mock";

/**
 * Tests for POST /api/admin/users/[id]/sessions/revoke — revoke one of a user's
 * sessions by sessionId, verified against `{id}`'s own session list.
 * Mocks prisma, auth, the Better Auth server API, and the audit seam.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(
      public status: 401 | 403,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  return { AuthError, requireAdmin: vi.fn() };
});

vi.mock("@/lib/auth-server", () => ({
  auth: {
    api: {
      listUserSessions: vi.fn(),
      revokeUserSession: vi.fn(),
    },
  },
}));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { logAdminAction } from "@/lib/admin-audit";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedListSessions = vi.mocked(auth.api.listUserSessions);
const mockedRevoke = vi.mocked(auth.api.revokeUserSession);
const mockedAudit = vi.mocked(logAdminAction);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "u-target" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
});

describe("POST /api/admin/users/[id]/sessions/revoke", () => {
  it("revokes the session matching sessionId for the target user and audits", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ email: "t@x.com" });
    mockedListSessions.mockResolvedValue({
      sessions: [
        { id: "sess-1", token: "secret-tok-1" },
        { id: "sess-2", token: "secret-tok-2" },
      ],
    } as never);

    const res = await POST(makeReq({ sessionId: "sess-1" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ id: "u-target", revoked: true });
    expect(mockedListSessions).toHaveBeenCalledWith(
      expect.objectContaining({ body: { userId: "u-target" } }),
    );
    expect(mockedRevoke).toHaveBeenCalledWith(
      expect.objectContaining({ body: { sessionToken: "secret-tok-1" } }),
    );
    expect(mockedAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "sessions.revoke",
        targetId: "u-target",
        detail: { sessionId: "sess-1" },
      }),
    );
  });

  it("returns 404 and revokes nothing when sessionId does not belong to {id}", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ email: "t@x.com" });
    mockedListSessions.mockResolvedValue({
      sessions: [{ id: "sess-other", token: "secret-tok-other" }],
    } as never);

    const res = await POST(makeReq({ sessionId: "foreign-sess-id" }), params);
    expect(res.status).toBe(404);
    expect(mockedRevoke).not.toHaveBeenCalled();
    expect(mockedAudit).not.toHaveBeenCalled();
  });

  it("returns 400 when sessionId is missing or over 200 chars (zod)", async () => {
    const resMissing = await POST(makeReq({}), params);
    expect(resMissing.status).toBe(400);

    const resTooLong = await POST(makeReq({ sessionId: "a".repeat(201) }), params);
    expect(resTooLong.status).toBe(400);
    expect(mockedRevoke).not.toHaveBeenCalled();
  });

  it("returns 404 when the target user is missing", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await POST(makeReq({ sessionId: "sess-1" }), params);
    expect(res.status).toBe(404);
    expect(mockedRevoke).not.toHaveBeenCalled();
    expect(mockedAudit).not.toHaveBeenCalled();
  });

  it("maps 401 (signed out) and 403 (non-admin) from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValueOnce(new AuthError(401, "Unauthorized"));
    const res401 = await POST(makeReq({ sessionId: "sess-1" }), params);
    expect(res401.status).toBe(401);

    mockedRequireAdmin.mockRejectedValueOnce(new AuthError(403, "Forbidden"));
    const res403 = await POST(makeReq({ sessionId: "sess-1" }), params);
    expect(res403.status).toBe(403);
  });

  it("fails closed when listUserSessions rejects: non-2xx, nothing revoked, no audit", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ email: "t@x.com" });
    mockedListSessions.mockRejectedValueOnce(new Error("Redis unavailable"));

    const res = await POST(makeReq({ sessionId: "sess-1" }), params);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(mockedRevoke).not.toHaveBeenCalled();
    expect(mockedAudit).not.toHaveBeenCalled();
  });
});
