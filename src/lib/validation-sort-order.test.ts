import { describe, expect, it } from "vitest";
import { lessonCreateSchema, moduleCreateSchema, sectionCreateSchema } from "@/lib/validation";

type SortOrderSchema = {
  safeParse: (data: unknown) => { success: boolean };
};

const cases: Array<[number, boolean]> = [
  [-1, false],
  [10000, false],
  [0, true],
  [9999, true],
  [1.5, false],
];

const schemas: Array<[string, SortOrderSchema]> = [
  ["moduleCreateSchema", moduleCreateSchema],
  ["sectionCreateSchema", sectionCreateSchema],
  ["lessonCreateSchema", lessonCreateSchema],
];

describe.each(schemas)("%s sortOrder bounds", (_name, schema) => {
  it.each(cases)("sortOrder %s → accepted=%s", (sortOrder, accepted) => {
    expect(schema.safeParse({ title: "T", sortOrder }).success).toBe(accepted);
  });
});
