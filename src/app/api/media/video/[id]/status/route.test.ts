import type { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ requireAuth: vi.fn().mockResolvedValue({ role: "teacher" }) }));
vi.mock("@/utils/bunny-stream", () => ({
  getBunnyVideoStatus: vi.fn().mockResolvedValue({ status: 4, length: 123 }),
}));
vi.mock("@/lib/media-assets", () => ({ completeMediaAsset: vi.fn() }));

import { GET } from "./route";

describe("GET /api/media/video/[id]/status", () => {
  it("returns finished + durationSec from Bunny length", async () => {
    const res = await GET({} as unknown as NextRequest, { params: Promise.resolve({ id: "g" }) });
    const json = await res.json();
    expect(json.data).toMatchObject({ status: 4, finished: true, failed: false, durationSec: 123 });
  });
});
