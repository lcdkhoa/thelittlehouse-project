import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parsePrismaSchema } from "./prisma-parse";

describe("parsePrismaSchema", () => {
  it("parses models, fields, relations, @@map, enums, comments, and CRLF", () => {
    const src = [
      "// Top comment",
      "enum Role {",
      "  admin",
      "  teacher",
      "}",
      "",
      "/// Doc comment",
      "model A {",
      "  id String @id",
      "  bs B[]",
      '  @@map("a_table")',
      '  @@schema("x")',
      "}",
      "",
      "model B {",
      "  id String @id",
      "  aId String",
      "  a A @relation(fields: [aId], references: [id], onDelete: Cascade)",
      "  code String @unique",
      "}",
    ].join("\r\n");

    const schema = parsePrismaSchema(src);
    expect(schema.enums).toEqual([{ name: "Role", values: ["admin", "teacher"] }]);
    expect(schema.models).toHaveLength(2);

    const a = schema.models[0];
    expect(a.name).toBe("A");
    expect(a.table).toBe("a_table");
    expect(a.fields).toEqual([
      { name: "id", type: "String", list: false, optional: false, id: true, unique: false },
      { name: "bs", type: "B", list: true, optional: false, id: false, unique: false },
    ]);

    const b = schema.models[1];
    expect(b.name).toBe("B");
    expect(b.table).toBeUndefined();
    expect(b.fields.find((f) => f.name === "a")?.relation).toEqual({
      model: "A",
      fields: ["aId"],
      references: ["id"],
    });
    expect(b.fields.find((f) => f.name === "code")?.unique).toBe(true);
  });

  it("parses all 66 models from real prisma/schema.prisma", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "prisma/schema.prisma"), "utf8");
    const schema = parsePrismaSchema(src);
    expect(schema.models).toHaveLength(66);
  });
});
