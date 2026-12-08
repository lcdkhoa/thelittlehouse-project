import { describe, expect, it } from "vitest";
import { en } from "./messages/en";
import { vi } from "./messages/vi";
import {
  courseUpdateSchema,
  lessonUpdateSchema,
  moduleUpdateSchema,
  sectionUpdateSchema,
} from "@/lib/validation";

function shapeKeys(schema: unknown): string[] {
  let cur = schema as { shape?: Record<string, unknown>; _def?: { schema?: unknown } };
  while (cur && !cur.shape && cur._def?.schema) {
    cur = cur._def.schema as typeof cur;
  }
  const keys = cur?.shape ? Object.keys(cur.shape) : [];
  expect(keys.length).toBeGreaterThan(0);
  return keys;
}

describe("teach.editLog.fields i18n coverage (F7)", () => {
  it("covers every field from course/module/section/lesson/attachment schemas and fixed keys in vi and en", () => {
    const expected = new Set<string>([
      ...shapeKeys(courseUpdateSchema),
      ...shapeKeys(moduleUpdateSchema),
      ...shapeKeys(sectionUpdateSchema),
      ...shapeKeys(lessonUpdateSchema),
      "name",
      "lessonId",
      "sortOrder",
      "shareToken",
      "certificate",
      "proctor",
    ]);

    const viFields = vi.teach.editLog.fields as Record<string, string>;
    const enFields = en.teach.editLog.fields as Record<string, string>;

    const missingVi = [...expected].filter((k) => !viFields[k]);
    const missingEn = [...expected].filter((k) => !enFields[k]);

    expect(missingVi).toEqual([]);
    expect(missingEn).toEqual([]);
  });
});
