/**
 * Coverage ratchet toward the 90% goal (D-202; goal raised from 80% → 90%).
 *
 * The floor in vitest.config.ts only ever reflects what we have ALREADY
 * achieved, so CI stays green and a PR is blocked only when it makes coverage
 * WORSE. Flipping straight to 90% would red-line CI for ~2,300 uncovered
 * branches and block every unrelated PR — hence the ladder.
 *
 * Branches is the binding metric (it trails the other three), so the ladder is
 * read off branches.
 *
 * Run: npm run test:coverage:ratchet
 *      npm run test:coverage:ratchet -- --update   (bank an improvement)
 */
import { readFileSync, writeFileSync } from "node:fs";

export type Metric = "lines" | "statements" | "functions" | "branches";
export interface Totals {
  lines: number;
  statements: number;
  functions: number;
  branches: number;
}

const METRICS: Metric[] = ["lines", "statements", "functions", "branches"];

/** Rungs we step the vitest.config.ts floor through, read off `branches`.
 *  80 reached (D-211); goal raised to 90, laddering 80 → 82 → 85 → 88 → 90. */
export const LADDER = [70, 72, 75, 78, 80, 82, 85, 88, 90];

/** v8 instrumentation jitters by hundredths; ignore drops smaller than this. */
const TOLERANCE = 0.1;
/** Only bank an improvement once it is big enough to be real. */
const BANK_AT = 0.5;

export function compare(baseline: Totals, current: Totals, tolerance = TOLERANCE) {
  const regressions: { metric: Metric; from: number; to: number }[] = [];
  const improvements: { metric: Metric; from: number; to: number }[] = [];
  for (const m of METRICS) {
    const delta = current[m] - baseline[m];
    if (delta < -tolerance) regressions.push({ metric: m, from: baseline[m], to: current[m] });
    else if (delta >= BANK_AT) improvements.push({ metric: m, from: baseline[m], to: current[m] });
  }
  return { regressions, improvements };
}

export function nextRung(branches: number): number | null {
  return LADDER.find((r) => branches < r) ?? null;
}

const SUMMARY = "coverage/coverage-summary.json";
const BASELINE = "coverage-baseline.json";

function readTotals(path: string): Totals {
  const raw = JSON.parse(readFileSync(path, "utf8"));
  const t = raw.total ?? raw;
  return {
    lines: t.lines.pct ?? t.lines,
    statements: t.statements.pct ?? t.statements,
    functions: t.functions.pct ?? t.functions,
    branches: t.branches.pct ?? t.branches,
  };
}

function main() {
  const update = process.argv.includes("--update");
  const current = readTotals(SUMMARY);

  if (update) {
    writeFileSync(BASELINE, `${JSON.stringify(current, null, 2)}\n`);
    console.log(`✓ baseline updated to ${JSON.stringify(current)}`);
    return;
  }

  const baseline = readTotals(BASELINE);
  const { regressions, improvements } = compare(baseline, current);

  for (const i of improvements) {
    console.log(`  ↑ ${i.metric}: ${i.from}% → ${i.to}% — bank it with \`-- --update\``);
  }

  const rung = nextRung(current.branches);
  console.log(
    rung === null
      ? `✓ branches ${current.branches}% — the 90% goal is MET; drop the ladder.`
      : `  branches ${current.branches}% — next rung ${rung}% (${(rung - current.branches).toFixed(2)}% to go)`,
  );

  if (regressions.length) {
    console.error(`\n✗ coverage regressed below baseline:`);
    for (const r of regressions) {
      console.error(`  ✗ ${r.metric}: ${r.from}% → ${r.to}% (−${(r.from - r.to).toFixed(2)})`);
    }
    console.error("\nWrite tests for what you added — do NOT lower the floor.\n");
    process.exit(1);
  }
  console.log("✓ coverage holds at or above baseline.");
}

if (process.argv[1]?.includes("coverage-ratchet")) main();
