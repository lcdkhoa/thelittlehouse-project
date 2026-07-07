import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for GET /api/account/certs/[courseId] — a presigned R2 download URL for
 * the caller's own certificate (404 not-issued, 410 revoked). Mocks prisma, auth,
 * and the cert-storage presigner.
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
  return { AuthError, requireAuth: vi.fn() };
});

vi.mock("@/utils/cert-storage", () => ({ getCertDownloadUrl: vi.fn() }));

import { GET } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { getCertDownloadUrl } from "@/utils/cert-storage";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedUrl = vi.mocked(getCertDownloadUrl);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ courseId: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
});

describe("GET /api/account/certs/[courseId]", () => {
  it("returns a presigned download URL for an issued certificate", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue({
      code: "CERT-1",
      fileKey: "certs/c1/u1.pdf",
      issuedAt: new Date("2026-02-01"),
      revoked: false,
    });
    mockedUrl.mockResolvedValue("https://r2/signed");

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toMatchObject({ url: "https://r2/signed", code: "CERT-1" });
  });

  it("returns 404 when no certificate is issued", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue(null);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("returns 410 when the certificate is revoked", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue({
      code: "CERT-1",
      fileKey: "k",
      issuedAt: new Date(),
      revoked: true,
    });
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(410);
    expect(mockedUrl).not.toHaveBeenCalled();
  });

  it("returns 404 when the file is missing in R2", async () => {
    prismaMock.certificate.findUnique.mockResolvedValue({
      code: "CERT-1",
      fileKey: "k",
      issuedAt: new Date(),
      revoked: false,
    });
    mockedUrl.mockResolvedValue(null);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(401);
  });
});
