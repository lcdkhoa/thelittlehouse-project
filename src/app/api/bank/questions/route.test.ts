import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for GET|POST /api/bank/questions — the owner's personal question bank +
 * create (capped by question_bank_size). Mocks prisma, auth, and the entitlement
 * gates; the pure media/chart detectors stay real.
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
  return { AuthError, requireAuth: vi.fn(), requirePermission: vi.fn() };
});

vi.mock("@/lib/entitlements", () => ({ requireWithin: vi.fn(), requireFeature: vi.fn() }));

import { GET, POST } from "./route";
import { AuthError, requireAuth, requirePermission } from "@/lib/auth";
import { requireWithin } from "@/lib/entitlements";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedRequireWithin = vi.mocked(requireWithin);

function makeReq(body?: unknown, query = ""): NextRequest {
  return {
    headers: new Headers(),
    nextUrl: new URL(`http://x/api/bank/questions${query}`),
    json: async () => body,
  } as unknown as NextRequest;
}

const validQuestion = {
  prompt: "2 + 2 = ?",
  type: "SINGLE_CHOICE",
  options: [
    { text: "4", isCorrect: true },
    { text: "5", isCorrect: false },
  ],
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/bank/questions", () => {
  it("returns the caller's own bank (owner-scoped)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    prismaMock.bankQuestion.count.mockResolvedValue(1);
    prismaMock.bankQuestion.findMany.mockResolvedValue([{ id: "q1" }]);

    const res = await GET(makeReq());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toMatchObject({ items: [{ id: "q1" }], total: 1 });
    expect(prismaMock.bankQuestion.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ ownerId: "u1" }) }),
    );
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await GET(makeReq());
    expect(res.status).toBe(401);
  });
});

describe("POST /api/bank/questions", () => {
  it("creates a question within the bank-size cap", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u1" } } as never);
    prismaMock.bankQuestion.count.mockResolvedValue(3);
    prismaMock.bankQuestion.create.mockResolvedValue({ id: "q9", options: [] });

    const res = await POST(makeReq(validQuestion));
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data.id).toBe("q9");
    expect(mockedRequireWithin).toHaveBeenCalledOnce();
  });

  it("returns 400 on an empty prompt (zod)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u1" } } as never);

    const res = await POST(makeReq({ ...validQuestion, prompt: "" }));
    expect(res.status).toBe(400);
    expect(prismaMock.bankQuestion.create).not.toHaveBeenCalled();
  });

  it("maps a 403 from requirePermission", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await POST(makeReq(validQuestion));
    expect(res.status).toBe(403);
  });
});
