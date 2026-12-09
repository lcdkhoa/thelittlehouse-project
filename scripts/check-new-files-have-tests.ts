/**
 * Warns when a NEW source file lands without a matching test (D-203).
 *
 * Wired as a Claude Code `Stop` hook — it WARNS, never blocks: editing a
 * pure-style/type/i18n file is legitimate and frequent, and a blocking hook
 * would get switched off, costing the signal entirely.
 *
 * The exemption list mirrors `vitest.config.ts` `coverage.exclude` — a file we
 * do not measure is a file we do not demand a test for.
 *
 * Run: npm run test:new-files   (pure — no DB / env needed)
 */
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";

/** Mirrors vitest.config.ts coverage.exclude. */
const EXEMPT = [
  /\.d\.ts$/,
  /\.test\.tsx?$/,
  /\.stories\.tsx$/,
  /^src\/i18n\/messages\//,
  /^src\/styles\//,
  /\/layout\.tsx$/,
  /\/page\.tsx$/,
];

export function needsTest(path: string): boolean {
  const p = path.replace(/\\/g, "/");
  if (!/^(src|scripts)\/.+\.tsx?$/.test(p)) return false;
  return !EXEMPT.some((re) => re.test(p));
}

export function testPathFor(path: string): string {
  const p = path.replace(/\\/g, "/");
  return p.replace(/\.(tsx?)$/, ".test.$1");
}

export function findUntested(added: string[], existing: Set<string>): string[] {
  return added.filter((p) => needsTest(p) && !existing.has(testPathFor(p)));
}

/** `git status --porcelain` → paths of ADDED (untracked or staged-new) files. */
function addedPaths(): string[] {
  const out = execSync("git status --porcelain", { encoding: "utf8" });
  return out
    .split("\n")
    .filter((l) => /^(\?\?|A |AM)/.test(l))
    .map((l) => l.slice(3).trim().replace(/^"|"$/g, ""))
    .filter(Boolean);
}

function main() {
  const added = addedPaths();
  const untested = findUntested(added, new Set(added.filter((p) => /\.test\.tsx?$/.test(p))));
  const missing = untested.filter((p) => !existsSync(testPathFor(p)));
  if (missing.length === 0) {
    console.log("✓ every new source file ships a test.");
    return;
  }
  console.warn(
    `\n⚠ ${missing.length} new source file(s) with no test (CLAUDE.md: Testing is mandatory):`,
  );
  for (const p of missing) console.warn(`  • ${p} → expected ${testPathFor(p)}`);
  console.warn("  Write the test, or justify the exemption to the owner.\n");
}

// Only run main when invoked directly, so the unit test can import the helpers.
if (process.argv[1]?.includes("check-new-files-have-tests")) main();
