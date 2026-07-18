import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

describe("GET /api/media/video-duration — resolving lengths (mocked fetch)", () => {
  const fetchMock = vi.fn();
  const fakeRes = (body: unknown, ok = true) =>
    ({ ok, json: async () => body }) as unknown as Response;

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reads a YouTube length via the Data API and parses the ISO-8601 duration", async () => {
    vi.stubEnv("YTB_API_KEY", "key-123");
    fetchMock.mockResolvedValue(
      fakeRes({ items: [{ contentDetails: { duration: "PT1H2M3S" } }] }),
    );
    const res = await GET(makeReq("https://www.youtube.com/watch?v=abc123"));
    const body = await res.json();
    expect(body.data.seconds).toBe(3723); // 1h2m3s
    // the API key + video id both reach the Data API URL
    expect(String(fetchMock.mock.calls[0][0])).toContain("id=abc123");
  });

  it.each([
    ["https://youtu.be/xy", "youtu.be short link"],
    ["https://www.youtube.com/embed/xy", "embed link"],
    ["https://www.youtube.com/shorts/xy", "shorts link"],
  ])("recognises the %s form and parses a seconds-only duration", async (url) => {
    vi.stubEnv("YTB_API_KEY", "key-123");
    fetchMock.mockResolvedValue(fakeRes({ items: [{ contentDetails: { duration: "PT45S" } }] }));
    const res = await GET(makeReq(url));
    expect((await res.json()).data.seconds).toBe(45);
  });

  it("returns null for YouTube when no API key is configured (no network)", async () => {
    vi.stubEnv("YTB_API_KEY", "");
    const res = await GET(makeReq("https://youtu.be/abc"));
    expect((await res.json()).data.seconds).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns null when the YouTube API responds not-ok", async () => {
    vi.stubEnv("YTB_API_KEY", "key-123");
    fetchMock.mockResolvedValue(fakeRes({}, false));
    const res = await GET(makeReq("https://youtu.be/abc"));
    expect((await res.json()).data.seconds).toBeNull();
  });

  it("returns null when the YouTube item carries no duration", async () => {
    vi.stubEnv("YTB_API_KEY", "key-123");
    fetchMock.mockResolvedValue(fakeRes({ items: [{ contentDetails: {} }] }));
    const res = await GET(makeReq("https://youtu.be/abc"));
    expect((await res.json()).data.seconds).toBeNull();
  });

  it("reads a Vimeo length via keyless oEmbed", async () => {
    fetchMock.mockResolvedValue(fakeRes({ duration: 128 }));
    const res = await GET(makeReq("https://vimeo.com/123456"));
    expect((await res.json()).data.seconds).toBe(128);
  });

  it("returns null when Vimeo oEmbed fails or omits a numeric duration", async () => {
    fetchMock.mockResolvedValueOnce(fakeRes({}, false));
    expect((await (await GET(makeReq("https://vimeo.com/1"))).json()).data.seconds).toBeNull();

    fetchMock.mockResolvedValueOnce(fakeRes({ duration: "nope" }));
    expect((await (await GET(makeReq("https://vimeo.com/2"))).json()).data.seconds).toBeNull();
  });
});
