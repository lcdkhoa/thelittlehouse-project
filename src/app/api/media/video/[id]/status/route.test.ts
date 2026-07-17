import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
  isCourseTeacher: vi.fn(),
}));
vi.mock("@/utils/bunny-stream", () => ({
  getBunnyVideoStatus: vi.fn().mockResolvedValue({ status: 4, length: 123 }),
}));
vi.mock("@/lib/media-assets", () => ({ completeMediaAsset: vi.fn() }));

import { GET } from "./route";
import { isCourseTeacher, requireAuth } from "@/lib/auth";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedIsCourseTeacher = vi.mocked(isCourseTeacher);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "g" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue({ id: "u1", role: "teacher" } as never);
  mockedIsCourseTeacher.mockResolvedValue(true);
});

describe("GET /api/media/video/[id]/status", () => {
  it("returns finished + durationSec from Bunny length for the course's teacher", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([{ module: { courseId: "c1" } }]);

    const res = await GET(makeReq(), params);
    const json = await res.json();

    expect(json.data).toMatchObject({ status: 4, finished: true, failed: false, durationSec: 123 });
  });

  it("allows an upload in flight, which no lesson references yet", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([]);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(200);
    expect(mockedIsCourseTeacher).not.toHaveBeenCalled();
  });

  it("refuses a teacher who is not on the video's course team", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([{ module: { courseId: "c1" } }]);
    mockedIsCourseTeacher.mockResolvedValue(false);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(403);
  });

  it("lets an admin bypass the ownership scope", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "admin1", role: "admin" } as never);
    prismaMock.lesson.findMany.mockResolvedValue([{ module: { courseId: "c1" } }]);
    mockedIsCourseTeacher.mockResolvedValue(false);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(200);
  });

  it("refuses a student", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "s1", role: "student" } as never);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(403);
  });
});
