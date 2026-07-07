import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for POST /api/discussion/upload-image — any authenticated user may attach
 * one small image. Cloudinary + auth are mocked; the request carries a fake
 * FormData with a `File` (Node's global File in the node test env).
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

vi.mock("cloudinary", () => ({
  v2: { config: vi.fn(), uploader: { upload: vi.fn() } },
}));

import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { v2 as cloudinary } from "cloudinary";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedUpload = vi.mocked(cloudinary.uploader.upload);

/** Build a request whose formData() yields the given file under "file". */
function makeReq(file: File | null): NextRequest {
  const fd = new FormData();
  if (file) fd.set("file", file);
  return { headers: new Headers(), formData: async () => fd } as unknown as NextRequest;
}

function imageFile(type = "image/png", bytes = 10, name = "q.png"): File {
  return new File([new Uint8Array(bytes)], name, { type });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
});

describe("POST /api/discussion/upload-image", () => {
  it("uploads a valid image and returns its secure URL", async () => {
    mockedUpload.mockResolvedValue({ secure_url: "https://cdn/x.png" } as never);

    const res = await POST(makeReq(imageFile()));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { url: "https://cdn/x.png" } });
    expect(mockedUpload).toHaveBeenCalledOnce();
  });

  it("returns 400 when no file is provided", async () => {
    const res = await POST(makeReq(null));
    expect(res.status).toBe(400);
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("rejects a disallowed mime type (400)", async () => {
    const res = await POST(makeReq(imageFile("application/pdf", 10, "x.pdf")));
    expect(res.status).toBe(400);
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("rejects an image over 2MB (400)", async () => {
    const res = await POST(makeReq(imageFile("image/jpeg", 2 * 1024 * 1024 + 1, "big.jpg")));
    expect(res.status).toBe(400);
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));

    const res = await POST(makeReq(imageFile()));
    expect(res.status).toBe(401);
    expect(mockedUpload).not.toHaveBeenCalled();
  });
});
