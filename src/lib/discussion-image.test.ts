import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("cloudinary", () => ({ v2: { config: vi.fn(), uploader: { destroy: vi.fn() } } }));
vi.mock("@/lib/observability", () => ({ reportError: vi.fn() }));

import { v2 as cloudinary } from "cloudinary";
import { reportError } from "@/lib/observability";
import {
  destroyUnreferencedDiscussionImages,
  discussionImageFolder,
  discussionImagePublicId,
  isOwnDiscussionImage,
} from "./discussion-image";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "demo");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("discussionImageFolder", () => {
  it("builds discussion/<userId>", () => {
    expect(discussionImageFolder("user-1")).toBe("discussion/user-1");
  });
});

describe("discussionImagePublicId", () => {
  it("extracts public_id from a valid own URL with version and transformation segments", () => {
    const url =
      "https://res.cloudinary.com/demo/image/upload/c_fill,w_200/v1700000000/discussion/user-1/1700-abcd1234.png";
    expect(discussionImagePublicId(url)).toBe("discussion/user-1/1700-abcd1234");
  });

  it("extracts public_id from a transformation-only URL without version segment", () => {
    const url = "https://res.cloudinary.com/demo/image/upload/w_400/discussion/user-1/img.jpg";
    expect(discussionImagePublicId(url)).toBe("discussion/user-1/img");
  });

  it("returns null for another cloud name", () => {
    const url = "https://res.cloudinary.com/other-cloud/image/upload/v1/discussion/user-1/img.png";
    expect(discussionImagePublicId(url)).toBeNull();
  });

  it("returns null for http: protocol", () => {
    const url = "http://res.cloudinary.com/demo/image/upload/v1/discussion/user-1/img.png";
    expect(discussionImagePublicId(url)).toBeNull();
  });

  it("returns null for courses/ public_id", () => {
    const url = "https://res.cloudinary.com/demo/image/upload/v1/courses/c1/lesson.png";
    expect(discussionImagePublicId(url)).toBeNull();
  });

  it("returns null for non-Cloudinary host", () => {
    const url = "https://evil.example.com/demo/image/upload/v1/discussion/user-1/img.png";
    expect(discussionImagePublicId(url)).toBeNull();
  });

  it("returns null for video/upload or raw/upload paths", () => {
    const url = "https://res.cloudinary.com/demo/video/upload/v1/discussion/user-1/clip.mp4";
    expect(discussionImagePublicId(url)).toBeNull();
  });

  it("returns null for garbage string or nullish input", () => {
    expect(discussionImagePublicId("not a url")).toBeNull();
    expect(discussionImagePublicId("")).toBeNull();
    expect(discussionImagePublicId(null)).toBeNull();
    expect(discussionImagePublicId(undefined)).toBeNull();
  });

  it("returns null when CLOUDINARY_CLOUD_NAME is unset", () => {
    vi.stubEnv("CLOUDINARY_CLOUD_NAME", "");
    const url = "https://res.cloudinary.com/demo/image/upload/v1/discussion/user-1/img.png";
    expect(discussionImagePublicId(url)).toBeNull();
  });
});

describe("isOwnDiscussionImage", () => {
  it("returns true for discussion/<self>/...", () => {
    const url = "https://res.cloudinary.com/demo/image/upload/v1/discussion/user-1/img.png";
    expect(isOwnDiscussionImage(url, "user-1")).toBe(true);
  });

  it("returns false for discussion/<other>/...", () => {
    const url = "https://res.cloudinary.com/demo/image/upload/v1/discussion/user-2/img.png";
    expect(isOwnDiscussionImage(url, "user-1")).toBe(false);
  });

  it("returns false for legacy discussion/123-name without a user segment", () => {
    const url = "https://res.cloudinary.com/demo/image/upload/v1/discussion/123-name.png";
    expect(isOwnDiscussionImage(url, "user-1")).toBe(false);
  });

  it("returns false for prefix-colliding userId discussion/user-12/x when userId is user-1", () => {
    const url = "https://res.cloudinary.com/demo/image/upload/v1/discussion/user-12/x.png";
    expect(isOwnDiscussionImage(url, "user-1")).toBe(false);
  });
});

describe("destroyUnreferencedDiscussionImages", () => {
  const ownUrl = "https://res.cloudinary.com/demo/image/upload/v1/discussion/user-1/img.png";
  const otherUrl = "https://res.cloudinary.com/demo/image/upload/v1/discussion/user-1/img2.png";
  const foreignUrl = "https://evil.example.com/demo/image/upload/v1/discussion/user-1/img.png";
  const courseUrl = "https://res.cloudinary.com/demo/image/upload/v1/courses/c1/img.png";

  it("skips referenced URLs and destroys unreferenced URLs once even when listed twice", async () => {
    prismaMock.discussionMessage.count
      .mockResolvedValueOnce(1) // ownUrl still referenced
      .mockResolvedValueOnce(0); // otherUrl unreferenced

    await destroyUnreferencedDiscussionImages([null, ownUrl, otherUrl, otherUrl]);

    expect(cloudinary.uploader.destroy).toHaveBeenCalledTimes(1);
    expect(cloudinary.uploader.destroy).toHaveBeenCalledWith("discussion/user-1/img2", {
      resource_type: "image",
    });
  });

  it("never destroys foreign or non-discussion URLs", async () => {
    await destroyUnreferencedDiscussionImages([foreignUrl, courseUrl, null]);

    expect(prismaMock.discussionMessage.count).not.toHaveBeenCalled();
    expect(cloudinary.uploader.destroy).not.toHaveBeenCalled();
  });

  it("resolves and calls reportError with publicId only when Cloudinary throws", async () => {
    prismaMock.discussionMessage.count.mockResolvedValue(0);
    const err = new Error("cloudinary down");
    vi.mocked(cloudinary.uploader.destroy).mockRejectedValueOnce(err);

    await expect(destroyUnreferencedDiscussionImages([ownUrl])).resolves.toBeUndefined();

    expect(reportError).toHaveBeenCalledTimes(1);
    const [reportedErr, ctx] = vi.mocked(reportError).mock.calls[0];
    expect(reportedErr).toBe(err);
    expect(ctx.fields).toEqual({ publicId: "discussion/user-1/img" });
  });
});
