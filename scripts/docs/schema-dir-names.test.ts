import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const OBJECT_PROTO_NAMES = new Set(Object.getOwnPropertyNames(Object.prototype));

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkTsFiles(full));
    } else if (entry.isFile() && (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx"))) {
      out.push(full);
    }
  }
  return out;
}

function collectTopLevelNames(file: string, source: string): string[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const names: string[] = [];
  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      names.push(stmt.name.text);
    } else if (ts.isClassDeclaration(stmt) && stmt.name) {
      names.push(stmt.name.text);
    } else if (ts.isInterfaceDeclaration(stmt)) {
      names.push(stmt.name.text);
    } else if (ts.isTypeAliasDeclaration(stmt)) {
      names.push(stmt.name.text);
    } else if (ts.isEnumDeclaration(stmt)) {
      names.push(stmt.name.text);
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) {
          names.push(decl.name.text);
        }
      }
    }
  }
  return names;
}

describe("schemaDir top-level names", () => {
  it("no top-level name in schemaDir collides with Object.prototype", () => {
    const root = process.cwd();
    const files = [
      ...walkTsFiles(path.join(root, "src/lib")),
      ...walkTsFiles(path.join(root, "src/app/api")),
    ];
    const collisions: string[] = [];
    for (const f of files) {
      const src = fs.readFileSync(f, "utf8");
      for (const name of collectTopLevelNames(f, src)) {
        if (OBJECT_PROTO_NAMES.has(name)) {
          collisions.push(`${path.relative(root, f).replace(/\\/g, "/")}:${name}`);
        }
      }
    }
    expect(collisions).toEqual([]);
  });
});
