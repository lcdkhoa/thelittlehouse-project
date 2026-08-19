import "server-only";
import { buildVtt, type AsrSegment } from "@/lib/asr-vtt";
import { DomainError } from "@/lib/domain-error";
import { prisma } from "@/lib/prisma";
import { getObjectBytes } from "@/utils/cloudflare-bucket";

/**
 * Gọi thẳng REST Workers AI từ app trên máy Oracle (D-394).
 *
 * Vì sao đường này tồn tại: D-367 dừng epic ASR vì Worker gói Free cho **10 ms CPU**
 * mỗi lần gọi, mà một tệp 10 phút tốn **55 ms**. Ngưỡng đó — cùng trần 128 MB mỗi
 * isolate — là ràng buộc của **runtime Workers**, không phải của model. App nay là một
 * tiến trình Node dài hạn với 11,9 GB RAM, nên cả hai ràng buộc biến mất.
 *
 * Số đo 2026-08-19 từ máy Oracle: 0,7772 neuron mỗi giây audio (đúng ba lần đo độc
 * lập) ⇒ trần miễn phí 214,5 phút/ngày; 600 s audio mất 29,75 s, 3.600 s mất 124,4 s;
 * CPU của máy trong lúc gọi đứng ở 0,01 %.
 */

const MODEL = "@cf/openai/whisper-large-v3-turbo";

/**
 * Trần kích thước MỘT TỆP.
 *
 * Đây là trần BỘ NHỚ CỦA MÁY TA, không phải trần của Cloudflare: đo được 200 MB vẫn
 * trả HTTP 200 (payload base64 266 MB). base64 của N byte tốn thêm 1,33 N, nên một tệp
 * 100 MB đẩy đỉnh bộ nhớ lên ~233 MB, và máy có 11,9 GB **không swap**.
 *
 * `PROBE.md` §5 từng bắt buộc một cổng chặn ~40 MB. Cổng đó chỉ tồn tại vì trần 128 MB
 * mỗi isolate của Worker và **không còn cần thiết** ở đây.
 */
export const ASR_MAX_BYTES = 100 * 1024 * 1024;

/**
 * Trần độ dài MỘT TỆP.
 *
 * Đây là quyết định CHI PHÍ, không phải giới hạn kỹ thuật: đo được mốc 3.600 giây
 * KHÔNG phải trần cứng (tệp 3.610 s trả 200). 60 phút tiêu 2.798 neurons, tức ~28 %
 * hạn mức miễn phí của cả một ngày cho một cú bấm.
 */
export const ASR_MAX_SECONDS = 3600;

/**
 * Hai trần theo NGÀY.
 *
 * Hạn mức miễn phí đo được là 214,5 phút/ngày (10.000 neurons ở 0,7772 neuron/giây).
 * 120 phút chừa biên 94,5 phút, và biên đó là thứ hấp thụ sai số của phép đếm xấp xỉ
 * mô tả trong `assertDailyBudget`.
 */
export const ASR_DAILY_SECONDS_GLOBAL = 7200;
export const ASR_DAILY_SECONDS_OWNER = 3600;

/** Tập đóng cho `MediaAsset.transcriptStatus` (cột là TEXT, ép kiểu ở đây). */
export type TranscriptStatus = "PENDING" | "RUNNING" | "DONE" | "FAILED";

export interface AsrResult {
  text: string;
  vtt: string;
  durationSec: number;
  language: string | null;
  neurons: number;
}

/** 00:00 UTC của ngày chứa `now`. Hạn mức Cloudflare reset theo UTC, không theo giờ VN. */
function utcDayStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/**
 * Chặn trước khi tiêu hạn mức: một trần cho toàn hệ thống, một trần cho mỗi chủ sở hữu.
 *
 * Hai tầng chứ không phải một, vì trần per-owner **không** bảo vệ được hạn mức dùng
 * chung của cả tài khoản Cloudflare: mười giáo viên mỗi người dưới trần riêng vẫn đốt
 * hết trần chung.
 *
 * **PHÉP ĐẾM NÀY LÀ XẤP XỈ, nói thẳng chứ không giấu.** Nó cộng `durationSec` của
 * những asset có `transcriptRequestedAt` trong ngày UTC. Hai chỗ đếm THIẾU:
 *   - chạy lại cùng một tệp trong ngày ghi đè mốc đó ⇒ chỉ đếm một lần, dù mỗi lần
 *     chạy đều tiêu neuron;
 *   - `durationSec` null (tệp cũ chưa từng đo) đóng góp 0.
 * Cả hai đều đếm thiếu chứ không đếm thừa, và biên 94,5 phút dưới trần thật là thứ bù
 * cho chúng. Owner đã cố ý loại bảng đếm riêng (D-394).
 *
 * Đường chặn cuối cùng vẫn là chính Cloudflare, và đó là đường an toàn: đo được **lần
 * gọi lỗi KHÔNG tốn neuron** (9 lần gọi, hệ thống đếm 8).
 */
export async function assertDailyBudget(
  ownerId: string | null,
  seconds: number,
  now: Date,
): Promise<void> {
  const since = utcDayStart(now);
  const [globalAgg, ownerAgg] = await Promise.all([
    prisma.mediaAsset.aggregate({
      _sum: { durationSec: true },
      where: { transcriptRequestedAt: { gte: since } },
    }),
    ownerId
      ? prisma.mediaAsset.aggregate({
          _sum: { durationSec: true },
          where: { ownerId, transcriptRequestedAt: { gte: since } },
        })
      : Promise.resolve({ _sum: { durationSec: 0 } }),
  ]);
  // `?? 0` bảo vệ trường hợp `_sum.durationSec` là **undefined**, chứ không phải null:
  // Prisma trả null cho tổng của tập rỗng, mà `null + n` trong JS cho đúng `n`. Chỉ
  // `undefined + n` mới cho NaN, và NaN so sánh luôn false — tức cổng chặn mở toang
  // trong im lặng. Đây là chỗ đã đo bằng đột biến code: bỏ `?? 0` thì test dùng null
  // vẫn xanh, chỉ test dùng undefined mới đỏ.
  if ((globalAgg._sum.durationSec ?? 0) + seconds > ASR_DAILY_SECONDS_GLOBAL) {
    throw new DomainError("ASR_DAILY_LIMIT", 429);
  }
  if ((ownerAgg._sum.durationSec ?? 0) + seconds > ASR_DAILY_SECONDS_OWNER) {
    throw new DomainError("ASR_OWNER_LIMIT", 429);
  }
}

/**
 * Chạy ASR trên một object R2 và trả kết quả đã chuẩn hoá.
 *
 * `audio` **BẮT BUỘC là chuỗi base64** — ArrayBuffer, Uint8Array, Blob, ReadableStream
 * và mảng số đều bị schema của model từ chối (`PROBE.md` §1, đo 2026-08-10). Đừng "tối
 * ưu" thành truyền thẳng buffer: hướng đó không tồn tại, và D-366 đã sai đúng ở đây.
 *
 * **CỐ Ý không truyền `language`.** Đo được `language` là một **lệnh**, không phải phỏng
 * đoán: ép `vi` lên tệp tiếng Anh không báo lỗi, model trả `language_probability: 1` và
 * text tiếng Anh. Để trống thì model tự nhận diện, và ta hiện ngôn ngữ nhận được ra cho
 * giáo viên xác nhận.
 */
export async function transcribeObject(key: string): Promise<AsrResult> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_ASR_TOKEN;
  if (!accountId || !token) throw new DomainError("ASR_NOT_CONFIGURED", 503);

  const bytes = await getObjectBytes(key);
  if (!bytes) throw new DomainError("ASR_OBJECT_MISSING", 404);
  // Chặn TRƯỚC khi mã hoá: chính bước mã hoá mới là chỗ tốn thêm 1,33 lần bộ nhớ.
  if (bytes.byteLength > ASR_MAX_BYTES) throw new DomainError("ASR_FILE_TOO_LARGE", 413);

  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ audio: bytes.toString("base64") }),
    },
  );
  const json = (await res.json()) as {
    success?: boolean;
    result?: {
      text?: string;
      segments?: AsrSegment[];
      transcription_info?: { duration?: number; language?: string };
      usage?: { neurons?: number };
    };
  };
  // Envelope của Cloudflare trả được HTTP 200 kèm `success: false`, nên phải soi cả hai.
  if (!res.ok || !json.success || !json.result) throw new DomainError("ASR_UPSTREAM", 502);

  const r = json.result;
  return {
    text: (r.text ?? "").trim(),
    // `result.vtt` CỐ Ý bị bỏ qua — xem ba lỗi đã đo được trong `asr-vtt.ts`.
    vtt: buildVtt(r.segments ?? []),
    durationSec: Math.round(r.transcription_info?.duration ?? 0),
    language: r.transcription_info?.language ?? null,
    neurons: r.usage?.neurons ?? 0,
  };
}
