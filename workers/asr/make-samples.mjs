/**
 * Dựng mẫu cho spike Task 1 và đẩy lên R2 dưới tiền tố tmp-asr-probe/.
 *
 * HAI loại mẫu, phục vụ hai câu hỏi khác nhau:
 *
 *  - `padNNmb`  : lớn về BYTE nhưng audio vẫn 20 s, nhờ nhét một tag ID3v2 rỗng
 *                 khổng lồ lên đầu. Dùng đo TRẦN KÍCH THƯỚC và CPU mà chỉ tốn
 *                 ~16 neuron mỗi lần gọi thay vì hàng trăm.
 *  - `catNNmb`  : nối thật NN MB audio. Dùng đúng MỘT lần để kiểm chứng rằng
 *                 mẫu đệm không nói dối về CPU.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { S3Client, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../..");

function loadEnv() {
  const raw = fs.readFileSync(path.join(REPO, ".env.local"), "utf8");
  const out = {};
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

/** Tag ID3v2.3 rỗng cỡ `padBytes` — phần thân toàn 0x00 là padding hợp lệ. */
function id3Padding(padBytes) {
  const header = Buffer.alloc(10);
  header.write("ID3", 0, "latin1");
  header[3] = 3; // version 2.3
  header[4] = 0;
  header[5] = 0; // flags
  // size là syncsafe: 4 byte, mỗi byte chỉ dùng 7 bit thấp
  let n = padBytes;
  for (let i = 3; i >= 0; i--) {
    header[6 + i] = n & 0x7f;
    n >>= 7;
  }
  return Buffer.concat([header, Buffer.alloc(padBytes, 0)]);
}

async function main() {
  const env = loadEnv();
  const sample = fs.readFileSync(process.argv[2]);
  console.log("sample bytes:", sample.length);

  const specs = [];
  for (const mb of [5, 10, 25]) {
    const target = mb * 1024 * 1024;
    const pad = target - sample.length - 10;
    specs.push({ name: `pad${mb}mb.mp3`, buf: Buffer.concat([id3Padding(pad), sample]) });
  }
  {
    const mb = 5;
    const target = mb * 1024 * 1024;
    const times = Math.ceil(target / sample.length);
    specs.push({ name: `cat${mb}mb.mp3`, buf: Buffer.concat(Array(times).fill(sample)) });
  }

  const secret =
    env.CLOUDFLARE_R2_SECRET_ACCESS_KEY ||
    createHash("sha256").update(env.CLOUDFLARE_API_TOKEN).digest("hex");

  const s3 = new S3Client({
    region: "auto",
    endpoint: env.CLOUDFLARE_R2_URL,
    credentials: {
      accessKeyId: env.CLOUDFLARE_R2_ACCESS_KEY_ID,
      secretAccessKey: secret,
    },
  });

  for (const s of specs) {
    const key = `tmp-asr-probe/${s.name}`;
    await s3.send(
      new PutObjectCommand({
        Bucket: env.CLOUDFLARE_R2_BUCKET,
        Key: key,
        Body: s.buf,
        ContentType: "audio/mpeg",
      }),
    );
    console.log("uploaded", key, (s.buf.length / 1024 / 1024).toFixed(2), "MB");
  }
}

async function cleanup() {
  const env = loadEnv();
  const secret =
    env.CLOUDFLARE_R2_SECRET_ACCESS_KEY ||
    createHash("sha256").update(env.CLOUDFLARE_API_TOKEN).digest("hex");
  const s3 = new S3Client({
    region: "auto",
    endpoint: env.CLOUDFLARE_R2_URL,
    credentials: { accessKeyId: env.CLOUDFLARE_R2_ACCESS_KEY_ID, secretAccessKey: secret },
  });
  for (const name of [
    "pad5mb.mp3",
    "pad10mb.mp3",
    "pad25mb.mp3",
    "cat5mb.mp3",
    "pad50mb.mp3",
    "pad100mb.mp3",
    "long10min.mp3",
  ]) {
    await s3.send(
      new DeleteObjectCommand({ Bucket: env.CLOUDFLARE_R2_BUCKET, Key: `tmp-asr-probe/${name}` }),
    );
    console.log("deleted tmp-asr-probe/" + name);
  }
}

if (process.argv.includes("--cleanup")) cleanup();
else main();
