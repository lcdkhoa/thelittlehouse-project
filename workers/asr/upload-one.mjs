// Đẩy một file lên R2 dưới tiền tố tmp-asr-probe/ (spike Task 1, xoá sau).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../..");
const env = {};
for (const line of fs.readFileSync(path.join(REPO, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim();
}

const secret =
  env.CLOUDFLARE_R2_SECRET_ACCESS_KEY ||
  createHash("sha256").update(env.CLOUDFLARE_API_TOKEN).digest("hex");

const s3 = new S3Client({
  region: "auto",
  endpoint: env.CLOUDFLARE_R2_URL,
  credentials: { accessKeyId: env.CLOUDFLARE_R2_ACCESS_KEY_ID, secretAccessKey: secret },
});

const file = process.argv[2];
const key = `tmp-asr-probe/${process.argv[3] || path.basename(file)}`;
const body = fs.readFileSync(file);
await s3.send(
  new PutObjectCommand({
    Bucket: env.CLOUDFLARE_R2_BUCKET,
    Key: key,
    Body: body,
    ContentType: "audio/mpeg",
  }),
);
console.log("uploaded", key, (body.length / 1024 / 1024).toFixed(2), "MB");
