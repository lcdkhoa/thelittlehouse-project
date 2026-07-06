import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

/**
 * Append-only audit trail for course backup download / restore (narrow —
 * scoped only to these two actions, not a generic course-action log). See
 * docs/superpowers/specs/2026-07-06-course-backup-restore-design.md.
 * Denormalized (no FK relations) so the log survives course/user deletion.
 */
export async function logCourseBackupAction(params: {
  courseId: string;
  courseTitle: string;
  actor: { id: string; email: string };
  action: "DOWNLOAD" | "RESTORE";
  detail?: Prisma.InputJsonValue;
}): Promise<void> {
  try {
    await prisma.courseBackupAuditLog.create({
      data: {
        courseId: params.courseId,
        courseTitle: params.courseTitle,
        actorId: params.actor.id,
        actorEmail: params.actor.email,
        action: params.action,
        detail: params.detail ?? Prisma.JsonNull,
      },
    });
  } catch (err) {
    console.error("[course-backup-audit] failed to record", params.action, err);
  }
}
