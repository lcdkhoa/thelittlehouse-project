import { describe, expect, it, vi } from "vitest";
import {
  diffExitMeansChanged,
  findDrift,
  GIT_STATUS_ARGS,
  gitDiffArgs,
  parsePorcelainZ,
  runDocsCheck,
  type DocsCheckDeps,
} from "./check";

describe("parsePorcelainZ", () => {
  it("returns [] for empty input", () => {
    expect(parsePorcelainZ("")).toEqual([]);
  });

  it("parses modified and untracked paths preserving spaces", () => {
    const raw = " M docs/api/gaps.md\0?? docs/api/erd/new domain.md\0";
    expect(parsePorcelainZ(raw)).toEqual([
      { code: " M", path: "docs/api/gaps.md" },
      { code: "??", path: "docs/api/erd/new domain.md" },
    ]);
  });

  it("consumes the extra source path field after rename (R) or copy (C)", () => {
    const raw = "R  docs/api/b.md\0docs/api/a.md\0 D docs/api/c.md\0";
    expect(parsePorcelainZ(raw)).toEqual([
      { code: "R ", path: "docs/api/b.md" },
      { code: " D", path: "docs/api/c.md" },
    ]);
  });

  it("consumes the extra source path field when the second column is R or C", () => {
    const raw =
      " R docs/api/b.md\0docs/api/a.md\0 C docs/api/d.md\0docs/api/c.md\0 D docs/api/e.md\0";
    expect(parsePorcelainZ(raw)).toEqual([
      { code: " R", path: "docs/api/b.md" },
      { code: " C", path: "docs/api/d.md" },
      { code: " D", path: "docs/api/e.md" },
    ]);
  });
});

describe("findDrift", () => {
  it("ignores M entries when contentDiffers returns false (CRLF-only)", () => {
    const contentDiffers = vi.fn(() => false);
    const result = findDrift([{ code: " M", path: "docs/api/gaps.md" }], contentDiffers);
    expect(result).toEqual([]);
    expect(contentDiffers).toHaveBeenCalledWith("docs/api/gaps.md");
  });

  it("reports modified when contentDiffers returns true", () => {
    const contentDiffers = vi.fn(() => true);
    const result = findDrift([{ code: " M", path: "docs/api/gaps.md" }], contentDiffers);
    expect(result).toEqual([{ path: "docs/api/gaps.md", kind: "modified" }]);
  });

  it("treats MM and M  codes like  M", () => {
    const contentDiffers = vi.fn(() => true);
    expect(
      findDrift(
        [
          { code: "MM", path: "docs/api/a.md" },
          { code: "M ", path: "docs/api/b.md" },
        ],
        contentDiffers,
      ),
    ).toEqual([
      { path: "docs/api/a.md", kind: "modified" },
      { path: "docs/api/b.md", kind: "modified" },
    ]);
    expect(contentDiffers).toHaveBeenCalledTimes(2);
  });

  it("reports ?? as untracked and  D / D  as deleted without calling contentDiffers", () => {
    const contentDiffers = vi.fn(() => true);
    const result = findDrift(
      [
        { code: "??", path: "docs/api/erd/x.md" },
        { code: " D", path: "docs/api/y.md" },
        { code: "D ", path: "docs/api/z.md" },
      ],
      contentDiffers,
    );
    expect(result).toEqual([
      { path: "docs/api/erd/x.md", kind: "untracked" },
      { path: "docs/api/y.md", kind: "deleted" },
      { path: "docs/api/z.md", kind: "deleted" },
    ]);
    expect(contentDiffers).not.toHaveBeenCalled();
  });

  it("reports A  as other without calling contentDiffers", () => {
    const contentDiffers = vi.fn(() => true);
    const result = findDrift([{ code: "A ", path: "docs/api/new.md" }], contentDiffers);
    expect(result).toEqual([{ path: "docs/api/new.md", kind: "other" }]);
    expect(contentDiffers).not.toHaveBeenCalled();
  });

  it("sorts output by path regardless of input order", () => {
    const result = findDrift(
      [
        { code: "??", path: "docs/api/z.md" },
        { code: " D", path: "docs/api/a.md" },
        { code: " M", path: "docs/api/m.md" },
      ],
      () => true,
    );
    expect(result.map((d) => d.path)).toEqual(["docs/api/a.md", "docs/api/m.md", "docs/api/z.md"]);
  });

  it("marks drifted docs/api/README.md and docs/api/viewer.html as hand-maintained", () => {
    const result = findDrift(
      [
        { code: " M", path: "docs/api/README.md" },
        { code: "??", path: "docs/api/viewer.html" },
      ],
      () => true,
    );
    expect(result).toEqual([
      { path: "docs/api/README.md", kind: "hand-maintained" },
      { path: "docs/api/viewer.html", kind: "hand-maintained" },
    ]);
  });
});

function makeDeps(overrides: Partial<DocsCheckDeps> = {}): DocsCheckDeps {
  return {
    generate: vi.fn(),
    gitStatus: vi.fn(() => ""),
    contentDiffers: vi.fn(() => false),
    specCheck: vi.fn(() => ({
      issues: [],
      filesChecked: 72,
      scenarios: 300,
      evidenceLines: 900,
    })),
    log: vi.fn(),
    error: vi.fn(),
    ...overrides,
  };
}

describe("runDocsCheck", () => {
  it("returns 0 and logs up-to-date and spec summary when clean", () => {
    const logs: string[] = [];
    const deps = makeDeps({ log: (msg) => logs.push(msg) });

    const code = runDocsCheck(deps);

    expect(code).toBe(0);
    const joined = logs.join("\n");
    expect(joined).toContain("docs/api is up to date");
    expect(joined).toContain("All specs OK (");
  });

  it("returns 1 on drift, reports paths/kinds and fix instruction, and still runs specCheck", () => {
    const errors: string[] = [];
    const specCheck = vi.fn(() => ({
      issues: [],
      filesChecked: 10,
      scenarios: 20,
      evidenceLines: 30,
    }));
    const deps = makeDeps({
      gitStatus: () => " M docs/api/permission-matrix.json\0?? docs/api/erd/extra.md\0",
      contentDiffers: () => true,
      specCheck,
      error: (msg) => errors.push(msg),
    });

    const code = runDocsCheck(deps);

    expect(code).toBe(1);
    expect(specCheck).toHaveBeenCalledTimes(1);
    const joined = errors.join("\n");
    expect(joined).toContain("docs/api/permission-matrix.json");
    expect(joined).toContain("modified");
    expect(joined).toContain("docs/api/erd/extra.md");
    expect(joined).toContain("untracked");
    expect(joined).toContain("npm run docs:api");
  });

  it("returns 1 on spec issues only and reports each file and message", () => {
    const errors: string[] = [];
    const deps = makeDeps({
      specCheck: () => ({
        issues: [
          { file: "docs/product/features/auth.md", message: "missing ## Summary" },
          { file: "GLOSSARY.md", message: "broken decision:D-999" },
        ],
        filesChecked: 2,
        scenarios: 1,
        evidenceLines: 1,
      }),
      error: (msg) => errors.push(msg),
    });

    const code = runDocsCheck(deps);

    expect(code).toBe(1);
    const joined = errors.join("\n");
    expect(joined).toContain("docs/product/features/auth.md");
    expect(joined).toContain("missing ## Summary");
    expect(joined).toContain("GLOSSARY.md");
    expect(joined).toContain("broken decision:D-999");
  });

  it("returns 1 and reports both when drift and spec issues both occur", () => {
    const errors: string[] = [];
    const deps = makeDeps({
      gitStatus: () => " D docs/api/old.md\0",
      specCheck: () => ({
        issues: [{ file: "docs/product/features/quiz.md", message: "broken endpoint" }],
        filesChecked: 1,
        scenarios: 1,
        evidenceLines: 1,
      }),
      error: (msg) => errors.push(msg),
    });

    const code = runDocsCheck(deps);

    expect(code).toBe(1);
    const joined = errors.join("\n");
    expect(joined).toContain("docs/api/old.md");
    expect(joined).toContain("deleted");
    expect(joined).toContain("docs/product/features/quiz.md");
    expect(joined).toContain("broken endpoint");
  });

  it("returns 2 when generate throws and does not call gitStatus", () => {
    const errors: string[] = [];
    const gitStatus = vi.fn(() => "");
    const deps = makeDeps({
      generate: () => {
        throw new Error("boom");
      },
      gitStatus,
      error: (msg) => errors.push(msg),
    });

    const code = runDocsCheck(deps);

    expect(code).toBe(2);
    expect(gitStatus).not.toHaveBeenCalled();
    expect(errors.join("\n")).toContain("boom");
  });

  it("returns 2 when gitStatus throws", () => {
    const errors: string[] = [];
    const deps = makeDeps({
      gitStatus: () => {
        throw new Error("git failed");
      },
      error: (msg) => errors.push(msg),
    });

    const code = runDocsCheck(deps);

    expect(code).toBe(2);
    expect(errors.join("\n")).toContain("git failed");
  });

  it("calls generate before gitStatus", () => {
    const order: string[] = [];
    const deps = makeDeps({
      generate: () => order.push("generate"),
      gitStatus: () => {
        order.push("gitStatus");
        return "";
      },
    });

    runDocsCheck(deps);

    expect(order).toEqual(["generate", "gitStatus"]);
  });

  it("returns 2 and prints the error when specCheck throws", () => {
    const errors: string[] = [];
    const deps = makeDeps({
      specCheck: () => {
        throw new Error("spec exploded");
      },
      error: (msg) => errors.push(msg),
    });

    const code = runDocsCheck(deps);

    expect(code).toBe(2);
    expect(errors.join("\n")).toContain("spec exploded");
  });

  it("prints hand-maintained notice without docs:api hint when only hand-maintained files drift", () => {
    const errors: string[] = [];
    const deps = makeDeps({
      gitStatus: () => " M docs/api/README.md\0",
      contentDiffers: () => true,
      error: (msg) => errors.push(msg),
    });

    const code = runDocsCheck(deps);

    expect(code).toBe(1);
    const joined = errors.join("\n");
    expect(joined).toContain("docs/api/README.md");
    expect(joined).toContain("hand-maintained");
    expect(joined).toContain(
      "hand-maintained file differs from HEAD — commit or revert it (not generator drift)",
    );
    expect(joined).not.toContain("npm run docs:api");
  });

  it("prints both hand-maintained notice and docs:api hint when both drift", () => {
    const errors: string[] = [];
    const deps = makeDeps({
      gitStatus: () => " M docs/api/README.md\0 M docs/api/gaps.md\0",
      contentDiffers: () => true,
      error: (msg) => errors.push(msg),
    });

    const code = runDocsCheck(deps);

    expect(code).toBe(1);
    const joined = errors.join("\n");
    expect(joined).toContain(
      "hand-maintained file differs from HEAD — commit or revert it (not generator drift)",
    );
    expect(joined).toContain("npm run docs:api");
  });

  it("logs CRLF-only line-ending count on a clean run when M entries had no content diff", () => {
    const logs: string[] = [];
    const deps = makeDeps({
      gitStatus: () => " M docs/api/gaps.md\0 M docs/api/openapi.json\0",
      contentDiffers: () => false,
      log: (msg) => logs.push(msg),
    });

    const code = runDocsCheck(deps);

    expect(code).toBe(0);
    expect(logs.join("\n")).toContain(
      "2 file(s) differ only in line endings; `git checkout -- docs/api` is safe.",
    );
  });
});

describe("git wiring helpers", () => {
  it("GIT_STATUS_ARGS pins porcelain flags and ends with -- docs/api", () => {
    expect(GIT_STATUS_ARGS).toContain("-z");
    expect(GIT_STATUS_ARGS).toContain("--untracked-files=all");
    expect(GIT_STATUS_ARGS).toContain("--porcelain=v1");
    expect(GIT_STATUS_ARGS.slice(-2)).toEqual(["--", "docs/api"]);
  });

  it("gitDiffArgs pins HEAD, --ignore-cr-at-eol, --quiet and ends with -- <path>", () => {
    const args = gitDiffArgs("x");
    expect(args).toContain("HEAD");
    expect(args).toContain("--ignore-cr-at-eol");
    expect(args).toContain("--quiet");
    expect(args.slice(-2)).toEqual(["--", "x"]);
  });

  it("diffExitMeansChanged handles status 0, 1, 128, and rethrows original error when status is not a number", () => {
    expect(diffExitMeansChanged({ status: 0 })).toBe(false);
    expect(diffExitMeansChanged({ status: 1 })).toBe(true);
    expect(() => diffExitMeansChanged({ status: 128 })).toThrow(/128/);
    const enoent = { code: "ENOENT", message: "spawn git ENOENT" };
    let caught: unknown;
    try {
      diffExitMeansChanged(enoent);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBe(enoent);
  });
});
