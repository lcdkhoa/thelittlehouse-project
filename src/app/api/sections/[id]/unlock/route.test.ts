import type { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

// Route mỏng: chỉ chuyển (req, scope, id từ params) cho handler dùng chung — luật
// nằm ở src/lib/access-unlock.ts và được test ở đó cho cả ba tầng.
vi.mock("@/lib/access-unlock", () => ({ handleUnlock: vi.fn() }));

import { POST } from "./route";
import { handleUnlock } from "@/lib/access-unlock";

describe("POST /api/sections/[id]/unlock", () => {
  it("gọi handleUnlock với scope 'section' và id từ params, trả nguyên response", async () => {
    const response = new Response("ok", { status: 200 });
    vi.mocked(handleUnlock).mockResolvedValue(response);
    const req = { headers: new Headers() } as unknown as NextRequest;

    const res = await POST(req, { params: Promise.resolve({ id: "x1" }) });

    expect(res).toBe(response);
    expect(handleUnlock).toHaveBeenCalledWith(req, "section", "x1");
  });
});
