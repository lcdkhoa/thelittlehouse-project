import { describe, expect, it } from "vitest";
import { formatLastActive, maskIp } from "./device-display";

describe("maskIp", () => {
  it("masks the last two octets of an IPv4 address", () => {
    expect(maskIp("14.231.5.9")).toBe("14.231.x.x");
  });

  it("masks the IPv4 part of an IPv4-mapped IPv6 address", () => {
    expect(maskIp("::ffff:1.2.3.4")).toBe("1.2.x.x");
  });

  it("keeps the first two groups of a plain IPv6 address", () => {
    expect(maskIp("2001:db8:85a3::8a2e")).toBe("2001:db8:…");
  });

  it("returns null for empty, missing or malformed input", () => {
    expect(maskIp("")).toBeNull();
    expect(maskIp(null)).toBeNull();
    expect(maskIp(undefined)).toBeNull();
    expect(maskIp("not-an-ip")).toBeNull();
    expect(maskIp("999.1.1.1")).toBeNull();
  });
});

describe("formatLastActive", () => {
  const now = new Date(2024, 4, 20, 10, 30);

  it("labels the same local calendar day as today", () => {
    expect(formatLastActive(new Date(2024, 4, 20, 9, 5), now, "vi")).toBe("Hôm nay, 09:05");
    expect(formatLastActive(new Date(2024, 4, 20, 9, 5), now, "en")).toBe("Today, 09:05");
  });

  it("labels the previous local calendar day as yesterday", () => {
    expect(formatLastActive(new Date(2024, 4, 19, 23, 59), now, "vi")).toBe("Hôm qua, 23:59");
    expect(formatLastActive(new Date(2024, 4, 19, 23, 59), now, "en")).toBe("Yesterday, 23:59");
  });

  it("falls back to a numeric date for older timestamps", () => {
    expect(formatLastActive(new Date(2024, 3, 3, 8, 7), now, "vi")).toBe("03/04, 08:07");
    expect(formatLastActive(new Date(2024, 3, 3, 8, 7), now, "en")).toBe("04/03, 08:07");
  });

  it("counts calendar days, not elapsed hours", () => {
    expect(formatLastActive(new Date(2024, 4, 19, 23, 59), new Date(2024, 4, 20, 0, 1), "vi")).toBe(
      "Hôm qua, 23:59",
    );
  });

  describe("with explicit timeZone", () => {
    it("formats today in Asia/Ho_Chi_Minh regardless of process timezone", () => {
      const at = new Date("2026-11-13T02:42:00.000Z");
      const now = new Date("2026-11-13T05:00:00.000Z");
      expect(formatLastActive(at, now, "vi", "Asia/Ho_Chi_Minh")).toBe("Hôm nay, 09:42");
      expect(formatLastActive(at, now, "en", "UTC")).toBe("Today, 02:42");
    });

    it("formats yesterday across VN midnight", () => {
      const at = new Date("2026-11-12T16:30:00.000Z");
      const now = new Date("2026-11-12T17:30:00.000Z");
      expect(formatLastActive(at, now, "vi", "Asia/Ho_Chi_Minh")).toBe("Hôm qua, 23:30");
    });

    it("formats older date with DD/MM in VN timezone", () => {
      const at = new Date("2026-11-01T03:00:00.000Z");
      const now = new Date("2026-11-12T17:30:00.000Z");
      expect(formatLastActive(at, now, "vi", "Asia/Ho_Chi_Minh")).toBe("01/11, 10:00");
    });

    it("normalizes VN midnight to 00:00", () => {
      expect(
        formatLastActive(
          new Date("2026-11-13T17:00:00.000Z"),
          new Date("2026-11-13T17:30:00.000Z"),
          "vi",
          "Asia/Ho_Chi_Minh",
        ),
      ).toBe("Hôm nay, 00:00");
      expect(
        formatLastActive(
          new Date("2026-11-13T16:59:00.000Z"),
          new Date("2026-11-13T17:30:00.000Z"),
          "vi",
          "Asia/Ho_Chi_Minh",
        ),
      ).toBe("Hôm qua, 23:59");
    });
  });
});
