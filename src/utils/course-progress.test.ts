import { describe, expect, it } from "vitest";
import { computeCourseProgress } from "./course-progress";

const modules = [
  {
    lessons: [
      { id: "l1", optional: false },
      { id: "l2", optional: false },
    ],
  },
  {
    lessons: [
      { id: "l3", optional: false },
      { id: "l4", optional: false },
    ],
  },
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
    const m = [
      {
        lessons: [
          { id: "a", optional: false },
          { id: "b", optional: false },
          { id: "c", optional: false },
        ],
      },
    ];
    expect(computeCourseProgress(m, new Set(["a"])).percent).toBe(33);
  });

  it("reports 100% when everything is complete", () => {
    expect(computeCourseProgress(modules, new Set(["l1", "l2", "l3", "l4"])).percent).toBe(100);
  });
});

// D-151 replaced "percent of ALL lessons" with a required-only rule, but only for
// canUnenroll — every My Learning consumer kept the old heuristic, so a learner who
// finished every required lesson and skipped an optional one got a certificate and
// was blocked from unenrolling, yet the course never left "In Progress".
describe("computeCourseProgress — only required lessons count (D-203)", () => {
  it("counts only required lessons, so an optional lesson cannot block completion", () => {
    const m = [
      {
        lessons: [
          { id: "a", optional: false },
          { id: "b", optional: false },
          { id: "c", optional: true },
        ],
      },
    ];
    const p = computeCourseProgress(m, new Set(["a", "b"]));
    expect(p.total).toBe(2);
    expect(p.completed).toBe(2);
    expect(p.percent).toBe(100);
  });

  it("is not complete while a required lesson is outstanding", () => {
    const m = [
      {
        lessons: [
          { id: "a", optional: false },
          { id: "b", optional: true },
        ],
      },
    ];
    expect(computeCourseProgress(m, new Set(["b"])).percent).toBe(0);
  });

  // Mirrors isCourseComplete (cert-service.ts), which returns false when
  // requiredTotal === 0 rather than vacuously "complete".
  it("is 0% for a course made entirely of optional lessons", () => {
    const m = [{ lessons: [{ id: "a", optional: true }] }];
    expect(computeCourseProgress(m, new Set(["a"]))).toEqual({
      total: 0,
      completed: 0,
      percent: 0,
    });
  });
});
