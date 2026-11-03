import { describe, expect, it } from "vitest";
import { todayEn } from "./en";

describe("todayEn dictionary", () => {
  it("contains all required translation strings", () => {
    expect(todayEn.toGradeHeadline).toContain("{count}");
    expect(todayEn.gradeAction).toContain("{count}");
    expect(todayEn.sections.toGrade).toBe("To grade");
    expect(todayEn.sections.live).toBe("Live sessions");
  });
});
