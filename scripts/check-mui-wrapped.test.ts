import { describe, expect, it } from "vitest";
import {
  improvements,
  regressions,
  shouldScan,
  wrappedImportNames,
  countWrapped,
} from "./check-mui-wrapped";

const count = (src: string) => countWrapped(src);

describe("wrappedImportNames / countWrapped", () => {
  it("counts a single-line named import", () => {
    expect(count('import { Box, Button } from "@mui/material";')).toBe(1);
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
