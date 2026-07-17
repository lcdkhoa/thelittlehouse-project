import { describe, it, expect } from "vitest";
import { formatTimestamp } from "./format-timestamp";

describe("formatTimestamp", () => {
  it.each([
    [0, "0:00"],
    [5, "0:05"],
    [65, "1:05"],
    [599, "9:59"],
    [600, "10:00"],
    // Past an hour the minutes zero-pad and an hours part appears.
    [3670, "1:01:10"],
    [3600, "1:00:00"],
    [7325, "2:02:05"],
    [5405, "1:30:05"], // the 90-minute case AudioControls' fork got wrong ("90:05")
  ])("formats %ss as %s", (sec, expected) => {
    expect(formatTimestamp(sec)).toBe(expected);
  });

  it("floors fractional seconds rather than rounding up", () => {
    expect(formatTimestamp(65.9)).toBe("1:05");
  });
});
