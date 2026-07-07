import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for POST /api/courses/[id]/certificate/upload — branding/template asset
 * upload with per-kind mime + size limits. Auth via requireCertOwner (mocked);
 * cert-storage upload + key helpers mocked. Drives a fake FormData with a File.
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
  return { AuthError };
});

vi.mock("@/lib/cert-config", () => ({ requireCertOwner: vi.fn() }));
vi.mock("@/utils/cert-storage", () => ({
  brandingKey: vi.fn(() => "certs/branding/c1/logo.png"),
  templateKey: vi.fn(() => "certs/templates/c1/tpl.png"),
  uploadCertAsset: vi.fn(),
}));

import { POST } from "./route";
import { AuthError } from "@/lib/auth";
import { requireCertOwner } from "@/lib/cert-config";
import { uploadCertAsset } from "@/utils/cert-storage";

const mockedRequireOwner = vi.mocked(requireCertOwner);
const mockedUpload = vi.mocked(uploadCertAsset);

function makeReq(file: File | null, kind?: string): NextRequest {
  const fd = new FormData();
  if (file) fd.set("file", file);
  if (kind) fd.set("kind", kind);
  return { headers: new Headers(), formData: async () => fd } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };
function file(type: string, bytes = 10, name = "a"): File {
  return new File([new Uint8Array(bytes)], name, { type });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedRequireOwner.mockResolvedValue({ user: { id: "u-owner" } } as never);
});

describe("POST /api/courses/[id]/certificate/upload", () => {
  it("uploads a PNG logo (branding)", async () => {
    const res = await POST(makeReq(file("image/png"), "logo"), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toEqual({ key: "certs/branding/c1/logo.png" });
    expect(mockedUpload).toHaveBeenCalledOnce();
  });

  it("uploads a PDF template with its type", async () => {
    const res = await POST(makeReq(file("application/pdf"), "template"), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toEqual({ key: "certs/templates/c1/tpl.png", type: "pdf" });
  });

  it("rejects a non-PNG branding upload (400)", async () => {
    const res = await POST(makeReq(file("image/jpeg"), "logo"), params);
    expect(res.status).toBe(400);
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("rejects an oversized template (400)", async () => {
    const res = await POST(makeReq(file("image/png", 10 * 1024 * 1024 + 1), "template"), params);
    expect(res.status).toBe(400);
  });

  it("returns 400 on an invalid kind", async () => {
    const res = await POST(makeReq(file("image/png"), "banner"), params);
    expect(res.status).toBe(400);
  });

  it("returns 400 when the file is missing", async () => {
    const res = await POST(makeReq(null, "logo"), params);
    expect(res.status).toBe(400);
  });

  it("maps a deny (403) from requireCertOwner", async () => {
    mockedRequireOwner.mockRejectedValue(new AuthError(403, "Ultra required"));
    const res = await POST(makeReq(file("image/png"), "logo"), params);
    expect(res.status).toBe(403);
  });
});
