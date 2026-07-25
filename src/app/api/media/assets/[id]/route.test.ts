import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
// `AuthError` is part of the mock because handleApiError does an `instanceof`
// against it on EVERY error path — without it, a validation (Zod) rejection blows
// up inside the error handler instead of returning 400.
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
import { deleteObject } from "@/utils/cloudflare-bucket";
import { logAdminAction } from "@/lib/admin-audit";

const mockedAuth = vi.mocked(requireAuth);
const mockedCount = vi.mocked(countUsage);
const mockedFind = vi.mocked(findUsage);
const mockedDeleteObject = vi.mocked(deleteObject);
const mockedDeleteBunny = vi.mocked(deleteBunnyVideo);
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

  it("force-deletes an AUDIO asset, nulling every reference and cleaning R2", async () => {
    mockedAuth.mockResolvedValue({ id: "a1", role: "admin", email: "a@x.com" } as never);
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      name: "Track",
      ownerId: "u1",
      kind: "AUDIO",
      bunnyVideoId: null,
      url: "https://r2/audio.mp3",
      provider: "R2",
      providerKey: "audio/audio.mp3",
    });
    mockedCount.mockResolvedValue(new Map([["m1", 3]]));
    prismaMock.mediaAsset.delete.mockResolvedValue({ id: "m1" });

    const res = await DELETE(makeReq(undefined, "http://x/api/media/assets/m1?force=1"), params);
    expect(res.status).toBe(200);
    // Every audio reference is nulled inside the transaction.
    expect(prismaMock.lesson.updateMany).toHaveBeenCalledWith({
      where: { audioUrl: "https://r2/audio.mp3" },
      data: { audioUrl: null },
    });
    expect(prismaMock.question.updateMany).toHaveBeenCalled();
    expect(prismaMock.questionOption.updateMany).toHaveBeenCalled();
    expect(prismaMock.bankQuestion.updateMany).toHaveBeenCalled();
    expect(prismaMock.bankQuestionOption.updateMany).toHaveBeenCalled();
    // R2 object removed via providerKey; audit written.
    expect(mockedDeleteObject).toHaveBeenCalledWith("audio/audio.mp3");
    expect(logAdminAction).toHaveBeenCalled();
  });

  it("deletes an unused IMAGE and destroys it in Cloudinary", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      ownerId: "u1",
      kind: "IMAGE",
      bunnyVideoId: null,
      url: "https://cdn/pic.png",
      provider: "CLOUDINARY",
      providerKey: "folder/pic",
    });
    mockedCount.mockResolvedValue(new Map([["m1", 0]]));
    prismaMock.mediaAsset.delete.mockResolvedValue({ id: "m1" });

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    // Not forced → no reference clearing, no audit.
    expect(prismaMock.lesson.updateMany).not.toHaveBeenCalled();
    expect(logAdminAction).not.toHaveBeenCalled();
  });

  it("swallows a provider-cleanup failure and still returns 200", async () => {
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
    mockedDeleteBunny.mockRejectedValue(new Error("bunny 500"));
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it("returns 403 for a student", async () => {
    mockedAuth.mockResolvedValue({ id: "s1", role: "student", email: "s@x.com" } as never);
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(403);
    expect(prismaMock.mediaAsset.findUnique).not.toHaveBeenCalled();
  });
});

describe("role gate on GET/PATCH", () => {
  it("GET returns 403 for a student", async () => {
    mockedAuth.mockResolvedValue({ id: "s1", role: "student", email: "s@x.com" } as never);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("PATCH returns 403 for a student", async () => {
    mockedAuth.mockResolvedValue({ id: "s1", role: "student", email: "s@x.com" } as never);
    const res = await PATCH(makeReq({ name: "x" }), params);
    expect(res.status).toBe(403);
  });

  it("GET returns 404 when the asset does not exist at all", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(null);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });
});

// D-251 + D-213: who may edit an asset transcript is a per-ROLE decision, so the
// student / other-teacher / owner branches are all covered.
describe("PATCH /api/media/assets/[id] — transcript (D-251)", () => {
  function seedOwnAsset() {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ id: "m1", ownerId: "u1" });
    prismaMock.mediaAsset.update.mockResolvedValue({
      id: "m1",
      name: "Clip",
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-02"),
    });
  }

  function updateData() {
    return (prismaMock.mediaAsset.update.mock.calls[0]?.[0] as { data: Record<string, unknown> })
      .data;
  }

  it("saves a transcript and stamps the source as manual", async () => {
    seedOwnAsset();

    const res = await PATCH(makeReq({ transcript: "Woman: Good morning." }), params);

    expect(res.status).toBe(200);
    expect(updateData()).toMatchObject({
      transcript: "Woman: Good morning.",
      transcriptSource: "manual",
    });
  });

  it("clears the transcript and its source on null", async () => {
    seedOwnAsset();

    await PATCH(makeReq({ transcript: null }), params);

    expect(updateData()).toMatchObject({ transcript: null, transcriptSource: null });
  });

  it("treats a whitespace-only transcript as a clear, not as text", async () => {
    seedOwnAsset();

    await PATCH(makeReq({ transcript: "   " }), params);

    expect(updateData()).toMatchObject({ transcript: null, transcriptSource: null });
  });

  it("leaves the transcript untouched by a name-only patch", async () => {
    seedOwnAsset();

    await PATCH(makeReq({ name: "Clip" }), params);

    expect("transcript" in updateData()).toBe(false);
  });

  it("rejects a transcript past the ceiling", async () => {
    seedOwnAsset();

    const res = await PATCH(makeReq({ transcript: "x".repeat(20001) }), params);

    expect(res.status).toBe(400);
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("refuses a student", async () => {
    mockedAuth.mockResolvedValue({ id: "u1", role: "student", email: "s@x.com" } as never);

    const res = await PATCH(makeReq({ transcript: "x" }), params);

    expect(res.status).toBe(403);
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("404s a teacher editing another teacher's asset", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ id: "m1", ownerId: "other" });

    const res = await PATCH(makeReq({ transcript: "x" }), params);

    expect(res.status).toBe(404);
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("lets an admin edit any asset's transcript (admin bypasses ownership, D-196)", async () => {
    mockedAuth.mockResolvedValue({ id: "u-admin", role: "admin", email: "a@x.com" } as never);
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ id: "m1", ownerId: "other" });
    prismaMock.mediaAsset.update.mockResolvedValue({
      id: "m1",
      name: "Clip",
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-02"),
    });

    const res = await PATCH(makeReq({ transcript: "Woman: Good morning." }), params);

    expect(res.status).toBe(200);
    expect(updateData()).toMatchObject({ transcriptSource: "manual" });
  });
});
