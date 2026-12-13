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
    if (code[0] === "R" || code[0] === "C") {
      // Rename/copy emits the source path as the next NUL-separated field; consume and ignore it.
      i++;
    }
  }
  return entries;
}

export type DriftKind = "modified" | "deleted" | "untracked" | "other";

export interface DriftEntry {
  path: string;
  kind: DriftKind;
}

export function findDrift(
  entries: PorcelainEntry[],
  contentDiffers: (path: string) => boolean,
): DriftEntry[] {
  const drift: DriftEntry[] = [];
  for (const entry of entries) {
    const { code, path: filePath } = entry;
    if (code === "??") {
      drift.push({ path: filePath, kind: "untracked" });
    } else if (code[0] === "D" || code[1] === "D") {
      drift.push({ path: filePath, kind: "deleted" });
    } else if (code[0] === "M" || code[1] === "M") {
      if (contentDiffers(filePath)) {
        drift.push({ path: filePath, kind: "modified" });
      }
    } else {
      drift.push({ path: filePath, kind: "other" });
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

  let drift: DriftEntry[];
  try {
    const rawStatus = deps.gitStatus();
    const entries = parsePorcelainZ(rawStatus);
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
    deps.error("Fix: run `npm run docs:api` and commit the result.");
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
  deps.log(
    `All specs OK (${specResult.filesChecked} files, ${specResult.scenarios} scenarios, ${specResult.evidenceLines} evidence lines)`,
  );
  return 0;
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
    gitStatus: () =>
      execFileSync(
        "git",
        ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--", "docs/api"],
        { cwd: repoRoot, encoding: "utf8" },
      ),
    contentDiffers: (filePath: string) => {
      try {
        execFileSync("git", ["diff", "HEAD", "--ignore-cr-at-eol", "--quiet", "--", filePath], {
          cwd: repoRoot,
          stdio: "ignore",
        });
        return false;
      } catch (err) {
        if (typeof err === "object" && err !== null && "status" in err && err.status === 1) {
          return true;
        }
        throw err;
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
