/**
 * Raw-prisma allowlist guard (multi-tenancy P1c, D-C4).
 *
 * Fails if any source file OUTSIDE the allowlist imports the raw `@/lib/prisma`
 * client. Request-scoped code must go through `getTenantDb()` so the tenant
 * extension auto-scopes every query; only auth-infrastructure that runs outside
 * a request tenant context (Better Auth adapter/hooks, session cache, the
 * resolver itself) and the client modules themselves may import raw prisma.
 *
 * Doubles as the P1c burn-down tracker: the violation count drops to 0 as the
 * sweep routes each file through getTenantDb().
 *
 * Enumerates tracked source files via `git ls-files` (matches the pattern used
 * by scripts/check-new-files-have-tests.ts — no glob dependency).
 */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

/** Files permitted to import the raw `@/lib/prisma` client (D-C4). */
export const ALLOWLIST = [
  "src/lib/prisma.ts",
  "src/lib/tenant/resolve.ts",
  "src/lib/tenant/db.ts",
  "src/lib/auth-server.ts",
  "src/lib/session-cache.ts",
];

const RAW_IMPORT = /from\s+["']@\/lib\/prisma["']/;

function toPosix(p: string): string {
  return p.replace(/\\/g, "/");
}

export function findRawPrismaViolations(files: { path: string; content: string }[]): string[] {
  const allow = new Set(ALLOWLIST.map(toPosix));
  return files
    .filter((f) => RAW_IMPORT.test(f.content) && !allow.has(toPosix(f.path)))
    .map((f) => toPosix(f.path))
    .sort();
}

function listSourceFiles(): string[] {
  const out = execSync('git ls-files "src/*.ts" "src/*.tsx" "src/**/*.ts" "src/**/*.tsx"', {
    encoding: "utf8",
  });
  return out
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((p) => !/\.test\.tsx?$/.test(p));
}

function main() {
  const files = listSourceFiles().map((path) => ({ path, content: readFileSync(path, "utf8") }));
  const violations = findRawPrismaViolations(files);
  if (violations.length) {
    console.error(`tenant-db guard: raw @/lib/prisma import outside allowlist (${violations.length}):`);
    for (const v of violations) console.error(`  ${v}`);
    process.exit(1);
  }
  console.log("tenant-db guard: OK (no raw prisma imports outside allowlist)");
}

if (process.argv[1]?.endsWith("check-tenant-db-usage.ts")) main();
