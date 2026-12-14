import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { GUARD_CATALOG, ROUTE_ANNOTATIONS, validateAnnotations } from "./api-guards";
import { listRouteHandlers } from "./route-files";

function getExportedNames(modulePath: string, repoRoot: string): Set<string> {
  const rel = modulePath.replace(/^@\//, "src/");
  const candidates = [
    path.join(repoRoot, `${rel}.ts`),
    path.join(repoRoot, `${rel}.tsx`),
    path.join(repoRoot, rel, "index.ts"),
    path.join(repoRoot, rel, "index.tsx"),
  ];
  const filePath = candidates.find((c) => fs.existsSync(c));
  if (!filePath) {
    throw new Error(`Module not found for ${modulePath} (tried ${candidates.join(", ")})`);
  }

  const source = fs.readFileSync(filePath, "utf8");
  const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true);
  const exported = new Set<string>();

  for (const stmt of sf.statements) {
    const modifiers = ts.canHaveModifiers(stmt) ? ts.getModifiers(stmt) : undefined;
    const isExported = Boolean(modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));

    if (isExported && ts.isFunctionDeclaration(stmt) && stmt.name) {
      exported.add(stmt.name.text);
    } else if (isExported && ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) {
          exported.add(decl.name.text);
        }
      }
    } else if (
      ts.isExportDeclaration(stmt) &&
      stmt.exportClause &&
      ts.isNamedExports(stmt.exportClause)
    ) {
      for (const el of stmt.exportClause.elements) {
        exported.add(el.name.text);
      }
    }
  }

  return exported;
}

describe("GUARD_CATALOG", () => {
  it("every catalog entry is exported by its module", () => {
    const root = process.cwd();
    const cache = new Map<string, Set<string>>();

    for (const entry of GUARD_CATALOG) {
      let names = cache.get(entry.module);
      if (!names) {
        names = getExportedNames(entry.module, root);
        cache.set(entry.module, names);
      }
      expect(
        names.has(entry.name),
        `Catalog entry "${entry.name}" is not exported by "${entry.module}"`,
      ).toBe(true);
    }
  });

  it("gates declare enforcesAuth", () => {
    for (const entry of GUARD_CATALOG) {
      if (entry.kind === "gate") {
        expect(
          entry.enforcesAuth !== undefined,
          `Gate "${entry.name}" must declare enforcesAuth`,
        ).toBe(true);
      }
    }
  });

  it("gates declare returns", () => {
    for (const entry of GUARD_CATALOG) {
      if (entry.kind === "gate") {
        expect(entry.returns !== undefined, `Gate "${entry.name}" must declare returns`).toBe(true);
      }
    }
  });

  it("names are unique", () => {
    const seen = new Set<string>();
    for (const entry of GUARD_CATALOG) {
      expect(seen.has(entry.name), `Duplicate catalog name "${entry.name}"`).toBe(false);
      seen.add(entry.name);
    }
  });
});

describe("ROUTE_ANNOTATIONS", () => {
  it("every annotation targets a real handler", () => {
    const handlers = listRouteHandlers(process.cwd());
    expect(validateAnnotations(ROUTE_ANNOTATIONS, handlers)).toEqual([]);
  });

  it("rejects an annotation targeting a non-existent handler", () => {
    const handlers = listRouteHandlers(process.cwd());
    const errors = validateAnnotations(
      [{ path: "/api/nope", method: "GET", kind: "public", reason: "fake" }],
      handlers,
    );
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]).toContain("/api/nope");
  });
});
