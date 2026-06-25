import "server-only";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { deleteObject, getR2Bucket, getR2Client } from "./cloudflare-bucket";

/**
 * R2 storage helpers for completion certificates.
 *
 * Certs are stored under `certs/{userId}/{courseId}.pdf` — the same bucket
 * used for lesson bodies. Access is always via presigned URLs (1-hour TTL)
 * so the bucket never needs to be public.
 */

export function certObjectKey(userId: string, courseId: string): string {
  return `certs/${userId}/${courseId}.pdf`;
}

/**
 * Uploads a PDF buffer to R2 and returns the object key.
 * Overwrites any existing cert for this user+course (idempotent).
 */
export async function uploadCert(
  userId: string,
  courseId: string,
  pdfBuffer: Buffer,
): Promise<string> {
  const key = certObjectKey(userId, courseId);
  await getR2Client().send(
    new PutObjectCommand({
      Bucket: getR2Bucket(),
      Key: key,
      Body: pdfBuffer,
      ContentType: "application/pdf",
      ContentDisposition: `attachment; filename="certificate-${courseId}.pdf"`,
    }),
  );
  return key;
}

/**
 * Returns a presigned download URL for the cert (valid for 1 hour).
 * Returns null when the object does not exist.
 */
export async function getCertPresignedUrl(
  userId: string,
  courseId: string,
): Promise<string | null> {
  const key = certObjectKey(userId, courseId);
  try {
    const command = new GetObjectCommand({ Bucket: getR2Bucket(), Key: key });
    return await getSignedUrl(getR2Client(), command, { expiresIn: 3600 });
  } catch (err) {
    if (err instanceof Error && err.name === "NoSuchKey") return null;
    throw err;
  }
}

/**
 * Deletes the cert object from R2. Idempotent — safe to call even when no
 * cert exists yet (e.g. on enrollment deletion).
 */
export async function deleteCert(userId: string, courseId: string): Promise<void> {
  await deleteObject(certObjectKey(userId, courseId));
}
