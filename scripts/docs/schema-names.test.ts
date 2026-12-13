import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { assertNoZodNameCollisions, findZodNameCollisions } from "./schema-names";

describe("findZodNameCollisions", () => {
  it("reports a collision when two files declare top-level const bodySchema = z.object({})", () => {
    const result = findZodNameCollisions([
      { path: "src/app/api/b/route.ts", source: "const bodySchema = z.object({});" },
      {
        path: "src/app/api/a/route.ts",
        source: "const bodySchema = z.object({ id: z.string() });",
      },
    ]);
    expect(result).toEqual([
      {
        name: "bodySchema",
        files: ["src/app/api/a/route.ts", "src/app/api/b/route.ts"],
      },
    ]);
  });

  it("ignores non-zod initializers with the same name (without Schema suffix)", () => {
    const result = findZodNameCollisions([
      { path: "src/app/api/a/route.ts", source: "const config = z.object({});" },
      { path: "src/app/api/b/route.ts", source: "const config = { a: 1 };" },
    ]);
    expect(result).toEqual([]);
  });

  it("ignores declarations inside a function body", () => {
    const result = findZodNameCollisions([
      {
        path: "src/app/api/a/route.ts",
        source: "export function POST() { const bodySchema = z.object({}); }",
      },
      {
        path: "src/app/api/b/route.ts",
        source: "export function POST() { const bodySchema = z.object({}); }",
      },
    ]);
    expect(result).toEqual([]);
  });

  it("counts multi-line chained zod initializers", () => {
    const result = findZodNameCollisions([
      {
        path: "src/app/api/a/route.ts",
        source: "const s =\n  z\n    .object({})\n    .strict();",
      },
      {
        path: "src/app/api/b/route.ts",
        source: "let s = z.string();",
      },
    ]);
    expect(result).toEqual([
      {
        name: "s",
        files: ["src/app/api/a/route.ts", "src/app/api/b/route.ts"],
      },
    ]);
  });

  it("counts exported top-level const declarations", () => {
    const result = findZodNameCollisions([
      { path: "src/lib/a.ts", source: "export const mySchema = z.object({});" },
      { path: "src/lib/b.ts", source: "export const mySchema = z.string();" },
    ]);
    expect(result).toEqual([
      {
        name: "mySchema",
        files: ["src/lib/a.ts", "src/lib/b.ts"],
      },
    ]);
  });

  it("counts top-level declarations whose name ends with Schema regardless of initializer", () => {
    const result = findZodNameCollisions([
      { path: "src/lib/a.ts", source: "const fooUpdateSchema = base.partial();" },
      { path: "src/lib/b.ts", source: "const fooUpdateSchema = other.pick({ a: true });" },
    ]);
    expect(result).toEqual([
      {
        name: "fooUpdateSchema",
        files: ["src/lib/a.ts", "src/lib/b.ts"],
      },
    ]);
  });

  it("counts top-level var declarations", () => {
    const result = findZodNameCollisions([
      { path: "src/lib/a.ts", source: "var barSchema = z.object({});" },
      { path: "src/lib/b.ts", source: "var barSchema = z.object({ id: z.string() });" },
    ]);
    expect(result).toEqual([
      {
        name: "barSchema",
        files: ["src/lib/a.ts", "src/lib/b.ts"],
      },
    ]);
  });

  it("ignores non-zod top-level declarations without Schema suffix", () => {
    const result = findZodNameCollisions([
      { path: "src/lib/a.ts", source: "const helper = makeThing();" },
      { path: "src/lib/b.ts", source: "const helper = makeThing();" },
    ]);
    expect(result).toEqual([]);
  });
});

describe("assertNoZodNameCollisions", () => {
  it("throws when openapi-gen.config.json is missing", () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "lh-schema-missing-"));
    try {
      expect(() => assertNoZodNameCollisions(tmpBase)).toThrow(/openapi-gen\.config\.json/);
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  it("accepts schemaDir as a single string", () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "lh-schema-str-"));
    try {
      fs.writeFileSync(
        path.join(tmpBase, "openapi-gen.config.json"),
        JSON.stringify({ schemaDir: "src/lib" }),
      );
      fs.mkdirSync(path.join(tmpBase, "src/lib"), { recursive: true });
      fs.writeFileSync(path.join(tmpBase, "src/lib/a.ts"), "const aSchema = z.object({});\n");
      expect(() => assertNoZodNameCollisions(tmpBase)).not.toThrow();
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  it("throws when zero files were scanned under schemaDir", () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "lh-schema-empty-"));
    try {
      fs.writeFileSync(
        path.join(tmpBase, "openapi-gen.config.json"),
        JSON.stringify({ schemaDir: ["src/empty"] }),
      );
      fs.mkdirSync(path.join(tmpBase, "src/empty"), { recursive: true });
      expect(() => assertNoZodNameCollisions(tmpBase)).toThrow(/zero|no .*files/i);
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });
});
