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
import { FeatureError } from "@/lib/entitlements-core";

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
  it("updates a question with a full payload", async () => {
    // Full edit replacing prompt, type, and options (partial metadata-only edits
    // are covered in tests (a)-(c) below).
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "SINGLE_CHOICE",
      data: null,
      options: [{ id: "o1" }, { id: "o2" }],
    });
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
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "CLASSIFICATION",
      data: { classification: { cards: [{ mediaUrl: "https://cdn/card.png" }] } },
      options: [],
    });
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

  it("(a) prompt-only PATCH writes only prompt and does not delete/recreate options", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "SINGLE_CHOICE",
      data: null,
      options: [{ id: "o1" }, { id: "o2" }],
    });
    prismaMock.bankQuestion.update.mockResolvedValue({ id: "q1", prompt: "New" });

    const res = await PATCH(makeReq({ prompt: "New" }), params);
    expect(res.status).toBe(200);
    expect(prismaMock.bankQuestion.update.mock.calls[0][0].data).toEqual({ prompt: "New" });
    expect(prismaMock.bankQuestionOption.deleteMany).not.toHaveBeenCalled();
    expect(prismaMock.bankQuestionOption.createMany).not.toHaveBeenCalled();
  });

  it("(b) points-only PATCH on a row with tags does not write tags", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "SINGLE_CHOICE",
      data: null,
      options: [{ id: "o1" }, { id: "o2" }],
    });
    prismaMock.bankQuestion.update.mockResolvedValue({ id: "q1", points: 3, tags: ["algebra"] });

    const res = await PATCH(makeReq({ points: 3 }), params);
    expect(res.status).toBe(200);
    const updateData = prismaMock.bankQuestion.update.mock.calls[0][0].data;
    expect(updateData).toEqual({ points: 3 });
    expect("tags" in updateData).toBe(false);
  });

  it("(c) explanation: null writes null to clear explanation", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "SINGLE_CHOICE",
      data: null,
      options: [{ id: "o1" }, { id: "o2" }],
    });
    prismaMock.bankQuestion.update.mockResolvedValue({ id: "q1", explanation: null });

    const res = await PATCH(makeReq({ explanation: null }), params);
    expect(res.status).toBe(200);
    expect(prismaMock.bankQuestion.update.mock.calls[0][0].data).toEqual({ explanation: null });
  });

  it("(d) changing type to FILL_BLANK on a SINGLE_CHOICE row with no data returns 400 and writes nothing", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "SINGLE_CHOICE",
      data: null,
      options: [{ id: "o1" }, { id: "o2" }],
    });

    const res = await PATCH(makeReq({ type: "FILL_BLANK" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.bankQuestion.update).not.toHaveBeenCalled();
    expect(prismaMock.bankQuestionOption.deleteMany).not.toHaveBeenCalled();
  });

  it("(e) sending only 1 option on a SINGLE_CHOICE row returns 400", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "SINGLE_CHOICE",
      data: null,
      options: [{ id: "o1" }, { id: "o2" }],
    });

    const res = await PATCH(makeReq({ options: [{ text: "Only one", isCorrect: true }] }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.bankQuestion.update).not.toHaveBeenCalled();
  });

  it("(f) sending 2 valid options without type on a SINGLE_CHOICE row returns 200 and replaces options", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "SINGLE_CHOICE",
      data: null,
      options: [{ id: "o1" }, { id: "o2" }],
    });
    prismaMock.bankQuestion.update.mockResolvedValue({ id: "q1" });
    prismaMock.bankQuestionOption.deleteMany.mockResolvedValue({ count: 2 });
    prismaMock.bankQuestionOption.createMany.mockResolvedValue({ count: 2 });

    const res = await PATCH(
      makeReq({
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

  it("(g) metadata-only PATCH on an imported MATCHING row returns 200 and leaves type/data untouched", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "MATCHING",
      data: {
        pairs: [
          { left: "a", right: "1" },
          { left: "b", right: "2" },
        ],
      },
      options: [],
    });
    prismaMock.bankQuestion.update.mockResolvedValue({ id: "q1", prompt: "Updated" });

    const res = await PATCH(makeReq({ prompt: "Updated", points: 5, tags: ["vocab"] }), params);
    expect(res.status).toBe(200);
    const updateData = prismaMock.bankQuestion.update.mock.calls[0][0].data;
    expect(updateData).toEqual({ prompt: "Updated", points: 5, tags: ["vocab"] });
    expect("type" in updateData).toBe(false);
    expect("data" in updateData).toBe(false);
  });

  it("(h) allows admin on another teacher's question (200) and maps 401 when signed out", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u-other",
      type: "SINGLE_CHOICE",
      data: null,
      options: [{ id: "o1" }, { id: "o2" }],
    });
    prismaMock.bankQuestion.update.mockResolvedValue({ id: "q1", prompt: "Admin edit" });

    mockedRequirePermission.mockResolvedValueOnce({
      user: { id: "admin-1", role: "admin" },
    } as never);
    const adminRes = await PATCH(makeReq({ prompt: "Admin edit" }), params);
    expect(adminRes.status).toBe(200);

    mockedRequirePermission.mockRejectedValueOnce(new AuthError(401, "Unauthorized"));
    const unauthRes = await PATCH(makeReq({ prompt: "Anon" }), params);
    expect(unauthRes.status).toBe(401);
  });

  it("replaces the option set when options are provided", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "SINGLE_CHOICE",
      data: null,
      options: [{ id: "o1" }, { id: "o2" }],
    });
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
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u-other",
      type: "SINGLE_CHOICE",
      data: null,
      options: [{ id: "o1" }, { id: "o2" }],
    });
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await PATCH(makeReq({ prompt: "x" }), params);
    expect(res.status).toBe(403);
  });

  it("gates on QUIZ_MEDIA when the edit introduces media, and spreads every scalar field", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "SINGLE_CHOICE",
      data: null,
      options: [{ id: "o1" }, { id: "o2" }],
    });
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
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "SINGLE_CHOICE",
      data: null,
      options: [{ id: "o1" }, { id: "o2" }],
    });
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

  it("(i) { type: MATCHING } with no data on a MATCHING row with 2 stored pairs returns 200", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "MATCHING",
      data: {
        pairs: [
          { left: "a", right: "1" },
          { left: "b", right: "2" },
        ],
      },
      options: [],
    });
    prismaMock.bankQuestion.update.mockResolvedValue({ id: "q1", type: "MATCHING" });

    const res = await PATCH(makeReq({ type: "MATCHING" }), params);
    expect(res.status).toBe(200);
    expect(prismaMock.bankQuestion.update.mock.calls[0][0].data).toEqual({ type: "MATCHING" });
    expect(prismaMock.bankQuestionOption.deleteMany).not.toHaveBeenCalled();
  });

  it("(ii) { type: SINGLE_CHOICE } with no options on a SINGLE_CHOICE row with 2 stored options returns 200 without replacing options", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "SINGLE_CHOICE",
      data: null,
      options: [{ id: "o1" }, { id: "o2" }],
    });
    prismaMock.bankQuestion.update.mockResolvedValue({ id: "q1", type: "SINGLE_CHOICE" });

    const res = await PATCH(makeReq({ type: "SINGLE_CHOICE" }), params);
    expect(res.status).toBe(200);
    expect(prismaMock.bankQuestion.update.mock.calls[0][0].data).toEqual({ type: "SINGLE_CHOICE" });
    expect(prismaMock.bankQuestionOption.deleteMany).not.toHaveBeenCalled();
    expect(prismaMock.bankQuestionOption.createMany).not.toHaveBeenCalled();
  });

  it("(iii) { options: [] } with no type on a MATCHING row with stored pairs returns 200", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "MATCHING",
      data: {
        pairs: [
          { left: "a", right: "1" },
          { left: "b", right: "2" },
        ],
      },
      options: [],
    });
    prismaMock.bankQuestion.update.mockResolvedValue({ id: "q1", type: "MATCHING" });
    prismaMock.bankQuestionOption.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.bankQuestionOption.createMany.mockResolvedValue({ count: 0 });

    const res = await PATCH(makeReq({ options: [] }), params);
    expect(res.status).toBe(200);
    expect(prismaMock.bankQuestionOption.deleteMany).toHaveBeenCalledOnce();
    expect(prismaMock.bankQuestionOption.createMany).toHaveBeenCalledOnce();
  });

  it("(iv) { prompt: renamed } on a legacy MATCHING row whose stored data is null returns 200 (skips answer check)", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "MATCHING",
      data: null,
      options: [],
    });
    prismaMock.bankQuestion.update.mockResolvedValue({ id: "q1", prompt: "renamed" });

    const res = await PATCH(makeReq({ prompt: "renamed" }), params);
    expect(res.status).toBe(200);
    expect(prismaMock.bankQuestion.update.mock.calls[0][0].data).toEqual({ prompt: "renamed" });
    expect(prismaMock.bankQuestionOption.deleteMany).not.toHaveBeenCalled();
  });

  it("(1a) CHART row + { data: { chart } } with interactive_chart locked returns 403 and writes nothing", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "CHART",
      data: {
        chart: {
          kind: "BAR",
          tasks: { values: true, labels: false },
          series: [{ label: "A", values: [10] }],
        },
      },
      options: [],
    });
    mockedRequireFeature.mockImplementation(async (_req, key) => {
      if (key === "interactive_chart") throw new FeatureError("interactive_chart", "ultra");
    });

    const res = await PATCH(
      makeReq({
        data: {
          chart: {
            kind: "BAR",
            tasks: { values: true, labels: false },
            series: [{ label: "B", values: [20] }],
          },
        },
      }),
      params,
    );
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.code).toBe("FEATURE_LOCKED");
    expect(prismaMock.bankQuestion.update).not.toHaveBeenCalled();
  });

  it("(1b) CHART row + { prompt: x } returns 200 and does not call interactive_chart gate", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "CHART",
      data: {
        chart: {
          kind: "BAR",
          tasks: { values: true, labels: false },
          series: [{ label: "A", values: [10] }],
        },
      },
      options: [],
    });
    prismaMock.bankQuestion.update.mockResolvedValue({ id: "q1", prompt: "x" });
    mockedRequireFeature.mockRejectedValue(new FeatureError("interactive_chart", "ultra"));

    const res = await PATCH(makeReq({ prompt: "x" }), params);
    expect(res.status).toBe(200);
    expect(mockedRequireFeature).not.toHaveBeenCalled();
  });

  it("(1c) CHART row + { type: SINGLE_CHOICE, options } returns 200 even when chart gate is locked", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "CHART",
      data: {
        chart: {
          kind: "BAR",
          tasks: { values: true, labels: false },
          series: [{ label: "A", values: [10] }],
        },
      },
      options: [],
    });
    prismaMock.bankQuestion.update.mockResolvedValue({ id: "q1", type: "SINGLE_CHOICE" });
    prismaMock.bankQuestionOption.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.bankQuestionOption.createMany.mockResolvedValue({ count: 2 });
    mockedRequireFeature.mockRejectedValue(new FeatureError("interactive_chart", "ultra"));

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
    expect(mockedRequireFeature).not.toHaveBeenCalled();
  });

  it("(2) SINGLE_CHOICE row + { type: CHART } (no data) with chart gate locked returns 400 (answer check before gate)", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "SINGLE_CHOICE",
      data: null,
      options: [{ id: "o1" }, { id: "o2" }],
    });
    mockedRequireFeature.mockRejectedValue(new FeatureError("interactive_chart", "ultra"));

    const res = await PATCH(makeReq({ type: "CHART" }), params);
    expect(res.status).toBe(400);
    expect(mockedRequireFeature).not.toHaveBeenCalled();
    expect(prismaMock.bankQuestion.update).not.toHaveBeenCalled();
  });

  it("(6) empty body {} returns 400 and writes nothing", async () => {
    prismaMock.bankQuestion.findUnique.mockResolvedValue({
      ownerId: "u1",
      type: "SINGLE_CHOICE",
      data: null,
      options: [{ id: "o1" }, { id: "o2" }],
    });

    const res = await PATCH(makeReq({}), params);
    expect(res.status).toBe(400);
    expect(prismaMock.bankQuestion.update).not.toHaveBeenCalled();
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
