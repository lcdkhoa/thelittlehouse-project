import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for POST /api/courses/[id]/certificate/preview — render a sample PDF from
 * the submitted (unsaved) config. Auth via requireCertOwner (mocked); the PDF
 * renderer, asset presigner, and brand are mocked so no R2/fetch runs.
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
vi.mock("@/lib/cert-generator", () => ({ renderCertificate: vi.fn() }));
vi.mock("@/utils/cert-storage", () => ({ getCertAssetUrl: vi.fn() }));
vi.mock("@/brands/server", () => ({
  getRequestBrand: vi.fn(async () => ({ ramps: { primary: { 600: "#123456" } } })),
}));

import { POST } from "./route";
import { AuthError } from "@/lib/auth";
import { requireCertOwner } from "@/lib/cert-config";
import { renderCertificate } from "@/lib/cert-generator";
import { getCertAssetUrl } from "@/utils/cert-storage";

const mockedRequireOwner = vi.mocked(requireCertOwner);
const mockedRender = vi.mocked(renderCertificate);
const mockedAssetUrl = vi.mocked(getCertAssetUrl);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

const config = {
  enabled: true,
  language: "vi",
  mode: "builtin",
  templateId: "classic",
  accentColor: "#123456",
  logoKey: null,
  signatureKey: null,
  issuerName: null,
  issuerTitle: null,
  uploadKey: null,
  uploadType: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mockedRequireOwner.mockResolvedValue({ user: { id: "u-owner" } } as never);
});

describe("POST /api/courses/[id]/certificate/preview", () => {
  it("returns rendered PDF bytes inline", async () => {
    mockedRender.mockResolvedValue(Buffer.from("%PDF-1.7 sample"));

    const res = await POST(makeReq(config), params);

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(mockedRender).toHaveBeenCalledOnce();
    const buf = Buffer.from(await res.arrayBuffer());
    expect(buf.toString().startsWith("%PDF")).toBe(true);
  });

  it("returns 400 on an invalid config (zod)", async () => {
    const res = await POST(makeReq({ ...config, mode: "bogus" }), params);
    expect(res.status).toBe(400);
    expect(mockedRender).not.toHaveBeenCalled();
  });

  it("maps a deny (403) from requireCertOwner", async () => {
    mockedRequireOwner.mockRejectedValue(new AuthError(403, "Ultra required"));
    const res = await POST(makeReq(config), params);
    expect(res.status).toBe(403);
  });

  it("fetches logo/signature/upload assets for an English custom-mode preview", async () => {
    mockedRender.mockResolvedValue(Buffer.from("%PDF custom"));
    mockedAssetUrl.mockResolvedValue("https://r2/asset" as never);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
      })),
    );

    const res = await POST(
      makeReq({
        ...config,
        language: "en",
        mode: "custom",
        logoKey: "logo.png",
        signatureKey: "sig.png",
        uploadKey: "bg.png",
        uploadType: "image",
        accentColor: undefined, // falls back to the brand primary ramp
        issuerName: "Prof X",
        issuerTitle: "Dean",
      }),
      params,
    );

    expect(res.status).toBe(200);
    const renderArg = mockedRender.mock.calls[0][0];
    expect(renderArg.mode).toBe("custom");
    // Custom mode fetched all three assets (logo, signature, upload).
    expect(renderArg.logoBytes).toBeInstanceOf(Buffer);
    expect(renderArg.uploadBytes).toBeInstanceOf(Buffer);
    expect(renderArg.accentColor).toBe("#123456");
    vi.unstubAllGlobals();
  });

  it("treats an asset as absent when the presigner returns no URL, or the fetch fails", async () => {
    mockedRender.mockResolvedValue(Buffer.from("%PDF"));
    // logo → no URL; signature → URL but fetch not ok.
    mockedAssetUrl.mockImplementation(async (key: string) =>
      key === "sig.png" ? ("https://r2/sig" as never) : (null as never),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, arrayBuffer: async () => new ArrayBuffer(0) })),
    );

    const res = await POST(
      makeReq({ ...config, logoKey: "logo.png", signatureKey: "sig.png" }),
      params,
    );

    expect(res.status).toBe(200);
    const renderArg = mockedRender.mock.calls[0][0];
    expect(renderArg.logoBytes).toBeNull();
    expect(renderArg.signatureBytes).toBeNull();
    vi.unstubAllGlobals();
  });
});
