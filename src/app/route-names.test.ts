import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const VALID_SEGMENT_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const ROUTE_ENTRY_FILES = new Set(["page.tsx", "page.ts", "route.ts", "layout.tsx"]);

export function invalidSegments(segments: string[]): string[] {
  return segments.filter((seg) => {
    if (seg.startsWith("[") || seg.startsWith("(") || seg.startsWith("@") || seg.startsWith("_")) {
      return false;
    }
    return !VALID_SEGMENT_RE.test(seg);
  });
}

export type FsEntry = { name: string; isDirectory: () => boolean; isFile: () => boolean };
export type DirReader = (path: string) => FsEntry[];

const defaultReader: DirReader = (dir: string) => readdirSync(dir, { withFileTypes: true });

export function hasRouteEntry(dir: string, reader: DirReader = defaultReader): boolean {
  try {
    const entries = reader(dir);
    for (const entry of entries) {
      if (entry.isFile() && ROUTE_ENTRY_FILES.has(entry.name)) {
        return true;
      }
      if (entry.isDirectory() && !entry.name.startsWith("_")) {
        const nextDir = join(dir, entry.name).replace(/\\/g, "/");
        if (hasRouteEntry(nextDir, reader)) {
          return true;
        }
      }
    }
  } catch {
    return false;
  }
  return false;
}

export function collectRouteDirectories(dir: string, reader: DirReader = defaultReader): string[] {
  const entries = reader(dir);
  const dirs: string[] = [];
  for (const entry of entries) {
    if (entry.isDirectory()) {
      // 1. Không đi vào thư mục bắt đầu bằng _
      if (entry.name.startsWith("_")) continue;

      const subPath = join(dir, entry.name).replace(/\\/g, "/");
      // 2. Chỉ kiểm thư mục mà bản thân hoặc thư mục con có page.tsx/page.ts/route.ts/layout.tsx
      if (hasRouteEntry(subPath, reader)) {
        dirs.push(entry.name);
        dirs.push(...collectRouteDirectories(subPath, reader));
      }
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

  it("ignores and does not descend into directories starting with _", () => {
    const tree: Record<string, FsEntry[]> = {
      "/app": [
        { name: "_private", isDirectory: () => true, isFile: () => false },
        { name: "courses", isDirectory: () => true, isFile: () => false },
      ],
      "/app/_private": [
        { name: "page.tsx", isDirectory: () => false, isFile: () => true },
        { name: "INVALID_SEGMENT", isDirectory: () => true, isFile: () => false },
      ],
      "/app/_private/INVALID_SEGMENT": [
        { name: "page.tsx", isDirectory: () => false, isFile: () => true },
      ],
      "/app/courses": [{ name: "page.tsx", isDirectory: () => false, isFile: () => true }],
    };
    const dirs = collectRouteDirectories("/app", (p) => tree[p] ?? []);
    expect(dirs).toEqual(["courses"]);
    expect(dirs).not.toContain("_private");
    expect(dirs).not.toContain("INVALID_SEGMENT");
  });

  it("ignores directories without page/route/layout in self or descendants", () => {
    const tree: Record<string, FsEntry[]> = {
      "/app": [
        { name: "courses", isDirectory: () => true, isFile: () => false },
        { name: "components", isDirectory: () => true, isFile: () => false },
        { name: "utils", isDirectory: () => true, isFile: () => false },
      ],
      "/app/courses": [
        { name: "page.tsx", isDirectory: () => false, isFile: () => true },
        { name: "CourseWidgets", isDirectory: () => true, isFile: () => false },
      ],
      "/app/courses/CourseWidgets": [
        { name: "Card.tsx", isDirectory: () => false, isFile: () => true },
      ],
      "/app/components": [
        { name: "Button.tsx", isDirectory: () => false, isFile: () => true },
        { name: "PascalCaseFolder", isDirectory: () => true, isFile: () => false },
      ],
      "/app/components/PascalCaseFolder": [
        { name: "Icon.tsx", isDirectory: () => false, isFile: () => true },
      ],
      "/app/utils": [{ name: "date.ts", isDirectory: () => false, isFile: () => true }],
    };
    const dirs = collectRouteDirectories("/app", (p) => tree[p] ?? []);
    // Only "courses" has a route entry (page.tsx); components, CourseWidgets, utils are ignored
    expect(dirs).toEqual(["courses"]);
  });

  it("live scan: every directory under src/app satisfies route naming rules", () => {
    const appDir = join(__dirname);
    const dirs = collectRouteDirectories(appDir);
    expect(dirs.length).toBeGreaterThan(0);
    expect(invalidSegments(dirs)).toEqual([]);
  });
});
