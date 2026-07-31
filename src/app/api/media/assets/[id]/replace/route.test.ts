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
    // Old Bunny bits cleaned up after commit.
    expect(deleteBunnyVideo).toHaveBeenCalledWith("old");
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
    expect(deleteObject).toHaveBeenCalledWith("old-key");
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

  it("does not re-delete Bunny bits when A and B already share the same bunnyVideoId", async () => {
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
  });

  it("still returns success when best-effort old-bits cleanup throws", async () => {
    prismaMock.mediaAsset.findUnique
      .mockResolvedValueOnce({
        id: "A",
        ownerId: "u1",
        kind: "VIDEO",
        bunnyVideoId: "old",
        url: "urlOld",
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
    vi.mocked(deleteBunnyVideo).mockRejectedValueOnce(new Error("bunny down"));

    const res = await POST(makeReq({ newAssetId: "B" }), params);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.replaced).toBe(true);
  });

  it("maps a validation failure (missing newAssetId) to 400", async () => {
    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(400);
  });
});
