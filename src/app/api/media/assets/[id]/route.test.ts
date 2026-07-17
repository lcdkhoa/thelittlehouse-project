import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", () => ({ requireAuth: vi.fn() }));
vi.mock("@/lib/media-usage", () => ({
  countUsage: vi.fn(),
  findUsage: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/utils/bunny-stream", () => ({ deleteBunnyVideo: vi.fn() }));
vi.mock("@/utils/cloudflare-bucket", () => ({ deleteObject: vi.fn() }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));
vi.mock("cloudinary", () => ({
  v2: { config: vi.fn(), uploader: { destroy: vi.fn() } },
}));

import { GET, PATCH, DELETE } from "./route";
import { requireAuth } from "@/lib/auth";
import { countUsage, findUsage } from "@/lib/media-usage";
import { deleteBunnyVideo } from "@/utils/bunny-stream";
import { logAdminAction } from "@/lib/admin-audit";

const mockedAuth = vi.mocked(requireAuth);
const mockedCount = vi.mocked(countUsage);
const mockedFind = vi.mocked(findUsage);
const params = { params: Promise.resolve({ id: "m1" }) };

function makeReq(body?: unknown, url = "http://x/api/media/assets/m1"): NextRequest {
  return {
    headers: new Headers(),
    json: async () => body,
    nextUrl: new URL(url),
    url,
  } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedAuth.mockResolvedValue({ id: "u1", role: "teacher", email: "t@x.com" } as never);
  mockedFind.mockResolvedValue([]);
});

describe("GET /api/media/assets/[id]", () => {
  it("returns the asset detail + usage for the owner", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      ownerId: "u1",
      kind: "VIDEO",
      bunnyVideoId: "g",
      url: null,
      name: "Clip",
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-02"),
    });
    mockedFind.mockResolvedValue([
      { kind: "lesson", lessonId: "l1", lessonTitle: "L1", label: "L1" },
    ]);
    const res = await GET(makeReq(), params);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.data.usage).toHaveLength(1);
  });

  it("refuses another teacher's asset with 404", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ id: "m1", ownerId: "other" });
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });
});

describe("PATCH /api/media/assets/[id]", () => {
  it("edits name/description on the teacher's own asset", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ id: "m1", ownerId: "u1" });
    prismaMock.mediaAsset.update.mockResolvedValue({
      id: "m1",
      name: "New",
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-02"),
    });
    const res = await PATCH(makeReq({ name: "New" }), params);
    expect(res.status).toBe(200);
    expect(prismaMock.mediaAsset.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "m1" },
        data: expect.objectContaining({ name: "New" }),
      }),
    );
  });

  it("refuses another teacher's asset", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ id: "m1", ownerId: "other" });
    const res = await PATCH(makeReq({ name: "New" }), params);
    expect(res.status).toBe(404);
  });
});

describe("DELETE /api/media/assets/[id]", () => {
  it("blocks a teacher with 409 when the asset is in use", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      ownerId: "u1",
      kind: "VIDEO",
      bunnyVideoId: "g",
      url: null,
      provider: "BUNNY",
      providerKey: null,
    });
    mockedCount.mockResolvedValue(new Map([["m1", 2]]));
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(409);
    expect(prismaMock.mediaAsset.delete).not.toHaveBeenCalled();
  });

  it("deletes an unused video and cleans up Bunny", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      ownerId: "u1",
      kind: "VIDEO",
      bunnyVideoId: "g",
      url: null,
      provider: "BUNNY",
      providerKey: null,
    });
    mockedCount.mockResolvedValue(new Map([["m1", 0]]));
    prismaMock.mediaAsset.delete.mockResolvedValue({ id: "m1" });
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect(deleteBunnyVideo).toHaveBeenCalledWith("g");
    expect(logAdminAction).not.toHaveBeenCalled();
  });

  it("lets an admin force-delete an in-use asset and clear references", async () => {
    mockedAuth.mockResolvedValue({ id: "a1", role: "admin", email: "a@x.com" } as never);
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      name: "Clip",
      ownerId: "u1",
      kind: "VIDEO",
      bunnyVideoId: "g",
      url: null,
      provider: "BUNNY",
      providerKey: null,
    });
    mockedCount.mockResolvedValue(new Map([["m1", 2]]));
    prismaMock.mediaAsset.delete.mockResolvedValue({ id: "m1" });
    const res = await DELETE(makeReq(undefined, "http://x/api/media/assets/m1?force=1"), params);
    expect(res.status).toBe(200);
    expect(prismaMock.lesson.updateMany).toHaveBeenCalled();
    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: "media_asset.delete", resource: "media_asset" }),
    );
  });

  it("refuses another teacher's asset with 404", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      ownerId: "other",
      kind: "VIDEO",
    });
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
  });
});
