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

/**
 * Khoá R2 "hiện hành" (legacy) của một bài nộp — giữ nguyên tên cũ để mọi
 * reader (player, chấm bài, gradebook) không phải đổi. spec 2026-11-24 §6.3
 */
export function submissionLegacyKey(
  courseId: string,
  assignmentId: string,
  userId: string,
): string {
  return submissionContentKey(courseId, assignmentId, userId);
}

/**
 * Khoá R2 BẤT BIẾN của từng bản nộp: mỗi lần nộp ghi vào một object riêng nên
 * nội dung bản cũ không bao giờ bị ghi đè. spec 2026-11-24 §6.3
 */
export function submissionVersionKey(
  courseId: string,
  assignmentId: string,
  userId: string,
  versionId: string,
): string {
  return `courses/${courseId}/submissions/${assignmentId}/${userId}/versions/${versionId}.json`;
}

/** Ghi body JSON vào MỘT khoá R2 tuỳ ý (object bất biến của bản nộp). */
export async function putSubmissionObject(key: string, content: unknown): Promise<void> {
  await getR2Client().send(
    new PutObjectCommand({
      Bucket: getR2Bucket(),
      Key: key,
      Body: JSON.stringify(content ?? null),
      ContentType: "application/json",
    }),
  );
}

/**
 * Chép nguyên văn một object sang khoá khác. Nguồn không tồn tại ⇒ false và
 * KHÔNG ghi gì (tránh tạo object rỗng cho một bản nộp không có body).
 */
export async function copySubmissionObject(fromKey: string, toKey: string): Promise<boolean> {
  const raw = await getObjectText(fromKey);
  if (raw == null) return false;
  await getR2Client().send(
    new PutObjectCommand({
      Bucket: getR2Bucket(),
      Key: toKey,
      Body: raw,
      ContentType: "application/json",
    }),
  );
  return true;
}

/** Đọc + parse JSON tại một khoá R2; object thiếu ⇒ null. */
export async function readSubmissionObject(key: string): Promise<unknown> {
  const raw = await getObjectText(key);
  if (raw == null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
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

/**
 * Presigned download URL for a submission attachment. `expiresIn` (seconds)
 * lets the per-version file route sign a SHORT-LIVED link; the default keeps
 * today's 1h behaviour. null when the object is missing. spec 2026-11-24 §7.3
 */
export async function getSubmissionFileUrl(
  key: string,
  downloadName: string,
  expiresIn = 3600,
): Promise<string | null> {
  try {
    const command = new GetObjectCommand({
      Bucket: getR2Bucket(),
      Key: key,
      ResponseContentDisposition: `attachment; filename="${downloadName}"`,
    });
    return await getSignedUrl(getR2Client(), command, { expiresIn });
  } catch (err) {
    if (err instanceof Error && err.name === "NoSuchKey") return null;
    throw err;
  }
}
