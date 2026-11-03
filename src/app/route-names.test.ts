import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const VALID_SEGMENT_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function invalidSegments(segments: string[]): string[] {
  return segments.filter((seg) => {
    if (seg.startsWith("[") || seg.startsWith("(") || seg.startsWith("@") || seg.startsWith("_")) {
      return false;
    }
    return !VALID_SEGMENT_RE.test(seg);
  });
}

function collectDirectories(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const dirs: string[] = [];
  for (const entry of entries) {
    if (entry.isDirectory()) {
      dirs.push(entry.name);
      dirs.push(...collectDirectories(join(dir, entry.name)));
    }
  }
  return dirs;
}

describe("route-names (D-434)", () => {
  it("rejects segments with trailing whitespace", () => {
    expect(invalidSegments(["hoc-tap "])).toEqual(["hoc-tap "]);
  });

  it("rejects uppercase, accented, or underscore segments", () => {
    expect(invalidSegments(["Học"])).toEqual(["Học"]);
    expect(invalidSegments(["my_learning"])).toEqual(["my_learning"]);
  });

  it("accepts dynamic brackets, route groups, and kebab-case segments", () => {
    expect(invalidSegments(["[slug]", "(group)", "my-learning"])).toEqual([]);
  });

  it("live scan: every directory under src/app satisfies route naming rules", () => {
    const appDir = join(__dirname);
    const dirs = collectDirectories(appDir);
    expect(dirs.length).toBeGreaterThan(0);
    expect(invalidSegments(dirs)).toEqual([]);
  });
});
