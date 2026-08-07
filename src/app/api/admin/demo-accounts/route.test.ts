import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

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

vi.mock("@/lib/auth-server", () => ({ auth: { api: { createUser: vi.fn() } } }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { logAdminAction } from "@/lib/admin-audit";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedCreateUser = vi.mocked(auth.api.createUser);
const mockedLog = vi.mocked(logAdminAction);

function makeReq(body: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const admin = { id: "admin1", email: "admin@x.com" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue(admin as never);
  mockedCreateUser.mockResolvedValue({} as never);
  prismaMock.user.findMany.mockResolvedValue([]);
});

describe("POST /api/admin/demo-accounts", () => {
  it("creates the requested number of teacher accounts starting at 01", async () => {
    const res = await POST(makeReq({ role: "teacher", count: 2 }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.accounts).toHaveLength(2);
    expect(body.data.accounts[0].email).toBe("giaovien01@ngoinhanho.com.vn");
    expect(body.data.accounts[1].email).toBe("giaovien02@ngoinhanho.com.vn");
    expect(body.data.accounts[0].password).toHaveLength(12);
    expect(mockedCreateUser).toHaveBeenCalledTimes(2);
  });

  it("grants ultra tier with a 14-day expiry for teacher accounts, no tier for student", async () => {
    await POST(makeReq({ role: "teacher", count: 1 }));
    const teacherCall = mockedCreateUser.mock.calls[0][0] as {
      body: { data: { tier?: string; tierExpiresAt?: Date } };
    };
    expect(teacherCall.body.data.tier).toBe("ultra");
    expect(teacherCall.body.data.tierExpiresAt).toBeInstanceOf(Date);

    vi.clearAllMocks();
    mockedRequireAdmin.mockResolvedValue(admin as never);
    mockedCreateUser.mockResolvedValue({} as never);
    prismaMock.user.findMany.mockResolvedValue([]);

    await POST(makeReq({ role: "student", count: 1 }));
    const studentCall = mockedCreateUser.mock.calls[0][0] as { body: { data: { tier?: string } } };
    expect(studentCall.body.data.tier).toBeUndefined();
  });

  it("continues numbering after existing demo accounts for the same role", async () => {
    prismaMock.user.findMany.mockResolvedValue([
      { email: "giaovien01@ngoinhanho.com.vn" },
      { email: "giaovien02@ngoinhanho.com.vn" },
    ]);

    const res = await POST(makeReq({ role: "teacher", count: 1 }));
    const body = await res.json();

    expect(body.data.accounts[0].email).toBe("giaovien03@ngoinhanho.com.vn");
  });

  it("rejects a batch that would push past the 99-account cap", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ email: "giaovien98@ngoinhanho.com.vn" }]);

    const res = await POST(makeReq({ role: "teacher", count: 5 }));

    expect(res.status).toBe(400);
    expect(mockedCreateUser).not.toHaveBeenCalled();
  });

  it("audits the batch once, without leaking any password", async () => {
    await POST(makeReq({ role: "teacher", count: 2 }));

    expect(mockedLog).toHaveBeenCalledOnce();
    const call = mockedLog.mock.calls[0][0];
    expect(call.action).toBe("user.create_demo_batch");
    expect(JSON.stringify(call.detail)).not.toMatch(/password/i);
  });

  it("rejects a non-admin caller (403)", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await POST(makeReq({ role: "teacher", count: 1 }));
    expect(res.status).toBe(403);
    expect(mockedCreateUser).not.toHaveBeenCalled();
  });

  it("rejects count above 50 (validation)", async () => {
    const res = await POST(makeReq({ role: "teacher", count: 51 }));
    expect(res.status).toBe(400);
    expect(mockedCreateUser).not.toHaveBeenCalled();
  });
});
