import { describe, it, expect } from "vitest";
import { findRawPrismaViolations, ALLOWLIST } from "./check-tenant-db-usage";

describe("findRawPrismaViolations", () => {
  it("flags a non-allowlisted file importing the raw client", () => {
    const v = findRawPrismaViolations([
      { path: "src/app/api/courses/route.ts", content: `import { prisma } from "@/lib/prisma";` },
    ]);
    expect(v).toEqual(["src/app/api/courses/route.ts"]);
  });

  it("allows every allowlisted file", () => {
    const files = ALLOWLIST.map((p) => ({
      path: p,
      content: `import { prisma } from "@/lib/prisma";`,
    }));
    expect(findRawPrismaViolations(files)).toEqual([]);
  });

  it("normalizes backslash paths before matching the allowlist", () => {
    const v = findRawPrismaViolations([
      { path: "src\\lib\\session-cache.ts", content: `import { prisma } from "@/lib/prisma";` },
    ]);
    expect(v).toEqual([]);
  });

  it("ignores files that don't import the raw client", () => {
    expect(
      findRawPrismaViolations([
        { path: "src/app/api/x/route.ts", content: `import { getTenantDb } from "@/lib/tenant/db";` },
      ]),
    ).toEqual([]);
  });
});
