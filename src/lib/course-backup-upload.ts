import "server-only";
import type { NextRequest } from "next/server";
import { DomainError } from "@/lib/api-helpers";
import { courseBackupSchema, type CourseBackup } from "@/lib/course-backup-schema";

const MAX_BYTES = 30 * 1024 * 1024;

/** A backup may only reference attachment objects under the target course. */
export function isOwnAttachmentKey(courseId: string, key: string): boolean {
  const prefix = `courses/${courseId}/attachments/`;
  return key.startsWith(prefix) && !key.includes("..") && !key.includes("\\");
}

/**
 * Parse + validate an uploaded course backup file. Shared by the restore
 * preview and commit routes so they can never disagree about what's a valid
 * file (docs/superpowers/specs/2026-07-06-course-backup-restore-design.md).
 * Throws `DomainError` (→ 400/413/422 via handleApiError) on any problem.
 */
export async function parseCourseBackupUpload(
  req: NextRequest,
  courseId: string,
): Promise<CourseBackup> {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new DomainError("Missing 'file' field", 400);
  if (file.size === 0) throw new DomainError("The uploaded file is empty", 400);
  if (file.size > MAX_BYTES) throw new DomainError("File is too large (max 30 MB)", 413);

  const text = await file.text();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new DomainError("The file is not valid JSON", 422);
  }

  const backup = courseBackupSchema.parse(raw);

  // The file's ids are only meaningful for the course they were exported
  // from — this also blocks a crafted file trying to reattach ids under a
  // different course (tenant isolation).
  if (backup.courseId !== courseId) {
    throw new DomainError("This backup file belongs to a different course", 400);
  }

  const attachmentKeys = [
    ...(backup.courseAttachments ?? []).map((a) => a.r2Key),
    ...backup.modules.flatMap((m) =>
      m.lessons.flatMap((l) => (l.attachments ?? []).map((a) => a.r2Key)),
    ),
  ];
  for (const key of attachmentKeys) {
    if (!isOwnAttachmentKey(courseId, key)) {
      throw new DomainError("This backup file belongs to a different course", 400);
    }
  }

  return backup;
}
