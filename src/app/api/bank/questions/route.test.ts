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
  // Index tham chiếu media (pha C). `prismaMock` là proxy lười — model chưa mock
  // trả `undefined`, KHÔNG trả `[]` — nên thiếu default này thì test POST sẵn có
  // nổ ở `.map`, không phải vì hồi quy thật.
  prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
  prismaMock.mediaAsset.findMany.mockResolvedValue([]);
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

  it("type CSV → { in: [...] }", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    prismaMock.bankQuestion.count.mockResolvedValue(0);
    prismaMock.bankQuestion.findMany.mockResolvedValue([]);

    await GET(makeReq(undefined, "?type=MULTIPLE_CHOICE,FILL_BLANK"));

    expect(prismaMock.bankQuestion.findMany.mock.calls[0][0].where.type).toEqual({
      in: ["MULTIPLE_CHOICE", "FILL_BLANK"],
    });
  });

  it("nhiều thẻ → hasSome (khớp BẤT KỲ thẻ nào), không phải hasEvery", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    prismaMock.bankQuestion.count.mockResolvedValue(0);
    prismaMock.bankQuestion.findMany.mockResolvedValue([]);

    await GET(makeReq(undefined, "?tag=aptis,writing"));

    expect(prismaMock.bankQuestion.findMany.mock.calls[0][0].where.tags).toEqual({
      hasSome: ["aptis", "writing"],
    });
  });

  it("nhận cả key lặp lại, không chỉ CSV — đối xứng với /api/media/assets", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    prismaMock.bankQuestion.count.mockResolvedValue(0);
    prismaMock.bankQuestion.findMany.mockResolvedValue([]);

    await GET(makeReq(undefined, "?tag=aptis&tag=writing&type=TRUE_FALSE&type=FILL_BLANK"));

    const where = prismaMock.bankQuestion.findMany.mock.calls[0][0].where;
    expect(where.tags).toEqual({ hasSome: ["aptis", "writing"] });
    expect(where.type).toEqual({ in: ["TRUE_FALSE", "FILL_BLANK"] });
  });

  // Chốt hành vi CŨ không đổi: `Object.fromEntries(searchParams)` lấy giá trị CUỐI
  // (khác `searchParams.get()` — lấy giá trị ĐẦU). Gộp thành "1,2" thì `z.coerce`
  // ra NaN ⇒ 400 cho một URL vốn vẫn hiện được danh sách.
  it("page lặp lại KHÔNG bị gộp thành '1,2', và vẫn lấy giá trị CUỐI như trước", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    prismaMock.bankQuestion.count.mockResolvedValue(0);
    prismaMock.bankQuestion.findMany.mockResolvedValue([]);

    const res = await GET(makeReq(undefined, "?page=1&page=2"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.page).toBe(2);
  });

  it("trộn CSV và key lặp trong cùng một URL", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    prismaMock.bankQuestion.count.mockResolvedValue(0);
    prismaMock.bankQuestion.findMany.mockResolvedValue([]);

    await GET(makeReq(undefined, "?tag=a,b&tag=c"));

    expect(prismaMock.bankQuestion.findMany.mock.calls[0][0].where.tags).toEqual({
      hasSome: ["a", "b", "c"],
    });
  });

  it("thẻ rỗng không sinh { hasSome: [] }", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    prismaMock.bankQuestion.count.mockResolvedValue(0);
    prismaMock.bankQuestion.findMany.mockResolvedValue([]);

    await GET(makeReq(undefined, "?tag="));

    expect("tags" in prismaMock.bankQuestion.findMany.mock.calls[0][0].where).toBe(false);
  });

  it("facet thẻ tính trên TOÀN BỘ bank của chủ sở hữu, không co theo filter", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    prismaMock.bankQuestion.count.mockResolvedValue(0);
    prismaMock.bankQuestion.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ tags: ["aptis", "writing"] }, { tags: ["writing", "math"] }]);

    const res = await GET(makeReq(undefined, "?tag=aptis"));
    const body = await res.json();

    const facetCall = prismaMock.bankQuestion.findMany.mock.calls.find(
      (c) => c[0]?.select?.tags !== undefined,
    );
    expect(facetCall?.[0]?.where?.tags).toBeUndefined();
    expect(facetCall?.[0]?.where?.ownerId).toBe("u1");
    expect(body.data.facets.tags).toEqual(["aptis", "math", "writing"]);
  });

  it("bank là của riêng người tạo — người khác không thấy", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t2", role: "teacher" } as never);
    prismaMock.bankQuestion.count.mockResolvedValue(0);
    prismaMock.bankQuestion.findMany.mockResolvedValue([]);

    await GET(makeReq());

    for (const call of prismaMock.bankQuestion.findMany.mock.calls) {
      expect(call[0].where.ownerId).toBe("t2");
    }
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

  // ── Index media JSONB (spec 2026-08-08 §7, pha C) ─────────────────────────
  it("ghi ref BANK cho media JSONB rồi mới đóng dấu indexedAt", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u1" } } as never);
    prismaMock.bankQuestion.count.mockResolvedValue(0);
    const pairs = [
      { left: "a", right: "b", leftMedia: { url: "https://cdn/l.png", kind: "IMAGE" } },
      { left: "c", right: "d" },
    ];
    // Route đánh index theo ROW ĐÃ LƯU (nguồn sự thật), không theo payload — nên
    // mock phải trả `data` đúng như DB trả, đúng bằng lý do PATCH cũng làm vậy.
    prismaMock.bankQuestion.create.mockResolvedValue({ id: "b1", options: [], data: { pairs } });

    await POST(makeReq({ ...validQuestion, type: "MATCHING", options: [], data: { pairs } }));

    expect(prismaMock.mediaBodyRef.createMany).toHaveBeenCalledWith({
      data: [
        { bankQuestionId: "b1", source: "BANK", usageKey: "https://cdn/l.png", assetId: null },
      ],
    });
    expect(prismaMock.bankQuestion.update).toHaveBeenCalledWith({
      where: { id: "b1" },
      data: { indexedAt: expect.any(Date) },
    });
  });

  it("câu hỏi không có media JSONB vẫn được đóng dấu — cầu chì phải hạ được", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u1" } } as never);
    prismaMock.bankQuestion.count.mockResolvedValue(0);
    prismaMock.bankQuestion.create.mockResolvedValue({ id: "b2", options: [] });

    await POST(makeReq(validQuestion));

    expect(prismaMock.mediaBodyRef.createMany).not.toHaveBeenCalled();
    expect(prismaMock.bankQuestion.update).toHaveBeenCalledWith({
      where: { id: "b2" },
      data: { indexedAt: expect.any(Date) },
    });
  });
});
