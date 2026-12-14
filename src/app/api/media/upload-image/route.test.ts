import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for POST /api/media/upload-image — authenticated (teacher/admin) image
 * upload to Cloudinary. Mocks auth + cloudinary; drives a fake FormData File.
 */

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

vi.mock("cloudinary", () => ({ v2: { config: vi.fn(), uploader: { upload: vi.fn() } } }));
vi.mock("@/lib/media-assets", () => ({
  createMediaAsset: vi.fn(async () => ({ id: "m1" })),
  resolveOwnerId: vi.fn(async () => "u1"),
}));
vi.mock("@/lib/media-storage", () => ({ assertStorageWithin: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { FeatureError } from "@/lib/entitlements-core";
import { createMediaAsset } from "@/lib/media-assets";
import { assertStorageWithin } from "@/lib/media-storage";
import { v2 as cloudinary } from "cloudinary";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedUpload = vi.mocked(cloudinary.uploader.upload);

function makeReq(file: File | null): NextRequest {
  const fd = new FormData();
  if (file) fd.set("file", file);
  return { headers: new Headers(), formData: async () => fd } as unknown as NextRequest;
}
function img(type = "image/png", bytes = 10): File {
  return new File([new Uint8Array(bytes)], "a.png", { type });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue({ id: "u1", role: "teacher" } as never);
});

describe("POST /api/media/upload-image", () => {
  it("uploads and returns url + dimensions", async () => {
    mockedUpload.mockResolvedValue({
      secure_url: "https://cdn/x.png",
      public_id: "courses/x",
      width: 800,
      height: 600,
    } as never);

    const res = await POST(makeReq(img()));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toMatchObject({ url: "https://cdn/x.png", width: 800, height: 600 });
  });

  it("forbids a student (403)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    const res = await POST(makeReq(img()));
    expect(res.status).toBe(403);
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("returns 400 when no file is provided", async () => {
    const res = await POST(makeReq(null));
    expect(res.status).toBe(400);
  });

  it("rejects a non-image (400)", async () => {
    const res = await POST(
      makeReq(new File([new Uint8Array(4)], "x.pdf", { type: "application/pdf" })),
    );
    expect(res.status).toBe(400);
  });

  it("returns 413 for an image over 15MB, with an i18n key not an English sentence", async () => {
    const res = await POST(makeReq(img("image/jpeg", 15 * 1024 * 1024 + 1)));
    expect(res.status).toBe(413);
    expect((await res.json()).error).toBe("errors.field.imageTooLarge");
  });

  it("vẫn nhận ảnh đúng 15 MB (biên là <=, không phải <)", async () => {
    const res = await POST(makeReq(img("image/jpeg", 15 * 1024 * 1024)));
    expect(res.status).toBe(200);
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await POST(makeReq(img()));
    expect(res.status).toBe(401);
  });

  it("enforces storage quota on effective free tier when actor session is ultra past grace (8d expired)", async () => {
    mockedRequireAuth.mockResolvedValue({
      id: "u1",
      role: "teacher",
      tier: "ultra",
      tierExpiresAt: new Date(Date.now() - 8 * 86_400_000),
    } as never);
    vi.mocked(assertStorageWithin).mockImplementationOnce(async ({ ownerTier }) => {
      if (ownerTier === "free") throw new FeatureError("storage_max_mb", null);
    });

    const res = await POST(makeReq(img()));
    expect(res.status).toBe(403);
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("keeps ultra storage tier when actor session is within the 7-day grace period (3d expired)", async () => {
    mockedRequireAuth.mockResolvedValue({
      id: "u1",
      role: "teacher",
      tier: "ultra",
      tierExpiresAt: new Date(Date.now() - 3 * 86_400_000),
    } as never);
    vi.mocked(assertStorageWithin).mockImplementationOnce(async ({ ownerTier }) => {
      if (ownerTier === "free") throw new FeatureError("storage_max_mb", null);
    });
    mockedUpload.mockResolvedValue({
      secure_url: "https://cdn/grace.png",
      public_id: "courses/grace",
      width: 100,
      height: 100,
    } as never);

    const res = await POST(makeReq(img()));
    expect(res.status).toBe(200);
  });

  it("uses server-built public_id ignoring evil filename while keeping file.name in createMediaAsset", async () => {
    mockedUpload.mockResolvedValue({
      secure_url: "https://cdn/safe.png",
      public_id: "courses/123-abcd",
      width: 100,
      height: 100,
    } as never);
    const evilFile = new File([new Uint8Array(10)], "../x/evil name.png", { type: "image/png" });

    const res = await POST(makeReq(evilFile));

    expect(res.status).toBe(200);
    const [, options] = mockedUpload.mock.calls[0];
    expect(options.public_id).not.toContain("/");
    expect(options.public_id).not.toContain("..");
    expect(options.public_id).not.toContain("evil");
    expect(options.public_id).not.toContain("name");
    expect(createMediaAsset).toHaveBeenCalledWith(
      expect.objectContaining({ name: "../x/evil name.png" }),
    );
  });
});
