import { describe, expect, it } from "vitest";
import { bcp47, formatDate, formatVnd } from "./format";

describe("bcp47", () => {
  it("maps app locale to a BCP-47 tag", () => {
    expect(bcp47("en")).toBe("en-US");
    expect(bcp47("vi")).toBe("vi-VN");
  });
});

describe("formatVnd", () => {
  it("appends the ₫ symbol with locale grouping", () => {
    expect(formatVnd(199000, "en")).toBe("199,000 ₫");
    // vi-VN groups with a dot.
    expect(formatVnd(199000, "vi")).toBe("199.000 ₫");
  });

  it("formats zero", () => {
    expect(formatVnd(0, "en")).toBe("0 ₫");
  });
});

describe("formatDate", () => {
  it("renders a date-only value in Vietnam time from a UTC instant", () => {
    // 2026-07-05T20:00Z is 2026-07-06 03:00 in Asia/Ho_Chi_Minh (+7).
    expect(formatDate("2026-07-05T20:00:00Z", "en")).toBe("07/06/2026");
  });

  it("accepts a Date instance", () => {
    expect(formatDate(new Date("2026-07-05T20:00:00Z"), "en")).toBe("07/06/2026");
  });

  it("includes time when withTime is set", () => {
    const s = formatDate("2026-07-05T20:00:00Z", "en", { withTime: true });
    expect(s).toContain("07/06/2026");
    expect(s).toMatch(/03:00/);
  });
});
