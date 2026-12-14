import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

export interface ZodNameCollision {
  name: string;
  files: string[];
}

function leftmostIdentifier(expr: ts.Expression): string | null {
  let cur: ts.Expression = expr;
  while (true) {
    if (
      ts.isCallExpression(cur) ||
      ts.isPropertyAccessExpression(cur) ||
      ts.isParenthesizedExpression(cur)
    ) {
      cur = cur.expression;
    } else {
      break;
    }
  }
  return ts.isIdentifier(cur) ? cur.text : null;
}

export function findZodNameCollisions(
  files: readonly { path: string; source: string }[],
): ZodNameCollision[] {
  const byName = new Map<string, Set<string>>();

  for (const file of files) {
    const sf = ts.createSourceFile(file.path, file.source, ts.ScriptTarget.Latest, true);
    for (const stmt of sf.statements) {
      if (!ts.isVariableStatement(stmt)) continue;
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name) || !decl.initializer) continue;
        const isZod = leftmostIdentifier(decl.initializer) === "z";
        const isSchemaNamed = decl.name.text.endsWith("Schema");
        if (!isZod && !isSchemaNamed) continue;
        let set = byName.get(decl.name.text);
        if (!set) {
          set = new Set();
          byName.set(decl.name.text, set);
        }
        set.add(file.path);
      }
    }
  }

  const collisions: ZodNameCollision[] = [];
  for (const [name, fileSet] of byName) {
    if (fileSet.size > 1) {
      collisions.push({ name, files: [...fileSet].sort((a, b) => a.localeCompare(b)) });
    }
  }
  collisions.sort((a, b) => a.name.localeCompare(b.name));
  return collisions;
}

function walkSortedTsFiles(dir: string, repoRoot: string, out: string[]): void {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSortedTsFiles(full, repoRoot, out);
    } else if (entry.isFile() && /\.tsx?$/.test(entry.name)) {
      const rel = path.relative(repoRoot, full).split(path.sep).join("/");
      out.push(rel);
    }
  }
}

export function assertNoZodNameCollisions(repoRoot: string): void {
  const configPath = path.join(repoRoot, "openapi-gen.config.json");
  if (!fs.existsSync(configPath)) {
    throw new Error(`Missing openapi-gen.config.json at ${configPath}`);
  }
  const config = JSON.parse(fs.readFileSync(configPath, "utf8")) as {
    schemaDir?: string | string[];
  };
  const schemaDirs = Array.isArray(config.schemaDir)
    ? config.schemaDir
    : typeof config.schemaDir === "string"
      ? [config.schemaDir]
      : [];
  const relPaths: string[] = [];
  for (const dir of schemaDirs) {
    walkSortedTsFiles(path.join(repoRoot, dir), repoRoot, relPaths);
  }
  const uniquePaths = [...new Set(relPaths)].sort((a, b) => a.localeCompare(b));
  if (uniquePaths.length === 0) {
    throw new Error(`Zero .ts/.tsx files scanned under schemaDir (${schemaDirs.join(", ")})`);
  }
  const files = uniquePaths.map((rel) => ({
    path: rel,
    source: fs.readFileSync(path.join(repoRoot, rel), "utf8"),
  }));
  const collisions = findZodNameCollisions(files);
  if (collisions.length > 0) {
    const lines = collisions.map((c) => `  ${c.name}: ${c.files.join(", ")}`);
    throw new Error(`Duplicate zod schema names under schemaDir:\n${lines.join("\n")}`);
  }
}
