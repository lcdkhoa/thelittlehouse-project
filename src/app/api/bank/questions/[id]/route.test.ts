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
import { requireFeature } from "@/lib/entitlements";

const mockedRequirePermission = vi.mocked(requirePermission);
const mockedRequireFeature = vi.mocked(requireFeature);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "q1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequirePermission.mockResolvedValue({ user: { id: "u1" } } as never);
  // Index tham chiếu media (pha C) — `prismaMock` trả `undefined` cho model chưa
  // mock, nên đây là default bắt buộc chứ không phải trang trí.
  prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
  prismaMock.mediaAsset.findMany.mockResolvedValue([]);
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

  // ── Index media JSONB (spec 2026-08-08 §7, pha C) ─────────────────────────
  it("đánh lại index theo `data` ĐÃ LƯU của row, không theo payload vá một phần", async () => {
    // PATCH có thể bỏ qua `data`; đánh index theo payload sẽ xoá nhầm ref của
    // phần payload không nhắc tới. Nguồn sự thật là row đọc lại từ DB.
    prismaMock.bankQuestion.findUnique.mockResolvedValue({ ownerId: "u1" });
    prismaMock.bankQuestion.update.mockResolvedValue({
      id: "q1",
      data: { classification: { cards: [{ mediaUrl: "https://cdn/card.png" }] } },
    });
    prismaMock.bankQuestionOption.deleteMany.mockResolvedValue({ count: 0 });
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

    expect(res.status).toBe(200);
    expect(prismaMock.mediaBodyRef.createMany).toHaveBeenCalledWith({
      data: [
        { bankQuestionId: "q1", source: "BANK", usageKey: "https://cdn/card.png", assetId: null },
      ],
    });
    expect(prismaMock.bankQuestion.update).toHaveBeenCalledWith({
      where: { id: "q1" },
      data: { indexedAt: expect.any(Date) },
    });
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

  it("gates on QUIZ_MEDIA when the edit introduces media, and spreads every scalar field", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({ ownerId: "u1" });
    prismaMock.bankQuestion.update.mockResolvedValue({ id: "q1", prompt: "P" });
    prismaMock.bankQuestionOption.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.bankQuestionOption.createMany.mockResolvedValue({ count: 2 });

    const res = await PATCH(
      makeReq({
        prompt: "P",
        type: "SINGLE_CHOICE",
        explanation: "why",
        points: 3,
        tags: ["algebra"],
        mediaUrl: "https://img/q.png",
        mediaKind: "IMAGE",
        options: [
          { text: "A", isCorrect: true, mediaUrl: "https://img/a.png", mediaKind: "IMAGE" },
          { text: "B", isCorrect: false },
        ],
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(mockedRequireFeature).toHaveBeenCalled();
    // The scalar fields all flowed into the update payload.
    const updateArg = prismaMock.bankQuestion.update.mock.calls[0][0];
    expect(updateArg.data).toMatchObject({
      prompt: "P",
      explanation: "why",
      points: 3,
      tags: ["algebra"],
      mediaUrl: "https://img/q.png",
      mediaKind: "IMAGE",
    });
    // Options without media default to null.
    const createArg = prismaMock.bankQuestionOption.createMany.mock.calls[0][0];
    expect(createArg.data[1]).toMatchObject({ mediaUrl: null, mediaKind: null });
  });

  it("gates on INTERACTIVE_CHART when the edit sets type CHART", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({ ownerId: "u1" });
    prismaMock.bankQuestion.update.mockResolvedValue({ id: "q1", type: "CHART" });

    const res = await PATCH(
      makeReq({
        type: "CHART",
        data: {
          chart: {
            kind: "BAR",
            tasks: { values: true, labels: false },
            series: [{ label: "A", values: [10] }],
          },
        },
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(mockedRequireFeature).toHaveBeenCalledWith(expect.anything(), "interactive_chart");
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

  it("maps a 403 from requirePermission for a non-owner (catch path)", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({ ownerId: "u-other" });
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(403);
    expect(prismaMock.bankQuestion.delete).not.toHaveBeenCalled();
  });
});
