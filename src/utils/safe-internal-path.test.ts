import { describe, expect, it } from "vitest";
import { safeInternalPath } from "./safe-internal-path";

describe("safeInternalPath", () => {
  it("returns a same-site path, trimmed", () => {
    expect(safeInternalPath("/learn")).toBe("/learn");
    expect(safeInternalPath(" /a?b=1 ")).toBe("/a?b=1");
  });

  it("refuses protocol-relative and non-path values", () => {
    for (const v of ["//evil.example", "/\\evil", "/\t/evil", "https://evil", "", "   "]) {
      expect(safeInternalPath(v), JSON.stringify(v)).toBeNull();
    }
  });

  it("refuses values that are not strings at all", () => {
    expect(safeInternalPath(null)).toBeNull();
    expect(safeInternalPath(undefined)).toBeNull();
    expect(safeInternalPath(42)).toBeNull();
  });
});
