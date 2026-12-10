import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { METHOD_ORDER, type HttpMethod, type RouteHandler } from "./types";

export const BETTER_AUTH_ROUTE = "src/app/api/auth/[...all]/route.ts";

const METHOD_SET = new Set<string>(METHOD_ORDER);

function hasExportModifier(node: ts.Node): boolean {
  const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return Boolean(modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
}

export function routePathFromFile(file: string): string {
  const normalized = file.replace(/\\/g, "/");
  const withoutPrefix = normalized.replace(/^src\/app\/api\/?/, "");
  const withoutSuffix = withoutPrefix.replace(/\/?route\.ts$/, "");
  if (!withoutSuffix) return "/api";

  const segments: string[] = [];
  for (const seg of withoutSuffix.split("/")) {
    if (!seg) continue;
    if (/^\(.+\)$/.test(seg)) continue;
    const catchAll = seg.match(/^\[\.\.\.(.+)\]$/);
    if (catchAll) {
      segments.push(`{${catchAll[1]}}`);
      continue;
    }
    const dynamic = seg.match(/^\[(.+)\]$/);
    if (dynamic) {
      segments.push(`{${dynamic[1]}}`);
      continue;
    }
    segments.push(seg);
  }

  return segments.length === 0 ? "/api" : `/api/${segments.join("/")}`;
}

export function findHandlerExports(file: string, source: string): RouteHandler[] {
  const normalizedFile = file.replace(/\\/g, "/");
  const routePath = routePathFromFile(normalizedFile);
  const sf = ts.createSourceFile(normalizedFile, source, ts.ScriptTarget.Latest, true);
  const handlers: RouteHandler[] = [];

  for (const stmt of sf.statements) {
    if (!hasExportModifier(stmt)) continue;

    if (ts.isFunctionDeclaration(stmt) && stmt.name && METHOD_SET.has(stmt.name.text)) {
      handlers.push({
        file: normalizedFile,
        path: routePath,
        method: stmt.name.text as HttpMethod,
        exportForm: "function",
      });
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && METHOD_SET.has(decl.name.text) && decl.initializer) {
          handlers.push({
            file: normalizedFile,
            path: routePath,
            method: decl.name.text as HttpMethod,
            exportForm: "const",
          });
        }
      }
    }
  }

  return handlers;
}

function walkRouteFiles(dir: string, repoRoot: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;

  const entries = fs.readdirSync(dir, { withFileTypes: true });
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkRouteFiles(full, repoRoot));
    } else if (entry.isFile() && entry.name === "route.ts") {
      results.push(path.relative(repoRoot, full).replace(/\\/g, "/"));
    }
  }
  return results;
}

export function listRouteHandlers(repoRoot: string): RouteHandler[] {
  const apiDir = path.join(repoRoot, "src/app/api");
  const files = walkRouteFiles(apiDir, repoRoot).filter((f) => f !== BETTER_AUTH_ROUTE);
  const all: RouteHandler[] = [];

  for (const relFile of files) {
    const source = fs.readFileSync(path.join(repoRoot, relFile), "utf8");
    all.push(...findHandlerExports(relFile, source));
  }

  all.sort((a, b) => {
    if (a.path !== b.path) return a.path < b.path ? -1 : 1;
    return METHOD_ORDER.indexOf(a.method) - METHOD_ORDER.indexOf(b.method);
  });

  return all;
}
