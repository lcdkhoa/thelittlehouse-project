import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Structural guard: every server-rendered admin page must re-check admin itself.
// The admin layout's AuthGuard is not enough because Next.js partial rendering
// can render only the page segment for a crafted RSC request.
const ADMIN_DIR = path.join(process.cwd(), "src/app/admin");

function collectPageFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      found.push(...collectPageFiles(full));
    } else if (entry === "page.tsx") {
      found.push(full);
    }
  }
  return found;
}

const pageFiles = collectPageFiles(ADMIN_DIR);

const serverPagePaths = pageFiles
  .filter((file) => {
    const source = readFileSync(file, "utf8").trimStart();
    return !(source.startsWith('"use client"') || source.startsWith("'use client'"));
  })
  .map((file) => path.relative(process.cwd(), file));

describe("admin server pages guard themselves", () => {
  it("walks at least 15 server pages so an empty walk fails loudly", () => {
    expect(serverPagePaths.length).toBeGreaterThanOrEqual(15);
  });

  it.each(serverPagePaths)("%s imports requireAdminPage and awaits it", (relPath) => {
    const source = readFileSync(path.join(process.cwd(), relPath), "utf8");
    expect(source).toContain('from "@/lib/admin-page-guard"');
    expect(source).toMatch(/await\s+requireAdminPage\(\)/);
  });
});
