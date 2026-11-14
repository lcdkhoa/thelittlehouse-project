import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/asr-run", () => ({ runTranscription: vi.fn() }));

import { GET } from "./route";
import { runTranscription } from "@/lib/asr-run";

const mockedRun = vi.mocked(runTranscription);
const ORIGINAL_SECRET = process.env.CRON_SECRET;

function makeReq(auth?: string): NextRequest {
  const headers = new Headers();
  if (auth) headers.set("authorization", auth);
  return { headers } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  process.env.CRON_SECRET = "s3cret";
  prismaMock.mediaAsset.findMany.mockResolvedValue([]);
  mockedRun.mockResolvedValue(undefined);
});

afterEach(() => {
  if (ORIGINAL_SECRET === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = ORIGINAL_SECRET;
});

describe("GET /api/cron/asr-sweep", () => {
  it("thiếu bearer ⇒ 401", async () => {
    const res = await GET(makeReq());

    expect(res.status).toBe(401);
    expect(prismaMock.mediaAsset.findMany).not.toHaveBeenCalled();
    expect(prismaMock.cronRun.create).not.toHaveBeenCalled();
  });

  it("sai bearer ⇒ 401", async () => {
    expect((await GET(makeReq("Bearer nhamroi"))).status).toBe(401);
    expect(prismaMock.cronRun.create).not.toHaveBeenCalled();
  });

  // Không bao giờ để một endpoint chạy nền mở toang chỉ vì biến môi trường bị quên.
  it("CRON_SECRET chưa đặt ⇒ 401 chứ không phải mở cửa", async () => {
    delete process.env.CRON_SECRET;

    expect((await GET(makeReq("Bearer bat-ky"))).status).toBe(401);
    expect(prismaMock.cronRun.create).not.toHaveBeenCalled();
  });

  it("không có job kẹt ⇒ 200, restarted = 0", async () => {
    const res = await GET(makeReq("Bearer s3cret"));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { restarted: 0 } });
    expect(prismaMock.cronRun.create).toHaveBeenCalled();
  });

  it("chạy lại đúng những job kẹt tìm được", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([{ id: "a" }, { id: "b" }] as never);

    const res = await GET(makeReq("Bearer s3cret"));

    expect(await res.json()).toEqual({ success: true, data: { restarted: 2 } });
    expect(mockedRun).toHaveBeenNthCalledWith(1, "a");
    expect(mockedRun).toHaveBeenNthCalledWith(2, "b");
  });

  it("chỉ nhặt PENDING/RUNNING đã quá hạn, và bỏ qua tệp trong thùng rác", async () => {
    await GET(makeReq("Bearer s3cret"));

    const where = prismaMock.mediaAsset.findMany.mock.calls[0][0].where;
    expect(where.transcriptStatus).toEqual({ in: ["PENDING", "RUNNING"] });
    expect(where.deletedAt).toBeNull();
    expect(where.transcriptRequestedAt.lt).toBeInstanceOf(Date);
  });

  // Một lượt quét không được tự biến thành cơn bão gọi Cloudflare.
  it("giới hạn số job mỗi lượt quét", async () => {
    await GET(makeReq("Bearer s3cret"));

    expect(prismaMock.mediaAsset.findMany.mock.calls[0][0].take).toBe(3);
  });

  it("một job hỏng KHÔNG chặn job còn lại", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([{ id: "a" }, { id: "b" }] as never);
    mockedRun.mockRejectedValueOnce(new Error("boom"));

    const res = await GET(makeReq("Bearer s3cret"));

    expect(res.status).toBe(200);
    expect(mockedRun).toHaveBeenCalledTimes(2);
  });
});
