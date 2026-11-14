import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guard (white-label, Task 11): the brand name lives in `src/brands/**` only.
 * Every surface reads it at runtime — `useBrand()` on the client and
 * `getRequestBrand()` on the server — so a re-brand never ships the owner's
 * name. This test walks the source tree and fails with every offender listed.
 */

/** Legal copy keeps the owner's name on purpose — owner decision, not a bug. */
const LEGAL_COPY = "src/components/Legal/content.ts";

/**
 * Repo-relative path → reason. Empty today: an exception is a decision we want
 * to see in review, not a silent skip buried in the walker.
 */
const ALLOWLIST: Record<string, string> = {};

const NEEDLES = ["Ngôi Nhà Nhỏ", "Nhà Nhỏ", "Little House", "Ngoi Nha Nho"];

/** Strip comments so a doc block or a trailing `//` note cannot trip the scan. */
function stripComments(source: string): string {
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, (block) =>
    block.replace(/[^\n]/g, " "),
  );
  return withoutBlocks
    .split("\n")
    .map((line) => line.replace(/(^|[^:])\/\/.*$/, "$1"))
    .join("\n");
}

/** One offender per line: the first needle is enough, and keeps the report short. */
function findOffenders(source: string): { line: number; needle: string }[] {
  const offenders: { line: number; needle: string }[] = [];
  stripComments(source)
    .split("\n")
    .forEach((line, index) => {
      const needle = NEEDLES.find((candidate) => line.includes(candidate));
      if (needle) offenders.push({ line: index + 1, needle });
    });
  return offenders;
}

/** Every `.ts`/`.tsx` under the directory, minus the guard's own test files. */
function walk(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, found);
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      found.push(full);
    }
  }
  return found;
}

/** Normalize a platform path to the POSIX form the allowlist is keyed by. */
function toRepoPath(absolute: string): string {
  return path.relative(process.cwd(), absolute).split(path.sep).join("/");
}

describe("no hardcoded brand name", () => {
  it("no hardcoded brand name outside src/brands", () => {
    const offenders: string[] = [];
    for (const file of walk(path.join(process.cwd(), "src"))) {
      const repoPath = toRepoPath(file);
      if (repoPath.startsWith("src/brands/")) continue;
      if (repoPath === LEGAL_COPY || repoPath in ALLOWLIST) continue;
      for (const hit of findOffenders(readFileSync(file, "utf8"))) {
        offenders.push(`${repoPath}:${hit.line}: ${hit.needle}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("the scan finds a planted offender", () => {
    expect(findOffenders('const x = "Ngôi Nhà Nhỏ";')).toHaveLength(1);
    expect(findOffenders("// Ngôi Nhà Nhỏ")).toHaveLength(0);
    expect(findOffenders('const u = "https://x.y"; // Little House')).toHaveLength(0);
  });
});
