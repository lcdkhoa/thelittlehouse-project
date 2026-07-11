import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

/**
 * Tests for GET /api/courses/[id]/certificate/issued — issued certs + pending
 * revocation flags for the teacher UI. Auth via requireCertOwner (mocked).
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
  return { AuthError };
});

vi.mock("@/lib/cert-config", () => ({ requireCertOwner: vi.fn() }));

import { GET } from "./route";
import { AuthError } from "@/lib/auth";
import { requireCertOwner } from "@/lib/cert-config";

const mockedRequireOwner = vi.mocked(requireCertOwner);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireOwner.mockResolvedValue({ user: { id: "u-owner" } } as never);
});

describe("GET /api/courses/[id]/certificate/issued", () => {
  it("maps each cert with a requestPending flag", async () => {
    prismaMock.certificate.findMany.mockResolvedValue([
      {
        id: "cert1",
        code: "C1",
        studentName: "A",
        issuedAt: new Date(),
        revoked: false,
        revocationRequests: [{ id: "r1" }],
      },
      {
        id: "cert2",
        code: "C2",
        studentName: "B",
        issuedAt: new Date(),
        revoked: false,
        revocationRequests: [],
      },
    ]);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data[0].requestPending).toBe(true);
    expect(body.data[1].requestPending).toBe(false);
  });

  it("maps a deny (403) from requireCertOwner", async () => {
    mockedRequireOwner.mockRejectedValue(new AuthError(403, "Ultra required"));
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
  });
});
