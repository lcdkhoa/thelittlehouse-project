import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { en } from "../src/i18n/messages/en";
import { vi } from "../src/i18n/messages/vi";

/**
 * i18n guard: scan all of src/ for t("…") / pageTitleFromKey("…") / getRequestT
 * usages and verify every referenced key resolves to a string in BOTH catalogs.
 * A key present in code but missing from a catalog renders as the raw key at
 * runtime (translate() falls back to the key), so this catches "unmapped" keys.
 */

const SRC = join(import.meta.dirname, "..", "src");

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

function resolve(cat: unknown, key: string): unknown {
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

const usages = new Map<string, string[]>(); // key -> files
for (const file of walk(SRC)) {
  const text = readFileSync(file, "utf8");
  for (const m of text.matchAll(KEY_RE)) {
    const key = m[1];
    const rel = file.replace(SRC, "src");
    const arr = usages.get(key) ?? [];
    if (!arr.includes(rel)) arr.push(rel);
    usages.set(key, arr);
  }
}

const missing: { key: string; inVi: boolean; inEn: boolean; files: string[] }[] = [];
for (const [key, files] of usages) {
  const inVi = typeof resolve(vi, key) === "string";
  const inEn = typeof resolve(en, key) === "string";
  if (!inVi || !inEn) missing.push({ key, inVi, inEn, files });
}

console.log(`Scanned ${usages.size} distinct t() keys across src/.`);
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
