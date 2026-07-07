import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

/**
 * Tests for PATCH /api/admin/certificates/[code]/revoke — approve (revoke) or
 * reject a revocation request. The $transaction array form is run via the mock's
 * Promise.all path. Mocks prisma, auth, and the notification seam.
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

vi.mock("@/lib/notifications", () => ({ createTransactionalNotification: vi.fn() }));

import { PATCH } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { createTransactionalNotification } from "@/lib/notifications";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedNotify = vi.mocked(createTransactionalNotification);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ code: "CERT-1" }) };

function cert() {
  return {
    id: "cert1",
    userId: "u1",
    courseId: "c1",
    code: "CERT-1",
    courseTitle: "Khóa A",
    revoked: false,
  };
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue({ id: "admin1", email: "a@x.com" } as never);
});

describe("PATCH /api/admin/certificates/[code]/revoke", () => {
  it("approves a revocation and notifies the holder", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue(cert());
    prismaMock.certificate.update.mockResolvedValue({});
    prismaMock.certRevocationRequest.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.adminAuditLog.create.mockResolvedValue({});

    const res = await PATCH(makeReq({ action: "approve" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ code: "CERT-1", action: "approve" });
    expect(prismaMock.certificate.update).toHaveBeenCalledOnce();
    expect(mockedNotify).toHaveBeenCalledOnce();
  });

  it("rejects a revocation without touching the certificate", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue(cert());
    prismaMock.certRevocationRequest.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.adminAuditLog.create.mockResolvedValue({});

    const res = await PATCH(makeReq({ action: "reject" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ code: "CERT-1", action: "reject" });
    expect(prismaMock.certificate.update).not.toHaveBeenCalled();
    expect(mockedNotify).not.toHaveBeenCalled();
  });

  it("returns 404 when the certificate is missing", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    const res = await PATCH(makeReq({ action: "approve" }), params);
    expect(res.status).toBe(404);
  });

  it("returns 400 on an invalid action (zod)", async () => {
    const res = await PATCH(makeReq({ action: "delete" }), params);
    expect(res.status).toBe(400);
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await PATCH(makeReq({ action: "approve" }), params);
    expect(res.status).toBe(403);
  });
});
