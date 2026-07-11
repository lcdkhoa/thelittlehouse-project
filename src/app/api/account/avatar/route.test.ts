import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for POST /api/account/avatar — Cloudinary avatar upload written back via
 * Better Auth. Mocks auth, the Better Auth server API, and cloudinary; drives a
 * fake FormData carrying a Node `File`.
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

vi.mock("@/lib/auth-server", () => ({ auth: { api: { updateUser: vi.fn() } } }));
vi.mock("cloudinary", () => ({ v2: { config: vi.fn(), uploader: { upload: vi.fn() } } }));

import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { v2 as cloudinary } from "cloudinary";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedUpdateUser = vi.mocked(auth.api.updateUser);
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
  mockedRequireAuth.mockResolvedValue({ id: "u1" } as never);
});

describe("POST /api/account/avatar", () => {
  it("uploads the avatar and writes the URL back", async () => {
    mockedUpload.mockResolvedValue({ secure_url: "https://cdn/a.png" } as never);

    const res = await POST(makeReq(img()));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.url).toBe("https://cdn/a.png");
    expect(mockedUpdateUser).toHaveBeenCalledWith(
      expect.objectContaining({ body: { image: "https://cdn/a.png" } }),
    );
  });

  it("returns 400 when no file is provided", async () => {
    const res = await POST(makeReq(null));
    expect(res.status).toBe(400);
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("rejects a non-image file (400)", async () => {
    const res = await POST(
      makeReq(new File([new Uint8Array(4)], "x.pdf", { type: "application/pdf" })),
    );
    expect(res.status).toBe(400);
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("rejects a file over 1MB (400)", async () => {
    const res = await POST(makeReq(img("image/jpeg", 1024 * 1024 + 1)));
    expect(res.status).toBe(400);
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await POST(makeReq(img()));
    expect(res.status).toBe(401);
  });
});
