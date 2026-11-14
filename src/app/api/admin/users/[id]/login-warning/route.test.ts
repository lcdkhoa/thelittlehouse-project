import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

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

const { mockSendEmail } = vi.hoisted(() => ({ mockSendEmail: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendEmail: mockSendEmail }));

const { mockCreateTransactionalNotification } = vi.hoisted(() => ({
  mockCreateTransactionalNotification: vi.fn(),
}));
vi.mock("@/lib/notifications", () => ({
  createTransactionalNotification: mockCreateTransactionalNotification,
}));

const { mockGetUserDeviceStats } = vi.hoisted(() => ({ mockGetUserDeviceStats: vi.fn() }));
vi.mock("@/lib/device-signal", () => ({ getUserDeviceStats: mockGetUserDeviceStats }));

const { mockLogAdminAction } = vi.hoisted(() => ({ mockLogAdminAction: vi.fn() }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: mockLogAdminAction }));
vi.mock("@/lib/observability", () => ({ reportError: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";

const mockedRequireAdmin = vi.mocked(requireAdmin);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "u-target" }) };
const admin = { id: "admin-1", email: "admin@test.com" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue(admin as never);
  mockGetUserDeviceStats.mockResolvedValue({
    deviceCount24h: 4,
    ipCount24h: 4,
    limit: 2,
    tier: "free",
    lastWarningAt: null,
  });
});

describe("POST /api/admin/users/[id]/login-warning", () => {
  it("rejects unauthenticated requests (401)", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(401, "Unauthorized"));
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(401);
  });

  it("rejects non-admin roles (403)", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("returns 404 when user is not found", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("returns 409 when a warning was already sent within 24 hours", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "u-target",
      email: "target@test.com",
    });
    prismaMock.adminAuditLog.findFirst.mockResolvedValue({
      id: "log-1",
      createdAt: new Date(),
    });

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.error).toBe("admin.loginWarning.tooSoon");
    expect(mockSendEmail).not.toHaveBeenCalled();
    expect(mockCreateTransactionalNotification).not.toHaveBeenCalled();
  });

  it("returns 409 when deviceCount24h <= limit", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "u-target",
      email: "target@test.com",
      name: "Target User",
    });
    prismaMock.adminAuditLog.findFirst.mockResolvedValue(null);
    mockGetUserDeviceStats.mockResolvedValue({
      deviceCount24h: 2,
      ipCount24h: 2,
      limit: 2,
      tier: "free",
      lastWarningAt: null,
    });

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.error).toBe("admin.loginWarning.notOverLimit");
    expect(mockSendEmail).not.toHaveBeenCalled();
    expect(mockCreateTransactionalNotification).not.toHaveBeenCalled();
    expect(mockLogAdminAction).not.toHaveBeenCalled();
  });

  it("returns 409 when the target is an admin", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "u-target",
      email: "target@test.com",
      name: "Target Admin",
      role: "admin",
    });

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.error).toBe("admin.loginWarning.adminTarget");
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("still returns 200 and keeps the audit row when the in-app notification fails", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "u-target",
      email: "target@test.com",
      name: "Target User",
    });
    prismaMock.adminAuditLog.findFirst.mockResolvedValue(null);
    mockCreateTransactionalNotification.mockRejectedValueOnce(new Error("notification failed"));

    const res = await POST(makeReq(), params);

    expect(res.status).toBe(200);
    expect(mockSendEmail).toHaveBeenCalledOnce();
    expect(mockLogAdminAction).toHaveBeenCalledOnce();
  });

  it("queries the last 24 hours of warnings from the current time", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-13T05:00:00.000Z"));
    try {
      prismaMock.user.findUnique.mockResolvedValue({
        id: "u-target",
        email: "target@test.com",
        name: "Target User",
      });
      prismaMock.adminAuditLog.findFirst.mockResolvedValue(null);

      await POST(makeReq(), params);

      expect(prismaMock.adminAuditLog.findFirst).toHaveBeenCalledWith({
        where: expect.objectContaining({
          createdAt: { gte: new Date("2026-11-12T05:00:00.000Z") },
        }),
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("sends 1 email, 1 notification, and 1 audit log on success", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "u-target",
      email: "target@test.com",
      name: "Target User",
    });
    prismaMock.adminAuditLog.findFirst.mockResolvedValue(null);

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);

    expect(mockSendEmail).toHaveBeenCalledOnce();
    expect(mockSendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "target@test.com",
        subject: expect.stringContaining("Cảnh báo đăng nhập"),
      }),
    );

    expect(mockCreateTransactionalNotification).toHaveBeenCalledOnce();
    expect(mockCreateTransactionalNotification).toHaveBeenCalledWith({
      userId: "u-target",
      title: "Cảnh báo đăng nhập",
      body: "Tài khoản của bạn đăng nhập từ 4 thiết bị trong 24 giờ, vượt giới hạn 2 thiết bị của gói. Nếu không phải bạn, hãy đổi mật khẩu.",
      icon: "GppBad",
      ctaUrl: "/account/security",
    });

    expect(mockLogAdminAction).toHaveBeenCalledOnce();
    expect(mockLogAdminAction).toHaveBeenCalledWith({
      actor: admin,
      action: "user.login_warning",
      resource: "user",
      targetId: "u-target",
      targetLabel: "target@test.com",
      detail: { deviceCount: 4, ipCount: 4, limit: 2, tier: "free" },
    });
    expect(mockLogAdminAction.mock.invocationCallOrder[0]).toBeLessThan(
      mockSendEmail.mock.invocationCallOrder[0],
    );
  });
});
