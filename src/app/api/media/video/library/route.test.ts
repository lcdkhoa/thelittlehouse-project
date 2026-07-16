import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/auth", () => ({ requireAuth: vi.fn().mockResolvedValue({ id: "u1", role: "teacher" }) }));
vi.mock("@/utils/bunny-stream", () => ({ bunnySignedThumbUrl: (id: string) => `thumb:${id}` }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    lesson: {
      findMany: vi.fn().mockResolvedValue([
        { bunnyVideoId: "v1", videoUrl: "u1", title: "L1", estimatedMinutes: 12, updatedAt: new Date("2026-07-16"), module: { course: { title: "C" } } },
        { bunnyVideoId: "v1", videoUrl: "u1", title: "L1 dup", estimatedMinutes: 12, updatedAt: new Date("2026-07-15"), module: { course: { title: "C" } } },
        { bunnyVideoId: "v2", videoUrl: "u2", title: "L2", estimatedMinutes: null, updatedAt: new Date("2026-07-14"), module: { course: { title: "C" } } },
      ]),
    },
  },
}));

import { GET } from "./route";

const findManyMock = prisma.lesson.findMany as unknown as ReturnType<typeof vi.fn>;
const requireAuthMock = requireAuth as unknown as ReturnType<typeof vi.fn>;

beforeEach(() => {
  requireAuthMock.mockResolvedValue({ id: "u1", role: "teacher" });
  findManyMock.mockClear();
});

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}

describe("GET /api/media/video/library", () => {
  it("returns distinct videos with signed thumbnails", async () => {
    const res = await GET(makeReq());
    const json = await res.json();
    expect(json.data.videos).toHaveLength(2);
    expect(json.data.videos[0]).toMatchObject({
      bunnyVideoId: "v1",
      thumbnailUrl: "thumb:v1",
      durationMinutes: 12,
    });
    // A lesson with no estimate maps to null, not undefined.
    expect(json.data.videos[1].durationMinutes).toBeNull();
  });

  it("scopes a teacher to videos in courses they own", async () => {
    await GET(makeReq());
    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { bunnyVideoId: { not: null }, module: { course: { ownerId: "u1" } } },
      }),
    );
  });

  it("lets an admin bypass ownership and see every uploaded video", async () => {
    requireAuthMock.mockResolvedValue({ id: "admin1", role: "admin" });
    await GET(makeReq());
    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { bunnyVideoId: { not: null } } }),
    );
  });
});
