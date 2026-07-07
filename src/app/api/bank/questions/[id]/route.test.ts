import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for PATCH|DELETE /api/bank/questions/[id] — owner/admin edit + delete.
 * Mocks prisma, auth, and the entitlement gate. The $transaction mock runs the
 * PATCH option-replacement callback with the mock client.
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
  return { AuthError, requirePermission: vi.fn() };
});

vi.mock("@/lib/entitlements", () => ({ requireFeature: vi.fn() }));

import { DELETE, PATCH } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";

const mockedRequirePermission = vi.mocked(requirePermission);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "q1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequirePermission.mockResolvedValue({ user: { id: "u1" } } as never);
});

describe("PATCH /api/bank/questions/[id]", () => {
  it("updates a question with a valid payload", async () => {
    // The update schema applies type/options defaults, so a valid edit must carry
    // a well-formed question (a bare {prompt} fails the answer-shape refine → 400).
    prismaMock.bankQuestion.findUnique.mockResolvedValue({ ownerId: "u1" });
    prismaMock.bankQuestion.update.mockResolvedValue({ id: "q1", prompt: "New" });
    prismaMock.bankQuestionOption.deleteMany.mockResolvedValue({ count: 2 });
    prismaMock.bankQuestionOption.createMany.mockResolvedValue({ count: 2 });

    const res = await PATCH(
      makeReq({
        prompt: "New",
        type: "SINGLE_CHOICE",
        options: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: false },
        ],
      }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.prompt).toBe("New");
  });

  it("rejects a bare prompt-only payload (schema requires a valid question)", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({ ownerId: "u1" });
    const res = await PATCH(makeReq({ prompt: "New" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.bankQuestion.update).not.toHaveBeenCalled();
  });

  it("replaces the option set when options are provided", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({ ownerId: "u1" });
    prismaMock.bankQuestion.update.mockResolvedValue({ id: "q1" });
    prismaMock.bankQuestionOption.deleteMany.mockResolvedValue({ count: 2 });
    prismaMock.bankQuestionOption.createMany.mockResolvedValue({ count: 2 });

    const res = await PATCH(
      makeReq({
        type: "SINGLE_CHOICE",
        options: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: false },
        ],
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.bankQuestionOption.deleteMany).toHaveBeenCalledOnce();
    expect(prismaMock.bankQuestionOption.createMany).toHaveBeenCalledOnce();
  });

  it("returns 404 when the question is missing", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue(null);
    const res = await PATCH(makeReq({ prompt: "x" }), params);
    expect(res.status).toBe(404);
    expect(mockedRequirePermission).not.toHaveBeenCalled();
  });

  it("maps a 403 from requirePermission", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({ ownerId: "u-other" });
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await PATCH(makeReq({ prompt: "x" }), params);
    expect(res.status).toBe(403);
  });
});

describe("DELETE /api/bank/questions/[id]", () => {
  it("deletes an owned question", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({ ownerId: "u1" });
    prismaMock.bankQuestion.delete.mockResolvedValue({ id: "q1" });

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ ok: true });
  });

  it("returns 404 when the question is missing", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue(null);
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
  });
});
