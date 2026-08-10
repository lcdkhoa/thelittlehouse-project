/**
 * Dựng một file mp3 DÀI THẬT từ mẫu ngắn, không cần ffmpeg.
 *
 * Vì sao không nối thẳng file: mẫu có ID3 + frame Xing/Info khai báo tổng số
 * frame, nên bộ giải mã đọc đúng con số đó rồi dừng — mẫu nối 5 MB chỉ được
 * whisper chép 20 s đầu (đã đo). Ở đây ta bóc ID3, bỏ frame Xing, rồi lặp
 * PHẦN FRAME AUDIO THUẦN; luồng không còn khai báo độ dài nên bộ giải mã phải
 * quét frame và thấy độ dài thật.
 */
import fs from "node:fs";

function stripId3(buf) {
  if (buf.slice(0, 3).toString("latin1") !== "ID3") return buf;
  const size =
    ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
  return buf.slice(10 + size);
}

const BITRATES_V1L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const BITRATES_V2L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const RATES = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

function parseFrame(buf, i) {
  if (buf[i] !== 0xff || (buf[i + 1] & 0xe0) !== 0xe0) return null;
  const verBits = (buf[i + 1] >> 3) & 0x03;
  const layer = (buf[i + 1] >> 1) & 0x03;
  if (layer !== 1) return null; // chỉ Layer III
  const brIdx = (buf[i + 2] >> 4) & 0x0f;
  const srIdx = (buf[i + 2] >> 2) & 0x03;
  const pad = (buf[i + 2] >> 1) & 0x01;
  if (brIdx === 0 || brIdx === 15 || srIdx === 3) return null;
  const rates = RATES[verBits];
  if (!rates) return null;
  const sampleRate = rates[srIdx];
  const isV1 = verBits === 3;
  const bitrate = (isV1 ? BITRATES_V1L3 : BITRATES_V2L3)[brIdx] * 1000;
  if (!bitrate) return null;
  const samples = isV1 ? 1152 : 576;
  const len = Math.floor((samples / 8) * (bitrate / sampleRate)) + pad;
  return { len, samples, sampleRate, bitrate };
}

const src = stripId3(fs.readFileSync(process.argv[2]));
const targetSeconds = Number(process.argv[4] || 600);

const frames = [];
let i = 0;
while (i < src.length - 4) {
  const f = parseFrame(src, i);
  if (!f) {
    i++;
    continue;
  }
  frames.push({ off: i, ...f });
  i += f.len;
}
if (!frames.length) throw new Error("không tìm thấy frame mp3 nào");

// Frame đầu là Xing/Info nếu thân nó chứa chuỗi đó — bỏ đi để luồng không khai
// báo tổng số frame nữa.
const first = src.slice(frames[0].off, frames[0].off + frames[0].len).toString("latin1");
const hasXing = first.includes("Xing") || first.includes("Info");
const body = frames.slice(hasXing ? 1 : 0);
const start = body[0].off;
const end = body[body.length - 1].off + body[body.length - 1].len;
const audio = src.slice(start, end);

const perLoop = body.reduce((s, f) => s + f.samples, 0) / body[0].sampleRate;
const loops = Math.ceil(targetSeconds / perLoop);

console.log("frames:", frames.length, "xing:", hasXing, "sampleRate:", body[0].sampleRate);
console.log("một vòng =", perLoop.toFixed(2), "s; lặp", loops, "vòng");

const out = Buffer.concat(Array(loops).fill(audio));
fs.writeFileSync(process.argv[3], out);
console.log(
  "ghi",
  process.argv[3],
  (out.length / 1024 / 1024).toFixed(2),
  "MB, ước tính",
  ((perLoop * loops) / 60).toFixed(1),
  "phút",
);
