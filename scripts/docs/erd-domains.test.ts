import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { ERD_DOMAINS } from "./erd-domains";
import { parsePrismaSchema } from "./prisma-parse";

describe("ERD_DOMAINS", () => {
  it("every model has exactly one domain", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "prisma/schema.prisma"), "utf8");
    const schema = parsePrismaSchema(src);
    const schemaModels = new Set(schema.models.map((m) => m.name));

    const seen = new Set<string>();
    const duplicates: string[] = [];
    for (const models of Object.values(ERD_DOMAINS)) {
      for (const m of models) {
        if (seen.has(m)) duplicates.push(m);
        seen.add(m);
      }
    }

    expect(duplicates).toEqual([]);
    const missing = [...schemaModels].filter((m) => !seen.has(m));
    const unknown = [...seen].filter((m) => !schemaModels.has(m));
    expect(missing).toEqual([]);
    expect(unknown).toEqual([]);
  });
});
