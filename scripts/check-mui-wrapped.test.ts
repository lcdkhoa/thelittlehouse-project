import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  improvements,
  regressions,
  run,
  scanRepo,
  shouldScan,
  wrappedImportNames,
  countWrapped,
} from "./check-mui-wrapped";

const count = (src: string) => countWrapped(src);

/** Fixture repo in a temp dir, so `run` never touches the committed baseline. */
let root: string;
let baselinePath: string;

function writeSrc(rel: string, body: string): void {
  const full = join(root, rel);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, body, "utf8");
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "mui-wrapped-"));
  baselinePath = join(root, "baseline.json");
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("scanRepo", () => {
  it("returns the wrapped names per scanned file and skips the excluded ones", () => {
    writeSrc("src/a.tsx", 'import { Chip, Dialog } from "@mui/material";\n');
    writeSrc("src/b.tsx", 'import { Box } from "@mui/material";\n');
    writeSrc("src/a.test.tsx", 'import { Chip } from "@mui/material";\n');
    writeSrc("src/components/ModernChip/index.tsx", 'import { Chip } from "@mui/material";\n');
    writeSrc("src/deep/c.ts", 'import Tooltip from "@mui/material/Tooltip";\n');
    const scan = scanRepo(root);
    expect(scan).toEqual({
      "src/a.tsx": ["Chip", "Dialog"],
      "src/deep/c.ts": ["Tooltip"],
    });
  });

  it("is empty when there is no src directory", () => {
    expect(scanRepo(root)).toEqual({});
  });
});

describe("run (CLI core)", () => {
  it("--update writes the current counts and exits 0", () => {
    writeSrc("src/a.tsx", 'import { Chip } from "@mui/material";\n');
    const r = run({ rootDir: root, baselinePath, isUpdate: true });
    expect(r.code).toBe(0);
    expect(JSON.parse(readFileSync(baselinePath, "utf8"))).toEqual({ "src/a.tsx": 1 });
  });

  it("fails with exit 1 when no baseline exists", () => {
    const r = run({ rootDir: root, baselinePath, isUpdate: false });
    expect(r.code).toBe(1);
    expect(r.errors[0]).toContain("--update");
  });

  it("passes with exit 0 when counts match the baseline", () => {
    writeSrc("src/a.tsx", 'import { Chip } from "@mui/material";\n');
    run({ rootDir: root, baselinePath, isUpdate: true });
    const r = run({ rootDir: root, baselinePath, isUpdate: false });
    expect(r.code).toBe(0);
    expect(r.errors).toEqual([]);
  });

  it("fails with exit 1 and names the file when a new file imports a primitive", () => {
    writeSrc("src/a.tsx", 'import { Chip } from "@mui/material";\n');
    run({ rootDir: root, baselinePath, isUpdate: true });
    writeSrc("src/new.tsx", 'import { Button } from "@mui/material";\n');
    const r = run({ rootDir: root, baselinePath, isUpdate: false });
    expect(r.code).toBe(1);
    expect(r.errors.join("\n")).toContain("src/new.tsx");
  });

  it("fails with exit 1 when a baseline file's count rose", () => {
    writeSrc("src/a.tsx", 'import { Chip } from "@mui/material";\n');
    run({ rootDir: root, baselinePath, isUpdate: true });
    writeSrc("src/a.tsx", 'import { Chip, Button } from "@mui/material";\n');
    const r = run({ rootDir: root, baselinePath, isUpdate: false });
    expect(r.code).toBe(1);
    expect(r.errors.join("\n")).toContain("src/a.tsx");
  });

  it("passes with exit 0 and prints the --update hint when a count fell", () => {
    writeSrc("src/a.tsx", 'import { Chip, Button } from "@mui/material";\n');
    run({ rootDir: root, baselinePath, isUpdate: true });
    writeSrc("src/a.tsx", 'import { Chip } from "@mui/material";\n');
    const r = run({ rootDir: root, baselinePath, isUpdate: false });
    expect(r.code).toBe(0);
    expect(r.log.join("\n")).toContain("--update");
  });
});

describe("wrappedImportNames / countWrapped", () => {
  it("counts a single-line named import", () => {
    expect(count('import { Box, Button } from "@mui/material";')).toBe(1);
  });

  it("strips line comments before parsing imports", () => {
    expect(count('import { Button } from "@mui/material"; // comment')).toBe(1);
    expect(count('import { Button } // inline comment\nfrom "@mui/material";')).toBe(1);
    expect(count('// comment\nimport { Chip } from "@mui/material";')).toBe(1);
  });

  it("strips block comments before parsing imports", () => {
    expect(count('import { Button } /* comment */ from "@mui/material";')).toBe(1);
    expect(count('import /* comment */ { Chip } from "@mui/material";')).toBe(1);
    expect(count('import { /* comment */ Dialog } from "@mui/material";')).toBe(1);
    expect(count('/* block\ncomment */ import { Alert } from "@mui/material";')).toBe(1);
  });

  it("counts across a multi-line import block, including an `as` alias", () => {
    const src = [
      "import {",
      "  Button,",
      "  Tooltip as MuiTooltip,",
      "  Stack,",
      '} from "@mui/material";',
    ].join("\n");
    expect(count(src)).toBe(2);
    expect(wrappedImportNames(src)).toEqual(["Button", "Tooltip"]);
  });

  it("counts a default import from the per-component subpath", () => {
    expect(count('import Button from "@mui/material/Button";')).toBe(1);
  });

  it("ignores a type-only import statement", () => {
    expect(count('import type { ButtonProps } from "@mui/material";')).toBe(0);
    // Tên trùng primitive nhưng là import chỉ-kiểu: không được đếm.
    expect(count('import type { Chip } from "@mui/material";')).toBe(0);
  });

  it("skips an inline type specifier that shares a primitive name", () => {
    expect(count('import { type Chip, Dialog } from "@mui/material";')).toBe(1);
    expect(wrappedImportNames('import { type Chip, Dialog } from "@mui/material";')).toEqual([
      "Dialog",
    ]);
  });

  it("counts an inline value specifier and skips the inline type specifier", () => {
    expect(count('import { type ButtonProps, Chip } from "@mui/material";')).toBe(1);
  });

  it("does not count the styles subpath", () => {
    expect(count('import { styled } from "@mui/material/styles";')).toBe(0);
    expect(count('import { alpha } from "@mui/material/styles";')).toBe(0);
  });

  it("matches whole names only", () => {
    expect(
      count(
        'import { IconButton, ToggleButton, DialogContent, TableRow, AlertTitle } from "@mui/material";',
      ),
    ).toBe(0);
  });

  it("counts several imports in one file and sums them", () => {
    const src = [
      'import { Chip } from "@mui/material";',
      'import Dialog from "@mui/material/Dialog";',
      'import { TextField, Switch } from "@mui/material";',
    ].join("\n");
    expect(count(src)).toBe(4);
  });

  it("does not run one import into the next statement", () => {
    const src = ['import "./side-effect";', 'import Button from "@mui/material/Button";'].join(
      "\n",
    );
    expect(count(src)).toBe(1);
  });

  // C2 new tests - these must be red on current code
  it("strips comments inside multi-line import while keeping string literals intact", () => {
    const src = `import {
  Chip, // keep
  Dialog
} from "@mui/material";`;
    expect(wrappedImportNames(src)).toEqual(["Chip", "Dialog"]);
  });

  it("strips block comments inside import", () => {
    const src = `import { Chip /* x */, Dialog } from "@mui/material";`;
    expect(wrappedImportNames(src)).toEqual(["Chip", "Dialog"]);
  });

  it("handles multi-line import with line comment", () => {
    const src = `import {
  Button, // don't
  Dialog
} from "@mui/material";`;
    expect(wrappedImportNames(src)).toEqual(["Button", "Dialog"]);
  });

  it("does not treat // inside a string literal as a comment", () => {
    const src = `const u = "a // b"; import { Chip } from "@mui/material";`;
    expect(wrappedImportNames(src)).toEqual(["Chip"]);
  });

  it("counts export { Button } from @mui/material", () => {
    const src = `export { Button } from "@mui/material";`;
    expect(wrappedImportNames(src)).toEqual(["Button"]);
  });

  it("counts export { Button as B } from @mui/material", () => {
    const src = `export { Button as B } from "@mui/material";`;
    expect(wrappedImportNames(src)).toEqual(["Button"]);
  });

  it("counts import { default as Chip } from @mui/material/Chip", () => {
    const src = `import { default as Chip } from "@mui/material/Chip";`;
    expect(wrappedImportNames(src)).toEqual(["Chip"]);
  });

  it("counts import { default as MuiChip } from @mui/material/Chip — alias is irrelevant, path decides primitive", () => {
    const src = `import { default as MuiChip } from "@mui/material/Chip";`;
    expect(wrappedImportNames(src)).toEqual(["Chip"]);
  });

  // R2-1: default import combined with named imports
  it("counts default import combined with named imports from subpath", () => {
    // import Button, { buttonClasses } from "@mui/material/Button" => ["Button"]
    const src = `import Button, { buttonClasses } from "@mui/material/Button";`;
    expect(wrappedImportNames(src)).toEqual(["Button"]);
  });

  it("still counts plain default import from subpath", () => {
    // import Chip from "@mui/material/Chip" => ["Chip"]
    const src = `import Chip from "@mui/material/Chip";`;
    expect(wrappedImportNames(src)).toEqual(["Chip"]);
  });

  it("does not count named-only import from subpath (non-default)", () => {
    // import { chipClasses } from "@mui/material/Chip" => []
    const src = `import { chipClasses } from "@mui/material/Chip";`;
    expect(wrappedImportNames(src)).toEqual([]);
  });
});

describe("shouldScan", () => {
  it("scans a plain src .tsx file", () => {
    expect(shouldScan("src/app/teach/components/Foo.tsx")).toBe(true);
  });

  it("skips tests, specs and declaration files", () => {
    expect(shouldScan("src/app/teach/components/Foo.test.tsx")).toBe(false);
    expect(shouldScan("src/app/teach/components/Foo.spec.ts")).toBe(false);
    expect(shouldScan("src/types/x.d.ts")).toBe(false);
  });

  it("skips the Modern* wrappers themselves", () => {
    expect(shouldScan("src/components/ModernButton/index.tsx")).toBe(false);
    expect(shouldScan("src/components/ModernDialog/ModernDialog.tsx")).toBe(false);
  });

  it("still scans other components and non-src files", () => {
    expect(shouldScan("src/components/Buttons/ModernCopyButton.tsx")).toBe(true);
    expect(shouldScan("scripts/x.ts")).toBe(false);
  });

  it("accepts Windows separators", () => {
    expect(shouldScan("src\\app\\x.tsx")).toBe(true);
    expect(shouldScan("src\\components\\ModernButton\\index.tsx")).toBe(false);
  });
});

describe("regressions / improvements", () => {
  it("fails a new file that imports a wrapped primitive", () => {
    expect(regressions({ "src/a.tsx": 1 }, {})).toEqual([expect.stringContaining("src/a.tsx")]);
  });

  it("does not fail a new file with count 0", () => {
    expect(regressions({ "src/a.tsx": 0 }, {})).toEqual([]);
  });

  it("fails a file whose count rose above its baseline", () => {
    const issues = regressions({ "src/a.tsx": 3 }, { "src/a.tsx": 2 });
    expect(issues).toHaveLength(1);
    expect(issues[0]).toContain("src/a.tsx");
  });

  it("passes a file whose count stayed the same", () => {
    expect(regressions({ "src/a.tsx": 2 }, { "src/a.tsx": 2 })).toEqual([]);
  });

  it("passes a count below baseline and reports it as an improvement", () => {
    expect(regressions({ "src/a.tsx": 1 }, { "src/a.tsx": 2 })).toEqual([]);
    expect(improvements({ "src/a.tsx": 1 }, { "src/a.tsx": 2 })).toEqual([
      expect.stringContaining("src/a.tsx"),
    ]);
  });

  it("reports a baseline file that no longer imports anything as an improvement", () => {
    expect(regressions({}, { "src/gone.tsx": 4 })).toEqual([]);
    expect(improvements({}, { "src/gone.tsx": 4 })).toHaveLength(1);
  });
});

describe("live repo scan", () => {
  it("calls run() against the committed baseline and expects code === 0", () => {
    const repoRoot = process.cwd();
    const baselinePath = join(repoRoot, "scripts", "mui-wrapped-baseline.json");
    const result = run({ rootDir: repoRoot, baselinePath, isUpdate: false });
    // A regression means a new raw MUI primitive import — use the Modern* wrapper;
    // do NOT run --update to hide it.
    expect(result.code).toBe(0);
  });

  it("detects a regression when a copied baseline has a lowered count (code === 1)", () => {
    const repoRoot = process.cwd();
    const tempDir = mkdtempSync(join(tmpdir(), "mui-wrapped-baseline-test-"));
    try {
      const committedBaseline = join(repoRoot, "scripts", "mui-wrapped-baseline.json");
      const copiedBaseline = join(tempDir, "mui-wrapped-baseline.json");
      cpSync(committedBaseline, copiedBaseline);

      // Lower one file's count by 1 in the copied baseline
      const baseline = JSON.parse(readFileSync(copiedBaseline, "utf8"));
      const firstFile = Object.keys(baseline)[0];
      if (firstFile && baseline[firstFile] > 0) {
        baseline[firstFile] -= 1;
        writeFileSync(copiedBaseline, JSON.stringify(baseline, null, 2) + "\n", "utf8");
      }

      const result = run({ rootDir: repoRoot, baselinePath: copiedBaseline, isUpdate: false });
      expect(result.code).toBe(1);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
