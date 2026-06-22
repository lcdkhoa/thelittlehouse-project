import "server-only";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { deleteObject, getObjectText, getR2Bucket, getR2Client } from "./cloudflare-bucket";

/**
 * Reading-lesson bodies live in R2 as block JSON (the editor's structured
 * document, Phase 4) at `courses/<courseId>/lessons/<lessonId>.json`. The DB row
 * is the source of truth for which lessons exist; R2 is the source of truth for
 * their content. Mirrors the metadata/body split used by learning notes.
 */

export function lessonContentKey(courseId: string, lessonId: string): string {
  return `courses/${courseId}/lessons/${lessonId}.json`;
}

export async function readLessonContent(
  courseId: string,
  lessonId: string,
): Promise<unknown | null> {
  const raw = await getObjectText(lessonContentKey(courseId, lessonId));
  if (raw == null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function writeLessonContent(
  courseId: string,
  lessonId: string,
  content: unknown,
): Promise<void> {
  await getR2Client().send(
    new PutObjectCommand({
      Bucket: getR2Bucket(),
      Key: lessonContentKey(courseId, lessonId),
      Body: JSON.stringify(content ?? null),
      ContentType: "application/json",
    }),
  );
}

export async function deleteLessonContent(courseId: string, lessonId: string): Promise<void> {
  await deleteObject(lessonContentKey(courseId, lessonId));
}
