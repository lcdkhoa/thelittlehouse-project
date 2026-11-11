import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const LANDING_DIR = path.resolve(__dirname);
const REPO_ROOT = path.resolve(LANDING_DIR, "../../..");
const THEME_DIRS = [path.join(REPO_ROOT, "src/styles"), path.join(REPO_ROOT, "src/themes")];
const LAYOUT_FILE = path.join(REPO_ROOT, "src/app/layout.tsx");

/** Every `--lh-*` custom property name mentioned in a source file. */
const TOKEN_REGEX = /--lh-[a-z0-9-]+/g;
/** `var(--lh-…)` usage sites. */
const USED_REGEX = /var\((--lh-[a-z0-9-]+)/g;
/** Locally declared properties, e.g. `"--lh-margin-w": …`. */
const LOCAL_REGEX = /["'](--lh-[a-z0-9-]+)["']\s*:/g;
/** A style value hidden inside a callback so a literal checker skips it. */
const HIDDEN_LITERAL_REGEX = /(boxShadow|borderRadius|fontSize)\s*:\s*\(\)\s*=>/;
/** A call-to-action painted with the error palette. */
const ERROR_CTA_REGEX = /bgcolor:\s*[^,\n]*["']error\.(main|dark)["']/;

function walk(dir: string, extensions: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(full, extensions));
      continue;
    }
    if (entry.name.includes(".test.")) continue;
    if (extensions.some((ext) => entry.name.endsWith(ext))) files.push(full);
  }
  return files;
}

function tokensIn(source: string): Set<string> {
  const tokens = new Set<string>();
  for (const match of source.matchAll(TOKEN_REGEX)) tokens.add(match[0]);
  return tokens;
}

function usedTokens(source: string): Set<string> {
  const tokens = new Set<string>();
  for (const match of source.matchAll(USED_REGEX)) {
    const name = match[1];
    if (name) tokens.add(name);
  }
  return tokens;
}

function locallyDefinedTokens(source: string): Set<string> {
  const tokens = new Set<string>();
  for (const match of source.matchAll(LOCAL_REGEX)) {
    const name = match[1];
    if (name) tokens.add(name);
  }
  return tokens;
}

function readAll(files: string[]): string[] {
  return files.map((file) => fs.readFileSync(file, "utf8"));
}

/** Token names the app really defines: the theme layer plus the root layout. */
function appDefinedTokens(): Set<string> {
  const sources = readAll(THEME_DIRS.flatMap((dir) => walk(dir, [".ts", ".tsx"])));
  if (fs.existsSync(LAYOUT_FILE)) sources.push(fs.readFileSync(LAYOUT_FILE, "utf8"));
  const tokens = new Set<string>();
  for (const source of sources) {
    for (const token of tokensIn(source)) tokens.add(token);
  }
  return tokens;
}

function landingSources(): Record<string, string> {
  const names = fs
    .readdirSync(LANDING_DIR, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => name.endsWith(".tsx") && !name.includes(".test."))
    .sort();
  const sources: Record<string, string> = {};
  for (const name of names) {
    sources[name] = fs.readFileSync(path.join(LANDING_DIR, name), "utf8");
  }
  return sources;
}

/** `file: --lh-name` for every token a landing file uses but nothing defines. */
function findMissingTokens(sources: Record<string, string>, defined: Set<string>): string[] {
  const missing: string[] = [];
  for (const [file, source] of Object.entries(sources)) {
    const allowed = new Set([...defined, ...locallyDefinedTokens(source)]);
    for (const token of usedTokens(source)) {
      if (!allowed.has(token)) missing.push(`${file}: ${token}`);
    }
  }
  return missing;
}

describe("Landing style tokens (D-444 F2)", () => {
  it("every --lh-* variable used by the landing exists in the app theme", () => {
    const missing = findMissingTokens(landingSources(), appDefinedTokens());
    expect(missing).toEqual([]);
  });

  it("no style literal is hidden behind a callback", () => {
    const offenders = Object.entries(landingSources())
      .filter(([, source]) => HIDDEN_LITERAL_REGEX.test(source))
      .map(([file]) => file);
    expect(offenders).toEqual([]);
  });

  it("call-to-action buttons do not use the error palette", () => {
    const offenders = Object.entries(landingSources())
      .filter(([, source]) => ERROR_CTA_REGEX.test(source))
      .map(([file]) => file);
    expect(offenders).toEqual([]);
  });

  it("the used-vs-defined matcher reports an unknown token (self-check)", () => {
    const sample = { "sample.tsx": 'sx={{ borderRadius: "var(--lh-radius-nope)" }}' };
    const missing = findMissingTokens(sample, new Set(["--lh-radius-md"]));
    expect(missing).toEqual(["sample.tsx: --lh-radius-nope"]);
  });
});
