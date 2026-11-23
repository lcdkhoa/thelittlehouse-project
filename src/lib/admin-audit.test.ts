import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const { reportErrorMock } = vi.hoisted(() => ({
  reportErrorMock: vi.fn(),
}));

vi.mock("@/lib/observability", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/observability")>();
  return { ...actual, reportError: reportErrorMock };
});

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

  it("swallows a write failure and reports it via reportError instead of throwing", async () => {
    prismaMock.adminAuditLog.create.mockRejectedValue(new Error("db down"));

    await expect(
      logAdminAction({
        actor: { id: "u1", email: "a@b.com" },
        action: "user.ban",
        resource: "user",
      }),
    ).resolves.toBeUndefined();

    expect(reportErrorMock).toHaveBeenCalledTimes(1);
    expect(reportErrorMock).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        source: "admin",
        fields: expect.objectContaining({ action: "user.ban" }),
      }),
    );
    expect((reportErrorMock.mock.calls[0][0] as Error).message).toBe("db down");
  });

  it("emits logEvent to app.log with action, resource, and targetId", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-admin-audit-test-"));
    process.env.LOG_DIR = tmpDir;
    try {
      prismaMock.adminAuditLog.create.mockResolvedValue({});
      await logAdminAction({
        actor: { id: "admin-1", email: "admin@test.com" },
        action: "user.ban",
        resource: "user",
        targetId: "target-user-2",
      });

      const appLog = path.join(tmpDir, "app.log");
      expect(fs.existsSync(appLog)).toBe(true);
      const lines = fs.readFileSync(appLog, "utf8").trim().split("\n");
      const last = JSON.parse(lines.at(-1)!);
      expect(last.level).toBe("info");
      expect(last.source).toBe("admin");
      expect(last.msg).toBe("user.ban");
      expect(last.fields).toEqual({
        resource: "user",
        targetId: "target-user-2",
      });
    } finally {
      delete process.env.LOG_DIR;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
