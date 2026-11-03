import { describe, expect, it } from "vitest";
import { todayVi } from "./vi";

describe("todayVi dictionary", () => {
  it("contains all required translation strings", () => {
    expect(todayVi.toGradeHeadline).toContain("{count}");
    expect(todayVi.gradeAction).toContain("{count}");
    expect(todayVi.sections.toGrade).toBe("Chờ chấm");
    expect(todayVi.sections.live).toBe("Buổi học trực tiếp");
  });
});
