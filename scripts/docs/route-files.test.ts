import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  BETTER_AUTH_ROUTE,
  findHandlerExports,
  listRouteHandlers,
  routePathFromFile,
} from "./route-files";

function walkRouteFiles(dir: string, root: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkRouteFiles(full, root));
    } else if (entry.isFile() && entry.name === "route.ts") {
      out.push(path.relative(root, full).replace(/\\/g, "/"));
    }
  }
  return out;
}

describe("routePathFromFile", () => {
  it("converts dynamic segments, nested paths, catch-all, and drops route groups", () => {
    expect(routePathFromFile("src/app/api/modules/[id]/route.ts")).toBe("/api/modules/{id}");
    expect(routePathFromFile("src/app/api/lessons/[id]/quiz/submit/route.ts")).toBe(
      "/api/lessons/{id}/quiz/submit",
    );
    expect(routePathFromFile("src/app/api/(group)/x/route.ts")).toBe("/api/x");
    expect(routePathFromFile("src/app/api/auth/[...all]/route.ts")).toBe("/api/auth/{all}");
  });
});

describe("findHandlerExports", () => {
  it("finds both export forms", () => {
    const src = `
      export async function GET() { return new Response(); }
      export const POST = withFeature(K, async () => new Response());
    `;
    const handlers = findHandlerExports("src/app/api/test/route.ts", src);
    expect(handlers.map((h) => h.method)).toEqual(["GET", "POST"]);
    expect(handlers.map((h) => h.exportForm)).toEqual(["function", "const"]);
    expect(handlers[0].path).toBe("/api/test");
  });

  it("ignores non-method exports", () => {
    const src = `
      export const runtime = "nodejs";
      export const dynamic = "force-dynamic";
      export const maxDuration = 60;
      export const revalidate = 0;
      export function GET() { return new Response(); }
    `;
    const handlers = findHandlerExports("src/app/api/test/route.ts", src);
    expect(handlers).toHaveLength(1);
    expect(handlers[0].method).toBe("GET");
    expect(handlers[0].exportForm).toBe("function");
  });
});

describe("listRouteHandlers (real repo)", () => {
  it("matches regex count of handler exports across all non-Better-Auth routes and is > 200", () => {
    const root = process.cwd();
    const handlers = listRouteHandlers(root);
    expect(handlers.length).toBeGreaterThan(200);
    expect(handlers.some((h) => h.file === BETTER_AUTH_ROUTE)).toBe(false);

    const apiDir = path.join(root, "src/app/api");
    const files = walkRouteFiles(apiDir, root).filter((f) => f !== BETTER_AUTH_ROUTE);
    let regexCount = 0;
    const re =
      /export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b|export\s+const\s+(GET|POST|PUT|PATCH|DELETE)\s*=/g;
    for (const f of files) {
      const text = fs.readFileSync(path.join(root, f), "utf8");
      const matches = text.match(re);
      if (matches) regexCount += matches.length;
    }
    expect(handlers.length).toBe(regexCount);
  });
});
