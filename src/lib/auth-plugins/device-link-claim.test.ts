import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

const { mockSetSessionCookie } = vi.hoisted(() => ({
  mockSetSessionCookie: vi.fn(),
}));
vi.mock("better-auth/cookies", () => ({
  setSessionCookie: mockSetSessionCookie,
}));

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    deviceLoginRequest: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import {
  claimDeviceLink,
  deviceLinkClaim,
  handleDeviceLinkClaim,
  type ClaimDeps,
  type DeviceLinkClaimContext,
} from "./device-link-claim";
import { pollCookieName } from "@/lib/device-link";

describe("claimDeviceLink core logic", () => {
  const now = new Date("2026-11-22T00:00:00.000Z");
  const future = new Date("2026-11-22T00:05:00.000Z");
  const past = new Date("2026-11-21T23:55:00.000Z");

  function createBaseDeps() {
    const calls: string[] = [];
    const consumeCount = { value: 1 };

    const findRequest = vi.fn<ClaimDeps["findRequest"]>(async (_requestId: string) => ({
      status: "APPROVED",
      pollSecret: "correct-secret-123",
      approvedById: "user-approver-1",
      expiresAt: future,
    }));

    const consume = vi.fn<ClaimDeps["consume"]>(async (_requestId: string, _n: Date) => {
      calls.push("consume");
      return consumeCount.value;
    });

    const findUser = vi.fn<ClaimDeps["findUser"]>(async (userId: string) => ({
      id: userId,
      email: "approver@example.com",
      emailVerified: true,
      name: "Approver",
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    const createSessionFor = vi.fn<ClaimDeps["createSessionFor"]>(async (_user) => {
      calls.push("createSessionFor");
    });

    const deps: ClaimDeps = {
      findRequest,
      consume,
      findUser,
      createSessionFor,
    };

    return { deps, calls, consumeCount, findRequest, consume, findUser, createSessionFor };
  }

  it("approved + right secret ⇒ ok, consume before createSessionFor", async () => {
    const { deps, calls } = createBaseDeps();

    const res = await claimDeviceLink("req-1", "correct-secret-123", now, deps);

    expect(res).toBe("ok");
    expect(calls).toEqual(["consume", "createSessionFor"]);
    expect(deps.consume).toHaveBeenCalledWith("req-1", now);
    expect(deps.findUser).toHaveBeenCalledWith("user-approver-1");
    expect(deps.createSessionFor).toHaveBeenCalledWith(
      expect.objectContaining({ id: "user-approver-1" }),
    );
  });

  it("wrong secret ⇒ invalid, nothing consumed", async () => {
    const { deps, calls } = createBaseDeps();

    const res = await claimDeviceLink("req-1", "wrong-secret-999", now, deps);

    expect(res).toBe("invalid");
    expect(calls).toEqual([]);
    expect(deps.consume).not.toHaveBeenCalled();
    expect(deps.createSessionFor).not.toHaveBeenCalled();
  });

  it("missing cookie ⇒ invalid", async () => {
    const { deps, calls } = createBaseDeps();

    const res = await claimDeviceLink("req-1", undefined, now, deps);

    expect(res).toBe("invalid");
    expect(calls).toEqual([]);
    expect(deps.consume).not.toHaveBeenCalled();
    expect(deps.createSessionFor).not.toHaveBeenCalled();
  });

  it("PENDING ⇒ invalid", async () => {
    const { deps, findRequest } = createBaseDeps();
    findRequest.mockResolvedValue({
      status: "PENDING",
      pollSecret: "correct-secret-123",
      approvedById: null,
      expiresAt: future,
    });

    const res = await claimDeviceLink("req-1", "correct-secret-123", now, deps);

    expect(res).toBe("invalid");
    expect(deps.consume).not.toHaveBeenCalled();
    expect(deps.createSessionFor).not.toHaveBeenCalled();
  });

  it("CONSUMED ⇒ invalid", async () => {
    const { deps, findRequest } = createBaseDeps();
    findRequest.mockResolvedValue({
      status: "CONSUMED",
      pollSecret: "correct-secret-123",
      approvedById: "user-approver-1",
      expiresAt: future,
    });

    const res = await claimDeviceLink("req-1", "correct-secret-123", now, deps);

    expect(res).toBe("invalid");
    expect(deps.consume).not.toHaveBeenCalled();
    expect(deps.createSessionFor).not.toHaveBeenCalled();
  });

  it("APPROVED but expired ⇒ invalid, nothing consumed", async () => {
    const { deps, findRequest } = createBaseDeps();
    findRequest.mockResolvedValue({
      status: "APPROVED",
      pollSecret: "correct-secret-123",
      approvedById: "user-approver-1",
      expiresAt: past,
    });

    const res = await claimDeviceLink("req-1", "correct-secret-123", now, deps);

    expect(res).toBe("invalid");
    expect(deps.consume).not.toHaveBeenCalled();
    expect(deps.createSessionFor).not.toHaveBeenCalled();
  });

  it("unknown request ⇒ invalid", async () => {
    const { deps, findRequest } = createBaseDeps();
    findRequest.mockResolvedValue(null);

    const res = await claimDeviceLink("non-existent", "correct-secret-123", now, deps);

    expect(res).toBe("invalid");
    expect(deps.consume).not.toHaveBeenCalled();
    expect(deps.createSessionFor).not.toHaveBeenCalled();
  });

  it("lost the race (consume returns 0) ⇒ invalid and no session", async () => {
    const { deps, consumeCount } = createBaseDeps();
    consumeCount.value = 0; // another claimant claimed it first

    const res = await claimDeviceLink("req-1", "correct-secret-123", now, deps);

    expect(res).toBe("invalid");
    expect(deps.consume).toHaveBeenCalledOnce();
    expect(deps.createSessionFor).not.toHaveBeenCalled();
  });

  it("two concurrent claims ⇒ exactly one ok", async () => {
    const { deps, consume } = createBaseDeps();
    let claimed = false;
    consume.mockImplementation(async (_requestId: string, _n: Date) => {
      if (!claimed) {
        claimed = true;
        return 1;
      }
      return 0;
    });

    const [res1, res2] = await Promise.all([
      claimDeviceLink("req-1", "correct-secret-123", now, deps),
      claimDeviceLink("req-1", "correct-secret-123", now, deps),
    ]);

    const results = [res1, res2].sort();
    expect(results).toEqual(["invalid", "ok"]);
    expect(deps.createSessionFor).toHaveBeenCalledOnce();
  });

  it("approver deleted ⇒ invalid", async () => {
    const { deps, findUser } = createBaseDeps();
    findUser.mockResolvedValue(null);

    const res = await claimDeviceLink("req-1", "correct-secret-123", now, deps);

    expect(res).toBe("invalid");
    expect(deps.consume).toHaveBeenCalledOnce();
    expect(deps.createSessionFor).not.toHaveBeenCalled();
  });
});

describe("deviceLinkClaim plugin registration", () => {
  it("plugin registers POST /device-link/claim", () => {
    const plugin = deviceLinkClaim();
    expect(plugin.id).toBe("device-link-claim");
    expect(plugin.endpoints.deviceLinkClaim.path).toBe("/device-link/claim");
    expect(plugin.endpoints.deviceLinkClaim.options.method).toBe("POST");
  });
});

describe("handleDeviceLinkClaim endpoint handler", () => {
  const future = new Date("2999-01-01T00:00:00.000Z");

  beforeEach(() => {
    vi.clearAllMocks();
  });

  function makeFakeCtx(options: { requestId?: string; cookieValue?: string }): {
    ctx: DeviceLinkClaimContext;
    findUserById: ReturnType<typeof vi.fn>;
    createSession: ReturnType<typeof vi.fn>;
    setCookie: ReturnType<typeof vi.fn>;
  } {
    const requestId = options.requestId ?? "req-1";
    const cookieName = pollCookieName(requestId);
    const findUserById = vi.fn().mockResolvedValue({
      id: "u-approver",
      email: "approver@test.dev",
      name: "Approver",
    });
    const createSession = vi.fn().mockResolvedValue({
      id: "s-123",
      userId: "u-approver",
      token: "tok-123",
    });
    const setCookie = vi.fn();
    const getCookie = vi.fn().mockImplementation((name: string) => {
      if (name === cookieName) return options.cookieValue ?? "correct-secret";
      return null;
    });

    const ctx = {
      body: { requestId },
      getCookie,
      setCookie,
      json: vi.fn(<T>(data: T) => data),
      context: {
        internalAdapter: {
          findUserById,
          createSession,
        },
      },
    } as unknown as DeviceLinkClaimContext;

    return { ctx, findUserById, createSession, setCookie };
  }

  it("with the right poll cookie ⇒ internalAdapter.createSession called once, setSessionCookie called, poll cookie cleared, returns { ok: true }", async () => {
    const { ctx, createSession, setCookie } = makeFakeCtx({
      requestId: "req-1",
      cookieValue: "correct-secret",
    });

    mockPrisma.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "APPROVED",
      pollSecret: "correct-secret",
      approvedById: "u-approver",
      expiresAt: future,
    });
    mockPrisma.deviceLoginRequest.updateMany.mockResolvedValue({ count: 1 });

    const result = await handleDeviceLinkClaim(ctx);

    expect(result).toEqual({ ok: true });
    expect(createSession).toHaveBeenCalledWith("u-approver");
    expect(createSession).toHaveBeenCalledOnce();
    expect(mockSetSessionCookie).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({
        session: expect.objectContaining({ id: "s-123", userId: "u-approver" }),
        user: expect.objectContaining({ id: "u-approver" }),
      }),
    );
    expect(setCookie).toHaveBeenCalledWith(pollCookieName("req-1"), "", {
      path: "/api/auth/device-link",
      maxAge: 0,
    });
  });

  it("invalid ⇒ throws BAD_REQUEST device_link_invalid and creates no session", async () => {
    const { ctx, createSession } = makeFakeCtx({
      requestId: "req-1",
      cookieValue: "wrong-secret",
    });

    mockPrisma.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "APPROVED",
      pollSecret: "correct-secret",
      approvedById: "u-approver",
      expiresAt: future,
    });

    await expect(handleDeviceLinkClaim(ctx)).rejects.toMatchObject({
      status: "BAD_REQUEST",
      message: "device_link_invalid",
    });

    expect(createSession).not.toHaveBeenCalled();
    expect(mockSetSessionCookie).not.toHaveBeenCalled();
  });

  it("createSession returning null ⇒ error, no cookie", async () => {
    const { ctx, createSession, setCookie } = makeFakeCtx({
      requestId: "req-1",
      cookieValue: "correct-secret",
    });

    mockPrisma.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "APPROVED",
      pollSecret: "correct-secret",
      approvedById: "u-approver",
      expiresAt: future,
    });
    mockPrisma.deviceLoginRequest.updateMany.mockResolvedValue({ count: 1 });
    createSession.mockResolvedValue(null);

    await expect(handleDeviceLinkClaim(ctx)).rejects.toThrow("Failed to create session");

    expect(mockSetSessionCookie).not.toHaveBeenCalled();
    expect(setCookie).not.toHaveBeenCalled();
  });
});
