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

function extractGenerateMetadata(source: string): string | null {
  const start = source.indexOf("export async function generateMetadata");
  if (start === -1) return null;
  const lines = source.slice(start).split("\n");
  const block: string[] = [];
  for (const line of lines) {
    block.push(line);
    if (line.trimEnd() === "}" && block.length > 1) break;
  }
  return block.join("\n");
}

const pageFiles = collectPageFiles(ADMIN_DIR);

const serverPagePaths = pageFiles
  .filter((file) => {
    const source = readFileSync(file, "utf8").trimStart();
    return !(source.startsWith('"use client"') || source.startsWith("'use client'"));
  })
  .map((file) => path.relative(process.cwd(), file));

const metadataPagePaths = serverPagePaths.filter((relPath) => {
  const source = readFileSync(path.join(process.cwd(), relPath), "utf8");
  return source.includes("export async function generateMetadata");
});

describe("admin server pages guard themselves", () => {
  it("walks at least 15 server pages so an empty walk fails loudly", () => {
    expect(serverPagePaths.length).toBeGreaterThanOrEqual(15);
  });

  it.each(serverPagePaths)("%s imports requireAdminPage and awaits it", (relPath) => {
    const source = readFileSync(path.join(process.cwd(), relPath), "utf8");
    expect(source).toContain('from "@/lib/admin-page-guard"');
    expect(source).toMatch(/await\s+requireAdminPage\(\)/);
  });

  it("finds at least 2 admin server pages with generateMetadata", () => {
    expect(metadataPagePaths.length).toBeGreaterThanOrEqual(2);
  });

  it.each(metadataPagePaths)("%s guards generateMetadata when it queries prisma", (relPath) => {
    const source = readFileSync(path.join(process.cwd(), relPath), "utf8");
    const metadataSource = extractGenerateMetadata(source);
    expect(metadataSource).not.toBeNull();
    if (metadataSource?.includes("prisma")) {
      expect(metadataSource).toMatch(/await\s+requireAdminPage\(\)|await\s+isAdminPageViewer\(\)/);
    }
  });

  it("extracts only the generateMetadata body even on a CRLF checkout", () => {
    const source = [
      "export async function generateMetadata(): Promise<Metadata> {",
      "  return {};",
      "}",
      "",
      "export default async function Page() {",
      "  await requireAdminPage();",
      "  return null;",
      "}",
    ].join("\r\n");
    const metadataSource = extractGenerateMetadata(source);
    expect(metadataSource).not.toBeNull();
    expect(metadataSource).not.toContain("requireAdminPage");
  });
});
