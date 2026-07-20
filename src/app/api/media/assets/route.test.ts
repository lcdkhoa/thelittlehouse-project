import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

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
vi.mock("@/lib/media-usage", () => ({
  countUsage: vi.fn().mockResolvedValue(new Map([["m1", 3]])),
}));
vi.mock("@/utils/bunny-stream", () => ({
  bunnySignedThumbUrl: (id: string) => `thumb:${id}`,
  bunnyHlsUrl: (id: string) => `hls:${id}`,
}));

import { GET } from "./route";
import { requireAuth } from "@/lib/auth";

const mockedAuth = vi.mocked(requireAuth);

function makeReq(url = "http://x/api/media/assets"): NextRequest {
  return { headers: new Headers(), nextUrl: new URL(url), url } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedAuth.mockResolvedValue({ id: "u1", role: "teacher" } as never);
  prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 1024 } });
  prismaMock.mediaAsset.count.mockResolvedValue(1);
});

describe("GET /api/media/assets", () => {
  it("scopes a teacher to their own assets and attaches usage counts", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([
      {
        id: "m1",
        kind: "VIDEO",
        bunnyVideoId: "g",
        url: null,
        name: "Clip",
        sizeBytes: 1024,
        provider: "BUNNY",
        status: "READY",
        description: null,
        durationSec: 10,
        width: null,
        height: null,
        ownerId: "u1",
        courseId: null,
        updatedAt: new Date("2026-07-16"),
        createdAt: new Date("2026-07-16"),
      },
    ]);

    const res = await GET(makeReq());
    const json = await res.json();

    expect(prismaMock.mediaAsset.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ ownerId: "u1" }) }),
    );
    expect(json.data.assets[0].usedCount).toBe(3);
    expect(json.data.assets[0].thumbnailUrl).toBe("thumb:g");
    expect(json.data.usedBytes).toBe(1024);
  });

  it("lets an admin see every asset (no owner filter)", async () => {
    mockedAuth.mockResolvedValue({ id: "a1", role: "admin" } as never);
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    await GET(makeReq());

    const arg = prismaMock.mediaAsset.findMany.mock.calls[0][0];
    expect(arg.where.ownerId).toBeUndefined();
  });

  it("refuses a student", async () => {
    mockedAuth.mockResolvedValue({ id: "s1", role: "student" } as never);
    const res = await GET(makeReq());
    expect(res.status).toBe(403);
  });

  it("builds the where clause from kind/courseId/status/q query params", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    await GET(makeReq("http://x/api/media/assets?kind=IMAGE&courseId=c1&status=READY&q=%20Foo%20"));

    const arg = prismaMock.mediaAsset.findMany.mock.calls[0][0];
    expect(arg.where).toEqual(
      expect.objectContaining({
        ownerId: "u1",
        kind: "IMAGE",
        courseId: "c1",
        status: "READY",
        OR: [
          { name: { contains: "Foo", mode: "insensitive" } },
          { description: { contains: "Foo", mode: "insensitive" } },
        ],
      }),
    );
  });

  it("derives url/thumbnail/usedCount per asset kind and bunny linkage", async () => {
    const base = {
      name: "n",
      provider: "BUNNY",
      status: "READY",
      description: null,
      sizeBytes: 1,
      durationSec: null,
      width: null,
      height: null,
      ownerId: "u1",
      courseId: null,
      updatedAt: new Date("2026-07-16"),
      createdAt: new Date("2026-07-16"),
    };
    prismaMock.mediaAsset.findMany.mockResolvedValue([
      { ...base, id: "m1", kind: "VIDEO", bunnyVideoId: "g1", url: null },
      { ...base, id: "m2", kind: "VIDEO", bunnyVideoId: null, url: "raw-video-url" },
      { ...base, id: "m3", kind: "IMAGE", bunnyVideoId: null, url: "img-url" },
    ]);

    const res = await GET(makeReq());
    const json = await res.json();
    const [a1, a2, a3] = json.data.assets;

    expect(a1).toMatchObject({ url: "hls:g1", thumbnailUrl: "thumb:g1", usedCount: 3 });
    expect(a2).toMatchObject({ url: "raw-video-url", thumbnailUrl: null, usedCount: 0 });
    expect(a3).toMatchObject({ url: "img-url", thumbnailUrl: null, usedCount: null });
  });

  it("filters out used assets when unusedOnly=1", async () => {
    const base = {
      name: "n",
      provider: "BUNNY",
      status: "READY",
      description: null,
      sizeBytes: 1,
      durationSec: null,
      width: null,
      height: null,
      ownerId: "u1",
      courseId: null,
      updatedAt: new Date("2026-07-16"),
      createdAt: new Date("2026-07-16"),
    };
    prismaMock.mediaAsset.findMany.mockResolvedValue([
      { ...base, id: "m1", kind: "VIDEO", bunnyVideoId: "g1", url: null },
      { ...base, id: "m2", kind: "VIDEO", bunnyVideoId: null, url: "raw-video-url" },
    ]);

    const res = await GET(makeReq("http://x/api/media/assets?unusedOnly=1"));
    const json = await res.json();

    expect(json.data.assets).toHaveLength(1);
    expect(json.data.assets[0].id).toBe("m2");
  });

  it("clamps an explicit page number into skip/take", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    const res = await GET(makeReq("http://x/api/media/assets?page=3"));
    const json = await res.json();

    expect(json.data.page).toBe(3);
    expect(prismaMock.mediaAsset.findMany.mock.calls[0][0].skip).toBe(48);
  });

  it("falls back to page 1 for a non-numeric page param", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    const res = await GET(makeReq("http://x/api/media/assets?page=abc"));
    const json = await res.json();

    expect(json.data.page).toBe(1);
    expect(prismaMock.mediaAsset.findMany.mock.calls[0][0].skip).toBe(0);
  });

  it("clamps a negative page param to 1", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    const res = await GET(makeReq("http://x/api/media/assets?page=-5"));
    const json = await res.json();

    expect(json.data.page).toBe(1);
  });

  it("defaults usedBytes to 0 when the aggregate has no rows", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: null } });

    const res = await GET(makeReq());
    const json = await res.json();

    expect(json.data.usedBytes).toBe(0);
  });

  it("maps an unexpected error to a 500 via handleApiError", async () => {
    prismaMock.mediaAsset.findMany.mockRejectedValue(new Error("db down"));
    const res = await GET(makeReq());
    const json = await res.json();

    expect(res.status).toBe(500);
    expect(json.success).toBe(false);
  });
});
