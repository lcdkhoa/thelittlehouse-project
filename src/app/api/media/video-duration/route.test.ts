import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for GET /api/media/video-duration — resolve a video length for the editor.
 * Mocks auth + rate-limit (real RateLimitError for handleApiError). A non-video
 * URL resolves to null without any network call.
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

vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

import { GET } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";

const mockedRequireAuth = vi.mocked(requireAuth);

function makeReq(url?: string): NextRequest {
  const u = new URL("http://x/api/media/video-duration");
  if (url) u.searchParams.set("url", url);
  return { headers: new Headers(), nextUrl: u } as unknown as NextRequest;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue({ id: "u1", role: "teacher" } as never);
});

describe("GET /api/media/video-duration", () => {
  it("returns null seconds for a non-YouTube/Vimeo URL (no network)", async () => {
    const res = await GET(makeReq("https://cdn.example.com/clip.mp4"));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toEqual({ seconds: null });
  });

  it("returns 400 when the url is missing", async () => {
    const res = await GET(makeReq());
    expect(res.status).toBe(400);
  });

  it("forbids a student (403)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    const res = await GET(makeReq("https://youtu.be/abc"));
    expect(res.status).toBe(403);
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await GET(makeReq("https://youtu.be/abc"));
    expect(res.status).toBe(401);
  });
});
