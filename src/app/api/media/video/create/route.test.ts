import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
  return {
    AuthError,
    requireAuth: vi.fn(async () => ({ id: "u1", role: "teacher" })),
    isCourseTeacher: vi.fn(async () => true),
  };
});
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
import { isCourseTeacher, requireAuth } from "@/lib/auth";
import { getFeatureValueForTier, getLimitForTier } from "@/lib/entitlements";
import { assertStorageWithin } from "@/lib/media-storage";

const mockedAuth = vi.mocked(requireAuth);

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

  it("refuses a student", async () => {
    mockedAuth.mockResolvedValueOnce({ id: "s1", role: "student" } as never);
    const res = await POST(
      req({ title: "L1", size: 10 * 1024 * 1024, sourceHeight: 1080, courseId: "c1" }),
    );
    expect(res.status).toBe(403);
  });

  it("bypasses the courseId/owner-tier lookup entirely for an admin (uncapped, 4k allowed)", async () => {
    mockedAuth.mockResolvedValueOnce({ id: "admin1", role: "admin" } as never);
    const res = await POST(
      req({ title: "L1", size: 900 * 1024 * 1024, sourceHeight: 2160, courseId: null }),
    );
    expect(res.status).toBe(200);
    expect(prisma.course.findUnique).not.toHaveBeenCalled();
    expect(assertStorageWithin).not.toHaveBeenCalled();
  });

  it("allows a library-page upload without courseId, resolving caps on the actor's tier (D-246)", async () => {
    mockedAuth.mockResolvedValueOnce({ id: "u1", role: "teacher", tier: "premium" } as never);
    const res = await POST(
      req({ title: "L1", size: 10 * 1024 * 1024, sourceHeight: 1080, courseId: null }),
    );
    expect(res.status).toBe(200);
    expect(prisma.course.findUnique).not.toHaveBeenCalled();
    expect(getLimitForTier).toHaveBeenCalledWith("premium", "video_upload_max_mb");
    expect(assertStorageWithin).toHaveBeenCalledWith(
      expect.objectContaining({ ownerId: "u1", ownerTier: "premium", addBytes: 10 * 1024 * 1024 }),
    );
  });

  it("404s when the course doesn't exist", async () => {
    vi.mocked(prisma.course.findUnique).mockResolvedValueOnce(null as never);
    const res = await POST(
      req({ title: "L1", size: 10 * 1024 * 1024, sourceHeight: 1080, courseId: "missing" }),
    );
    expect(res.status).toBe(404);
  });

  it("refuses when the owner tier has no video-upload allowance (cap 0)", async () => {
    vi.mocked(getLimitForTier).mockResolvedValueOnce(0);
    const res = await POST(
      req({ title: "L1", size: 1 * 1024 * 1024, sourceHeight: 720, courseId: "c1" }),
    );
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toMatch(/not available/i);
  });

  it("allows a >1080p source when the owner tier's resolution feature is 4k", async () => {
    vi.mocked(getFeatureValueForTier).mockResolvedValueOnce("4k");
    const res = await POST(
      req({ title: "L1", size: 10 * 1024 * 1024, sourceHeight: 2160, courseId: "c1" }),
    );
    expect(res.status).toBe(200);
  });

  it("enforces the total-storage quota for a non-admin, on the owner tier", async () => {
    await POST(req({ title: "L1", size: 10 * 1024 * 1024, sourceHeight: 1080, courseId: "c1" }));
    expect(assertStorageWithin).toHaveBeenCalledWith(
      expect.objectContaining({ ownerId: "u1", ownerTier: "premium", addBytes: 10 * 1024 * 1024 }),
    );
  });

  it("maps a validation failure (missing title) to 400 via handleApiError", async () => {
    const res = await POST(req({ size: 10 * 1024 * 1024, sourceHeight: 1080, courseId: "c1" }));
    expect(res.status).toBe(400);
  });

  it("rejects a teacher who is not owner or co-teacher of the course (403)", async () => {
    vi.mocked(isCourseTeacher).mockResolvedValueOnce(false);
    const res = await POST(
      req({ title: "L1", size: 10 * 1024 * 1024, sourceHeight: 1080, courseId: "c-other" }),
    );
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe("You do not have permission for this course");
  });

  it("blocks library upload when actor session is ultra past grace (8d expired -> free cap 0)", async () => {
    mockedAuth.mockResolvedValueOnce({
      id: "u1",
      role: "teacher",
      tier: "ultra",
      tierExpiresAt: new Date(Date.now() - 8 * 86_400_000),
    } as never);
    vi.mocked(getLimitForTier).mockImplementationOnce(async (tier) => (tier === "free" ? 0 : 2048));

    const res = await POST(
      req({ title: "L1", size: 10 * 1024 * 1024, sourceHeight: 1080, courseId: null }),
    );
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe("Video upload is not available on your plan");
  });

  it("allows library upload when actor session is within the 7-day grace period (3d expired -> ultra cap)", async () => {
    mockedAuth.mockResolvedValueOnce({
      id: "u1",
      role: "teacher",
      tier: "ultra",
      tierExpiresAt: new Date(Date.now() - 3 * 86_400_000),
    } as never);
    vi.mocked(getLimitForTier).mockImplementationOnce(async (tier) => (tier === "free" ? 0 : 2048));

    const res = await POST(
      req({ title: "L1", size: 10 * 1024 * 1024, sourceHeight: 1080, courseId: null }),
    );
    expect(res.status).toBe(200);
  });
});
