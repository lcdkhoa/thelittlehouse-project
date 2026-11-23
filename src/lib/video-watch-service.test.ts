import { Prisma } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WatchEvent } from "@/lib/video-watch";

/**
 * Service tests for `recordWatchEvent` (spec 2026-11-23 §6.2). Prisma is mocked:
 * `$transaction` invokes the callback with a tx stub, so the real
 * `applyWatchEvent` logic runs end to end.
 */

vi.mock("server-only", () => ({}));

const { prismaMock, txMock } = vi.hoisted(() => {
  const tx = { videoWatch: { findUnique: vi.fn(), upsert: vi.fn() } };
  const client = {
    lesson: { findUnique: vi.fn() },
    mediaAsset: { findUnique: vi.fn() },
    videoWatch: { findUnique: vi.fn() },
    $transaction: vi.fn(async (fn: (tx: typeof tx) => Promise<unknown>, _opts?: unknown) => fn(tx)),
  };
  return { prismaMock: client, txMock: tx };
});

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { recordWatchEvent } from "./video-watch-service";

/** Lỗi Prisma thật, để service nhận ra mã lỗi qua `instanceof`. */
function prismaCode(code: "P2002" | "P2034"): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("x", { code, clientVersion: "7" });
}

type WatchData = {
  userId?: string;
  lessonId?: string;
  durationSec: number;
  maxWatchedSec: number;
  fullWatchedAt: Date | null;
  rewatchCount: number;
  lastSessionId: string | null;
  lastBeatAt: Date | null;
};

type UpsertArg = { where: unknown; create: WatchData; update: WatchData };

function upsertArg(): UpsertArg {
  const call = txMock.videoWatch.upsert.mock.calls[0]?.[0] as UpsertArg | undefined;
  if (!call) throw new Error("videoWatch.upsert was not called");
  return call;
}

const beat: WatchEvent = {
  sessionId: "sess-abcdefgh",
  event: "beat",
  position: 0,
  duration: 0,
};

beforeEach(() => {
  prismaMock.lesson.findUnique.mockReset();
  prismaMock.mediaAsset.findUnique.mockReset();
  prismaMock.videoWatch.findUnique.mockReset();
  txMock.videoWatch.findUnique.mockReset();
  txMock.videoWatch.upsert.mockReset();
  prismaMock.$transaction.mockReset();
  prismaMock.$transaction.mockImplementation(async (fn) => fn(txMock));

  prismaMock.lesson.findUnique.mockResolvedValue({ bunnyVideoId: null });
  prismaMock.videoWatch.findUnique.mockResolvedValue(null);
  txMock.videoWatch.findUnique.mockResolvedValue(null);
  txMock.videoWatch.upsert.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("recordWatchEvent", () => {
  it("dòng mới: upsert create với maxWatchedSec ≤ 20, durationSec từ client khi không phải Bunny", async () => {
    const result = await recordWatchEvent("u1", "l1", {
      ...beat,
      event: "play",
      position: 12,
      duration: 100,
    });

    expect(prismaMock.mediaAsset.findUnique).not.toHaveBeenCalled();
    expect(txMock.videoWatch.findUnique).toHaveBeenCalledWith({
      where: { userId_lessonId: { userId: "u1", lessonId: "l1" } },
    });

    const arg = upsertArg();
    expect(arg.create.userId).toBe("u1");
    expect(arg.create.lessonId).toBe("l1");
    expect(arg.create.durationSec).toBe(100);
    expect(arg.create.maxWatchedSec).toBeLessThanOrEqual(20);
    expect(arg.create.maxWatchedSec).toBe(12);
    expect(result).toEqual({ maxWatchedSec: 12, durationSec: 100 });
  });

  it("video Bunny: durationSec lấy từ MediaAsset, bỏ qua duration client", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue({ bunnyVideoId: "bv1" });
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ durationSec: 300 });

    const result = await recordWatchEvent("u1", "l1", { ...beat, position: 10, duration: 999 });

    expect(prismaMock.mediaAsset.findUnique).toHaveBeenCalledWith({
      where: { bunnyVideoId: "bv1" },
      select: { durationSec: true },
    });
    const arg = upsertArg();
    expect(arg.create.durationSec).toBe(300);
    expect(arg.update.durationSec).toBe(300);
    expect(arg.create.maxWatchedSec).toBe(10);
    expect(result).toEqual({ maxWatchedSec: 10, durationSec: 300 });
  });

  it("dòng có sẵn: dùng state cũ", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:15.000Z"));
    txMock.videoWatch.findUnique.mockResolvedValue({
      durationSec: 600,
      maxWatchedSec: 100,
      fullWatchedAt: null,
      rewatchCount: 0,
      lastSessionId: null,
      lastBeatAt: new Date("2026-01-01T00:00:00.000Z"),
    });

    const result = await recordWatchEvent("u1", "l1", { ...beat, position: 500, duration: 999 });

    const arg = upsertArg();
    expect(arg.update.maxWatchedSec).toBe(150);
    expect(arg.update.durationSec).toBe(999);
    expect(arg.update.lastSessionId).toBe("sess-abcdefgh");
    expect(result).toEqual({ maxWatchedSec: 150, durationSec: 999 });
  });

  it("P2002 lần đầu ⇒ thử lại một lần và thành công", async () => {
    prismaMock.$transaction.mockRejectedValueOnce(prismaCode("P2002"));

    const result = await recordWatchEvent("u1", "l1", { ...beat, position: 5, duration: 100 });

    expect(prismaMock.$transaction).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ maxWatchedSec: 5, durationSec: 100 });
  });

  it("P2002 hai lần ⇒ trả trạng thái đang lưu, không ném", async () => {
    prismaMock.$transaction.mockRejectedValueOnce(prismaCode("P2002"));
    prismaMock.$transaction.mockRejectedValueOnce(prismaCode("P2002"));
    prismaMock.videoWatch.findUnique.mockResolvedValue({ maxWatchedSec: 300, durationSec: 600 });

    const result = await recordWatchEvent("u1", "l1", beat);

    expect(result).toEqual({ maxWatchedSec: 300, durationSec: 600 });
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(2);
    expect(prismaMock.videoWatch.findUnique).toHaveBeenCalledWith({
      where: { userId_lessonId: { userId: "u1", lessonId: "l1" } },
      select: { maxWatchedSec: true, durationSec: true },
    });
  });

  it("lỗi khác ⇒ ném ngay, không thử lại", async () => {
    prismaMock.$transaction.mockRejectedValueOnce(new Error("db is down"));

    await expect(recordWatchEvent("u1", "l1", beat)).rejects.toThrow("db is down");
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
  });

  it("transaction chạy Serializable", async () => {
    await recordWatchEvent("u1", "l1", beat);

    expect(prismaMock.$transaction.mock.calls[0]?.[1]).toEqual({
      isolationLevel: "Serializable",
    });
  });
});
