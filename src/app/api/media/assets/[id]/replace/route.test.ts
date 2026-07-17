import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", () => ({ requireAuth: vi.fn() }));
vi.mock("@/utils/bunny-stream", () => ({ deleteBunnyVideo: vi.fn() }));
vi.mock("@/utils/cloudflare-bucket", () => ({ deleteObject: vi.fn() }));

import { POST } from "./route";
import { requireAuth } from "@/lib/auth";
import { deleteBunnyVideo } from "@/utils/bunny-stream";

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

  it("rejects when B is not READY", async () => {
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
});
