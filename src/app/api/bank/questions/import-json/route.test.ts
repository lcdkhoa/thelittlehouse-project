import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * POST /api/bank/questions/import-json — two-phase JSON import into the bank.
 * Uses the real parseJsonUpload + parseJsonQuiz; gates are mocked.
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

vi.mock("@/lib/entitlements", () => ({
  getLimit: vi.fn(),
  requireFeature: vi.fn(),
  requireWithin: vi.fn(),
}));

vi.mock("@/lib/with-feature", async () => {
  const { handleApiError } = await import("@/lib/api-helpers");
  return {
    withFeature: (_key: string, handler: unknown) => {
      const h = handler as (req: NextRequest) => Promise<Response>;
      return async (req: NextRequest) => {
        try {
          return await h(req);
        } catch (error) {
          return handleApiError(error, `${req.method} ${new URL(req.url).pathname}`);
        }
      };
    },
  };
});

import { POST } from "./route";
import { AuthError, requireAuth, requirePermission } from "@/lib/auth";
import { getLimit, requireFeature, requireWithin } from "@/lib/entitlements";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedGetLimit = vi.mocked(getLimit);
const mockedRequireFeature = vi.mocked(requireFeature);
const mockedRequireWithin = vi.mocked(requireWithin);

const validJson = [{ question: "Q1?", answers: ["A", "B"], correct: "1" }];

function jsonFile(content: unknown, name = "quiz.json"): File {
  return new File([JSON.stringify(content)], name, { type: "application/json" });
}

function makeReq(file: File | null, commit = false): NextRequest {
  const fd = new FormData();
  if (file) fd.set("file", file);
  if (commit) fd.set("commit", "true");
  return {
    headers: new Headers(),
    method: "POST",
    url: "http://localhost/api/bank/questions/import-json",
    formData: async () => fd,
  } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
  mockedRequirePermission.mockResolvedValue({ user: { id: "u1" } } as never);
  mockedGetLimit.mockResolvedValue(500);
  mockedRequireFeature.mockResolvedValue(undefined);
  mockedRequireWithin.mockResolvedValue(undefined);
  prismaMock.bankQuestion.count.mockResolvedValue(0);
  prismaMock.bankQuestion.create.mockResolvedValue({ id: "q1" });
  // Index tham chiếu media (pha C) — proxy lười trả `undefined` cho model chưa mock.
  prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
  prismaMock.mediaAsset.findMany.mockResolvedValue([]);
});

describe("POST /api/bank/questions/import-json", () => {
  it("returns a preview without persisting when commit=false", async () => {
    const res = await POST(makeReq(jsonFile(validJson)));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.validCount).toBe(1);
    expect(body.data.total).toBe(1);
    expect(prismaMock.bankQuestion.create).not.toHaveBeenCalled();
  });

  it("creates bank questions when commit=true", async () => {
    const res = await POST(makeReq(jsonFile(validJson), true));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.count).toBe(1);
    expect(prismaMock.bankQuestion.create).toHaveBeenCalledOnce();
  });

  // ── Cầu chì index (spec 2026-08-08 §7, pha C) ─────────────────────────────
  it("đóng dấu indexedAt cho mọi row vừa nhập — nếu không, nhập một lô là mở cầu chì", async () => {
    // Route này không ghi `data` nên không có media JSONB nào để index, nhưng
    // cầu chì vẫn phải hạ: một lô nhập để `indexedAt = null` sẽ làm cả thư viện
    // media của giáo viên rơi về nhãn "Không xác định".
    await POST(makeReq(jsonFile(validJson), true));
    expect(prismaMock.bankQuestion.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["q1"] } },
      data: { indexedAt: expect.any(Date) },
    });
  });

  it("returns 400 when no file is provided", async () => {
    const res = await POST(makeReq(null));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("MISSING_FILE");
  });

  it("returns 422 NO_VALID_QUESTIONS on commit when every item is invalid", async () => {
    const invalid = [{ question: "", answers: ["A"], correct: "1" }];
    const res = await POST(makeReq(jsonFile(invalid), true));
    const body = await res.json();

    expect(res.status).toBe(422);
    expect(body.error).toBe("NO_VALID_QUESTIONS");
    expect(prismaMock.bankQuestion.create).not.toHaveBeenCalled();
  });

  it("maps requirePermission AuthError to 403", async () => {
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await POST(makeReq(jsonFile(validJson)));
    expect(res.status).toBe(403);
  });

  it("maps requireWithin FEATURE_LOCKED to 403", async () => {
    const { FeatureError } = await import("@/lib/entitlements-core");
    mockedRequireWithin.mockRejectedValue(
      new FeatureError("FEATURE_LOCKED", "question_bank_size", "premium", {
        limit: 50,
        current: 50,
      }),
    );

    const res = await POST(makeReq(jsonFile(validJson), true));
    expect(res.status).toBe(403);
  });

  it("parses MULTIPLE_CHOICE when correct lists multiple answers", async () => {
    const multi = [{ question: "Q?", answers: ["A", "B", "C"], correct: "3,2" }];
    const res = await POST(makeReq(jsonFile(multi)));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.validCount).toBe(1);
  });
});
