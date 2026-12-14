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

vi.mock("@/lib/cert-config", () => ({
  requireCertOwner: vi.fn(),
  assertCertKeysForCourse: vi.fn(),
}));
vi.mock("@/lib/cert-generator", () => ({ renderCertificate: vi.fn() }));
vi.mock("@/utils/cert-storage", () => ({
  getCertAssetUrl: vi.fn(),
  isCourseCertAssetKey: vi.fn(),
}));
vi.mock("@/brands/server", () => ({
  getRequestBrand: vi.fn(async () => ({ ramps: { primary: { 600: "#123456" } } })),
}));

import { POST } from "./route";
import { AuthError } from "@/lib/auth";
import { assertCertKeysForCourse, requireCertOwner } from "@/lib/cert-config";
import { renderCertificate } from "@/lib/cert-generator";
import { getCertAssetUrl, isCourseCertAssetKey } from "@/utils/cert-storage";
import { DomainError } from "@/lib/domain-error";

const mockedRequireOwner = vi.mocked(requireCertOwner);
const mockedAssertCertKeys = vi.mocked(assertCertKeysForCourse);
const mockedRender = vi.mocked(renderCertificate);
const mockedAssetUrl = vi.mocked(getCertAssetUrl);
const mockedIsCourseCertAssetKey = vi.mocked(isCourseCertAssetKey);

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

function rejectForeignCertKeys(
  courseId: string,
  cfg: { logoKey?: string | null; signatureKey?: string | null; uploadKey?: string | null },
): void {
  const checks = [
    ["logoKey", "branding"],
    ["signatureKey", "branding"],
    ["uploadKey", "template"],
  ] as const;
  for (const [field, kind] of checks) {
    const key = cfg[field];
    if (key == null) continue;
    const prefix = `certs/${kind === "branding" ? "branding" : "templates"}/${courseId}/`;
    if (!key.startsWith(prefix)) {
      throw new DomainError("CERT_ASSET_KEY_INVALID", 400, field);
    }
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedRequireOwner.mockResolvedValue({ user: { id: "u-owner" } } as never);
  mockedAssertCertKeys.mockReset();
  mockedIsCourseCertAssetKey.mockReset().mockReturnValue(true);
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

  it("rejects a logoKey that belongs to another course", async () => {
    mockedAssertCertKeys.mockImplementation(rejectForeignCertKeys);
    const res = await POST(makeReq({ ...config, logoKey: "certs/branding/c2/logo-1.png" }), params);
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body).toMatchObject({
      success: false,
      error: "CERT_ASSET_KEY_INVALID",
      field: "logoKey",
    });
    expect(mockedAssetUrl).not.toHaveBeenCalled();
    expect(mockedRender).not.toHaveBeenCalled();
  });

  it("rejects an uploadKey outside the course's template prefix", async () => {
    mockedAssertCertKeys.mockImplementation(rejectForeignCertKeys);
    const res = await POST(
      makeReq({ ...config, mode: "custom", uploadKey: "certs/issued/x.pdf" }),
      params,
    );
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body).toMatchObject({
      success: false,
      error: "CERT_ASSET_KEY_INVALID",
      field: "uploadKey",
    });
    expect(mockedAssetUrl).not.toHaveBeenCalled();
  });

  it("accepts own-course asset keys", async () => {
    mockedAssertCertKeys.mockImplementation(rejectForeignCertKeys);
    mockedRender.mockResolvedValue(Buffer.from("%PDF"));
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
        mode: "custom",
        logoKey: "certs/branding/c1/logo-1.png",
        signatureKey: "certs/branding/c1/signature-1.png",
        uploadKey: "certs/templates/c1/template-1.pdf",
        uploadType: "pdf",
      }),
      params,
    );

    expect(res.status).toBe(200);
    vi.unstubAllGlobals();
  });

  it("validates custom template uploadKey with kind 'template' via real isCourseCertAssetKey", async () => {
    const actualStorage =
      await vi.importActual<typeof import("@/utils/cert-storage")>("@/utils/cert-storage");
    mockedIsCourseCertAssetKey.mockImplementation(actualStorage.isCourseCertAssetKey);
    mockedRender.mockResolvedValue(Buffer.from("%PDF"));
    mockedAssetUrl.mockResolvedValue("https://r2/template" as never);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
      })),
    );

    const uploadKey = "certs/templates/c1/template-1.png";
    const res = await POST(
      makeReq({
        ...config,
        mode: "custom",
        uploadKey,
        uploadType: "image",
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(mockedAssetUrl).toHaveBeenCalledWith(uploadKey);
    const renderArg = mockedRender.mock.calls[0][0];
    expect(renderArg.uploadBytes).toBeInstanceOf(Buffer);
    vi.unstubAllGlobals();
  });

  it("accepts all-null asset keys", async () => {
    mockedAssertCertKeys.mockImplementation(rejectForeignCertKeys);
    mockedRender.mockResolvedValue(Buffer.from("%PDF"));
    const res = await POST(makeReq(config), params);
    expect(res.status).toBe(200);
  });

  it("rejects a key longer than 300 characters", async () => {
    const res = await POST(makeReq({ ...config, logoKey: "a".repeat(301) }), params);
    expect(res.status).toBe(400);
    expect(mockedAssertCertKeys).not.toHaveBeenCalled();
    expect(mockedRender).not.toHaveBeenCalled();
  });
});
