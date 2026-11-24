import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for lesson activity tracking (spec 2026-11-24 §6.2): the pure
 * `applyActivityEvent` reducer plus `recordLessonActivity` retry behaviour.
 * Prisma is mocked: `$transaction` invokes the callback with a tx stub, so the
 * real reducer runs end to end.
 */

vi.mock("server-only", () => ({}));

const { prismaMock, txMock } = vi.hoisted(() => {
  const tx = { lessonActivity: { findUnique: vi.fn(), upsert: vi.fn() } };
  const client = {
    lessonActivity: { findUnique: vi.fn() },
    $transaction: vi.fn(async (fn: (tx: typeof tx) => Promise<unknown>, _opts?: unknown) => fn(tx)),
  };
  return { prismaMock: client, txMock: tx };
});

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { applyActivityEvent, recordLessonActivity, type ActivityState } from "./lesson-activity";

/** Lỗi Prisma thật, để service nhận ra mã lỗi qua `instanceof`. */
function prismaCode(code: "P2002" | "P2034"): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("x", { code, clientVersion: "7" });
}

const t0 = new Date("2026-01-01T00:00:00.000Z");

/** Mốc `t0 + sec` giây. */
function at(sec: number): Date {
  return new Date(t0.getTime() + sec * 1000);
}

const opened = (over: Partial<ActivityState> = {}): ActivityState => ({
  firstOpenedAt: t0,
  lastOpenedAt: t0,
  lastBeatAt: t0,
  visitCount: 1,
  activeSeconds: 0,
  ...over,
});

describe("applyActivityEvent", () => {
  it("open lần đầu tạo trạng thái visitCount 1, activeSeconds 0", () => {
    expect(applyActivityEvent(null, "open", t0)).toEqual({
      firstOpenedAt: t0,
      lastOpenedAt: t0,
      lastBeatAt: t0,
      visitCount: 1,
      activeSeconds: 0,
    });
  });

  it("beat sau 30s cộng 30", () => {
    const next = applyActivityEvent(opened(), "beat", at(30));

    expect(next.activeSeconds).toBe(30);
    expect(next.lastBeatAt).toEqual(at(30));
    expect(next.firstOpenedAt).toEqual(t0);
    expect(next.visitCount).toBe(1);
  });

  it("beat sau 46s cộng 0 nhưng vẫn dời lastBeatAt", () => {
    const next = applyActivityEvent(opened({ activeSeconds: 10 }), "beat", at(46));

    expect(next.activeSeconds).toBe(10);
    expect(next.lastBeatAt).toEqual(at(46));
  });

  it("hai beat cách 15s (hai tab) mỗi lần cộng 15", () => {
    const first = applyActivityEvent(opened(), "beat", at(15));
    const second = applyActivityEvent(first, "beat", at(30));

    expect(first.activeSeconds).toBe(15);
    expect(second.activeSeconds).toBe(30);
    expect(second.lastBeatAt).toEqual(at(30));
  });

  it("open sau 9 phút không tăng visitCount; sau 10 phút tăng", () => {
    const after9 = applyActivityEvent(opened(), "open", at(540));
    expect(after9.visitCount).toBe(1);

    const after10 = applyActivityEvent(opened(), "open", at(600));
    expect(after10.visitCount).toBe(2);
    expect(after10.firstOpenedAt).toEqual(t0);
  });

  it("beat khi chưa có dòng ⇒ tạo như open", () => {
    expect(applyActivityEvent(null, "beat", t0)).toEqual({
      firstOpenedAt: t0,
      lastOpenedAt: t0,
      lastBeatAt: t0,
      visitCount: 1,
      activeSeconds: 0,
    });
  });

  it("beat với đồng hồ lùi (delta âm) cộng 0", () => {
    const prev = opened({ lastBeatAt: at(30), activeSeconds: 5 });
    const next = applyActivityEvent(prev, "beat", t0);

    expect(next.activeSeconds).toBe(5);
    expect(next.lastBeatAt).toEqual(t0);
  });
});

describe("recordLessonActivity", () => {
  beforeEach(() => {
    prismaMock.lessonActivity.findUnique.mockReset();
    txMock.lessonActivity.findUnique.mockReset();
    txMock.lessonActivity.upsert.mockReset();
    prismaMock.$transaction.mockReset();
    prismaMock.$transaction.mockImplementation(async (fn) => fn(txMock));
    prismaMock.lessonActivity.findUnique.mockResolvedValue(null);
    txMock.lessonActivity.findUnique.mockResolvedValue(null);
    txMock.lessonActivity.upsert.mockResolvedValue(undefined);
  });

  it("recordLessonActivity thử lại một lần khi P2034 rồi thành công", async () => {
    prismaMock.$transaction.mockRejectedValueOnce(prismaCode("P2034"));

    const result = await recordLessonActivity("u1", "l1", "beat", t0);

    expect(prismaMock.$transaction).toHaveBeenCalledTimes(2);
    expect(prismaMock.$transaction.mock.calls[0]?.[1]).toEqual({
      isolationLevel: "Serializable",
    });
    expect(result).toEqual({ activeSeconds: 0, visitCount: 1 });
  });

  it("va chạm lần hai trả giá trị đang lưu, không ném", async () => {
    prismaMock.$transaction.mockRejectedValueOnce(prismaCode("P2002"));
    prismaMock.$transaction.mockRejectedValueOnce(prismaCode("P2002"));
    prismaMock.lessonActivity.findUnique.mockResolvedValue({ activeSeconds: 120, visitCount: 2 });

    const result = await recordLessonActivity("u1", "l1", "open", t0);

    expect(result).toEqual({ activeSeconds: 120, visitCount: 2 });
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(2);
    expect(prismaMock.lessonActivity.findUnique).toHaveBeenCalledWith({
      where: { userId_lessonId: { userId: "u1", lessonId: "l1" } },
      select: { activeSeconds: true, visitCount: true },
    });
  });
});
