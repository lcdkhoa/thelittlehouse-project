/**
 * Spike Task 1 — Worker TẠM, không phải code sản phẩm.
 *
 * Mục đích duy nhất: đo hợp đồng THẬT của binding `env.AI.run` với
 * `@cf/openai/whisper-large-v3-turbo`, và đo CPU time của từng biến thể truyền
 * audio. Ngưỡng Workers Free là 10 ms CPU/lần gọi.
 *
 * Date.now() trong Workers bị ghim vào lần I/O gần nhất, nên KHÔNG tự đo được
 * CPU từ bên trong — con số thật phải đọc bằng `wrangler tail` (trường cpuTime).
 * Worker này chỉ tạo tải; máy đo nằm ở tail.
 *
 *   GET /?variant=<tên>&key=<r2Key>[&lang=en]
 */

import { Buffer } from "node:buffer";

const MODEL = "@cf/openai/whisper-large-v3-turbo";

/** Các cách truyền audio cần so. Mỗi hàm nhận R2ObjectBody, trả payload cho AI.run. */
const VARIANTS = {
  // Đọc hết thành ArrayBuffer rồi truyền thẳng. Không biến đổi từng byte.
  arraybuffer: async (obj) => ({ audio: await obj.arrayBuffer() }),

  // Truyền thẳng ReadableStream, không materialize gì cả.
  stream: async (obj) => ({ audio: obj.body }),

  // Uint8Array (view, không copy từng phần tử).
  uint8: async (obj) => ({ audio: new Uint8Array(await obj.arrayBuffer()) }),

  // Chuỗi base64 — đúng thứ REST API nhận. Việc mã hoá LÀ CPU của ta.
  base64: async (obj) => {
    const bytes = new Uint8Array(await obj.arrayBuffer());
    let bin = "";
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return { audio: btoa(bin) };
  },

  // Mảng số JS — đúng thứ bản nháp plan viết. Đo để CHỨNG MINH nó tệ, không
  // phải để dùng. 5 MB ⇒ 5,2 triệu phần tử.
  numarray: async (obj) => ({ audio: [...new Uint8Array(await obj.arrayBuffer())] }),

  // Buffer.toString("base64") — mã hoá native, ứng viên rẻ nhất mà vẫn thoả
  // schema "audio phải là string".
  buf64: async (obj) => ({ audio: Buffer.from(await obj.arrayBuffer()).toString("base64") }),

  // Lỗi của biến thể `stream` là "Content-Type is required with ReadableStream
  // inputs" — tức CÓ đường nhận stream. Bốn hình dạng dưới đây dò đường đó; nếu
  // một cái chạy thì ta khỏi phải mã hoá base64, tức khỏi tốn CPU.
  stream_ct: async (obj) => ({ audio: obj.body, contentType: "audio/mpeg" }),
  blob: async (obj) => ({ audio: new Blob([await obj.arrayBuffer()], { type: "audio/mpeg" }) }),
};

/** Hình dạng không bọc trong object `{audio}` — truyền thẳng làm input. */
const RAW_INPUT = {
  raw_stream: async (obj) => obj.body,
  raw_blob: async (obj) => new Blob([await obj.arrayBuffer()], { type: "audio/mpeg" }),
};

/**
 * Biến thể KHÔNG gọi AI. Dùng để tách CPU của RIÊNG ta ra khỏi CPU marshalling
 * của binding và khỏi thời gian chờ inference — đây mới là con số trả lời được
 * câu "phép biến đổi của ta có phá ngưỡng CPU không", và nó tốn 0 neuron.
 */
const NOAI = {
  // Chỉ đọc R2 thành ArrayBuffer, không biến đổi byte nào. CPU nền.
  read_noai: async (obj) => {
    const buf = await obj.arrayBuffer();
    return { bytes: buf.byteLength };
  },
  // Đọc + mã hoá base64. Hiệu số với read_noai = giá CPU thật của base64.
  base64_noai: async (obj) => {
    const bytes = new Uint8Array(await obj.arrayBuffer());
    let bin = "";
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    const b64 = btoa(bin);
    return { bytes: bytes.length, b64Length: b64.length };
  },
  // Cùng việc nhưng dùng Buffer của nodejs_compat — mã hoá base64 chạy trong
  // C++ của runtime thay vì vòng lặp JS. Đây là ứng viên rẻ nhất.
  buf64_noai: async (obj) => {
    const b64 = Buffer.from(await obj.arrayBuffer()).toString("base64");
    return { bytes: b64.length, b64Length: b64.length };
  },
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const variant = url.searchParams.get("variant") || "arraybuffer";
    const key = url.searchParams.get("key");
    const lang = url.searchParams.get("lang");

    const build = VARIANTS[variant] || NOAI[variant] || RAW_INPUT[variant];
    if (!build) {
      return Response.json({ ok: false, error: `unknown variant ${variant}` }, { status: 400 });
    }
    if (!key) return Response.json({ ok: false, error: "missing key" }, { status: 400 });

    const obj = await env.BUCKET.get(key);
    if (!obj) return Response.json({ ok: false, error: `r2 miss: ${key}` }, { status: 404 });

    const sizeBytes = obj.size;

    if (NOAI[variant]) {
      try {
        const info = await NOAI[variant](obj);
        return Response.json({ ok: true, variant, sizeBytes, noAi: true, ...info });
      } catch (err) {
        return Response.json(
          { ok: false, stage: "build", variant, sizeBytes, error: String(err) },
          { status: 500 },
        );
      }
    }

    let payload;
    try {
      payload = await build(obj);
    } catch (err) {
      return Response.json(
        { ok: false, stage: "build", variant, sizeBytes, error: String(err) },
        { status: 500 },
      );
    }

    const isRaw = Boolean(RAW_INPUT[variant]);
    if (!isRaw) {
      payload.task = "transcribe";
      if (lang) payload.language = lang;
    }

    try {
      const out = isRaw
        ? await env.AI.run(MODEL, payload, { contentType: "audio/mpeg" })
        : await env.AI.run(MODEL, payload);
      return Response.json({
        ok: true,
        variant,
        sizeBytes,
        resultKeys: Object.keys(out),
        duration: out.transcription_info?.duration ?? null,
        durationAfterVad: out.transcription_info?.duration_after_vad ?? null,
        language: out.transcription_info?.language ?? null,
        neurons: out.usage?.neurons ?? null,
        wordCount: out.word_count ?? null,
        segmentCount: Array.isArray(out.segments) ? out.segments.length : null,
        segmentKeys:
          Array.isArray(out.segments) && out.segments[0] ? Object.keys(out.segments[0]) : null,
        vttType: typeof out.vtt,
        vttLength: typeof out.vtt === "string" ? out.vtt.length : null,
        vttHead: typeof out.vtt === "string" ? out.vtt.slice(0, 120) : null,
        vttTail: typeof out.vtt === "string" ? out.vtt.slice(-120) : null,
        textHead: typeof out.text === "string" ? out.text.slice(0, 80) : null,
      });
    } catch (err) {
      return Response.json(
        { ok: false, stage: "ai", variant, sizeBytes, error: String(err) },
        { status: 502 },
      );
    }
  },
};
