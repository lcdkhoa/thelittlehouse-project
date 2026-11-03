import { existsSync, readdirSync, readFileSync } from "node:fs";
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

/**
 * Danh sách từ cấm tiếng Việt (D-433).
 * Chỉ quét các từ độc lập:
 *  - khóa, Khóa (chính tả chuẩn là khoá, Khoá)
 *  - học viên, Học viên (chuẩn là học sinh, Học sinh)
 *  - trợ giảng, Trợ giảng, đồng giảng, Đồng giảng (chuẩn là giáo viên phụ, Giáo viên phụ)
 *  - module, Module (chuẩn là chương, Chương)
 *  - Momentum (chuẩn là Nhịp học)
 */
export const BANNED_VI_TERMS: readonly RegExp[] = [
  /(?<![\p{L}\p{N}])khóa(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])Khóa(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])học viên(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])Học viên(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])trợ giảng(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])Trợ giảng(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])đồng giảng(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])Đồng giảng(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])module(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])Module(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])Momentum(?![\p{L}\p{N}])/u,
];

/**
 * Các từ cấm có dấu — dùng cho Landing/content.ts và src/app/api/**\/route.ts
 * (bỏ module, Module vì trùng với từ khoá/identifier trong code TypeScript).
 */
export const BANNED_ACCENTED_TERMS: readonly RegExp[] = [
  /(?<![\p{L}\p{N}])khóa(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])Khóa(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])học viên(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])Học viên(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])trợ giảng(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])Trợ giảng(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])đồng giảng(?![\p{L}\p{N}])/u,
  /(?<![\p{L}\p{N}])Đồng giảng(?![\p{L}\p{N}])/u,
];

/**
 * Tìm các từ cấm trong chuỗi.
 * Bỏ qua nội dung trong {...} trước khi so sánh (biến nội suy i18n như {module}, {modules}).
 */
export function bannedTerms(text: string, terms: readonly RegExp[] = BANNED_VI_TERMS): string[] {
  const stripped = text.replace(/\{[^}]*\}/g, "");
  const found: string[] = [];
  for (const re of terms) {
    const m = stripped.match(re);
    if (m) {
      found.push(m[0]);
    }
  }
  return found;
}

export interface BannedViolation {
  source: string;
  terms: string[];
  sample: string;
}

function walkCatalogStrings(obj: unknown, prefix = ""): Array<{ key: string; value: string }> {
  if (typeof obj === "string") return [{ key: prefix, value: obj }];
  if (!obj || typeof obj !== "object") return [];
  const entries: Array<{ key: string; value: string }> = [];
  for (const [k, v] of Object.entries(obj)) {
    const nextKey = prefix ? `${prefix}.${k}` : k;
    entries.push(...walkCatalogStrings(v, nextKey));
  }
  return entries;
}

function walkFiles(dir: string, filter: (name: string) => boolean): string[] {
  const out: string[] = [];
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walkFiles(p, filter));
    else if (filter(e.name)) out.push(p);
  }
  return out;
}

export function findBannedViViolations(): BannedViolation[] {
  const violations: BannedViolation[] = [];

  // 1. Quét catalog vi
  for (const { key, value } of walkCatalogStrings(vi)) {
    const found = bannedTerms(value, BANNED_VI_TERMS);
    if (found.length > 0) {
      violations.push({
        source: `src/i18n/messages/vi.ts (${key})`,
        terms: found,
        sample: value,
      });
    }
  }

  // 2. Quét help/content/**/*.html (chỉ phần trong <section data-locale="vi">)
  const helpDir = join(SRC, "app", "help", "content");
  for (const file of walkFiles(helpDir, (n) => n.endsWith(".html"))) {
    const rel = file.replace(SRC, "src");
    const content = readFileSync(file, "utf8");
    const secMatch = content.match(/<section\s+data-locale=["']vi["']>([\s\S]*?)<\/section>/i);
    if (secMatch) {
      const secContent = secMatch[1];
      const lines = secContent.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const lineTextOnly = line.replace(/\b(?:src|href|class|id)=["'][^"']*["']/g, "");
        const found = bannedTerms(lineTextOnly, BANNED_VI_TERMS);
        if (found.length > 0) {
          violations.push({
            source: `${rel} (section vi, L${i + 1})`,
            terms: found,
            sample: line.trim(),
          });
        }
      }
    }
  }

  // 3. Quét Landing/content.ts (bỏ comment, chỉ từ có dấu)
  const landingFile = join(SRC, "components", "Landing", "content.ts");
  if (existsSync(landingFile)) {
    const content = readFileSync(landingFile, "utf8");
    const lines = content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*")) continue;
      const codeWithoutComment = line.replace(/\/\/.*$/, "").replace(/\/\*.*?\*\//g, "");
      const found = bannedTerms(codeWithoutComment, BANNED_ACCENTED_TERMS);
      if (found.length > 0) {
        violations.push({
          source: `src/components/Landing/content.ts (L${i + 1})`,
          terms: found,
          sample: trimmed,
        });
      }
    }
  }

  // 4. Quét src/app/api/**/route.ts (bỏ comment, chỉ từ có dấu)
  const apiDir = join(SRC, "app", "api");
  for (const file of walkFiles(apiDir, (n) => n === "route.ts")) {
    const rel = file.replace(SRC, "src");
    const content = readFileSync(file, "utf8");
    const lines = content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*")) continue;
      const codeWithoutComment = line.replace(/\/\/.*$/, "").replace(/\/\*.*?\*\//g, "");
      const found = bannedTerms(codeWithoutComment, BANNED_ACCENTED_TERMS);
      if (found.length > 0) {
        violations.push({
          source: `${rel} (L${i + 1})`,
          terms: found,
          sample: trimmed,
        });
      }
    }
  }

  return violations;
}

function main(): void {
  // In số khoá quét được TRƯỚC kết luận: một regex vỡ sẽ quét ra 0 khoá và vẫn
  // báo "✓ All keys resolve" — con số này là thứ duy nhất tố giác chuyện đó.
  console.log(`Scanned ${collectUsages().size} distinct t() keys across src/.`);
  const missing = findUnmappedKeys();
  const banned = findBannedViViolations();

  if (missing.length === 0 && banned.length === 0) {
    console.log("✓ All keys resolve to a string in BOTH vi and en.");
    console.log("✓ No banned terms found in Vietnamese catalogs or content.");
    process.exit(0);
  }

  if (missing.length > 0) {
    console.log(`\n✗ ${missing.length} unmapped key(s):\n`);
    for (const m of missing.sort((a, b) => a.key.localeCompare(b.key))) {
      const where = [!m.inVi && "vi", !m.inEn && "en"].filter(Boolean).join(" + ");
      console.log(`  ${m.key}  — missing in ${where}`);
      console.log(`      used: ${m.files.join(", ")}`);
    }
  }

  if (banned.length > 0) {
    console.log(`\n✗ ${banned.length} banned term violation(s):\n`);
    for (const b of banned.slice(0, 50)) {
      console.log(`  ${b.source}: [${b.terms.join(", ")}] — "${b.sample.trim()}"`);
    }
    if (banned.length > 50) {
      console.log(`  ... and ${banned.length - 50} more.`);
    }
  }

  process.exit(1);
}

// Chỉ chạy khi gọi trực tiếp (`tsx scripts/check-i18n.ts`). Import từ test thì
// KHÔNG được chạy — `process.exit` trong worker của vitest là "Tests no tests".
const entry = process.argv[1];
if (entry && resolvePath(entry) === resolvePath(import.meta.filename)) main();
