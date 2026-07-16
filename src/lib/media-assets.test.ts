import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { createMediaAsset, completeMediaAsset, resolveOwnerId } from "./media-assets";

beforeEach(resetPrismaMock);

describe("resolveOwnerId", () => {
  it("uses the course owner for a course-scoped upload", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "owner-1" });
    expect(await resolveOwnerId({ id: "u2", role: "teacher" } as never, "c1")).toBe("owner-1");
  });

  it("falls back to the actor when there is no course", async () => {
    expect(await resolveOwnerId({ id: "u2", role: "teacher" } as never, null)).toBe("u2");
  });

  it("falls back to the actor when the course has no owner", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: null });
    expect(await resolveOwnerId({ id: "u2", role: "teacher" } as never, "c1")).toBe("u2");
  });
});

describe("createMediaAsset", () => {
  it("creates an UPLOADING video asset owned by the course owner", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "owner-1" });
    prismaMock.mediaAsset.create.mockResolvedValue({ id: "m1" });

    const out = await createMediaAsset({
      kind: "VIDEO",
      provider: "BUNNY",
      bunnyVideoId: "g",
      name: "clip.mp4",
      sizeBytes: 1024,
      actor: { id: "u2", role: "teacher" } as never,
      courseId: "c1",
    });

    expect(out.id).toBe("m1");
    expect(prismaMock.mediaAsset.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          kind: "VIDEO",
          provider: "BUNNY",
          status: "UPLOADING",
          bunnyVideoId: "g",
          ownerId: "owner-1",
          uploadedById: "u2",
          courseId: "c1",
        }),
      }),
    );
  });

  it("defaults an image to READY owned by the actor", async () => {
    prismaMock.mediaAsset.create.mockResolvedValue({ id: "i1" });
    await createMediaAsset({
      kind: "IMAGE",
      provider: "CLOUDINARY",
      url: "https://cdn/x.png",
      providerKey: "courses/x",
      name: "x.png",
      status: "READY",
      actor: { id: "u2", role: "teacher" } as never,
      courseId: null,
    });
    expect(prismaMock.mediaAsset.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ kind: "IMAGE", status: "READY", ownerId: "u2" }),
      }),
    );
  });
});

describe("completeMediaAsset", () => {
  it("marks a video READY with its encoded duration, keyed by bunnyVideoId", async () => {
    prismaMock.mediaAsset.updateMany.mockResolvedValue({ count: 1 });
    await completeMediaAsset("g", { durationSec: 250 });
    expect(prismaMock.mediaAsset.updateMany).toHaveBeenCalledWith({
      where: { bunnyVideoId: "g" },
      data: { status: "READY", durationSec: 250 },
    });
  });

  it("marks a video FAILED without touching duration", async () => {
    prismaMock.mediaAsset.updateMany.mockResolvedValue({ count: 1 });
    await completeMediaAsset("g", { status: "FAILED" });
    expect(prismaMock.mediaAsset.updateMany).toHaveBeenCalledWith({
      where: { bunnyVideoId: "g" },
      data: { status: "FAILED" },
    });
  });
});
