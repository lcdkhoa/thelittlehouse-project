import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateAll, runOpenApiGenCli } from "./generate";
import { checkAllWithStats } from "./spec-check";

export interface PorcelainEntry {
  code: string;
  path: string;
}

export function parsePorcelainZ(output: string): PorcelainEntry[] {
  if (!output) return [];
  const fields = output.split("\0");
  const entries: PorcelainEntry[] = [];
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    if (!field) continue;
    const code = field.slice(0, 2);
    const filePath = field.slice(3);
    entries.push({ code, path: filePath });
    if (code[0] === "R" || code[0] === "C" || code[1] === "R" || code[1] === "C") {
      // Rename/copy emits the source path as the next NUL-separated field; consume and ignore it.
      i++;
    }
  }
  return entries;
}

export type DriftKind = "modified" | "deleted" | "untracked" | "hand-maintained" | "other";

export interface DriftEntry {
  path: string;
  kind: DriftKind;
}

const HAND_MAINTAINED_FILES = new Set(["docs/api/README.md", "docs/api/viewer.html"]);

export function findDrift(
  entries: PorcelainEntry[],
  contentDiffers: (path: string) => boolean,
): DriftEntry[] {
  const drift: DriftEntry[] = [];
  for (const entry of entries) {
    const { code, path: filePath } = entry;
    let kind: DriftKind | null = null;
    if (code === "??") {
      kind = "untracked";
    } else if (code[0] === "D" || code[1] === "D") {
      kind = "deleted";
    } else if (code[0] === "M" || code[1] === "M") {
      if (contentDiffers(filePath)) {
        kind = "modified";
      }
    } else {
      kind = "other";
    }
    if (kind !== null) {
      drift.push({
        path: filePath,
        kind: HAND_MAINTAINED_FILES.has(filePath) ? "hand-maintained" : kind,
      });
    }
  }
  drift.sort((a, b) => a.path.localeCompare(b.path));
  return drift;
}

export interface DocsCheckDeps {
  generate: () => void;
  gitStatus: () => string;
  contentDiffers: (path: string) => boolean;
  specCheck: () => {
    issues: { file: string; message: string }[];
    filesChecked: number;
    scenarios: number;
    evidenceLines: number;
  };
  log: (msg: string) => void;
  error: (msg: string) => void;
}

function formatError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function runDocsCheck(deps: DocsCheckDeps): 0 | 1 | 2 {
  try {
    deps.generate();
  } catch (err) {
    deps.error(`docs:check failed during generation: ${formatError(err)}`);
    return 2;
  }

  let entries: PorcelainEntry[];
  let drift: DriftEntry[];
  try {
    const rawStatus = deps.gitStatus();
    entries = parsePorcelainZ(rawStatus);
    drift = findDrift(entries, deps.contentDiffers);
  } catch (err) {
    deps.error(`docs:check failed during git check: ${formatError(err)}`);
    return 2;
  }

  let specResult: ReturnType<DocsCheckDeps["specCheck"]>;
  try {
    specResult = deps.specCheck();
  } catch (err) {
    deps.error(`docs:check failed during spec check: ${formatError(err)}`);
    return 2;
  }

  if (drift.length > 0) {
    deps.error(`docs/api drift detected (${drift.length} file(s)):`);
    for (const d of drift) {
      deps.error(`  - [${d.kind}] ${d.path}`);
    }
    const hasHandMaintained = drift.some((d) => d.kind === "hand-maintained");
    const hasGenerated = drift.some((d) => d.kind !== "hand-maintained");
    if (hasHandMaintained) {
      deps.error(
        "hand-maintained file differs from HEAD — commit or revert it (not generator drift)",
      );
    }
    if (hasGenerated) {
      deps.error("Fix: run `npm run docs:api` and commit the result.");
    }
  }

  if (specResult.issues.length > 0) {
    const byFile = new Map<string, string[]>();
    for (const issue of specResult.issues) {
      const list = byFile.get(issue.file) ?? [];
      list.push(issue.message);
      byFile.set(issue.file, list);
    }
    for (const [file, msgs] of byFile) {
      deps.error(`${file}:`);
      for (const msg of msgs) {
        deps.error(`  - ${msg}`);
      }
    }
    deps.error(`${specResult.issues.length} spec issue(s)`);
  }

  if (drift.length > 0 || specResult.issues.length > 0) {
    return 1;
  }

  deps.log("docs/api is up to date");
  const crlfOnlyCount = entries.filter(
    (e) =>
      e.code !== "??" &&
      e.code[0] !== "D" &&
      e.code[1] !== "D" &&
      (e.code[0] === "M" || e.code[1] === "M"),
  ).length;
  if (crlfOnlyCount > 0) {
    deps.log(
      `${crlfOnlyCount} file(s) differ only in line endings; \`git checkout -- docs/api\` is safe.`,
    );
  }
  deps.log(
    `All specs OK (${specResult.filesChecked} files, ${specResult.scenarios} scenarios, ${specResult.evidenceLines} evidence lines)`,
  );
  return 0;
}

export const GIT_STATUS_ARGS: readonly string[] = [
  "status",
  "--porcelain=v1",
  "-z",
  "--untracked-files=all",
  "--",
  "docs/api",
];

export function gitDiffArgs(filePath: string): string[] {
  return ["diff", "HEAD", "--ignore-cr-at-eol", "--quiet", "--", filePath];
}

export function diffExitMeansChanged(err: unknown): boolean {
  const status =
    typeof err === "object" && err !== null && "status" in err
      ? (err as { status: unknown }).status
      : undefined;
  if (status === 0) return false;
  if (status === 1) return true;
  if (typeof status === "number") {
    throw new Error(`git diff exited with unexpected status: ${status}`);
  }
  throw err;
}

function isMainModule(): boolean {
  if (!process.argv[1]) return false;
  return path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
}

function main(): void {
  const repoRoot = process.cwd();
  const deps: DocsCheckDeps = {
    generate: () =>
      generateAll({
        repoRoot,
        outDir: path.join(repoRoot, "docs", "api"),
        runOpenApiGen: runOpenApiGenCli,
      }),
    gitStatus: () => execFileSync("git", [...GIT_STATUS_ARGS], { cwd: repoRoot, encoding: "utf8" }),
    contentDiffers: (filePath: string) => {
      try {
        execFileSync("git", gitDiffArgs(filePath), {
          cwd: repoRoot,
          stdio: "ignore",
        });
        return false;
      } catch (err) {
        return diffExitMeansChanged(err);
      }
    },
    specCheck: () => checkAllWithStats(repoRoot),
    log: (msg) => console.log(msg),
    error: (msg) => console.error(msg),
  };

  process.exit(runDocsCheck(deps));
}

if (isMainModule()) {
  main();
}
