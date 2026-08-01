import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { computeDateRange, dateRangeFromValue } from "./date-range";

// Neo thời gian để test tất định. 2026-07-31 15:30 giờ địa phương.
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 6, 31, 15, 30, 0));
});
afterEach(() => vi.useRealTimers());

describe("computeDateRange", () => {
  it("preset không rõ / 'all' → không có mốc nào", () => {
    expect(computeDateRange("all", "", "")).toEqual({});
    expect(computeDateRange("khong-ton-tai", "", "")).toEqual({});
  });

  it("'today' → từ 00:00:00.000 đến 23:59:59.999 cùng ngày địa phương", () => {
    const { from, to } = computeDateRange("today", "", "");
    expect(new Date(from!).getHours()).toBe(0);
    expect(new Date(from!).getDate()).toBe(31);
    expect(new Date(to!).getMilliseconds()).toBe(999);
    expect(new Date(to!).getDate()).toBe(31);
  });

  it("'yesterday' → trọn ngày hôm trước", () => {
    const { from, to } = computeDateRange("yesterday", "", "");
    expect(new Date(from!).getDate()).toBe(30);
    expect(new Date(to!).getDate()).toBe(30);
  });

  it("'7days' → chỉ có mốc đầu, KHÔNG có mốc cuối", () => {
    const { from, to } = computeDateRange("7days", "", "");
    expect(new Date(from!).getDate()).toBe(24);
    expect(to).toBeUndefined();
  });

  it("'30days' → chỉ có mốc đầu", () => {
    const { from, to } = computeDateRange("30days", "", "");
    expect(from).toBeDefined();
    expect(to).toBeUndefined();
  });

  it("'custom' với cả hai ngày → trọn khoảng", () => {
    const { from, to } = computeDateRange("custom", "2026-07-01", "2026-07-15");
    expect(new Date(from!).getDate()).toBe(1);
    expect(new Date(to!).getDate()).toBe(15);
    expect(new Date(to!).getHours()).toBe(23);
  });

  it("'custom' thiếu một đầu → đầu đó là undefined, không phải Invalid Date", () => {
    expect(computeDateRange("custom", "2026-07-01", "").to).toBeUndefined();
    expect(computeDateRange("custom", "", "2026-07-15").from).toBeUndefined();
  });

  it("'custom' rỗng cả hai → không lọc gì", () => {
    expect(computeDateRange("custom", "", "")).toEqual({});
  });
});

describe("dateRangeFromValue", () => {
  it("undefined hoặc rỗng → không lọc", () => {
    expect(dateRangeFromValue(undefined)).toEqual({});
    expect(dateRangeFromValue([])).toEqual({});
  });

  it("chỉ preset → dùng preset đó", () => {
    expect(dateRangeFromValue(["today"]).from).toBeDefined();
  });

  it("custom kèm hai ngày → trọn khoảng", () => {
    const { from, to } = dateRangeFromValue(["custom", "2026-07-01", "2026-07-15"]);
    expect(new Date(from!).getDate()).toBe(1);
    expect(new Date(to!).getDate()).toBe(15);
  });
});
