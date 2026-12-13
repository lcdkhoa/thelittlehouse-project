import { describe, expect, it } from "vitest";
import { findZodNameCollisions } from "./schema-names";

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

  it("ignores non-zod initializers with the same name", () => {
    const result = findZodNameCollisions([
      { path: "src/app/api/a/route.ts", source: "const bodySchema = z.object({});" },
      { path: "src/app/api/b/route.ts", source: "const bodySchema = { a: 1 };" },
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
});
