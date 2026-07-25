import { describe, expect, it } from "vitest";
import {
  attemptKeyOf,
  AUDIO_MAX_PLAYS_LIMIT,
  hasPlaysLeft,
  PLAY_TIMELINE_CAP,
  remainingPlays,
  resolveAudioMaxPlays,
} from "./quiz-audio-plays";

describe("resolveAudioMaxPlays", () => {
  it("thiếu / null / không phải số ⇒ 0 (không giới hạn)", () => {
    expect(resolveAudioMaxPlays(undefined)).toBe(0);
    expect(resolveAudioMaxPlays(null)).toBe(0);
    expect(resolveAudioMaxPlays({})).toBe(0);
    expect(resolveAudioMaxPlays({ audioMaxPlays: "2" })).toBe(0);
    expect(resolveAudioMaxPlays({ audioMaxPlays: Number.NaN })).toBe(0);
    expect(resolveAudioMaxPlays({ audioMaxPlays: Number.POSITIVE_INFINITY })).toBe(0);
  });

  it("đọc số nguyên dương", () => {
    expect(resolveAudioMaxPlays({ audioMaxPlays: 2 })).toBe(2);
  });

  it("kẹp về 0 với số âm và 0", () => {
    expect(resolveAudioMaxPlays({ audioMaxPlays: 0 })).toBe(0);
    expect(resolveAudioMaxPlays({ audioMaxPlays: -3 })).toBe(0);
  });

  it("kẹp trần ở 10", () => {
    expect(resolveAudioMaxPlays({ audioMaxPlays: 99 })).toBe(10);
  });

  it("làm tròn số thập phân xuống", () => {
    expect(resolveAudioMaxPlays({ audioMaxPlays: 2.9 })).toBe(2);
  });
});

describe("attemptKeyOf", () => {
  it("không có attempt ⇒ chuỗi rỗng (đếm trọn đời cho câu đó)", () => {
    expect(attemptKeyOf(null)).toBe("");
    expect(attemptKeyOf(undefined)).toBe("");
  });

  it("có attempt ⇒ chính id đó (mỗi lần làm lại có ngân sách riêng)", () => {
    expect(attemptKeyOf("att_123")).toBe("att_123");
  });
});

describe("remainingPlays / hasPlaysLeft", () => {
  it("maxPlays 0 ⇒ không giới hạn", () => {
    expect(remainingPlays(0, 999)).toBeNull();
    expect(hasPlaysLeft(0, 999)).toBe(true);
  });

  it("còn lượt", () => {
    expect(remainingPlays(2, 1)).toBe(1);
    expect(hasPlaysLeft(2, 1)).toBe(true);
  });

  it("chưa nghe lần nào", () => {
    expect(remainingPlays(2, 0)).toBe(2);
    expect(hasPlaysLeft(2, 0)).toBe(true);
  });

  it("hết lượt", () => {
    expect(remainingPlays(2, 2)).toBe(0);
    expect(hasPlaysLeft(2, 2)).toBe(false);
  });

  it("không trả số âm khi dữ liệu lệch (đã nghe quá trần)", () => {
    expect(remainingPlays(2, 5)).toBe(0);
    expect(hasPlaysLeft(2, 5)).toBe(false);
  });
});

describe("PLAY_TIMELINE_CAP", () => {
  it("chừa chỗ phía trên ngân sách lớn nhất cấu hình được", () => {
    expect(PLAY_TIMELINE_CAP).toBeGreaterThan(AUDIO_MAX_PLAYS_LIMIT);
  });
});
