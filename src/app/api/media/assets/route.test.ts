import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", () => ({ requireAuth: vi.fn() }));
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
});
