import { describe, expect, it } from "vitest";
import {
  billingPeriodRange,
  effectiveSeatLimit,
  fitsSeats,
  isOverSeatCap,
  seatsRemaining,
} from "./class-seats-core";

const NOW = new Date("2026-07-30T10:00:00Z");

describe("effectiveSeatLimit", () => {
  it.each([
    ["ngoại lệ còn hạn thì cộng vào", 60, 40, new Date("2026-09-30T00:00:00Z"), 100],
    ["ngoại lệ hết hạn thì không cộng", 60, 40, new Date("2026-07-01T00:00:00Z"), 60],
    ["không có ngày hết hạn thì không cộng", 60, 40, null, 60],
    ["bonus 0 thì không cộng", 60, 0, new Date("2026-09-30T00:00:00Z"), 60],
    ["bonus âm (dữ liệu bẩn) không trừ đi", 60, -10, new Date("2026-09-30T00:00:00Z"), 60],
    ["trần gói âm được kẹp về 0", -5, 0, null, 0],
    ["trần 0 + ngoại lệ còn hạn", 0, 10, new Date("2026-09-30T00:00:00Z"), 10],
  ])("%s", (_label, planLimit, bonus, expiresAt, expected) => {
    expect(effectiveSeatLimit(planLimit, bonus, expiresAt, NOW)).toBe(expected);
  });

  it("đúng mốc hết hạn tính là ĐÃ hết (so sánh >)", () => {
    expect(effectiveSeatLimit(60, 40, NOW, NOW)).toBe(60);
  });

  it("undefined expiresAt cũng không cộng (cột nullable đọc ra undefined)", () => {
    expect(effectiveSeatLimit(60, 40, undefined, NOW)).toBe(60);
  });
});

describe("isOverSeatCap", () => {
  it("free 15 với 20 ghế ⇒ vượt", () => {
    expect(isOverSeatCap(20, 15, 0, null, NOW)).toBe(true);
  });

  it("ultra 400 với 20 ghế ⇒ không vượt", () => {
    expect(isOverSeatCap(20, 400, 0, null, NOW)).toBe(false);
  });

  it("bonus còn hạn đủ bù ⇒ không vượt", () => {
    expect(isOverSeatCap(20, 15, 10, new Date("2026-09-30T00:00:00Z"), NOW)).toBe(false);
  });

  it("bonus hết hạn ⇒ vượt lại", () => {
    expect(isOverSeatCap(20, 15, 10, new Date("2026-07-01T00:00:00Z"), NOW)).toBe(true);
  });
});

describe("fitsSeats / seatsRemaining", () => {
  it.each([
    [60, 59, 1, true],
    [60, 60, 1, false],
    [60, 55, 5, true],
    [60, 55, 6, false],
    [60, 61, 0, true], // đã vượt trần nhưng không nhận thêm ai ⇒ không chặn
    [0, 0, 1, false], // trần 0 (gói không cho lớp quản lý) chặn ngay người đầu
  ])("limit=%i current=%i adding=%i ⇒ %s", (limit, current, adding, ok) => {
    expect(fitsSeats(limit, current, adding)).toBe(ok);
  });

  it("adding âm coi như không thêm ai", () => {
    expect(fitsSeats(60, 500, -3)).toBe(true);
  });

  it("còn lại không bao giờ âm dù đang vượt trần", () => {
    expect(seatsRemaining(60, 200)).toBe(0);
    expect(seatsRemaining(60, 55)).toBe(5);
    expect(seatsRemaining(60, 60)).toBe(0);
  });
});

describe("billingPeriodRange", () => {
  it("kỳ THÁNG bao được now", () => {
    const r = billingPeriodRange(new Date("2026-07-10T00:00:00Z"), "MONTH", NOW);
    expect(r.from.toISOString()).toBe("2026-07-10T00:00:00.000Z");
    expect(r.to.toISOString()).toBe("2026-08-09T00:00:00.000Z");
  });

  it("kỳ QUÝ = 90 ngày", () => {
    const r = billingPeriodRange(new Date("2026-06-01T00:00:00Z"), "QUARTER", NOW);
    expect(r.to.getTime() - r.from.getTime()).toBe(90 * 86400000);
  });

  it("kỳ NĂM = 365 ngày", () => {
    const r = billingPeriodRange(new Date("2026-01-01T00:00:00Z"), "YEAR", NOW);
    expect(r.to.getTime() - r.from.getTime()).toBe(365 * 86400000);
  });

  it("chưa có đơn nào ⇒ fallback năm dương lịch", () => {
    const r = billingPeriodRange(null, null, NOW);
    expect(r.from.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(r.to.toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });

  it("kỳ đã trôi qua (hết hạn, không gia hạn) ⇒ fallback năm dương lịch", () => {
    const r = billingPeriodRange(new Date("2025-01-01T00:00:00Z"), "MONTH", NOW);
    expect(r.from.toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });

  it("kỳ chưa tới (paidAt ở tương lai, lệch giờ) ⇒ fallback năm dương lịch", () => {
    const r = billingPeriodRange(new Date("2026-12-01T00:00:00Z"), "MONTH", NOW);
    expect(r.from.toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });

  it("interval lạ ⇒ fallback năm dương lịch, không nổ", () => {
    const r = billingPeriodRange(new Date("2026-07-10T00:00:00Z"), "WEEK", NOW);
    expect(r.from.toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });

  it("đúng mốc bắt đầu kỳ được coi là TRONG kỳ (biên đóng bên trái)", () => {
    const paidAt = new Date("2026-07-30T10:00:00Z"); // === NOW
    const r = billingPeriodRange(paidAt, "MONTH", NOW);
    expect(r.from.toISOString()).toBe(paidAt.toISOString());
  });

  it("đúng mốc kết thúc kỳ được coi là NGOÀI kỳ (biên mở bên phải)", () => {
    // paidAt + 30 ngày === NOW ⇒ kỳ đã đóng ⇒ fallback
    const paidAt = new Date(NOW.getTime() - 30 * 86400000);
    const r = billingPeriodRange(paidAt, "MONTH", NOW);
    expect(r.from.toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });
});
