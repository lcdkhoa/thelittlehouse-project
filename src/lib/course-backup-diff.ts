import type { CourseBackup } from "@/lib/course-backup-schema";

/**
 * Pure diff between the live course tree and a backup file, at module and
 * lesson granularity — used by BOTH the restore preview and commit endpoints
 * so they can never disagree (docs/superpowers/specs/2026-07-06-course-backup-restore-design.md).
 * No I/O here; callers fetch `CurrentTree` and pass the parsed backup in.
 */

export interface CurrentTreeLesson {
  id: string;
  title: string;
}

export interface CurrentTreeModule {
  id: string;
  title: string;
  lessons: CurrentTreeLesson[];
}

export interface CurrentTree {
  modules: CurrentTreeModule[];
}

export interface BackupDiffEntry {
  id: string;
  title: string;
}

export interface BackupDiffBucket {
  added: BackupDiffEntry[];
  updated: BackupDiffEntry[];
  removed: BackupDiffEntry[];
}

export interface CourseBackupDiff {
  modules: BackupDiffBucket;
  lessons: BackupDiffBucket;
}

function diffLevel(
  current: BackupDiffEntry[],
  backup: BackupDiffEntry[],
): BackupDiffBucket {
  const currentIds = new Set(current.map((e) => e.id));
  const backupIds = new Set(backup.map((e) => e.id));
  return {
    added: backup.filter((e) => !currentIds.has(e.id)),
    updated: backup.filter((e) => currentIds.has(e.id)),
    removed: current.filter((e) => !backupIds.has(e.id)),
  };
}

export function diffCourseBackup(current: CurrentTree, backup: CourseBackup): CourseBackupDiff {
  const currentModules = current.modules.map((m) => ({ id: m.id, title: m.title }));
  const backupModules = backup.modules.map((m) => ({ id: m.id, title: m.title }));

  // Lesson ids are globally unique (cuid) — diffing flat across all modules is
  // sufficient; the restorer re-parents each lesson under its backup module
  // when it writes, regardless of which module it lived in before.
  const currentLessons = current.modules.flatMap((m) =>
    m.lessons.map((l) => ({ id: l.id, title: l.title })),
  );
  const backupLessons = backup.modules.flatMap((m) =>
    m.lessons.map((l) => ({ id: l.id, title: l.title })),
  );

  return {
    modules: diffLevel(currentModules, backupModules),
    lessons: diffLevel(currentLessons, backupLessons),
  };
}

/** Summary counts for the confirm dialog / audit log detail. */
export function summarizeDiff(diff: CourseBackupDiff) {
  return {
    modulesAdded: diff.modules.added.length,
    modulesUpdated: diff.modules.updated.length,
    modulesRemoved: diff.modules.removed.length,
    lessonsAdded: diff.lessons.added.length,
    lessonsUpdated: diff.lessons.updated.length,
    lessonsRemoved: diff.lessons.removed.length,
  };
}
