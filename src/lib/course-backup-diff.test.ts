import { describe, expect, it } from "vitest";
import { diffCourseBackup, summarizeDiff, type CurrentTree } from "./course-backup-diff";
import type { CourseBackup } from "./course-backup-schema";

// Build just enough of a CourseBackup for the diff (it only reads module/lesson
// id + title). Cast through unknown — the diff never touches the other fields.
function backup(
  modules: { id: string; title: string; lessons: { id: string; title: string }[] }[],
): CourseBackup {
  return { modules } as unknown as CourseBackup;
}

const emptyTree: CurrentTree = { modules: [] };

describe("diffCourseBackup — modules", () => {
  it("classifies added / updated / removed modules", () => {
    const current: CurrentTree = {
      modules: [
        { id: "m1", title: "Keep", lessons: [] },
        { id: "m2", title: "Gone", lessons: [] },
      ],
    };
    const bk = backup([
      { id: "m1", title: "Keep (renamed)", lessons: [] },
      { id: "m3", title: "New", lessons: [] },
    ]);

    const diff = diffCourseBackup(current, bk);

    expect(diff.modules.added.map((e) => e.id)).toEqual(["m3"]);
    expect(diff.modules.updated.map((e) => e.id)).toEqual(["m1"]);
    expect(diff.modules.removed.map((e) => e.id)).toEqual(["m2"]);
    // updated carries the BACKUP title, not the current one
    expect(diff.modules.updated[0].title).toBe("Keep (renamed)");
  });

  it("reports everything added when the current tree is empty", () => {
    const diff = diffCourseBackup(emptyTree, backup([{ id: "m1", title: "M", lessons: [] }]));
    expect(diff.modules.added).toHaveLength(1);
    expect(diff.modules.updated).toHaveLength(0);
    expect(diff.modules.removed).toHaveLength(0);
  });

  it("reports everything removed when the backup is empty", () => {
    const current: CurrentTree = { modules: [{ id: "m1", title: "M", lessons: [] }] };
    const diff = diffCourseBackup(current, backup([]));
    expect(diff.modules.removed).toHaveLength(1);
    expect(diff.modules.added).toHaveLength(0);
  });
});

describe("diffCourseBackup — lessons (flattened across modules)", () => {
  it("diffs lessons globally, ignoring which module they live in", () => {
    const current: CurrentTree = {
      modules: [
        { id: "m1", title: "M1", lessons: [{ id: "l1", title: "Keep" }] },
        { id: "m2", title: "M2", lessons: [{ id: "l2", title: "Gone" }] },
      ],
    };
    // l1 re-parented to a different module but still counts as updated (same id).
    const bk = backup([
      { id: "m1", title: "M1", lessons: [] },
      {
        id: "m3",
        title: "M3",
        lessons: [
          { id: "l1", title: "Keep" },
          { id: "l3", title: "New" },
        ],
      },
    ]);

    const diff = diffCourseBackup(current, bk);

    expect(diff.lessons.added.map((e) => e.id)).toEqual(["l3"]);
    expect(diff.lessons.updated.map((e) => e.id)).toEqual(["l1"]);
    expect(diff.lessons.removed.map((e) => e.id)).toEqual(["l2"]);
  });

  it("produces empty buckets when nothing changed", () => {
    const current: CurrentTree = {
      modules: [{ id: "m1", title: "M1", lessons: [{ id: "l1", title: "L" }] }],
    };
    const bk = backup([{ id: "m1", title: "M1", lessons: [{ id: "l1", title: "L" }] }]);
    const diff = diffCourseBackup(current, bk);

    expect(diff.modules.added).toEqual([]);
    expect(diff.modules.removed).toEqual([]);
    expect(diff.modules.updated.map((e) => e.id)).toEqual(["m1"]);
    expect(diff.lessons.added).toEqual([]);
    expect(diff.lessons.removed).toEqual([]);
    expect(diff.lessons.updated.map((e) => e.id)).toEqual(["l1"]);
  });
});

describe("summarizeDiff", () => {
  it("counts every bucket", () => {
    const current: CurrentTree = {
      modules: [
        { id: "m1", title: "Keep", lessons: [{ id: "l1", title: "L1" }] },
        { id: "m2", title: "Gone", lessons: [{ id: "l2", title: "L2" }] },
      ],
    };
    const bk = backup([
      { id: "m1", title: "Keep", lessons: [{ id: "l1", title: "L1" }] },
      { id: "m3", title: "New", lessons: [{ id: "l3", title: "L3" }] },
    ]);

    const summary = summarizeDiff(diffCourseBackup(current, bk));

    expect(summary).toEqual({
      modulesAdded: 1,
      modulesUpdated: 1,
      modulesRemoved: 1,
      lessonsAdded: 1,
      lessonsUpdated: 1,
      lessonsRemoved: 1,
    });
  });

  it("is all zeros for two empty trees", () => {
    expect(summarizeDiff(diffCourseBackup(emptyTree, backup([])))).toEqual({
      modulesAdded: 0,
      modulesUpdated: 0,
      modulesRemoved: 0,
      lessonsAdded: 0,
      lessonsUpdated: 0,
      lessonsRemoved: 0,
    });
  });
});
