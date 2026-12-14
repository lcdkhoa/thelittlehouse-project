import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for GET /api/courses/[id]/certificate/template-url — presign a custom
 * template asset, guarding that the key belongs to this course's path. Auth via
 * requireCertOwner (mocked); cert-storage presigner mocked.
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
vi.mock("@/utils/cert-storage", async () => {
  const actual =
    await vi.importActual<typeof import("@/utils/cert-storage")>("@/utils/cert-storage");
  return { ...actual, getCertAssetUrl: vi.fn() };
});

import { GET } from "./route";
import { AuthError } from "@/lib/auth";
import { requireCertOwner } from "@/lib/cert-config";
import { getCertAssetUrl } from "@/utils/cert-storage";

const mockedRequireOwner = vi.mocked(requireCertOwner);
const mockedUrl = vi.mocked(getCertAssetUrl);

function makeReq(key?: string): NextRequest {
  const url = new URL("http://x/api/courses/c1/certificate/template-url");
  if (key) url.searchParams.set("key", key);
  return { headers: new Headers(), nextUrl: url } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  vi.clearAllMocks();
  mockedRequireOwner.mockResolvedValue({ user: { id: "u-owner" } } as never);
});

describe("GET /api/courses/[id]/certificate/template-url", () => {
  it("presigns a key inside the course's templates path", async () => {
    mockedUrl.mockResolvedValue("https://r2/signed");
    const res = await GET(makeReq("certs/templates/c1/tpl.png"), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toEqual({ url: "https://r2/signed" });
  });

  it("rejects a key outside the course path (400)", async () => {
    const res = await GET(makeReq("certs/templates/OTHER/tpl.png"), params);
    expect(res.status).toBe(400);
    expect(mockedUrl).not.toHaveBeenCalled();
  });

  it("rejects path traversal after the prefix (400)", async () => {
    const res = await GET(makeReq("certs/templates/c1/../../certs/issued/x.pdf"), params);
    expect(res.status).toBe(400);
    expect(mockedUrl).not.toHaveBeenCalled();
  });

  it("rejects nested paths under the template prefix (400)", async () => {
    const res = await GET(makeReq("certs/templates/c1/a/b.png"), params);
    expect(res.status).toBe(400);
    expect(mockedUrl).not.toHaveBeenCalled();
  });

  it("returns 400 when the key is missing", async () => {
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(400);
  });

  it("returns 404 when the asset is absent", async () => {
    mockedUrl.mockResolvedValue(null);
    const res = await GET(makeReq("certs/templates/c1/tpl.png"), params);
    expect(res.status).toBe(404);
  });

  it("maps a deny (403) from requireCertOwner", async () => {
    mockedRequireOwner.mockRejectedValue(new AuthError(403, "Ultra required"));
    const res = await GET(makeReq("certs/templates/c1/tpl.png"), params);
    expect(res.status).toBe(403);
  });
});
