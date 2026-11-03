import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

export type LiteralCounts = { radius: number; fontSize: number; shadow: number };

export function shouldScan(relPath: string): boolean {
  const p = relPath.replace(/\\/g, "/");
  if (!p.startsWith("src/")) return false;
  if (!/\.(ts|tsx)$/.test(p)) return false;
  if (p.includes(".test.") || p.includes(".spec.") || p.endsWith(".d.ts")) return false;

  const EXCLUDED_PREFIXES = [
    "src/lib/",
    "src/utils/",
    "src/styles/",
    "src/themes/",
    "src/brands/",
    "src/app/api/",
  ];

  if (EXCLUDED_PREFIXES.some((prefix) => p.startsWith(prefix))) {
    return false;
  }

  return true;
}

export function countLiterals(source: string): LiteralCounts {
  const radius = source.match(/\bborderRadius:\s*["'`]\d[\d.]*(px|rem)/g)?.length ?? 0;
  const fontSize = source.match(/\bfontSize:\s*(?:\d|["'`]\d)/g)?.length ?? 0;
  const shadow = source.match(/\bboxShadow:\s*["'`]\d/g)?.length ?? 0;
  return { radius, fontSize, shadow };
}

export function regressions(
  current: Record<string, LiteralCounts>,
  baseline: Record<string, LiteralCounts>,
): string[] {
  const issues: string[] = [];
  const files = Object.keys(current).sort();

  for (const file of files) {
    const cur = current[file];
    const base = baseline[file];

    if (!base) {
      if (cur.radius > 0 || cur.fontSize > 0 || cur.shadow > 0) {
        issues.push(
          `${file}: file mới có literal styles (radius: ${cur.radius}, fontSize: ${cur.fontSize}, shadow: ${cur.shadow}); kỳ vọng 0`,
        );
      }
      continue;
    }

    const diffs: string[] = [];
    if (cur.radius > base.radius) {
      diffs.push(`radius tăng từ ${base.radius} lên ${cur.radius}`);
    }
    if (cur.fontSize > base.fontSize) {
      diffs.push(`fontSize tăng từ ${base.fontSize} lên ${cur.fontSize}`);
    }
    if (cur.shadow > base.shadow) {
      diffs.push(`shadow tăng từ ${base.shadow} lên ${cur.shadow}`);
    }

    if (diffs.length > 0) {
      issues.push(`${file}: ${diffs.join(", ")}`);
    }
  }

  return issues;
}

export function scanRepo(rootDir: string = process.cwd()): Record<string, LiteralCounts> {
  const srcDir = join(rootDir, "src");
  const result: Record<string, LiteralCounts> = {};

  function walk(dir: string): void {
    if (!existsSync(dir)) return;
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full);
      } else {
        const rel = relative(rootDir, full).replace(/\\/g, "/");
        if (shouldScan(rel)) {
          const content = readFileSync(full, "utf8");
          const counts = countLiterals(content);
          if (counts.radius > 0 || counts.fontSize > 0 || counts.shadow > 0) {
            result[rel] = counts;
          }
        }
      }
    }
  }

  walk(srcDir);
  return result;
}

export function main(): void {
  const rootDir = process.cwd();
  const baselinePath = join(import.meta.dirname, "style-literals-baseline.json");
  const isWrite = process.argv.includes("--write-baseline");

  const current = scanRepo(rootDir);

  let totalRadius = 0;
  let totalFont = 0;
  let totalShadow = 0;
  for (const c of Object.values(current)) {
    totalRadius += c.radius;
    totalFont += c.fontSize;
    totalShadow += c.shadow;
  }

  console.log(
    `Quét được ${Object.keys(current).length} file có literal styles (radius: ${totalRadius}, fontSize: ${totalFont}, shadow: ${totalShadow}).`,
  );

  if (isWrite) {
    const sorted: Record<string, LiteralCounts> = {};
    for (const k of Object.keys(current).sort()) {
      sorted[k] = current[k];
    }
    writeFileSync(baselinePath, JSON.stringify(sorted, null, 2) + "\n", "utf8");
    console.log(`✓ Đã ghi mốc mới vào ${baselinePath}`);
    process.exit(0);
  }

  if (!existsSync(baselinePath)) {
    console.error(`✗ Chưa có file mốc ${baselinePath}. Chạy với cờ --write-baseline để khởi tạo.`);
    process.exit(1);
  }

  const baseline: Record<string, LiteralCounts> = JSON.parse(readFileSync(baselinePath, "utf8"));

  const errors = regressions(current, baseline);
  if (errors.length === 0) {
    console.log("✓ Không có hồi quy style literals so với mốc.");
    process.exit(0);
  }

  console.error(`\n✗ Phát hiện ${errors.length} trường hợp hồi quy style literals:\n`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

const entry = process.argv[1];
if (entry && resolve(entry) === resolve(import.meta.filename)) {
  main();
}
