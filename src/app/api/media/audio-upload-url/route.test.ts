import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
  isCourseTeacher: vi.fn(async () => true),
}));
vi.mock("@/lib/entitlements", () => ({
  getLimit: vi.fn(),
  getLimitForTier: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: { course: { findUnique: vi.fn() } },
}));
vi.mock("@/utils/cloudflare-bucket", () => ({
  presignAudioPut: vi.fn(async () => "https://r2.example.com/PUT"),
  publicUrlFor: (k: string) => `https://media.example.com/${k}`,
  buildAudioKey: () => "audio/u1/abc.mp3",
}));
vi.mock("@/lib/media-assets", () => ({
  createMediaAsset: vi.fn(async () => ({ id: "m1" })),
  resolveOwnerId: vi.fn(async () => "u1"),
}));
vi.mock("@/lib/media-storage", () => ({ assertStorageWithin: vi.fn() }));

import { POST } from "./route";
import { isCourseTeacher, requireAuth } from "@/lib/auth";
import { getLimit, getLimitForTier } from "@/lib/entitlements";
import { FeatureError } from "@/lib/entitlements-core";
import { assertStorageWithin } from "@/lib/media-storage";
import { prisma } from "@/lib/prisma";

const req = (body: unknown) =>
  new Request("http://x/api/media/audio-upload-url", {
    method: "POST",
    body: JSON.stringify(body),
  }) as never;

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  asMock(requireAuth).mockResolvedValue({ id: "u1", role: "teacher", tier: "free" });
  asMock(getLimit).mockResolvedValue(10);
  asMock(getLimitForTier).mockResolvedValue(10);
});

describe("POST /api/media/audio-upload-url", () => {
  it("rejects students", async () => {
    asMock(requireAuth).mockResolvedValue({ id: "u1", role: "student", tier: "free" });
    const res = await POST(req({ fileName: "a.mp3", contentType: "audio/mpeg", size: 1000 }));
    expect(res.status).toBe(403);
  });

  it("rejects a non-audio content type", async () => {
    const res = await POST(req({ fileName: "a.txt", contentType: "text/plain", size: 1000 }));
    expect(res.status).toBe(400);
  });

  it("rejects a file over the tier cap", async () => {
    const res = await POST(
      req({ fileName: "a.mp3", contentType: "audio/mpeg", size: 11 * 1024 * 1024 }),
    );
    expect(res.status).toBe(413);
  });

  it("returns a presigned url for a valid request", async () => {
    const res = await POST(
      req({ fileName: "a.mp3", contentType: "audio/mpeg", size: 5 * 1024 * 1024 }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.uploadUrl).toContain("PUT");
    expect(json.data.publicUrl).toContain("audio/u1/abc.mp3");
  });

  it("resolves the cap on the course owner's tier for a course-scoped upload", async () => {
    asMock(prisma.course.findUnique).mockResolvedValue({ owner: { tier: "premium" } });
    asMock(getLimitForTier).mockResolvedValue(50);
    const res = await POST(
      req({
        fileName: "a.mp3",
        contentType: "audio/mpeg",
        size: 40 * 1024 * 1024,
        courseId: "c1",
      }),
    );
    expect(res.status).toBe(200);
    expect(getLimitForTier).toHaveBeenCalledWith("premium", "audio_upload_max_mb");
  });

  it("resolves the cap on the owner's EFFECTIVE tier — an expired paid tier reads as free", async () => {
    // Owner's `tier` column still says premium, but it expired before the daily
    // cron flipped it. The cap must resolve on the effective tier (free).
    asMock(prisma.course.findUnique).mockResolvedValue({
      owner: { tier: "premium", tierExpiresAt: new Date("2020-01-01") },
    });
    await POST(req({ fileName: "a.mp3", contentType: "audio/mpeg", size: 1000, courseId: "c1" }));
    expect(getLimitForTier).toHaveBeenCalledWith("free", "audio_upload_max_mb");
  });

  it("404s when the course is not found", async () => {
    asMock(prisma.course.findUnique).mockResolvedValue(null);
    const res = await POST(
      req({ fileName: "a.mp3", contentType: "audio/mpeg", size: 1000, courseId: "missing" }),
    );
    expect(res.status).toBe(404);
  });

  it("rejects a teacher who is not owner or co-teacher of the course (403)", async () => {
    asMock(isCourseTeacher).mockResolvedValue(false);
    asMock(prisma.course.findUnique).mockResolvedValue({ owner: { tier: "premium" } });
    const res = await POST(
      req({
        fileName: "a.mp3",
        contentType: "audio/mpeg",
        size: 1000,
        courseId: "c-other",
      }),
    );
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe("You do not have permission for this course");
  });

  it("enforces storage quota on effective free tier when actor session is ultra past grace (8d expired)", async () => {
    asMock(requireAuth).mockResolvedValue({
      id: "u1",
      role: "teacher",
      tier: "ultra",
      tierExpiresAt: new Date(Date.now() - 8 * 86_400_000),
    });
    asMock(assertStorageWithin).mockImplementationOnce(async ({ ownerTier }) => {
      if (ownerTier === "free") throw new FeatureError("storage_max_mb", null);
    });

    const res = await POST(req({ fileName: "a.mp3", contentType: "audio/mpeg", size: 1000 }));
    expect(res.status).toBe(403);
  });

  it("keeps ultra storage tier when actor session is within the 7-day grace period (3d expired)", async () => {
    asMock(requireAuth).mockResolvedValue({
      id: "u1",
      role: "teacher",
      tier: "ultra",
      tierExpiresAt: new Date(Date.now() - 3 * 86_400_000),
    });
    asMock(assertStorageWithin).mockImplementationOnce(async ({ ownerTier }) => {
      if (ownerTier === "free") throw new FeatureError("storage_max_mb", null);
    });

    const res = await POST(req({ fileName: "a.mp3", contentType: "audio/mpeg", size: 1000 }));
    expect(res.status).toBe(200);
  });
});
