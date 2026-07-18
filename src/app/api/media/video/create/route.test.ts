import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(async () => ({ id: "u1", role: "teacher" })),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: { course: { findUnique: vi.fn(async () => ({ owner: { tier: "premium" } })) } },
}));
vi.mock("@/lib/entitlements", () => ({
  getLimitForTier: vi.fn(async () => 500),
  getFeatureValueForTier: vi.fn(async () => "1080p"),
}));
vi.mock("@/utils/bunny-stream", () => ({
  createBunnyVideo: vi.fn(async () => ({ videoId: "guid-1", libraryId: "12345" })),
  signTusUpload: vi.fn(() => ({ signature: "sig", expiration: 111, libraryId: "12345" })),
  bunnyHlsUrl: vi.fn(() => "https://vz.b-cdn.net/guid-1/playlist.m3u8"),
}));
vi.mock("@/lib/media-assets", () => ({
  createMediaAsset: vi.fn(async () => ({ id: "m1" })),
  resolveOwnerId: vi.fn(async () => "u1"),
  completeMediaAsset: vi.fn(),
}));
vi.mock("@/lib/media-storage", () => ({ assertStorageWithin: vi.fn() }));

import { POST } from "./route";
import { prisma } from "@/lib/prisma";
import { getLimitForTier } from "@/lib/entitlements";

function req(body: unknown) {
  return new NextRequest("http://test/api/media/video/create", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

describe("POST /api/media/video/create", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates a video and returns signed TUS credentials within the size cap", async () => {
    const res = await POST(
      req({ title: "L1", size: 100 * 1024 * 1024, sourceHeight: 1080, courseId: "c1" }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.videoId).toBe("guid-1");
    expect(json.data.hlsUrl).toContain("playlist.m3u8");
  });

  it("rejects a file above the owner-tier MB cap (413)", async () => {
    const res = await POST(
      req({ title: "L1", size: 600 * 1024 * 1024, sourceHeight: 1080, courseId: "c1" }),
    );
    expect(res.status).toBe(413);
  });

  it("rejects a >1080p source when the owner tier lacks 4k (403)", async () => {
    const res = await POST(
      req({ title: "L1", size: 10 * 1024 * 1024, sourceHeight: 2160, courseId: "c1" }),
    );
    expect(res.status).toBe(403);
  });

  it("resolves the cap on the owner's EFFECTIVE tier — an expired paid tier reads as free", async () => {
    // Owner's `tier` column still says premium, but it expired before the daily
    // cron flipped it. The cap must resolve on the effective tier (free), not the
    // stale raw column.
    vi.mocked(prisma.course.findUnique).mockResolvedValueOnce({
      owner: { tier: "premium", tierExpiresAt: new Date("2020-01-01") },
    } as never);

    await POST(req({ title: "L1", size: 10 * 1024 * 1024, sourceHeight: 1080, courseId: "c1" }));

    expect(getLimitForTier).toHaveBeenCalledWith("free", "video_upload_max_mb");
  });
});
