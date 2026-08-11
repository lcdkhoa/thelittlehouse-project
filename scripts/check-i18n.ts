import { readdirSync, readFileSync } from "node:fs";
import { join, resolve as resolvePath } from "node:path";
import { en } from "../src/i18n/messages/en";
import { vi } from "../src/i18n/messages/vi";

/**
 * i18n guard: scan all of src/ for t("…") / pageTitleFromKey("…") / getRequestT
 * usages and verify every referenced key resolves to a string in BOTH catalogs.
 * A key present in code but missing from a catalog renders as the raw key at
 * runtime (translate() falls back to the key), so this catches "unmapped" keys.
 *
 * Runs in CI since D-377 (`npm run test:i18n`). Two consequences of that:
 *  · the scan + report live in `main()`, which only fires when the file is run
 *    directly — importing this module must NOT call `process.exit`, or it takes
 *    the test worker down with it;
 *  · the helpers are exported and tested (`check-i18n.test.ts`), because a guard
 *    nobody verifies is a guard that quietly stops guarding.
 */

const SRC = join(import.meta.dirname, "..", "src");

/**
 * Test files are deliberately OUT of scope: they feed synthetic keys to fake
 * translators (`page-metadata.test.ts` asserts on `t: k => "T:" + k` with
 * "nav.courses"), so scanning them reports keys that no user will ever see. One
 * false positive is enough for someone to switch the whole gate off.
 */
export function shouldScanFile(fileName: string): boolean {
  if (/\.test\.(ts|tsx)$/.test(fileName)) return false;
  return /\.(ts|tsx)$/.test(fileName);
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (shouldScanFile(e.name)) out.push(p);
  }
  return out;
}

/** Walk a dotted key into a catalog; `undefined` as soon as a step is missing. */
export function resolveKey(cat: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((acc, part) => {
    if (acc && typeof acc === "object" && part in (acc as Record<string, unknown>)) {
      return (acc as Record<string, unknown>)[part];
    }
    return undefined;
  }, cat);
}

// Matches t("a.b.c"), pageTitleFromKey("a.b"), getT()(...) style call sites with a
// dotted literal key. Captures the key. Ignores template strings / dynamic keys.
const KEY_RE = /(?:\bt|pageTitleFromKey)\(\s*["']([a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)+)["']/g;

/** Every dotted literal i18n key referenced in one file's source text. */
export function extractKeys(text: string): string[] {
  return [...text.matchAll(KEY_RE)].map((m) => m[1]);
}

export interface UnmappedKey {
  key: string;
  inVi: boolean;
  inEn: boolean;
  files: string[];
}

/** Every key referenced in src/, mapped to the files referencing it. */
export function collectUsages(): Map<string, string[]> {
  const usages = new Map<string, string[]>(); // key -> files
  for (const file of walk(SRC)) {
    const rel = file.replace(SRC, "src");
    for (const key of extractKeys(readFileSync(file, "utf8"))) {
      const arr = usages.get(key) ?? [];
      if (!arr.includes(rel)) arr.push(rel);
      usages.set(key, arr);
    }
  }
  return usages;
}

/** Keys used in src/ that do NOT resolve to a string in both catalogs. */
export function findUnmappedKeys(): UnmappedKey[] {
  const usages = collectUsages();
  const missing: UnmappedKey[] = [];
  for (const [key, files] of usages) {
    const inVi = typeof resolveKey(vi, key) === "string";
    const inEn = typeof resolveKey(en, key) === "string";
    if (!inVi || !inEn) missing.push({ key, inVi, inEn, files });
  }
  return missing;
}

function main(): void {
  // In số khoá quét được TRƯỚC kết luận: một regex vỡ sẽ quét ra 0 khoá và vẫn
  // báo "✓ All keys resolve" — con số này là thứ duy nhất tố giác chuyện đó.
  console.log(`Scanned ${collectUsages().size} distinct t() keys across src/.`);
  const missing = findUnmappedKeys();
  if (missing.length === 0) {
    console.log("✓ All keys resolve to a string in BOTH vi and en.");
    process.exit(0);
  }
  console.log(`\n✗ ${missing.length} unmapped key(s):\n`);
  for (const m of missing.sort((a, b) => a.key.localeCompare(b.key))) {
    const where = [!m.inVi && "vi", !m.inEn && "en"].filter(Boolean).join(" + ");
    console.log(`  ${m.key}  — missing in ${where}`);
    console.log(`      used: ${m.files.join(", ")}`);
  }
  process.exit(1);
}

// Chỉ chạy khi gọi trực tiếp (`tsx scripts/check-i18n.ts`). Import từ test thì
// KHÔNG được chạy — `process.exit` trong worker của vitest là "Tests no tests".
const entry = process.argv[1];
if (entry && resolvePath(entry) === resolvePath(import.meta.filename)) main();
