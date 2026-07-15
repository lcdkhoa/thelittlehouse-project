import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { logAdminAction } from "./admin-audit";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("logAdminAction", () => {
  it("writes a row with the actor, resource, action and defaults for optional fields", async () => {
    prismaMock.adminAuditLog.create.mockResolvedValue({});

    await logAdminAction({
      actor: { id: "u1", email: "a@b.com" },
      action: "user.ban",
      resource: "user",
    });

    expect(prismaMock.adminAuditLog.create).toHaveBeenCalledWith({
      data: {
        actorId: "u1",
        actorEmail: "a@b.com",
        resource: "user",
        targetId: null,
        targetLabel: null,
        action: "user.ban",
        detail: Prisma.JsonNull,
      },
    });
  });

  it("passes through targetId/targetLabel/detail when given", async () => {
    prismaMock.adminAuditLog.create.mockResolvedValue({});

    await logAdminAction({
      actor: { id: "u1", email: "a@b.com" },
      action: "plan.update",
      resource: "plan",
      targetId: "p1",
      targetLabel: "Premium",
      detail: { before: "x", after: "y" },
    });

    const data = prismaMock.adminAuditLog.create.mock.calls[0][0].data;
    expect(data.targetId).toBe("p1");
    expect(data.targetLabel).toBe("Premium");
    expect(data.detail).toEqual({ before: "x", after: "y" });
  });

  it("swallows a write failure and logs to console.error instead of throwing", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.adminAuditLog.create.mockRejectedValue(new Error("db down"));

    await expect(
      logAdminAction({
        actor: { id: "u1", email: "a@b.com" },
        action: "user.ban",
        resource: "user",
      }),
    ).resolves.toBeUndefined();

    expect(consoleSpy).toHaveBeenCalledWith(
      "[admin-audit] failed to record",
      "user.ban",
      expect.any(Error),
    );
    consoleSpy.mockRestore();
  });
});
