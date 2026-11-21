import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { claimDeviceLink, deviceLinkClaim, type ClaimDeps } from "./device-link-claim";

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
