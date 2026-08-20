import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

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
vi.mock("@/utils/bunny-stream", () => ({ deleteBunnyVideo: vi.fn() }));
vi.mock("@/utils/cloudflare-bucket", () => ({ deleteObject: vi.fn() }));

import { POST } from "./route";
import { requireAuth } from "@/lib/auth";
import { deleteBunnyVideo } from "@/utils/bunny-stream";
import { deleteObject } from "@/utils/cloudflare-bucket";

const mockedAuth = vi.mocked(requireAuth);
const params = { params: Promise.resolve({ id: "A" }) };
function makeReq(body: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedAuth.mockResolvedValue({ id: "u1", role: "teacher" } as never);
});

describe("POST /api/media/assets/[id]/replace", () => {
  it("re-points references, deletes B, then copies B's bits onto A", async () => {
    prismaMock.mediaAsset.findUnique
      .mockResolvedValueOnce({
        id: "A",
        ownerId: "u1",
        kind: "VIDEO",
        bunnyVideoId: "old",
        url: "urlOld",
        providerKey: null,
        provider: "BUNNY",
      })
      .mockResolvedValueOnce({
        id: "B",
        ownerId: "u1",
        kind: "VIDEO",
        status: "READY",
        bunnyVideoId: "new",
        url: "urlNew",
        providerKey: null,
        sizeBytes: 9,
        durationSec: 12,
        provider: "BUNNY",
      });
    prismaMock.mediaAsset.delete.mockResolvedValue({ id: "B" });
    prismaMock.mediaAsset.update.mockResolvedValue({ id: "A" });

    const res = await POST(makeReq({ newAssetId: "B" }), params);
    expect(res.status).toBe(200);
    expect(prismaMock.lesson.updateMany).toHaveBeenCalledWith({
      where: { bunnyVideoId: "old" },
      data: { bunnyVideoId: "new", videoUrl: "urlNew" },
    });
    expect(prismaMock.mediaAsset.delete).toHaveBeenCalledWith({ where: { id: "B" } });
    expect(prismaMock.mediaAsset.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "A" },
        data: expect.objectContaining({ bunnyVideoId: "new" }),
      }),
    );
    // Hợp đồng đổi 2026-08-08: bits GỐC của A vào thùng rác thay vì bị xoá.
    expect(prismaMock.mediaAsset.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ bunnyVideoId: "old", deletedAt: expect.any(Date) }),
      }),
    );
    expect(deleteBunnyVideo).not.toHaveBeenCalled();
  });

  it("từ chối khi A hoặc B đang ở thùng rác", async () => {
    prismaMock.mediaAsset.findUnique
      .mockResolvedValueOnce({
        id: "A",
        ownerId: "u1",
        kind: "VIDEO",
        bunnyVideoId: "old",
        url: "urlOld",
        provider: "BUNNY",
        deletedAt: new Date("2026-08-06"),
      })
      .mockResolvedValueOnce({
        id: "B",
        ownerId: "u1",
        kind: "VIDEO",
        status: "READY",
        bunnyVideoId: "new",
        url: "urlNew",
        provider: "BUNNY",
        deletedAt: null,
      });

    const res = await POST(makeReq({ newAssetId: "B" }), params);
    expect(res.status).toBe(409);
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
    expect(prismaMock.mediaAsset.create).not.toHaveBeenCalled();
  });

  it("rejects an IMAGE replace (Phase 2)", async () => {
    prismaMock.mediaAsset.findUnique
      .mockResolvedValueOnce({ id: "A", ownerId: "u1", kind: "IMAGE" })
      .mockResolvedValueOnce({ id: "B", ownerId: "u1", kind: "IMAGE", status: "READY" });
    const res = await POST(makeReq({ newAssetId: "B" }), params);
    expect(res.status).toBe(400);
  });

  it("rejects a kind mismatch", async () => {
    prismaMock.mediaAsset.findUnique
      .mockResolvedValueOnce({ id: "A", ownerId: "u1", kind: "VIDEO" })
      .mockResolvedValueOnce({ id: "B", ownerId: "u1", kind: "AUDIO", status: "READY" });
    const res = await POST(makeReq({ newAssetId: "B" }), params);
    expect(res.status).toBe(400);
  });

  it("refuses when the requester does not own A", async () => {
    prismaMock.mediaAsset.findUnique
      .mockResolvedValueOnce({ id: "A", ownerId: "other", kind: "VIDEO" })
      .mockResolvedValueOnce({ id: "B", ownerId: "u1", kind: "VIDEO", status: "READY" });
    const res = await POST(makeReq({ newAssetId: "B" }), params);
    expect(res.status).toBe(404);
  });

  it("rejects when a VIDEO replacement is not READY", async () => {
    prismaMock.mediaAsset.findUnique
      .mockResolvedValueOnce({
        id: "A",
        ownerId: "u1",
        kind: "VIDEO",
        bunnyVideoId: "old",
        url: "urlOld",
      })
      .mockResolvedValueOnce({ id: "B", ownerId: "u1", kind: "VIDEO", status: "UPLOADING" });
    const res = await POST(makeReq({ newAssetId: "B" }), params);
    expect(res.status).toBe(400);
  });

  it("refuses a student", async () => {
    mockedAuth.mockResolvedValue({ id: "s1", role: "student" } as never);
    const res = await POST(makeReq({ newAssetId: "B" }), params);
    expect(res.status).toBe(403);
  });

  it("404s when asset A does not exist", async () => {
    prismaMock.mediaAsset.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "B", ownerId: "u1", kind: "VIDEO", status: "READY" });
    const res = await POST(makeReq({ newAssetId: "B" }), params);
    expect(res.status).toBe(404);
  });

  it("lets an admin replace assets they do not own", async () => {
    mockedAuth.mockResolvedValue({ id: "admin1", role: "admin" } as never);
    prismaMock.mediaAsset.findUnique
      .mockResolvedValueOnce({
        id: "A",
        ownerId: "other-teacher",
        kind: "VIDEO",
        bunnyVideoId: "old",
        url: "urlOld",
      })
      .mockResolvedValueOnce({
        id: "B",
        ownerId: "another-teacher",
        kind: "VIDEO",
        status: "READY",
        bunnyVideoId: "new",
        url: "urlNew",
      });
    prismaMock.mediaAsset.delete.mockResolvedValue({ id: "B" });
    prismaMock.mediaAsset.update.mockResolvedValue({ id: "A" });

    const res = await POST(makeReq({ newAssetId: "B" }), params);
    expect(res.status).toBe(200);
  });

  it("re-points AUDIO references and cleans up the old provider object", async () => {
    prismaMock.mediaAsset.findUnique
      .mockResolvedValueOnce({
        id: "A",
        ownerId: "u1",
        kind: "AUDIO",
        url: "audioOld",
        providerKey: "old-key",
      })
      .mockResolvedValueOnce({
        id: "B",
        ownerId: "u1",
        kind: "AUDIO",
        // The state a real audio upload is actually in: audio-upload-url writes
        // UPLOADING and the client PUTs straight to R2 with no completion ping
        // (spec §5), so an audio asset NEVER reaches READY. A fixture that says
        // READY here tests a row shape production never produces.
        status: "UPLOADING",
        url: "audioNew",
        providerKey: "new-key",
        sizeBytes: 5,
        durationSec: 30,
      });
    prismaMock.mediaAsset.delete.mockResolvedValue({ id: "B" });
    prismaMock.mediaAsset.update.mockResolvedValue({ id: "A" });

    const res = await POST(makeReq({ newAssetId: "B" }), params);
    expect(res.status).toBe(200);
    expect(prismaMock.lesson.updateMany).toHaveBeenCalledWith({
      where: { audioUrl: "audioOld" },
      data: { audioUrl: "audioNew" },
    });
    expect(prismaMock.question.updateMany).toHaveBeenCalledWith({
      where: { mediaUrl: "audioOld" },
      data: { mediaUrl: "audioNew" },
    });
    expect(prismaMock.questionOption.updateMany).toHaveBeenCalledWith({
      where: { mediaUrl: "audioOld" },
      data: { mediaUrl: "audioNew" },
    });
    expect(prismaMock.bankQuestion.updateMany).toHaveBeenCalledWith({
      where: { mediaUrl: "audioOld" },
      data: { mediaUrl: "audioNew" },
    });
    expect(prismaMock.bankQuestionOption.updateMany).toHaveBeenCalledWith({
      where: { mediaUrl: "audioOld" },
      data: { mediaUrl: "audioNew" },
    });
    // Bits cũ (`old-key`) vào thùng rác thay vì bị xoá khỏi R2.
    expect(prismaMock.mediaAsset.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ providerKey: "old-key", deletedAt: expect.any(Date) }),
      }),
    );
    expect(deleteObject).not.toHaveBeenCalled();
  });

  it("rejects an AUDIO replacement whose bits are not in R2 yet (no url)", async () => {
    // AUDIO readiness is "has a url", so the still-uploading case must stay
    // rejected — the D-247 fix is a narrower gate, not a removed one.
    prismaMock.mediaAsset.findUnique
      .mockResolvedValueOnce({
        id: "A",
        ownerId: "u1",
        kind: "AUDIO",
        url: "audioOld",
        providerKey: "old-key",
      })
      .mockResolvedValueOnce({
        id: "B",
        ownerId: "u1",
        kind: "AUDIO",
        status: "UPLOADING",
        url: null,
        providerKey: "new-key",
      });

    const res = await POST(makeReq({ newAssetId: "B" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.lesson.updateMany).not.toHaveBeenCalled();
    expect(prismaMock.mediaAsset.delete).not.toHaveBeenCalled();
  });

  it("skips reference re-pointing when A has no linked bits (no bunnyVideoId/url)", async () => {
    prismaMock.mediaAsset.findUnique
      .mockResolvedValueOnce({
        id: "A",
        ownerId: "u1",
        kind: "VIDEO",
        bunnyVideoId: null,
        url: null,
      })
      .mockResolvedValueOnce({
        id: "B",
        ownerId: "u1",
        kind: "VIDEO",
        status: "READY",
        bunnyVideoId: "new",
        url: "urlNew",
      });
    prismaMock.mediaAsset.delete.mockResolvedValue({ id: "B" });
    prismaMock.mediaAsset.update.mockResolvedValue({ id: "A" });

    const res = await POST(makeReq({ newAssetId: "B" }), params);
    expect(res.status).toBe(200);
    expect(prismaMock.lesson.updateMany).not.toHaveBeenCalled();
    // No old bunnyVideoId means nothing to clean up post-commit.
    expect(deleteBunnyVideo).not.toHaveBeenCalled();
  });

  it("A và B trùng bunnyVideoId ⇒ row lưu trữ KHÔNG mang lại handle đó (cột @unique)", async () => {
    prismaMock.mediaAsset.findUnique
      .mockResolvedValueOnce({
        id: "A",
        ownerId: "u1",
        kind: "VIDEO",
        bunnyVideoId: "same",
        url: "urlOld",
      })
      .mockResolvedValueOnce({
        id: "B",
        ownerId: "u1",
        kind: "VIDEO",
        status: "READY",
        bunnyVideoId: "same",
        url: "urlNew",
      });
    prismaMock.mediaAsset.delete.mockResolvedValue({ id: "B" });
    prismaMock.mediaAsset.update.mockResolvedValue({ id: "A" });

    const res = await POST(makeReq({ newAssetId: "B" }), params);
    expect(res.status).toBe(200);
    expect(deleteBunnyVideo).not.toHaveBeenCalled();
    // A vẫn giữ "same" sau khi update, nên row lưu trữ chỉ được mang url cũ.
    // Chép nguyên bunnyVideoId sang là vi phạm @unique trên DB thật (mock không bắt).
    expect(prismaMock.mediaAsset.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ bunnyVideoId: null, url: "urlOld" }),
      }),
    );
  });

  it("bits không đổi gì ⇒ KHÔNG tạo row lưu trữ (không rác vô nghĩa trong thùng rác)", async () => {
    prismaMock.mediaAsset.findUnique
      .mockResolvedValueOnce({
        id: "A",
        ownerId: "u1",
        kind: "VIDEO",
        bunnyVideoId: "same",
        url: "same-url",
        providerKey: "same-key",
      })
      .mockResolvedValueOnce({
        id: "B",
        ownerId: "u1",
        kind: "VIDEO",
        status: "READY",
        bunnyVideoId: "same",
        url: "same-url",
        providerKey: "same-key",
      });
    prismaMock.mediaAsset.delete.mockResolvedValue({ id: "B" });
    prismaMock.mediaAsset.update.mockResolvedValue({ id: "A" });

    const res = await POST(makeReq({ newAssetId: "B" }), params);
    expect(res.status).toBe(200);
    expect(prismaMock.mediaAsset.create).not.toHaveBeenCalled();
  });

  it("maps a validation failure (missing newAssetId) to 400", async () => {
    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(400);
  });
});

// D-394. Transcript thuộc về BITS chứ không thuộc về row (luật của
// `src/lib/audio-transcript.ts`), nên khi bits di chuyển thì transcript phải đi theo.
// Lỗi có từ D-251: A nhận url/size/duration của B nhưng GIỮ transcript cũ của mình,
// tức giáo viên đọc lời của một tệp KHÁC.
describe("transcript đi theo bits khi thay tệp", () => {
  const A_WITH_TRANSCRIPT = {
    id: "A",
    name: "Bai nghe 1",
    ownerId: "u1",
    courseId: "c1",
    kind: "AUDIO",
    status: "READY",
    provider: "R2",
    bunnyVideoId: null,
    url: "https://r2/old.mp3",
    providerKey: "old.mp3",
    sizeBytes: 10,
    durationSec: 60,
    deletedAt: null,
    transcript: "loi cua file CU",
    transcriptSource: "manual",
    transcriptVtt: "WEBVTT\n\ncu",
    transcriptStatus: "DONE",
    transcriptError: null,
    transcriptRequestedAt: new Date("2026-08-01"),
  };
  const B_FRESH_UPLOAD = {
    id: "B",
    name: "Bai nghe 1 moi",
    ownerId: "u1",
    courseId: "c1",
    kind: "AUDIO",
    status: "UPLOADING",
    provider: "R2",
    bunnyVideoId: null,
    url: "https://r2/new.mp3",
    providerKey: "new.mp3",
    sizeBytes: 20,
    durationSec: 90,
    deletedAt: null,
    transcript: null,
    transcriptSource: null,
    transcriptVtt: null,
    transcriptStatus: null,
    transcriptError: null,
    transcriptRequestedAt: null,
  };

  const arrange = (a = A_WITH_TRANSCRIPT, b = B_FRESH_UPLOAD) => {
    prismaMock.mediaAsset.findUnique
      .mockResolvedValueOnce(a as never)
      .mockResolvedValueOnce(b as never);
    prismaMock.mediaAsset.update.mockResolvedValue({ id: "A" } as never);
    prismaMock.mediaAsset.create.mockResolvedValue({ id: "arch" } as never);
  };

  it("A nhận transcript của B — B vừa upload nên không có, tức lời cũ bị dọn", async () => {
    arrange();

    const res = await POST(makeReq({ newAssetId: "B" }), params);

    expect(res.status).toBe(200);
    expect(prismaMock.mediaAsset.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "A" },
        data: expect.objectContaining({
          transcript: null,
          transcriptSource: null,
          transcriptVtt: null,
          transcriptStatus: null,
          transcriptError: null,
          transcriptRequestedAt: null,
        }),
      }),
    );
  });

  it("B ĐÃ có transcript thì A thừa hưởng đúng transcript đó, không phải null", async () => {
    arrange(A_WITH_TRANSCRIPT, {
      ...B_FRESH_UPLOAD,
      transcript: "loi cua file MOI",
      transcriptSource: "asr",
      transcriptVtt: "WEBVTT\n\nmoi",
      transcriptStatus: "DONE",
    });

    await POST(makeReq({ newAssetId: "B" }), params);

    expect(prismaMock.mediaAsset.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "A" },
        data: expect.objectContaining({
          transcript: "loi cua file MOI",
          transcriptSource: "asr",
          transcriptVtt: "WEBVTT\n\nmoi",
          transcriptStatus: "DONE",
        }),
      }),
    );
  });

  it("row lưu trữ giữ transcript CŨ của A, vì nó đang giữ bits cũ của A", async () => {
    arrange();

    await POST(makeReq({ newAssetId: "B" }), params);

    expect(prismaMock.mediaAsset.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          transcript: "loi cua file CU",
          transcriptSource: "manual",
          transcriptVtt: "WEBVTT\n\ncu",
        }),
      }),
    );
  });
});
