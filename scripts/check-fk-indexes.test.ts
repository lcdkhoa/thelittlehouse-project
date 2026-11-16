import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findUnindexedForeignKeys, runFkIndexCheck } from "./check-fk-indexes";

function model(name: string, body: string): string {
  return `model ${name} {\n${body}\n}\n`;
}

const PARENT = model("Parent", "  id String @id");

describe("findUnindexedForeignKeys (D-455 F10)", () => {
  it("passes a foreign key that an @@index leads with", () => {
    const schema =
      PARENT +
      model(
        "Child",
        [
          "  id       String @id",
          "  parentId String",
          "  parent   Parent @relation(fields: [parentId], references: [id])",
          "  @@index([parentId])",
        ].join("\n"),
      );
    expect(findUnindexedForeignKeys(schema)).toEqual([]);
  });

  it("reports a foreign key with no index", () => {
    const schema =
      PARENT +
      model(
        "Child",
        [
          "  id       String @id",
          "  parentId String",
          "  parent   Parent @relation(fields: [parentId], references: [id])",
        ].join("\n"),
      );
    expect(findUnindexedForeignKeys(schema)).toEqual(["Child.parentId"]);
  });

  it("does not count a composite index whose FK column comes second", () => {
    const schema =
      PARENT +
      model(
        "Child",
        [
          "  id       String @id",
          "  otherId  String",
          "  parentId String",
          "  parent   Parent @relation(fields: [parentId], references: [id])",
          "  @@index([otherId, parentId])",
        ].join("\n"),
      );
    expect(findUnindexedForeignKeys(schema)).toEqual(["Child.parentId"]);
  });

  it("counts a single-field @unique on the FK column", () => {
    const schema =
      PARENT +
      model(
        "Child",
        [
          "  id       String @id",
          "  parentId String @unique",
          "  parent   Parent @relation(fields: [parentId], references: [id])",
        ].join("\n"),
      );
    expect(findUnindexedForeignKeys(schema)).toEqual([]);
  });

  it("matches a composite foreign key in order", () => {
    const relation = "  parent Parent @relation(fields: [a, b], references: [x, y])";
    const inOrder =
      model("Parent", "  x String\n  y String\n  @@id([x, y])") +
      model(
        "Child",
        ["  id String @id", "  a String", "  b String", relation, "  @@index([a, b])"].join("\n"),
      );
    const reversed =
      model("Parent", "  x String\n  y String\n  @@id([x, y])") +
      model(
        "Child",
        ["  id String @id", "  a String", "  b String", relation, "  @@index([b, a])"].join("\n"),
      );
    expect(findUnindexedForeignKeys(inOrder)).toEqual([]);
    expect(findUnindexedForeignKeys(reversed)).toEqual(["Child.a,b"]);
  });

  it("does not let an index on a different model satisfy the foreign key", () => {
    const schema =
      PARENT +
      model(
        "Child",
        [
          "  id       String @id",
          "  parentId String",
          "  parent   Parent @relation(fields: [parentId], references: [id])",
        ].join("\n"),
      ) +
      model("Other", "  id String @id\n  parentId String\n  @@index([parentId])");
    expect(findUnindexedForeignKeys(schema)).toEqual(["Child.parentId"]);
  });

  it("ignores the list side of a relation, which has no fields argument", () => {
    const schema =
      PARENT +
      model(
        "Child",
        "  id String @id\n  parentId String\n  parent Parent? @relation(fields: [parentId], references: [id])\n  @@index([parentId])",
      ) +
      model("Holder", "  id String @id\n  children Child[]");
    expect(findUnindexedForeignKeys(schema)).toEqual([]);
  });
});

describe("runFkIndexCheck", () => {
  it("returns exit code 1 and lists each violation when an FK is unindexed", () => {
    const schema =
      PARENT +
      model(
        "Child",
        [
          "  id       String @id",
          "  parentId String",
          "  parent   Parent @relation(fields: [parentId], references: [id])",
        ].join("\n"),
      );
    const result = runFkIndexCheck(schema);
    expect(result.code).toBe(1);
    expect(result.lines.join("\n")).toContain("Child.parentId");
  });

  it("returns exit code 0 when every FK is indexed", () => {
    const schema =
      PARENT +
      model(
        "Child",
        [
          "  id       String @id",
          "  parentId String",
          "  parent   Parent @relation(fields: [parentId], references: [id])",
          "  @@index([parentId])",
        ].join("\n"),
      );
    const result = runFkIndexCheck(schema);
    expect(result.code).toBe(0);
    expect(result.violations).toEqual([]);
  });
});

describe("CRLF schemas (D-455 R2-5)", () => {
  it("reports an unindexed FK whose field line has a trailing comment naming @unique", () => {
    const lf =
      PARENT +
      model(
        "Child",
        [
          "  id       String @id",
          "  courseId String // was @unique once",
          "  course   Parent @relation(fields: [courseId], references: [id])",
        ].join("\n"),
      );
    const crlf = lf.replace(/\n/g, "\r\n");
    expect(crlf).toContain("\r\n");
    expect(findUnindexedForeignKeys(crlf)).toEqual(["Child.courseId"]);
  });
});

describe("the real prisma/schema.prisma (D-455 F10 / R6)", () => {
  it("has no foreign key without an index that leads with its columns", () => {
    const schema = readFileSync(new URL("../prisma/schema.prisma", import.meta.url), "utf8");
    expect(findUnindexedForeignKeys(schema)).toEqual([]);
  });
});
