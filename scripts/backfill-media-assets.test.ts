import { describe, expect, it } from "vitest";
import {
  buildAssetFromBunnyVideo,
  buildAssetFromR2Object,
  parseAudioKeyOwner,
} from "./backfill-media-assets";

describe("buildAssetFromBunnyVideo", () => {
  it("maps a Bunny video + a resolved owner into the asset shape", () => {
    const asset = buildAssetFromBunnyVideo(
      { guid: "g1", title: "Encoded title", storageSize: 2048, length: 90 },
      { ownerId: "o1", courseId: "c1", title: "Lesson title" },
    );
    expect(asset).toMatchObject({
      kind: "VIDEO",
      provider: "BUNNY",
      status: "READY",
      bunnyVideoId: "g1",
      sizeBytes: 2048,
      durationSec: 90,
      ownerId: "o1",
      courseId: "c1",
      name: "Lesson title",
    });
  });

  it("attributes an unmatched video as an orphan (ownerId null)", () => {
    const asset = buildAssetFromBunnyVideo(
      { guid: "g2", title: "Orphan", storageSize: 0, length: 0 },
      { ownerId: null, courseId: null },
    );
    expect(asset.ownerId).toBeNull();
    expect(asset.courseId).toBeNull();
    expect(asset.name).toBe("Orphan");
    expect(asset.sizeBytes).toBeNull();
    expect(asset.durationSec).toBeNull();
  });
});

describe("parseAudioKeyOwner", () => {
  it("reads the courseId from a course-scoped audio key", () => {
    expect(parseAudioKeyOwner("courses/c1/audio/x.mp3")).toEqual({
      courseId: "c1",
      ownerId: null,
    });
  });

  it("reads the userId from a user-scoped audio key", () => {
    expect(parseAudioKeyOwner("audio/u1/x.mp3")).toEqual({ courseId: null, ownerId: "u1" });
  });

  it("returns nulls for an unrecognized key", () => {
    expect(parseAudioKeyOwner("submissions/s1/file.pdf")).toEqual({
      courseId: null,
      ownerId: null,
    });
  });
});

describe("buildAssetFromR2Object", () => {
  it("builds an AUDIO asset with the object key as the provider key + url", () => {
    const asset = buildAssetFromR2Object(
      { key: "courses/c1/audio/x.mp3", size: 4096 },
      "https://cdn/courses/c1/audio/x.mp3",
    );
    expect(asset).toMatchObject({
      kind: "AUDIO",
      provider: "R2",
      status: "READY",
      providerKey: "courses/c1/audio/x.mp3",
      url: "https://cdn/courses/c1/audio/x.mp3",
      courseId: "c1",
      ownerId: null,
      sizeBytes: 4096,
      name: "x.mp3",
    });
  });

  it("attributes a user-scoped audio object to its uploader", () => {
    const asset = buildAssetFromR2Object(
      { key: "audio/u1/y.m4a", size: 10 },
      "https://cdn/audio/u1/y.m4a",
    );
    expect(asset.ownerId).toBe("u1");
    expect(asset.courseId).toBeNull();
  });
});
