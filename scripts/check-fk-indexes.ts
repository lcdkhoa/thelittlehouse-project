/**
 * Fails when a relation's foreign key has no index led by its columns (D-455 F10).
 *
 * Postgres does not index foreign keys by itself, so a cascade delete on an unindexed
 * child table scans the whole table. This reads `prisma/schema.prisma` as text, without
 * Prisma internals, and checks each `@relation(fields: [...])`:
 *   - a model-level `@@index`, `@@unique` or `@@id` whose leading columns equal the FK
 *     columns in order, or
 *   - a single-field `@unique` / `@id` on that column.
 * A composite index with the FK column second does not count.
 *
 * Run: `npm run test:fk-indexes`. Exit 1 when any FK is unindexed.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

interface ModelInfo {
  name: string;
  /** Foreign keys: the `fields:` list of each relation that has one. */
  foreignKeys: string[][];
  /** Every index as its column list: @@index, @@unique, @@id and single-field @unique / @id. */
  indexes: string[][];
}

function splitColumns(list: string): string[] {
  return list
    .split(",")
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
}

function stripLineComment(line: string): string {
  return line.replace(/\s\/\/.*$/, "");
}

function parseModel(name: string, body: string): ModelInfo {
  const foreignKeys: string[][] = [];
  const indexes: string[][] = [];

  for (const raw of body.split("\n")) {
    // A CRLF schema leaves "\r" at the end of each line; "." never matches it, so drop it first.
    const line = stripLineComment(raw.replace(/\r$/, "")).trim();
    if (line === "") continue;

    // Model-level index: @@index([a, b]), @@unique([a, b]), @@id([a, b]), with or without `fields:`.
    const block = /^@@(?:index|unique|id)\(\s*(?:fields:\s*)?\[([^\]]*)\]/.exec(line);
    if (block) {
      indexes.push(splitColumns(block[1]));
      continue;
    }

    // Field line: `name Type ...`. Relation fields carry `@relation(fields: [...])`.
    const field = /^(\w+)\s+\S+/.exec(line);
    if (!field) continue;
    const column = field[1];

    const relation = /@relation\([^)]*?fields:\s*\[([^\]]*)\]/.exec(line);
    if (relation) foreignKeys.push(splitColumns(relation[1]));

    if (/@(unique|id)\b/.test(line) && !line.startsWith("@@")) indexes.push([column]);
  }

  return { name, foreignKeys, indexes };
}

function isLedBy(index: string[], fk: string[]): boolean {
  return index.length >= fk.length && fk.every((column, i) => index[i] === column);
}

/** Returns `Model.field` (composite FK: `Model.a,b`) for each foreign key with no index. */
export function findUnindexedForeignKeys(schema: string): string[] {
  const modelPattern = /^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm;
  const violations: string[] = [];

  for (const match of schema.matchAll(modelPattern)) {
    const model = parseModel(match[1], match[2]);
    for (const fk of model.foreignKeys) {
      const indexed = model.indexes.some((index) => isLedBy(index, fk));
      if (!indexed) violations.push(`${model.name}.${fk.join(",")}`);
    }
  }
  return violations;
}

export interface FkIndexCheckResult {
  code: 0 | 1;
  violations: string[];
  lines: string[];
}

/** Pure runner for tests and for `main`: no process exit, no file access. */
export function runFkIndexCheck(schema: string): FkIndexCheckResult {
  const violations = findUnindexedForeignKeys(schema);
  if (violations.length === 0) {
    return { code: 0, violations, lines: ["[check:fk-indexes] Mọi foreign key đều có index."] };
  }
  const lines = [
    `[check:fk-indexes] ${violations.length} foreign key chưa có index dẫn đầu:`,
    ...violations.map((v) => `  - ${v}`),
  ];
  return { code: 1, violations, lines };
}

function main(): void {
  const path = resolve(process.cwd(), "prisma/schema.prisma");
  const result = runFkIndexCheck(readFileSync(path, "utf8"));
  for (const line of result.lines) console.log(line);
  process.exit(result.code);
}

// Chỉ chạy khi được gọi trực tiếp — import từ test KHÔNG được thoát tiến trình.
if (process.argv[1]?.replace(/\\/g, "/").includes("scripts/check-fk-indexes")) main();
