import { createHash, randomUUID } from "crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * Cloudflare R2 access helpers (S3-compatible API).
 *
 * R2 authenticates against the S3 API with a pair of credentials derived from a
 * Cloudflare API token:
 *   - Access Key ID     = the API token's `id`
 *   - Secret Access Key = SHA-256 hash of the API token's `value`
 *
 * Required env (.env.local):
 *   CLOUDFLARE_R2_ACCESS_KEY_ID      The API token id (NOT the cfat_ value).
 *   CLOUDFLARE_R2_BUCKET             Target bucket name.
 * One of the following for the secret:
 *   CLOUDFLARE_R2_SECRET_ACCESS_KEY  Explicit secret access key, OR
 *   CLOUDFLARE_API_TOKEN             The cfat_ token value — secret is derived
 *                                    automatically as sha256(value).
 * Endpoint (one of):
 *   CLOUDFLARE_R2_URL                e.g. https://<account>.r2.cloudflarestorage.com
 *   CLOUDFLARE_ACCOUNT_ID            used to build the endpoint when URL is absent.
 */

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}. Please add it to .env.local.`);
  }
  return value;
}

function resolveEndpoint(): string {
  const url = process.env.CLOUDFLARE_R2_URL?.trim();
  if (url) return url;

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (accountId) return `https://${accountId}.r2.cloudflarestorage.com`;

  throw new Error(
    "Missing R2 endpoint. Set CLOUDFLARE_R2_URL or CLOUDFLARE_ACCOUNT_ID in .env.local.",
  );
}

function resolveSecretAccessKey(): string {
  const explicit = process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY?.trim();
  if (explicit) return explicit;

  // Derive from the Cloudflare API token value: secret = sha256(token value).
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (token) return createHash("sha256").update(token).digest("hex");

  throw new Error(
    "Missing R2 secret. Set CLOUDFLARE_R2_SECRET_ACCESS_KEY, or CLOUDFLARE_API_TOKEN to derive it.",
  );
}

let cachedClient: S3Client | null = null;

/** Returns a singleton S3 client configured for Cloudflare R2. */
export function getR2Client(): S3Client {
  if (cachedClient) return cachedClient;

  cachedClient = new S3Client({
    region: "auto",
    endpoint: resolveEndpoint(),
    credentials: {
      accessKeyId: requireEnv("CLOUDFLARE_R2_ACCESS_KEY_ID"),
      secretAccessKey: resolveSecretAccessKey(),
    },
  });

  return cachedClient;
}

/** Returns the configured R2 bucket name. */
export function getR2Bucket(): string {
  return requireEnv("CLOUDFLARE_R2_BUCKET");
}

/**
 * Joins a folder prefix and a file name into a normalized object key.
 * Strips leading/trailing slashes and collapses duplicate separators so the
 * resulting key never starts with `/` or contains empty segments.
 */
export function buildObjectKey(folder: string, fileName: string): string {
  const parts = [...folder.split("/"), ...fileName.split("/")]
    .map((segment) => segment.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    throw new Error("Object key is empty: provide a valid folder and file name.");
  }

  return parts.join("/");
}

/**
 * Deletes an object from the R2 bucket. Idempotent — S3 DeleteObject succeeds
 * even when the key does not exist.
 */
export async function deleteObject(key: string): Promise<void> {
  await getR2Client().send(new DeleteObjectCommand({ Bucket: getR2Bucket(), Key: key }));
}

/**
 * Checks whether an object exists in the R2 bucket via a HEAD request (no body
 * download). Returns false on NoSuchKey / NotFound / 404, throws on other errors.
 */
export async function objectExists(key: string): Promise<boolean> {
  try {
    await getR2Client().send(new HeadObjectCommand({ Bucket: getR2Bucket(), Key: key }));
    return true;
  } catch (error) {
    if (error instanceof Error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata
        ?.httpStatusCode;
      if (error.name === "NoSuchKey" || error.name === "NotFound" || status === 404) return false;
    }
    throw error;
  }
}

/**
 * Kích cỡ thật của object trên R2, hoặc null nếu object không tồn tại (H3).
 *
 * `objectExists` ngay trên đã gọi HeadObject rồi **bỏ luôn `ContentLength`** —
 * chính chỗ đó khiến route register tệp đính kèm phải tin con số client khai và
 * quota trả phí vượt được. Tách hàm riêng thay vì đổi `objectExists` vì hàm đó
 * còn dùng ở get-course-readiness.ts và không cần biết kích cỡ.
 *
 * Lỗi KHÁC 404 được ném lại: coi "mất quyền" thành "không có tệp" sẽ biến một sự
 * cố hạ tầng thành thông báo sai cho giáo viên.
 */
export async function objectSize(key: string): Promise<number | null> {
  try {
    const head = await getR2Client().send(
      new HeadObjectCommand({ Bucket: getR2Bucket(), Key: key }),
    );
    return typeof head.ContentLength === "number" ? head.ContentLength : null;
  } catch (error) {
    if (error instanceof Error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata
        ?.httpStatusCode;
      if (error.name === "NoSuchKey" || error.name === "NotFound" || status === 404) return null;
    }
    throw error;
  }
}

/**
 * Public base for browser-fetchable media (audio, D-192). A Cloudflare-fronted
 * public R2 domain → free egress + native HTTP Range (so `<audio>` seeking works).
 */
function requirePublicBase(): string {
  const base = process.env.CLOUDFLARE_R2_PUBLIC_URL?.trim();
  if (!base) {
    throw new Error(
      "Missing required environment variable: CLOUDFLARE_R2_PUBLIC_URL. Please add the public R2 domain to .env.local.",
    );
  }
  return base.replace(/\/+$/, "");
}

/** Public GET URL for an object key served from the public R2 domain. */
export function publicUrlFor(key: string): string {
  return `${requirePublicBase()}/${key.replace(/^\/+/, "")}`;
}

/**
 * Unguessable object key for an audio upload. Course-scoped when a courseId is
 * given, else user/bank-scoped. The random id is the "unlisted URL" obscurity.
 */
export function buildAudioKey(opts: { courseId?: string; userId: string; ext: string }): string {
  const id = randomUUID().replace(/-/g, "");
  const folder = opts.courseId ? `courses/${opts.courseId}/audio` : `audio/${opts.userId}`;
  return buildObjectKey(folder, `${id}.${opts.ext}`);
}

/** Presigned PUT URL for a direct client→R2 audio upload (10-minute expiry). */
export function presignAudioPut(key: string, contentType: string): Promise<string> {
  return getSignedUrl(
    getR2Client(),
    new PutObjectCommand({ Bucket: getR2Bucket(), Key: key, ContentType: contentType }),
    { expiresIn: 600 },
  );
}

/**
 * Enumerate objects under a key prefix, following continuation tokens. Used by
 * the one-off media-asset backfill (D-198) — not on any request path.
 */
export async function listObjects(prefix: string): Promise<{ key: string; size: number }[]> {
  const client = getR2Client();
  const bucket = getR2Bucket();
  const out: { key: string; size: number }[] = [];
  let token: string | undefined;
  do {
    const res = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
    );
    for (const obj of res.Contents ?? []) {
      if (obj.Key) out.push({ key: obj.Key, size: obj.Size ?? 0 });
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  return out;
}

/**
 * Đọc một object trong R2 ra Buffer. Trả null khi object không tồn tại (NoSuchKey);
 * mọi lỗi khác được NÉM LẠI, để tầng trên phân biệt "không có tệp" với "R2 hỏng".
 *
 * Khác `getObjectText`: audio là nhị phân, ép qua UTF-8 sẽ hỏng byte. Người gọi duy
 * nhất hiện nay là `src/lib/asr.ts`, và nó phải tự chặn kích thước TRƯỚC khi gọi —
 * hàm này nạp toàn bộ tệp vào bộ nhớ (D-394).
 */
export async function getObjectBytes(key: string): Promise<Buffer | null> {
  try {
    const result = await getR2Client().send(
      new GetObjectCommand({ Bucket: getR2Bucket(), Key: key }),
    );
    if (!result.Body) return null;
    return Buffer.from(await result.Body.transformToByteArray());
  } catch (error) {
    if (error instanceof Error && error.name === "NoSuchKey") return null;
    throw error;
  }
}

/**
 * Reads an object from the R2 bucket as a UTF-8 string.
 * Returns null when the object does not exist (NoSuchKey).
 */
export async function getObjectText(key: string): Promise<string | null> {
  try {
    const result = await getR2Client().send(
      new GetObjectCommand({ Bucket: getR2Bucket(), Key: key }),
    );
    if (!result.Body) return null;
    return await result.Body.transformToString();
  } catch (error) {
    if (error instanceof Error && error.name === "NoSuchKey") return null;
    throw error;
  }
}
