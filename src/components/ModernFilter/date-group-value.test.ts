import { describe, expect, it } from "vitest";
import { dateRangeFromValue } from "@/lib/date-range";
import { customValue, presetValue, readDateGroup } from "./date-group-value";

const NOW = new Date(2026, 6, 15, 12, 0, 0);

const ymd = (d: Date | null) =>
  d
    ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate(),
      ).padStart(2, "0")}`
    : "";

describe("date-group-value", () => {
  it("reads a preset token into computed dates", () => {
    const display = readDateGroup(["today"], NOW);
    expect(display.preset).toBe("today");
    expect(ymd(display.from)).toBe("2026-07-15");
    expect(ymd(display.to)).toBe("2026-07-15");
  });

  it("7days shows today as the end", () => {
    const display = readDateGroup(["7days"], NOW);
    expect(ymd(display.from)).toBe("2026-07-08");
    expect(ymd(display.to)).toBe("2026-07-15");
  });

  it("reads custom with one empty side", () => {
    const display = readDateGroup(["custom", "2026-07-01", ""], NOW);
    expect(display.preset).toBeNull();
    expect(ymd(display.from)).toBe("2026-07-01");
    expect(display.to).toBeNull();
  });

  it("customValue(null,null) is []", () => {
    expect(customValue(null, null)).toEqual([]);
  });

  it("presetValue/customValue round-trip through dateRangeFromValue", () => {
    expect(dateRangeFromValue(presetValue("7days")).from).toBeDefined();
    expect(dateRangeFromValue(presetValue("7days")).to).toBeUndefined();

    const custom = customValue(new Date(2026, 6, 1), new Date(2026, 6, 31));
    expect(dateRangeFromValue(custom).from).toBeDefined();
    expect(dateRangeFromValue(custom).to).toBeDefined();
  });

  it("parses custom dates as local days", () => {
    const display = readDateGroup(["custom", "2026-07-01", "2026-07-31"], NOW);
    expect(display.from?.getTime()).toBe(new Date(2026, 6, 1).getTime());
    expect(display.to?.getTime()).toBe(new Date(2026, 6, 31).getTime());
  });
});
