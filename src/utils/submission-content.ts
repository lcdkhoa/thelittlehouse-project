import "server-only";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { deleteObject, getObjectText, getR2Bucket, getR2Client } from "./cloudflare-bucket";

/**
 * Assignment submission text bodies live in R2 as Tiptap/ProseMirror block JSON
 * at `courses/<courseId>/submissions/<assignmentId>/<userId>.json`. The DB
 * `Submission` row is the source of truth for existence/status/grade; R2 holds
 * the free-form text body. Mirrors the lesson-content split (see lesson-content.ts).
 * File attachments live at `.../<assignmentId>/<userId>/files/<name>` (see the
 * submission upload route) and are tracked in the row's `attachments` JSON.
 */

export function submissionContentKey(
  courseId: string,
  assignmentId: string,
  userId: string,
): string {
  return `courses/${courseId}/submissions/${assignmentId}/${userId}.json`;
}

export async function readSubmissionContent(
  courseId: string,
  assignmentId: string,
  userId: string,
): Promise<unknown | null> {
  const raw = await getObjectText(submissionContentKey(courseId, assignmentId, userId));
  if (raw == null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function writeSubmissionContent(
  courseId: string,
  assignmentId: string,
  userId: string,
  content: unknown,
): Promise<void> {
  await getR2Client().send(
    new PutObjectCommand({
      Bucket: getR2Bucket(),
      Key: submissionContentKey(courseId, assignmentId, userId),
      Body: JSON.stringify(content ?? null),
      ContentType: "application/json",
    }),
  );
}

export async function deleteSubmissionContent(
  courseId: string,
  assignmentId: string,
  userId: string,
): Promise<void> {
  await deleteObject(submissionContentKey(courseId, assignmentId, userId));
}

/** R2 object key for a submitted file attachment. */
export function submissionFileKey(
  courseId: string,
  assignmentId: string,
  userId: string,
  fileName: string,
): string {
  // Strip path separators from the client-supplied name to keep the key flat.
  const safe = fileName.replace(/[/\\]/g, "_").trim() || "file";
  return `courses/${courseId}/submissions/${assignmentId}/${userId}/files/${Date.now()}-${safe}`;
}

/** Validate whether an R2 object key matches the expected submission attachment prefix. */
export function isSubmissionFileKey(
  key: string,
  courseId: string,
  assignmentId: string,
  userId: string,
): boolean {
  if (typeof key !== "string" || key.includes("..")) return false;
  const prefix = `courses/${courseId}/submissions/${assignmentId}/${userId}/files/`;
  return key.startsWith(prefix) && key.length > prefix.length;
}

/** Upload a submission file attachment to R2. */
export async function uploadSubmissionFile(
  key: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  await getR2Client().send(
    new PutObjectCommand({ Bucket: getR2Bucket(), Key: key, Body: body, ContentType: contentType }),
  );
}

/** Presigned download URL for a submission attachment (1h). null when missing. */
export async function getSubmissionFileUrl(
  key: string,
  downloadName: string,
): Promise<string | null> {
  try {
    const command = new GetObjectCommand({
      Bucket: getR2Bucket(),
      Key: key,
      ResponseContentDisposition: `attachment; filename="${downloadName}"`,
    });
    return await getSignedUrl(getR2Client(), command, { expiresIn: 3600 });
  } catch (err) {
    if (err instanceof Error && err.name === "NoSuchKey") return null;
    throw err;
  }
}
