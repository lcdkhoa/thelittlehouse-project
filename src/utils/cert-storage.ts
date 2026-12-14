import "server-only";
import { randomUUID } from "crypto";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { deleteObject, getR2Bucket, getR2Client } from "./cloudflare-bucket";

/**
 * R2 storage helpers for certificates. Two families of objects, both in the
 * shared bucket used for lesson bodies:
 *   - issued PDFs:     certs/issued/<certId>.pdf
 *   - branding assets: certs/branding/<courseId>/<kind>-<uuid>.<ext>
 *   - custom templates: certs/templates/<courseId>/template-<uuid>.<ext> (Phase B)
 * Access is always via short-lived presigned URLs (bucket is never public).
 */

export function certFileKey(certId: string): string {
  return `certs/issued/${certId}.pdf`;
}

export function certAssetPrefix(courseId: string, kind: "branding" | "template"): string {
  return kind === "branding" ? `certs/branding/${courseId}/` : `certs/templates/${courseId}/`;
}

export function isCourseCertAssetKey(
  key: string,
  courseId: string,
  kind: "branding" | "template",
): boolean {
  const prefix = certAssetPrefix(courseId, kind);
  if (!key.startsWith(prefix)) return false;
  const rest = key.slice(prefix.length);
  return rest.length > 0 && !rest.includes("/") && !rest.includes("..");
}

export function brandingKey(courseId: string, kind: "logo" | "signature", ext: string): string {
  return `${certAssetPrefix(courseId, "branding")}${kind}-${randomUUID()}.${ext}`;
}

export function templateKey(courseId: string, ext: string): string {
  return `${certAssetPrefix(courseId, "template")}template-${randomUUID()}.${ext}`;
}

/** Upload an issued cert PDF; returns the object key stored on Certificate.fileKey. */
export async function uploadCertPdf(certId: string, pdf: Buffer): Promise<string> {
  const key = certFileKey(certId);
  await getR2Client().send(
    new PutObjectCommand({
      Bucket: getR2Bucket(),
      Key: key,
      Body: pdf,
      ContentType: "application/pdf",
    }),
  );
  return key;
}

/** Upload an arbitrary cert asset (branding logo/signature, or a template file). */
export async function uploadCertAsset(
  key: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  await getR2Client().send(
    new PutObjectCommand({ Bucket: getR2Bucket(), Key: key, Body: body, ContentType: contentType }),
  );
}

/** Presigned download URL for an issued PDF (1h). Returns null when missing. */
export async function getCertDownloadUrl(
  fileKey: string,
  downloadName: string,
): Promise<string | null> {
  try {
    const command = new GetObjectCommand({
      Bucket: getR2Bucket(),
      Key: fileKey,
      ResponseContentDisposition: `attachment; filename="${downloadName}"`,
    });
    return await getSignedUrl(getR2Client(), command, { expiresIn: 3600 });
  } catch (err) {
    if (err instanceof Error && err.name === "NoSuchKey") return null;
    throw err;
  }
}

/** Presigned inline URL for a branding/template asset (1h). */
export async function getCertAssetUrl(key: string): Promise<string | null> {
  try {
    const command = new GetObjectCommand({ Bucket: getR2Bucket(), Key: key });
    return await getSignedUrl(getR2Client(), command, { expiresIn: 3600 });
  } catch (err) {
    if (err instanceof Error && err.name === "NoSuchKey") return null;
    throw err;
  }
}

export async function deleteCertFile(fileKey: string): Promise<void> {
  await deleteObject(fileKey);
}
