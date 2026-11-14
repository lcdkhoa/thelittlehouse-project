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

export interface ScanStats {
  viCatalogStrings: number;
  helpFiles: number;
  helpViSections: number;
  helpMetaLines: number;
  landingLines: number;
  apiFiles: number;
  apiLines: number;
  emailFiles: number;
  emailLines: number;
  certFiles: number;
  certLines: number;
}

export interface HelpScanResult {
  violations: BannedViolation[];
  sectionCount: number;
  metaCount: number;
}

/**
 * Quét nội dung HTML của help:
 * 1. Khối <!-- meta ... -->: kiểm tra các dòng title-vi và description-vi
 * 2. Thẻ <section data-locale="vi">: kiểm tra nội dung text, loại bỏ các thuộc tính HTML kỹ thuật (href, src, class, id)
 *
 * Ném lỗi nếu không tìm thấy section data-locale="vi" nào.
 */
export function scanHelpHtml(content: string, sourceName = "help.html"): HelpScanResult {
  const violations: BannedViolation[] = [];
  let metaCount = 0;

  // 1. Quét <!-- meta ... -->
  const metaMatch = content.match(/<!--\s*meta\b([\s\S]*?)-->/i);
  if (metaMatch) {
    const lines = metaMatch[1].split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const m = line.match(/^\s*(title-vi|description-vi):\s*(.*)$/i);
      if (m) {
        metaCount++;
        const val = m[2];
        const found = bannedTerms(val, BANNED_VI_TERMS);
        if (found.length > 0) {
          violations.push({
            source: `${sourceName} (meta ${m[1]}, L${i + 1})`,
            terms: found,
            sample: line.trim(),
          });
        }
      }
    }
  }

  // 2. Quét <section data-locale="vi"> (hỗ trợ thuộc tính khác trên thẻ section)
  const secRegex = /<section\b[^>]*\bdata-locale=["']vi["'][^>]*>([\s\S]*?)<\/section>/gi;
  const secMatches = [...content.matchAll(secRegex)];
  const sectionCount = secMatches.length;

  if (sectionCount === 0) {
    throw new Error(`Không tìm thấy section data-locale="vi" nào trong ${sourceName}`);
  }

  for (const match of secMatches) {
    const secContent = match[1];
    const lines = secContent.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineTextOnly = line.replace(
        /\b(?:src|href|class|id)=(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
        "",
      );
      const found = bannedTerms(lineTextOnly, BANNED_VI_TERMS);
      if (found.length > 0) {
        violations.push({
          source: `${sourceName} (section vi, L${i + 1})`,
          terms: found,
          sample: line.trim(),
        });
      }
    }
  }

  return { violations, sectionCount, metaCount };
}

/**
 * Quét các dòng mã nguồn TypeScript/JavaScript:
 * - Bỏ qua các dòng comment (//, /*, *)
 * - Bỏ qua comment inline cuối dòng (//...)
 * - Chỉ quét các từ cấm có dấu (mặc định BANNED_ACCENTED_TERMS)
 */
export function scanCodeText(
  content: string,
  sourceName: string,
  terms: readonly RegExp[] = BANNED_ACCENTED_TERMS,
): { violations: BannedViolation[]; linesScanned: number } {
  const violations: BannedViolation[] = [];
  const lines = content.split("\n");
  let linesScanned = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*")) continue;
    linesScanned++;
    const codeWithoutComment = line.replace(/\/\/.*$/, "").replace(/\/\*.*?\*\//g, "");
    const found = bannedTerms(codeWithoutComment, terms);
    if (found.length > 0) {
      violations.push({
        source: `${sourceName} (L${i + 1})`,
        terms: found,
        sample: trimmed,
      });
    }
  }
  return { violations, linesScanned };
}

export interface BannedScanResult {
  violations: BannedViolation[];
  stats: ScanStats;
}

export function findBannedViViolations(): BannedScanResult {
  const violations: BannedViolation[] = [];
  const stats: ScanStats = {
    viCatalogStrings: 0,
    helpFiles: 0,
    helpViSections: 0,
    helpMetaLines: 0,
    landingLines: 0,
    apiFiles: 0,
    apiLines: 0,
    emailFiles: 0,
    emailLines: 0,
    certFiles: 0,
    certLines: 0,
  };

  // 1. Quét catalog vi
  const catalogEntries = walkCatalogStrings(vi);
  stats.viCatalogStrings = catalogEntries.length;
  for (const { key, value } of catalogEntries) {
    const found = bannedTerms(value, BANNED_VI_TERMS);
    if (found.length > 0) {
      violations.push({
        source: `src/i18n/messages/vi.ts (${key})`,
        terms: found,
        sample: value,
      });
    }
  }

  // 2. Quét help/content/**/*.html (meta và section data-locale="vi")
  const helpDir = join(SRC, "app", "help", "content");
  for (const file of walkFiles(helpDir, (n) => n.endsWith(".html"))) {
    const rel = file.replace(SRC, "src");
    const content = readFileSync(file, "utf8");
    stats.helpFiles++;
    try {
      const res = scanHelpHtml(content, rel);
      stats.helpViSections += res.sectionCount;
      stats.helpMetaLines += res.metaCount;
      violations.push(...res.violations);
    } catch (err: unknown) {
      violations.push({
        source: rel,
        terms: ["NO_VI_SECTION"],
        sample: (err as Error).message,
      });
    }
  }

  if (stats.helpViSections < 15) {
    violations.push({
      source: "src/app/help/content",
      terms: ["HELP_VI_SECTIONS_BELOW_15"],
      sample: `Số section help data-locale="vi" quét được là ${stats.helpViSections} (< 15)`,
    });
  }

  // 3. Quét Landing/content.ts (bỏ comment, chỉ từ có dấu)
  const landingFile = join(SRC, "components", "Landing", "content.ts");
  if (existsSync(landingFile)) {
    const content = readFileSync(landingFile, "utf8");
    const res = scanCodeText(content, "src/components/Landing/content.ts");
    stats.landingLines += res.linesScanned;
    violations.push(...res.violations);
  }

  // 4. Quét src/app/api/**/route.ts (bỏ comment, chỉ từ có dấu)
  const apiDir = join(SRC, "app", "api");
  for (const file of walkFiles(apiDir, (n) => n === "route.ts")) {
    const rel = file.replace(SRC, "src");
    const content = readFileSync(file, "utf8");
    stats.apiFiles++;
    const res = scanCodeText(content, rel);
    stats.apiLines += res.linesScanned;
    violations.push(...res.violations);
  }

  // 5. Quét src/lib/email/** (bỏ comment, chỉ từ có dấu, bỏ file test)
  const emailDir = join(SRC, "lib", "email");
  for (const file of walkFiles(
    emailDir,
    (n) => (n.endsWith(".ts") || n.endsWith(".tsx")) && !n.includes(".test."),
  )) {
    const rel = file.replace(SRC, "src");
    const content = readFileSync(file, "utf8");
    stats.emailFiles++;
    const res = scanCodeText(content, rel);
    stats.emailLines += res.linesScanned;
    violations.push(...res.violations);
  }

  // 6. Quét src/lib/cert-service.ts và src/lib/cert-templates/** (bỏ comment, chỉ từ có dấu, bỏ file test)
  const certFilesToScan: string[] = [];
  const certServiceFile = join(SRC, "lib", "cert-service.ts");
  if (existsSync(certServiceFile)) certFilesToScan.push(certServiceFile);
  const certTemplatesDir = join(SRC, "lib", "cert-templates");
  if (existsSync(certTemplatesDir)) {
    certFilesToScan.push(
      ...walkFiles(
        certTemplatesDir,
        (n) => (n.endsWith(".ts") || n.endsWith(".tsx")) && !n.includes(".test."),
      ),
    );
  }
  for (const file of certFilesToScan) {
    const rel = file.replace(SRC, "src");
    const content = readFileSync(file, "utf8");
    stats.certFiles++;
    const res = scanCodeText(content, rel);
    stats.certLines += res.linesScanned;
    violations.push(...res.violations);
  }

  return { violations, stats };
}

function main(): void {
  // In số khoá quét được TRƯỚC kết luận: một regex vỡ sẽ quét ra 0 khoá và vẫn
  // báo "✓ All keys resolve" — con số này là thứ duy nhất tố giác chuyện đó.
  console.log(`Scanned ${collectUsages().size} distinct t() keys across src/.`);
  const missing = findUnmappedKeys();
  const { violations: banned, stats } = findBannedViViolations();

  console.log(`Banned terms scan stats:`);
  console.log(`  - vi.ts catalog: ${stats.viCatalogStrings} chuỗi`);
  console.log(
    `  - help content: ${stats.helpFiles} file, ${stats.helpViSections} section vi, ${stats.helpMetaLines} dòng meta`,
  );
  console.log(`  - Landing content: ${stats.landingLines} dòng`);
  console.log(`  - API routes: ${stats.apiFiles} file, ${stats.apiLines} dòng`);
  console.log(`  - Email templates: ${stats.emailFiles} file, ${stats.emailLines} dòng`);
  console.log(`  - Certificate files: ${stats.certFiles} file, ${stats.certLines} dòng`);

  if (stats.helpViSections < 15) {
    console.error(
      `\n✗ FAIL: Số section help data-locale="vi" quét được là ${stats.helpViSections} (< 15)`,
    );
  }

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
