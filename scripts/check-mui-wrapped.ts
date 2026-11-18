import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

/**
 * Ratchet cho quy tắc 1 của `component-reuse` (D-457 H5): không import trực tiếp
 * primitive MUI đã có wrapper trong `src/components/Modern*`. Mỗi file có một số
 * đếm trong `mui-wrapped-baseline.json`; số chỉ được GIẢM. Cờ `--update` ghi lại mốc
 * sau mỗi đợt chuyển.
 */

export const WRAPPED_PRIMITIVES = [
  "Button",
  "Chip",
  "TextField",
  "Switch",
  "Dialog",
  "Table",
  "Tabs",
  "Alert",
  "Snackbar",
  "Tooltip",
] as const;

const WRAPPED = new Set<string>(WRAPPED_PRIMITIVES);

export function shouldScan(relPath: string): boolean {
  const p = relPath.replace(/\\/g, "/");
  if (!p.startsWith("src/")) return false;
  if (!/\.(ts|tsx)$/.test(p)) return false;
  if (p.includes(".test.") || p.includes(".spec.") || p.endsWith(".d.ts")) return false;
  // Chính các wrapper: được phép import primitive gốc.
  if (/^src\/components\/Modern[^/]*\//.test(p)) return false;
  return true;
}

/**
 * Tên primitive được bọc mà một file import trực tiếp. Hai dạng đếm:
 *  - `import { A, B as C } from "@mui/material"` (kể cả khối nhiều dòng)
 *  - `import X from "@mui/material/<Name>"`
 *  - `export { A, B as C } from "@mui/material"`
 *  - `import { default as X } from "@mui/material/<Name>"`
 * Bỏ qua `import type …` và specifier `type X`. `@mui/material/styles` không đếm.
 */
function stripComments(source: string): string {
  // C2: Use ONE left-to-right regex alternation that matches string literals
  // OR comments, replacing comments with a space and keeping strings.
  // Pattern: string literals (double, single, backtick with escapes) OR block comments OR line comments
  return source.replace(
    /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
    (match, stringLiteral) => (stringLiteral ? stringLiteral : " "),
  );
}

export function wrappedImportNames(source: string): string[] {
  const names: string[] = [];
  // Remove comments first so they don't interfere with import parsing
  const cleanSource = stripComments(source);
  // Match import statements and export-from statements
  const IMPORT = /\b(?:import|export)\s+([^;'"]*?)\s*from\s*["']([^"']+)["']/g;
  for (const match of cleanSource.matchAll(IMPORT)) {
    const clause = match[1].trim();
    const mod = match[2];
    if (/^type\s/.test(clause)) continue;

    if (mod === "@mui/material") {
      // Handle both import { ... } and export { ... }
      const brace = /\{([\s\S]*)\}/.exec(clause);
      if (!brace) continue;
      for (const raw of brace[1].split(",")) {
        const spec = raw.trim();
        // `type X` ⇒ the name is "type X", never equal to a primitive, so it drops out here.
        if (!spec) continue;
        const imported = spec.split(/\s+as\s+/)[0].trim();
        if (WRAPPED.has(imported)) names.push(imported);
      }
      continue;
    }

    // Handle default import from subpath: import X from "@mui/material/Name"
    // AND named import default as: import { default as X } from "@mui/material/Name"
    // AND combined: import X, { ... } from "@mui/material/Name"
    // The primitive is determined by the MODULE PATH (sub[1]), not the local alias.
    const sub = /^@mui\/material\/([A-Za-z]+)$/.exec(mod);
    if (sub && WRAPPED.has(sub[1])) {
      // Check for combined default import: import X, { ... } from ...
      // Clause starts with identifier followed by comma or end-of-clause.
      const hasDefaultImport = /^[A-Za-z_$][\w$]*\s*(,|$)/.test(clause);
      if (hasDefaultImport) {
        names.push(sub[1]);
      }
      // Also scan braces for { default } or { default as X } — independent of above.
      // This covers: import { default as X } from ...  (no default import)
      // And: import X, { default as Y } from ... (counts once via hasDefaultImport above,
      // but per spec a single statement never has both; still safe to check)
      const brace = /\{([\s\S]*)\}/.exec(clause);
      if (brace) {
        for (const raw of brace[1].split(",")) {
          const spec = raw.trim();
          if (!spec) continue;
          // Check for "default" or "default as X" — alias is irrelevant; path decides primitive
          if (/^default(\s+as\s+[A-Za-z_$][\w$]*)?$/.test(spec)) {
            // Only push if not already counted via default import (avoid double-count)
            // Since a valid statement can't have both, this is defensive.
            if (!hasDefaultImport) {
              names.push(sub[1]);
            }
          }
        }
      }
    }
  }
  return names;
}

export function countWrapped(source: string): number {
  return wrappedImportNames(source).length;
}

export function regressions(
  current: Record<string, number>,
  baseline: Record<string, number>,
): string[] {
  const issues: string[] = [];
  for (const file of Object.keys(current).sort()) {
    const cur = current[file];
    if (!(file in baseline)) {
      if (cur > 0) {
        issues.push(
          `${file}: file mới import trực tiếp ${cur} primitive MUI đã có wrapper; kỳ vọng 0 (dùng Modern*)`,
        );
      }
      continue;
    }
    if (cur > baseline[file]) {
      issues.push(`${file}: tăng từ ${baseline[file]} lên ${cur}`);
    }
  }
  return issues;
}

/** Giảm dưới mốc không phải lỗi; liệt kê để nhắc chạy `--update`. */
export function improvements(
  current: Record<string, number>,
  baseline: Record<string, number>,
): string[] {
  const out: string[] = [];
  for (const file of Object.keys(baseline).sort()) {
    const cur = current[file] ?? 0;
    if (cur < baseline[file]) out.push(`${file}: giảm từ ${baseline[file]} xuống ${cur}`);
  }
  return out;
}

export function scanRepo(rootDir: string = process.cwd()): Record<string, string[]> {
  const srcDir = join(rootDir, "src");
  const result: Record<string, string[]> = {};

  function walk(dir: string): void {
    if (!existsSync(dir)) return;
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full);
        continue;
      }
      const rel = relative(rootDir, full).replace(/\\/g, "/");
      if (!shouldScan(rel)) continue;
      const names = wrappedImportNames(readFileSync(full, "utf8"));
      if (names.length > 0) result[rel] = names;
    }
  }

  walk(srcDir);
  return result;
}

export function toCounts(scan: Record<string, string[]>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const file of Object.keys(scan).sort()) out[file] = scan[file].length;
  return out;
}

export function primitiveTotals(scan: Record<string, string[]>): Record<string, number> {
  const totals: Record<string, number> = Object.fromEntries(WRAPPED_PRIMITIVES.map((p) => [p, 0]));
  for (const names of Object.values(scan)) {
    for (const n of names) totals[n] += 1;
  }
  return totals;
}

export type RunResult = { code: number; log: string[]; errors: string[] };

/**
 * Logic của cờ CLI, tách khỏi `process` để test được: trả về mã thoát và các dòng
 * in ra, không tự thoát tiến trình.
 */
export function run(opts: { rootDir: string; baselinePath: string; isUpdate: boolean }): RunResult {
  const scan = scanRepo(opts.rootDir);
  const current = toCounts(scan);
  const totals = primitiveTotals(scan);
  const total = Object.values(current).reduce((a, b) => a + b, 0);
  const summary = `Quét được ${Object.keys(current).length} file import trực tiếp ${total} primitive MUI đã bọc: ${Object.entries(
    totals,
  )
    .map(([p, n]) => `${p} ${n}`)
    .join(", ")}.`;

  if (opts.isUpdate) {
    writeFileSync(opts.baselinePath, JSON.stringify(current, null, 2) + "\n", "utf8");
    return { code: 0, log: [summary, `✓ Đã ghi mốc mới vào ${opts.baselinePath}`], errors: [] };
  }

  if (!existsSync(opts.baselinePath)) {
    return {
      code: 1,
      log: [summary],
      errors: [`✗ Chưa có file mốc ${opts.baselinePath}. Chạy với cờ --update để khởi tạo.`],
    };
  }

  const baseline: Record<string, number> = JSON.parse(readFileSync(opts.baselinePath, "utf8"));
  const errors = regressions(current, baseline);
  const hints = improvements(current, baseline);
  const log = [summary];
  if (hints.length > 0) {
    log.push(
      `ℹ ${hints.length} file đã giảm dưới mốc. Chạy \`npx tsx scripts/check-mui-wrapped.ts --update\` để hạ mốc.`,
    );
  }
  if (errors.length === 0) {
    log.push("✓ Không có import trực tiếp primitive MUI mới so với mốc.");
    return { code: 0, log, errors: [] };
  }
  return {
    code: 1,
    log,
    errors: [
      `\n✗ Phát hiện ${errors.length} trường hợp import trực tiếp primitive MUI:\n`,
      ...errors.map((e) => `  - ${e}`),
    ],
  };
}

export function main(): void {
  const result = run({
    rootDir: process.cwd(),
    baselinePath: join(import.meta.dirname, "mui-wrapped-baseline.json"),
    isUpdate: process.argv.includes("--update"),
  });
  for (const line of result.log) console.log(line);
  for (const line of result.errors) console.error(line);
  process.exit(result.code);
}

const entry = process.argv[1];
if (entry && resolve(entry) === resolve(import.meta.filename)) {
  main();
}
