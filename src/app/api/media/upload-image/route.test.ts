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

  // Trần 4 MB chứ không phải 5: Vercel cắt body của function ở 4.5 MB nên trần
  // cũ là trần không thể đạt (spec 2026-08-08 §5.5).
  it("returns 413 for an image over 4MB, with an i18n key not an English sentence", async () => {
    const res = await POST(makeReq(img("image/jpeg", 4 * 1024 * 1024 + 1)));
    expect(res.status).toBe(413);
    expect((await res.json()).error).toBe("errors.field.imageTooLarge");
  });

  it("vẫn nhận ảnh đúng 4 MB (biên là <=, không phải <)", async () => {
    const res = await POST(makeReq(img("image/jpeg", 4 * 1024 * 1024)));
    expect(res.status).toBe(200);
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await POST(makeReq(img()));
    expect(res.status).toBe(401);
  });
});
