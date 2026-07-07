import { describe, expect, it } from "vitest";
import { computeCourseProgress } from "./course-progress";

const modules = [
  { lessons: [{ id: "l1" }, { id: "l2" }] },
  { lessons: [{ id: "l3" }, { id: "l4" }] },
];

describe("computeCourseProgress", () => {
  it("returns all-zero for an empty course", () => {
    expect(computeCourseProgress([], new Set())).toEqual({ total: 0, completed: 0, percent: 0 });
    expect(computeCourseProgress([{ lessons: [] }], new Set())).toEqual({
      total: 0,
      completed: 0,
      percent: 0,
    });
  });

  it("counts completed lessons across modules", () => {
    expect(computeCourseProgress(modules, new Set(["l1", "l3"]))).toEqual({
      total: 4,
      completed: 2,
      percent: 50,
    });
  });

  it("ignores completed ids not present in the course", () => {
    expect(computeCourseProgress(modules, new Set(["l1", "ghost"]))).toEqual({
      total: 4,
      completed: 1,
      percent: 25,
    });
  });

  it("rounds the percentage", () => {
    // 1/3 = 33.33 → 33
    const m = [{ lessons: [{ id: "a" }, { id: "b" }, { id: "c" }] }];
    expect(computeCourseProgress(m, new Set(["a"])).percent).toBe(33);
  });

  it("reports 100% when everything is complete", () => {
    expect(computeCourseProgress(modules, new Set(["l1", "l2", "l3", "l4"])).percent).toBe(100);
  });
});
