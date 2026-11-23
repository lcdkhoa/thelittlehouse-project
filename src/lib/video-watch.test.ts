import { describe, expect, it } from "vitest";

import type { WatchEvent, WatchState } from "./video-watch";
import {
  RATE_CAP_GRACE_SEC,
  RATE_CAP_MULTIPLIER,
  applyWatchEvent,
  checkpointColumn,
  checkpointOrdinal,
  isFullyWatched,
  watchedPct,
} from "./video-watch";

const t0 = new Date("2026-12-02T12:00:00Z");
const at = (seconds: number) => new Date(t0.getTime() + seconds * 1000);

const makeState = (overrides: Partial<WatchState> = {}): WatchState => ({
  durationSec: 600,
  maxWatchedSec: 0,
  fullWatchedAt: null,
  rewatchCount: 0,
  lastSessionId: null,
  lastBeatAt: null,
  ...overrides,
});

const makeEvent = (overrides: Partial<WatchEvent> = {}): WatchEvent => ({
  sessionId: "s1",
  event: "beat",
  position: 0,
  duration: 600,
  ...overrides,
});

describe("applyWatchEvent", () => {
  it("dòng mới chỉ nhận tối đa 20 giây", () => {
    const next = applyWatchEvent(
      null,
      makeEvent({ sessionId: "s1", position: 300, duration: 600 }),
      t0,
      null,
    );

    expect(next.maxWatchedSec).toBe(RATE_CAP_GRACE_SEC);
    expect(next.durationSec).toBe(600);
  });

  it("nhảy cóc bị cắt theo 2× thời gian thực + 20s", () => {
    const prev = makeState({ maxWatchedSec: 100, lastBeatAt: t0, durationSec: 600 });
    const next = applyWatchEvent(prev, makeEvent({ sessionId: "s1", position: 500 }), at(15), null);

    expect(next.maxWatchedSec).toBe(100 + 15 * RATE_CAP_MULTIPLIER + RATE_CAP_GRACE_SEC);
  });

  it("grace 20s áp cho cả dòng đã có", () => {
    const prev = makeState({ maxWatchedSec: 100, lastBeatAt: t0, durationSec: 600 });
    const next = applyWatchEvent(prev, makeEvent({ sessionId: "s1", position: 500 }), t0, null);

    expect(next.maxWatchedSec).toBe(100 + RATE_CAP_GRACE_SEC);
  });

  it("phát liên tục được nhận đủ", () => {
    const prev = makeState({ maxWatchedSec: 100, lastBeatAt: t0, durationSec: 600 });
    const next = applyWatchEvent(prev, makeEvent({ sessionId: "s1", position: 114 }), at(15), null);

    expect(next.maxWatchedSec).toBe(114);
  });

  it("không giảm khi position nhỏ hơn", () => {
    const prev = makeState({ maxWatchedSec: 100, lastBeatAt: t0, durationSec: 600 });
    const next = applyWatchEvent(prev, makeEvent({ sessionId: "s1", position: 50 }), at(15), null);

    expect(next.maxWatchedSec).toBe(100);
  });

  it("không vượt thời lượng", () => {
    const prev = makeState({ maxWatchedSec: 590, lastBeatAt: t0, durationSec: 600 });
    const next = applyWatchEvent(
      prev,
      makeEvent({ sessionId: "s1", position: 900, duration: 600 }),
      at(60),
      null,
    );

    expect(next.maxWatchedSec).toBe(600);
  });

  it("position NaN/âm không nâng mốc", () => {
    const prev = makeState({ maxWatchedSec: 100, lastBeatAt: t0, durationSec: 600 });

    const withNaN = applyWatchEvent(
      prev,
      makeEvent({ sessionId: "s1", position: Number.NaN }),
      at(15),
      null,
    );
    const withNegative = applyWatchEvent(
      prev,
      makeEvent({ sessionId: "s1", position: -5 }),
      at(15),
      null,
    );

    expect(withNaN.maxWatchedSec).toBe(100);
    expect(withNegative.maxWatchedSec).toBe(100);
  });

  it("duration 0 ⇒ durationSec 0, không fullWatchedAt", () => {
    const next = applyWatchEvent(
      null,
      makeEvent({ sessionId: "s1", position: 20, duration: 0 }),
      t0,
      null,
    );

    expect(next.durationSec).toBe(0);
    expect(next.fullWatchedAt).toBeNull();
    expect(watchedPct(20, 0)).toBe(0);
  });

  it("serverDurationSec thắng duration client", () => {
    const next = applyWatchEvent(
      null,
      makeEvent({ sessionId: "s1", position: 0, duration: 999 }),
      t0,
      300,
    );

    expect(next.durationSec).toBe(300);
  });

  it("duration client tăng dần ⇒ lấy lớn nhất", () => {
    const prev = makeState({ durationSec: 300, maxWatchedSec: 0, lastBeatAt: t0 });
    const next = applyWatchEvent(
      prev,
      makeEvent({ sessionId: "s1", position: 0, duration: 600 }),
      at(1),
      null,
    );

    expect(next.durationSec).toBe(600);
  });

  it("duration client nhỏ hơn giá trị đã lưu ⇒ giữ giá trị đã lưu", () => {
    const prev = makeState({ durationSec: 600, maxWatchedSec: 0, lastBeatAt: t0 });
    const next = applyWatchEvent(
      prev,
      makeEvent({ sessionId: "s1", position: 1, duration: 1 }),
      at(1),
      null,
    );

    expect(next.durationSec).toBe(600);
  });

  it("đạt 99% ⇒ fullWatchedAt = now; lần sau không đổi", () => {
    const prev = makeState({ maxWatchedSec: 580, lastBeatAt: t0, durationSec: 600 });
    const first = applyWatchEvent(
      prev,
      makeEvent({ sessionId: "s1", position: 594 }),
      at(10),
      null,
    );

    expect(first.fullWatchedAt?.getTime()).toBe(at(10).getTime());

    const second = applyWatchEvent(
      first,
      makeEvent({ sessionId: "s1", position: 600 }),
      at(50),
      null,
    );
    expect(second.fullWatchedAt?.getTime()).toBe(at(10).getTime());
  });

  it("98% chưa đủ", () => {
    expect(isFullyWatched(588, 600)).toBe(false);
    expect(isFullyWatched(594, 600)).toBe(true);
  });

  it("chưa đủ 100% ⇒ play phiên mới không tính", () => {
    const prev = makeState({ lastSessionId: "s1", maxWatchedSec: 0 });
    const next = applyWatchEvent(prev, makeEvent({ sessionId: "s2", event: "play" }), at(5), null);

    expect(next.rewatchCount).toBe(0);
  });

  it("đã đủ, phiên mới ⇒ +1", () => {
    const prev = makeState({
      fullWatchedAt: at(0),
      maxWatchedSec: 600,
      lastSessionId: "s1",
      rewatchCount: 2,
    });
    const next = applyWatchEvent(prev, makeEvent({ sessionId: "s2", event: "play" }), at(5), null);

    expect(next.rewatchCount).toBe(3);
  });

  it("đã đủ, cùng phiên, play lại sau pause ⇒ 0", () => {
    const prev = makeState({
      fullWatchedAt: at(0),
      maxWatchedSec: 600,
      lastSessionId: "s1",
      rewatchCount: 4,
    });
    const next = applyWatchEvent(prev, makeEvent({ sessionId: "s1", event: "play" }), at(5), null);

    expect(next.rewatchCount).toBe(4);
  });

  it("đã đủ, cùng phiên, fromEnded ⇒ +1", () => {
    const prev = makeState({
      fullWatchedAt: at(0),
      maxWatchedSec: 600,
      lastSessionId: "s1",
      rewatchCount: 4,
    });
    const next = applyWatchEvent(
      prev,
      makeEvent({ sessionId: "s1", event: "play", fromEnded: true }),
      at(5),
      null,
    );

    expect(next.rewatchCount).toBe(5);
  });

  it("beat/ended không bao giờ cộng", () => {
    const prev = makeState({
      fullWatchedAt: at(0),
      maxWatchedSec: 600,
      lastSessionId: "s1",
      rewatchCount: 7,
    });

    const beat = applyWatchEvent(prev, makeEvent({ sessionId: "s2", event: "beat" }), at(10), null);
    const ended = applyWatchEvent(
      prev,
      makeEvent({ sessionId: "s2", event: "ended" }),
      at(10),
      null,
    );

    expect(beat.rewatchCount).toBe(7);
    expect(ended.rewatchCount).toBe(7);
  });

  it("play làm đạt 100% lần đầu ⇒ 0", () => {
    const prev = makeState({
      durationSec: 600,
      maxWatchedSec: 580,
      lastBeatAt: t0,
      lastSessionId: "s1",
    });
    const next = applyWatchEvent(
      prev,
      makeEvent({ sessionId: "s2", event: "play", position: 600, duration: 600 }),
      at(10),
      null,
    );

    expect(next.fullWatchedAt?.getTime()).toBe(at(10).getTime());
    expect(next.rewatchCount).toBe(0);
  });

  it("luôn cập nhật lastSessionId và lastBeatAt", () => {
    const prev = makeState({ lastSessionId: "old", lastBeatAt: t0 });
    const next = applyWatchEvent(
      prev,
      makeEvent({ sessionId: "new", event: "ended" }),
      at(5),
      null,
    );

    expect(next.lastSessionId).toBe("new");
    expect(next.lastBeatAt?.getTime()).toBe(at(5).getTime());
  });

  it("không mutate prev", () => {
    const prev = makeState({
      maxWatchedSec: 100,
      fullWatchedAt: at(0),
      lastBeatAt: t0,
      lastSessionId: "s1",
      rewatchCount: 2,
    });
    Object.freeze(prev);
    const before = {
      durationSec: prev.durationSec,
      maxWatchedSec: prev.maxWatchedSec,
      fullWatchedAt: prev.fullWatchedAt,
      rewatchCount: prev.rewatchCount,
      lastSessionId: prev.lastSessionId,
      lastBeatAt: prev.lastBeatAt,
    };

    const next = applyWatchEvent(
      prev,
      makeEvent({ sessionId: "s2", event: "play", position: 300 }),
      at(15),
      null,
    );

    expect(next).not.toBe(prev);
    expect(prev).toEqual(before);
  });
});

describe("watchedPct", () => {
  it("tính phần trăm đã xem", () => {
    expect(watchedPct(300, 600)).toBe(50);
    expect(watchedPct(700, 600)).toBe(100);
    expect(watchedPct(Number.NaN, 600)).toBe(0);
  });
});

describe("checkpointOrdinal", () => {
  const checkpoints = [
    { id: "b", atSeconds: 30, sortOrder: 0 },
    { id: "a", atSeconds: 10, sortOrder: 5 },
    { id: "c", atSeconds: 30, sortOrder: -1 },
  ];

  it("sắp xếp theo thời điểm rồi thứ tự", () => {
    expect(checkpointOrdinal(checkpoints, "a")).toBe(1);
    expect(checkpointOrdinal(checkpoints, "c")).toBe(2);
    expect(checkpointOrdinal(checkpoints, "b")).toBe(3);
    expect(checkpointOrdinal(checkpoints, "zzz")).toBeNull();
  });

  it("không đổi thứ tự mảng đầu vào", () => {
    const before = checkpoints.map((checkpoint) => checkpoint.id);
    checkpointOrdinal(checkpoints, "a");
    expect(checkpoints.map((checkpoint) => checkpoint.id)).toEqual(before);
  });
});

describe("checkpointColumn", () => {
  it("tổng 0 ⇒ null", () => {
    expect(checkpointColumn(0, [])).toBeNull();
  });

  it("đủ tất cả và đúng ⇒ 1", () => {
    expect(
      checkpointColumn(2, [
        { ordinal: 1, correct: true },
        { ordinal: 2, correct: true },
      ]),
    ).toBe(1);
  });

  it("có câu sai ⇒ 0", () => {
    expect(
      checkpointColumn(2, [
        { ordinal: 1, correct: true },
        { ordinal: 2, correct: false },
      ]),
    ).toBe(0);
  });

  it("thiếu câu ⇒ null", () => {
    expect(checkpointColumn(3, [{ ordinal: 1, correct: true }])).toBeNull();
  });

  it("bỏ qua ordinal ngoài khoảng", () => {
    expect(
      checkpointColumn(2, [
        { ordinal: 1, correct: true },
        { ordinal: 2, correct: true },
        { ordinal: 3, correct: false },
      ]),
    ).toBe(1);
  });

  it("sai dù thiếu câu khác vẫn ⇒ 0", () => {
    expect(checkpointColumn(2, [{ ordinal: 1, correct: false }])).toBe(0);
  });
});
