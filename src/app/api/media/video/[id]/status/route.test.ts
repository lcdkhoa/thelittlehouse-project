import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(async () => ({ id: "u1", role: "teacher" })),
}));
vi.mock("@/utils/bunny-stream", () => ({
  getBunnyVideoStatus: vi.fn(async () => 4),
}));

import { GET } from "./route";

describe("GET /api/media/video/[id]/status", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reports finished when Bunny status is 4", async () => {
    const res = await GET(new NextRequest("http://test/api/media/video/g/status"), {
      params: Promise.resolve({ id: "g" }),
    });
    const json = await res.json();
    expect(json.data).toMatchObject({ status: 4, finished: true, failed: false });
  });
});
