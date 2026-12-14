import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

/**
 * Tests for POST /api/courses/[id]/certificate/revoke-request — a teacher files a
 * revocation request, notifying admins in-app + email. Auth via requireCertOwner
 * (mocked); notification + email seams mocked.
 */

const mocks = vi.hoisted(() => ({ enforceRateLimit: vi.fn() }));

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

vi.mock("@/lib/rate-limit", async () => {
  const actual = await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit");
  return { ...actual, enforceRateLimit: mocks.enforceRateLimit };
});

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
  return { AuthError };
});

vi.mock("@/lib/cert-config", () => ({ requireCertOwner: vi.fn() }));
vi.mock("@/lib/notifications", () => ({ createTransactionalNotification: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn() }));

import { POST } from "./route";
import { getBrand } from "@/brands/registry";
import { AuthError } from "@/lib/auth";
import { requireCertOwner } from "@/lib/cert-config";
import { createTransactionalNotification } from "@/lib/notifications";
import { sendEmail } from "@/lib/email";
import { RateLimitError } from "@/lib/rate-limit";

const mockedRequireOwner = vi.mocked(requireCertOwner);
const mockedNotify = vi.mocked(createTransactionalNotification);
const mockedEmail = vi.mocked(sendEmail);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mocks.enforceRateLimit.mockResolvedValue(undefined);
  mockedRequireOwner.mockResolvedValue({ user: { id: "u-owner" } } as never);
});

describe("POST /api/courses/[id]/certificate/revoke-request", () => {
  it("records a request and notifies admins", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue({
      id: "cert1",
      courseId: "c1",
      code: "C1",
      studentName: "A",
      revoked: false,
    });
    prismaMock.certRevocationRequest.create.mockResolvedValue({ id: "req1" });
    prismaMock.user.findMany.mockResolvedValue([{ id: "admin1", email: "a@x.com" }]);

    const res = await POST(makeReq({ certificateId: "cert1", reason: "duplicate issue" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ id: "req1" });
    expect(mockedNotify).toHaveBeenCalledTimes(1);
    expect(mockedEmail).toHaveBeenCalledTimes(1);
    const { subject } = mockedEmail.mock.calls[0][0];
    expect(subject.startsWith(`[${getBrand().email.name}]`)).toBe(true);
  });

  it("returns 404 when the cert is not in this course", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue({
      id: "cert1",
      courseId: "OTHER",
      revoked: false,
    });
    const res = await POST(makeReq({ certificateId: "cert1", reason: "reasonable" }), params);
    expect(res.status).toBe(404);
    expect(prismaMock.certRevocationRequest.create).not.toHaveBeenCalled();
  });

  it("returns 409 when the cert is already revoked", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue({
      id: "cert1",
      courseId: "c1",
      revoked: true,
    });
    const res = await POST(makeReq({ certificateId: "cert1", reason: "reasonable" }), params);
    expect(res.status).toBe(409);
  });

  it("returns 400 on a too-short reason (zod)", async () => {
    const res = await POST(makeReq({ certificateId: "cert1", reason: "no" }), params);
    expect(res.status).toBe(400);
  });

  it("maps a deny (403) from requireCertOwner", async () => {
    mockedRequireOwner.mockRejectedValue(new AuthError(403, "Ultra required"));
    const res = await POST(makeReq({ certificateId: "cert1", reason: "reasonable" }), params);
    expect(res.status).toBe(403);
  });

  it("returns 429 and does nothing when the rate limiter rejects", async () => {
    mocks.enforceRateLimit.mockRejectedValue(new RateLimitError());
    const res = await POST(makeReq({ certificateId: "cert1", reason: "duplicate issue" }), params);
    expect(res.status).toBe(429);
    expect(prismaMock.certificate.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.certRevocationRequest.create).not.toHaveBeenCalled();
    expect(mockedNotify).not.toHaveBeenCalled();
    expect(mockedEmail).not.toHaveBeenCalled();
  });

  it("rate limits per signed-in user before touching the database", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue({
      id: "cert1",
      courseId: "c1",
      code: "C1",
      studentName: "A",
      revoked: false,
    });
    prismaMock.certRevocationRequest.create.mockResolvedValue({ id: "req1" });
    prismaMock.user.findMany.mockResolvedValue([]);

    await POST(makeReq({ certificateId: "cert1", reason: "duplicate issue" }), params);

    expect(mocks.enforceRateLimit).toHaveBeenCalledWith("u-owner", {
      name: "cert-revoke-request",
      limit: 10,
      windowSec: 3600,
    });
  });

  it("escapes user-controlled values in the admin email", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue({
      id: "cert1",
      courseId: "c1",
      code: "C1",
      studentName: "<script>alert(1)</script>",
      revoked: false,
    });
    prismaMock.certRevocationRequest.create.mockResolvedValue({ id: "req1" });
    prismaMock.user.findMany.mockResolvedValue([{ id: "admin1", email: "a@x.com" }]);

    await POST(makeReq({ certificateId: "cert1", reason: "<script>bad</script>" }), params);

    const { html } = mockedEmail.mock.calls[0][0];
    expect(html).toContain("&lt;script");
    expect(html).not.toContain("<script");
  });
});
