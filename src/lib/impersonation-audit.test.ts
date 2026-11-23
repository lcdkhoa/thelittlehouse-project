import { beforeEach, describe, expect, it, vi } from "vitest";
import { APIError } from "better-auth/api";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const { mockLogAdminAction } = vi.hoisted(() => ({
  mockLogAdminAction: vi.fn(),
}));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: mockLogAdminAction }));

const { mockLogEvent, mockReportError } = vi.hoisted(() => ({
  mockLogEvent: vi.fn(),
  mockReportError: vi.fn(),
}));
vi.mock("@/lib/observability", () => ({
  logEvent: mockLogEvent,
  reportError: mockReportError,
}));

import { recordImpersonationAudit } from "./impersonation-audit";

const startReturned = {
  session: { userId: "u1", impersonatedBy: "a1" },
  user: { id: "u1", email: "u1@x.com" },
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("recordImpersonationAudit", () => {
  it("records impersonate.start from the impersonate-user result", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: "a1", email: "a@x.com" });

    await recordImpersonationAudit({
      path: "/admin/impersonate-user",
      context: { returned: startReturned },
    });

    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
      where: { id: "a1" },
      select: { id: true, email: true },
    });
    expect(mockLogAdminAction).toHaveBeenCalledTimes(1);
    expect(mockLogAdminAction).toHaveBeenCalledWith({
      actor: { id: "a1", email: "a@x.com" },
      action: "impersonate.start",
      resource: "user",
      targetId: "u1",
      targetLabel: "u1@x.com",
    });
  });

  it("records impersonate.stop using the admin's latest start row", async () => {
    prismaMock.adminAuditLog.findFirst.mockResolvedValue({
      targetId: "u1",
      targetLabel: "u1@x.com",
    });

    await recordImpersonationAudit({
      path: "/admin/stop-impersonating",
      context: {
        returned: {
          session: { userId: "a1" },
          user: { id: "a1", email: "a@x.com" },
        },
      },
    });

    expect(prismaMock.adminAuditLog.findFirst).toHaveBeenCalledWith({
      where: { actorId: "a1", action: "impersonate.start" },
      orderBy: { createdAt: "desc" },
      select: { targetId: true, targetLabel: true },
    });
    expect(mockLogAdminAction).toHaveBeenCalledWith({
      actor: { id: "a1", email: "a@x.com" },
      action: "impersonate.stop",
      resource: "user",
      targetId: "u1",
      targetLabel: "u1@x.com",
      detail: { targetInferred: true },
    });
  });

  it("records a stop with null targets when no prior start row exists", async () => {
    prismaMock.adminAuditLog.findFirst.mockResolvedValue(null);

    await recordImpersonationAudit({
      path: "/admin/stop-impersonating",
      context: {
        returned: {
          session: { userId: "a1" },
          user: { id: "a1", email: "a@x.com" },
        },
      },
    });

    expect(mockLogAdminAction).toHaveBeenCalledWith({
      actor: { id: "a1", email: "a@x.com" },
      action: "impersonate.stop",
      resource: "user",
      targetId: null,
      targetLabel: null,
      detail: { targetInferred: true },
    });
  });

  it.each(["/admin/impersonate-user", "/admin/stop-impersonating"])(
    "does not audit an APIError returned from %s",
    async (path) => {
      await recordImpersonationAudit({
        path,
        context: { returned: new APIError("FORBIDDEN", { message: "x" }) },
      });

      expect(mockLogAdminAction).not.toHaveBeenCalled();
    },
  );

  it("does nothing when the endpoint returned nothing", async () => {
    await recordImpersonationAudit({
      path: "/admin/impersonate-user",
      context: { returned: undefined },
    });

    expect(mockLogAdminAction).not.toHaveBeenCalled();
  });

  it("does nothing for a non-impersonation path", async () => {
    await recordImpersonationAudit({
      path: "/sign-in/email",
      context: { returned: { user: { id: "u1", email: "u1@x.com" } } },
    });

    expect(mockLogAdminAction).not.toHaveBeenCalled();
  });

  it("does not audit a start when the admin cannot be found", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);

    await recordImpersonationAudit({
      path: "/admin/impersonate-user",
      context: { returned: startReturned },
    });

    expect(mockLogAdminAction).not.toHaveBeenCalled();
  });

  it("never throws and reports unexpected errors", async () => {
    prismaMock.user.findUnique.mockRejectedValue(new Error("db down"));

    await expect(
      recordImpersonationAudit({
        path: "/admin/impersonate-user",
        context: { returned: startReturned },
      }),
    ).resolves.toBeUndefined();

    expect(mockReportError).toHaveBeenCalledTimes(1);
    expect(mockReportError).toHaveBeenCalledWith(expect.any(Error), {
      source: "admin",
      fields: { path: "/admin/impersonate-user" },
    });
  });
});
