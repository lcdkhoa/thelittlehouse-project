import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for POST /api/bank/questions/import-docx — parse a .docx into the owner's
 * bank. `withFeature` is mocked to a pass-through so the quiz_import_docx gate
 * doesn't need a live entitlement; the docx parser + bank-size gate are mocked.
 * Drives a fake FormData with a Node File whose bytes start with the PK magic.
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

vi.mock("@/lib/entitlements", () => ({ requireWithin: vi.fn() }));
// Pass-through: withFeature(key, handler) → handler (gate bypassed for the test).
vi.mock("@/lib/with-feature", () => ({ withFeature: (_key: string, handler: unknown) => handler }));
vi.mock("@/lib/docx-quiz-parser", () => ({ parseDocxQuiz: vi.fn() }));

import { POST } from "./route";
import { requireAuth, requirePermission } from "@/lib/auth";
import { parseDocxQuiz } from "@/lib/docx-quiz-parser";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedParse = vi.mocked(parseDocxQuiz);

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** A File whose first bytes are the PK zip magic the route sniffs for. */
function docxFile(name = "test.docx", type = DOCX_MIME, extraBytes = 8): File {
  const bytes = new Uint8Array(4 + extraBytes);
  bytes[0] = 0x50; // 'P'
  bytes[1] = 0x4b; // 'K'
  return new File([bytes], name, { type });
}
function makeReq(file: File | null): NextRequest {
  const fd = new FormData();
  if (file) fd.set("file", file);
  return { headers: new Headers(), formData: async () => fd } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
  mockedRequirePermission.mockResolvedValue({ user: { id: "u1" } } as never);
  // Index tham chiếu media (pha C) — proxy lười trả `undefined` cho model chưa mock.
  prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
  prismaMock.mediaAsset.findMany.mockResolvedValue([]);
});

describe("POST /api/bank/questions/import-docx", () => {
  it("parses and persists questions", async () => {
    mockedParse.mockResolvedValue({
      questions: [
        {
          prompt: "Q1",
          type: "SINGLE_CHOICE",
          points: 1,
          options: [{ text: "A", isCorrect: true }],
        },
      ],
      warnings: [],
    } as never);
    prismaMock.bankQuestion.count.mockResolvedValue(0);
    prismaMock.bankQuestion.create.mockResolvedValue({ id: "q1" });

    const res = await POST(makeReq(docxFile()));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.count).toBe(1);
    expect(prismaMock.bankQuestion.create).toHaveBeenCalledOnce();
  });

  // ── Index media JSONB + cầu chì (spec 2026-08-08 §7, pha C) ───────────────
  it("index media JSONB của row vừa nhập rồi đóng dấu indexedAt", async () => {
    mockedParse.mockResolvedValue({
      questions: [
        {
          prompt: "Q1",
          type: "MATCHING",
          points: 1,
          options: [],
          data: { pairs: [{ leftMedia: { url: "https://cdn/l.png", kind: "IMAGE" } }] },
        },
      ],
      warnings: [],
    } as never);
    prismaMock.bankQuestion.count.mockResolvedValue(0);
    prismaMock.bankQuestion.create.mockResolvedValue({
      id: "q1",
      data: { pairs: [{ leftMedia: { url: "https://cdn/l.png", kind: "IMAGE" } }] },
    });

    await POST(makeReq(docxFile()));

    expect(prismaMock.mediaBodyRef.createMany).toHaveBeenCalledWith({
      data: [
        { bankQuestionId: "q1", source: "BANK", usageKey: "https://cdn/l.png", assetId: null },
      ],
    });
    expect(prismaMock.bankQuestion.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["q1"] } },
      data: { indexedAt: expect.any(Date) },
    });
  });

  it("returns 400 when no file is provided", async () => {
    const res = await POST(makeReq(null));
    expect(res.status).toBe(400);
  });

  it("returns 415 for a non-.docx name", async () => {
    const res = await POST(makeReq(docxFile("test.pdf", "application/pdf")));
    expect(res.status).toBe(415);
  });

  it("returns 415 when the bytes are not a real docx (no PK magic)", async () => {
    const notZip = new File([new Uint8Array([1, 2, 3, 4])], "test.docx", { type: DOCX_MIME });
    const res = await POST(makeReq(notZip));
    expect(res.status).toBe(415);
  });

  it("returns 422 when no questions are found", async () => {
    mockedParse.mockResolvedValue({ questions: [], warnings: [] } as never);
    const res = await POST(makeReq(docxFile()));
    expect(res.status).toBe(422);
  });
});
