import { describe, expect, it } from "vitest";
import { safeHref } from "./safe-href";

describe("safeHref — allowed values pass through", () => {
  it.each([["https://a.b/c"], ["http://a.b"], ["mailto:x@y.z"], ["/courses/x"], ["#top"]])(
    "keeps %s",
    (value) => {
      expect(safeHref(value)).toBe(value);
    },
  );

  it("trims surrounding whitespace before returning", () => {
    expect(safeHref("  https://a.b  ")).toBe("https://a.b");
  });
});

describe("safeHref — unsafe values become #", () => {
  it.each([
    ["javascript:alert(1)"],
    ["JAVASCRIPT:alert(1)"],
    [" javascript:x"],
    ["java\tscript:x"],
    ["java\nscript:x"],
    ["data:text/html,<b>"],
    ["vbscript:x"],
    ["//evil.com"],
    ["/\\evil.com"],
    [""],
  ])("rejects %j", (value) => {
    expect(safeHref(value)).toBe("#");
  });

  it.each([[undefined], [null], [42], [{}]])("rejects a non-string %j", (value) => {
    expect(safeHref(value)).toBe("#");
  });
});
