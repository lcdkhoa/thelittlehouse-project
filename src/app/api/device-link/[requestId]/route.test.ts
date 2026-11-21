import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for GET /api/device-link/[requestId] — the poll endpoint.
 * Returns only status and device metadata — never returns a token or claims sessions (H1).
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { GET } from "./route";

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ requestId: "req-1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/device-link/[requestId]", () => {
  it("returns 404 when the request is unknown", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue(null);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("returns status without a token while PENDING", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "PENDING",
      expiresAt: new Date("2999-01-01"),
      userAgent: "UA",
      ipAddress: "1.2.3.4",
      createdAt: new Date(),
    });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.status).toBe("PENDING");
    expect(body.data.userAgent).toBe("UA");
    expect(body.data.ipAddress).toBe("1.2.3.4");
    expect(body.data).not.toHaveProperty("token");
  });

  it("reports EXPIRED for a stale PENDING request", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "PENDING",
      expiresAt: new Date("2000-01-01"),
      userAgent: null,
      ipAddress: null,
      createdAt: new Date(),
    });
    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(body.data.status).toBe("EXPIRED");
  });

  it("reports EXPIRED for an APPROVED request past expiresAt", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "APPROVED",
      expiresAt: new Date("2000-01-01"),
      userAgent: null,
      ipAddress: null,
      createdAt: new Date(),
    });
    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(body.data.status).toBe("EXPIRED");
  });

  it("poll never returns a token field (even with the right cookie and APPROVED)", async () => {
    prismaMock.deviceLoginRequest.findUnique.mockResolvedValue({
      status: "APPROVED",
      expiresAt: new Date("2999-01-01"),
      userAgent: "UA-Phone",
      ipAddress: "1.2.3.4",
      createdAt: new Date(),
      token: "secret-token",
    });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.status).toBe("APPROVED");
    expect(body.data.userAgent).toBe("UA-Phone");
    expect(body.data.ipAddress).toBe("1.2.3.4");
    expect(body.data).not.toHaveProperty("token");
    expect(prismaMock.deviceLoginRequest.updateMany).not.toHaveBeenCalled();
  });
});
