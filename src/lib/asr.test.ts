import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/utils/cloudflare-bucket", () => ({ getObjectBytes: vi.fn() }));

import {
  ASR_DAILY_SECONDS_GLOBAL,
  ASR_DAILY_SECONDS_OWNER,
  ASR_MAX_BYTES,
  assertDailyBudget,
  transcribeObject,
} from "./asr";
import { getObjectBytes } from "@/utils/cloudflare-bucket";

const mockedBytes = vi.mocked(getObjectBytes);

/** Phản hồi thật của model, rút gọn từ số đo 2026-08-19 (`workers/asr/PROBE.md`). */
function cfResponse(over: Record<string, unknown> = {}) {
  return {
    success: true,
    errors: [],
    result: {
      text: " And so, my fellow Americans ",
      segments: [
        { start: 0, end: 1.2, text: " And so," },
        { start: 1.2, end: 2.4, text: " my fellow Americans" },
      ],
      // CỐ Ý đặt giá trị SAI CHUẨN đúng như model thật trả về, để chứng minh hàm
      // KHÔNG chép nó ra (đo được: phút = 60 trong dạng MM:SS + cue dài bằng 0).
      vtt: "WEBVTT\n\n60:03.140 --> 60:03.140\n rac\n",
      transcription_info: { language: "en", language_probability: 1, duration: 11.0 },
      usage: { neurons: 8.548876912399999 },
      ...over,
    },
  };
}

function stubFetch(body: unknown, ok = true, status = 200) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok, status, json: async () => body }) as Response),
  );
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  process.env.CLOUDFLARE_ACCOUNT_ID = "acc";
  process.env.CLOUDFLARE_ASR_TOKEN = "tok";
  mockedBytes.mockResolvedValue(Buffer.from("audio-bytes"));
});

describe("transcribeObject", () => {
  it("gửi audio dạng base64 và ánh xạ đúng phản hồi", async () => {
    stubFetch(cfResponse());

    const out = await transcribeObject("audio/a.mp3");

    expect(out).toEqual({
      text: "And so, my fellow Americans",
      vtt: "WEBVTT\n\n00:00:00.000 --> 00:00:01.200\nAnd so,\n\n00:00:01.200 --> 00:00:02.400\nmy fellow Americans\n",
      durationSec: 11,
      language: "en",
      neurons: 8.548876912399999,
    });
    const [, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    // `audio` BẮT BUỘC là chuỗi base64: ArrayBuffer/Uint8Array/Blob/stream đều bị
    // schema của model từ chối (PROBE §1). Đây là bất biến, không phải sở thích.
    expect(JSON.parse(String(init.body))).toEqual({
      audio: Buffer.from("audio-bytes").toString("base64"),
    });
  });

  it("gọi đúng URL model và mang token", async () => {
    stubFetch(cfResponse());

    await transcribeObject("audio/a.mp3");

    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "https://api.cloudflare.com/client/v4/accounts/acc/ai/run/@cf/openai/whisper-large-v3-turbo",
    );
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  // CỐ Ý không truyền `language`: đo được nó là LỆNH chứ không phải phỏng đoán — ép
  // sai ngôn ngữ thì model im lặng trả transcript sai kèm `language_probability: 1`.
  it("KHÔNG gửi trường language — để model tự nhận diện", async () => {
    stubFetch(cfResponse());

    await transcribeObject("audio/a.mp3");

    const [, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).not.toHaveProperty("language");
  });

  it("dựng vtt từ segments, KHÔNG chép result.vtt", async () => {
    stubFetch(cfResponse());

    const out = await transcribeObject("audio/a.mp3");

    expect(out.vtt).not.toContain("60:03.140");
    expect(out.vtt).not.toContain("rac");
  });

  it("thiếu cấu hình env ⇒ ASR_NOT_CONFIGURED, và không gọi mạng", async () => {
    delete process.env.CLOUDFLARE_ASR_TOKEN;
    stubFetch(cfResponse());

    await expect(transcribeObject("audio/a.mp3")).rejects.toThrow("ASR_NOT_CONFIGURED");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("object không có trong R2 ⇒ ASR_OBJECT_MISSING", async () => {
    mockedBytes.mockResolvedValue(null);
    stubFetch(cfResponse());

    await expect(transcribeObject("audio/gone.mp3")).rejects.toThrow("ASR_OBJECT_MISSING");
    expect(fetch).not.toHaveBeenCalled();
  });

  // Chặn TRƯỚC khi mã hoá base64: base64 của N byte tốn thêm 1,33 N, nên tệp quá to
  // là chuyện bộ nhớ của máy ta chứ không phải chuyện Cloudflare từ chối.
  it("tệp vượt ASR_MAX_BYTES ⇒ ASR_FILE_TOO_LARGE, không gọi mạng", async () => {
    mockedBytes.mockResolvedValue(Buffer.alloc(ASR_MAX_BYTES + 1));
    stubFetch(cfResponse());

    await expect(transcribeObject("audio/big.mp3")).rejects.toThrow("ASR_FILE_TOO_LARGE");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("Cloudflare trả non-2xx ⇒ ASR_UPSTREAM", async () => {
    stubFetch({ success: false, errors: [{ message: "Server Error" }] }, false, 500);

    await expect(transcribeObject("audio/a.mp3")).rejects.toThrow("ASR_UPSTREAM");
  });

  // Envelope của Cloudflare có thể trả HTTP 200 kèm `success: false`.
  it("envelope success:false ⇒ ASR_UPSTREAM dù HTTP 200", async () => {
    stubFetch({ success: false, errors: [{ message: "Invalid input" }] });

    await expect(transcribeObject("audio/a.mp3")).rejects.toThrow("ASR_UPSTREAM");
  });

  it("thiếu segments ⇒ vtt chỉ có header, không nổ", async () => {
    stubFetch(cfResponse({ segments: undefined }));

    const out = await transcribeObject("audio/a.mp3");

    expect(out.vtt).toBe("WEBVTT\n");
  });

  it("thiếu duration ⇒ 0, để tầng trên biết là chưa đo được", async () => {
    stubFetch(cfResponse({ transcription_info: {} }));

    const out = await transcribeObject("audio/a.mp3");

    expect(out.durationSec).toBe(0);
    expect(out.language).toBeNull();
  });

  it("làm tròn duration về giây nguyên", async () => {
    stubFetch(cfResponse({ transcription_info: { duration: 612.8326875, language: "vi" } }));

    const out = await transcribeObject("audio/a.mp3");

    expect(out.durationSec).toBe(613);
  });
});

describe("assertDailyBudget", () => {
  const NOW = new Date("2026-08-19T16:30:00.000Z");
  const arrange = (globalSec: number, ownerSec: number) => {
    prismaMock.mediaAsset.aggregate
      .mockResolvedValueOnce({ _sum: { durationSec: globalSec } })
      .mockResolvedValueOnce({ _sum: { durationSec: ownerSec } });
  };

  it("dưới cả hai trần ⇒ không ném", async () => {
    arrange(100, 50);
    await expect(assertDailyBudget("owner1", 600, NOW)).resolves.toBeUndefined();
  });

  it("vượt trần TOÀN HỆ THỐNG ⇒ ASR_DAILY_LIMIT", async () => {
    arrange(ASR_DAILY_SECONDS_GLOBAL, 0);
    await expect(assertDailyBudget("owner1", 1, NOW)).rejects.toThrow("ASR_DAILY_LIMIT");
  });

  it("vượt trần MỘT CHỦ SỞ HỮU ⇒ ASR_OWNER_LIMIT", async () => {
    arrange(0, ASR_DAILY_SECONDS_OWNER);
    await expect(assertDailyBudget("owner1", 1, NOW)).rejects.toThrow("ASR_OWNER_LIMIT");
  });

  it("đúng bằng trần vẫn đi qua; chỉ VƯỢT mới chặn", async () => {
    arrange(ASR_DAILY_SECONDS_GLOBAL - 60, ASR_DAILY_SECONDS_OWNER - 60);
    await expect(assertDailyBudget("owner1", 60, NOW)).resolves.toBeUndefined();
  });

  // Hạn mức Cloudflare reset 00:00 UTC, không theo giờ Việt Nam. Đếm theo mốc địa
  // phương sẽ cho hai trần lệch pha nhau 7 tiếng.
  it("đếm từ 00:00 UTC của ngày chứa `now`", async () => {
    arrange(0, 0);
    await assertDailyBudget("owner1", 10, NOW);

    const call = prismaMock.mediaAsset.aggregate.mock.calls[0][0];
    expect(call.where.transcriptRequestedAt.gte).toEqual(new Date("2026-08-19T00:00:00.000Z"));
  });

  it("asset mồ côi (ownerId null) chỉ bị chặn bởi trần toàn hệ thống", async () => {
    prismaMock.mediaAsset.aggregate.mockResolvedValueOnce({ _sum: { durationSec: 0 } });
    await expect(assertDailyBudget(null, 10, NOW)).resolves.toBeUndefined();
    expect(prismaMock.mediaAsset.aggregate).toHaveBeenCalledTimes(1);
  });

  it("tổng null (tập rỗng — dạng Prisma thật sự trả) coi như 0", async () => {
    arrange(null as unknown as number, null as unknown as number);
    await expect(assertDailyBudget("owner1", 10, NOW)).resolves.toBeUndefined();
  });

  // Test TRÊN một mình KHÔNG chứng minh được gì về `?? 0`: trong JS `null + 10 === 10`,
  // nên bỏ `?? 0` đi nó vẫn xanh (đã kiểm bằng đột biến code). Chỉ **undefined** mới
  // cho NaN, và NaN so sánh luôn false ⇒ cổng chặn mở toang trong im lặng. Đây là test
  // duy nhất trong nhóm này thật sự khoá cái `?? 0` đó.
  it("tổng undefined vẫn CHẶN đúng chứ không lọt vì NaN", async () => {
    prismaMock.mediaAsset.aggregate
      .mockResolvedValueOnce({ _sum: {} })
      .mockResolvedValueOnce({ _sum: {} });
    await expect(assertDailyBudget("owner1", ASR_DAILY_SECONDS_GLOBAL + 1, NOW)).rejects.toThrow(
      "ASR_DAILY_LIMIT",
    );
  });

  it("tổng undefined ở nhánh chủ sở hữu cũng chặn đúng", async () => {
    prismaMock.mediaAsset.aggregate
      .mockResolvedValueOnce({ _sum: { durationSec: 0 } })
      .mockResolvedValueOnce({ _sum: {} });
    await expect(assertDailyBudget("owner1", ASR_DAILY_SECONDS_OWNER + 1, NOW)).rejects.toThrow(
      "ASR_OWNER_LIMIT",
    );
  });

  it("truy vấn của chủ sở hữu có lọc theo ownerId", async () => {
    arrange(0, 0);
    await assertDailyBudget("owner1", 10, NOW);

    const call = prismaMock.mediaAsset.aggregate.mock.calls[1][0];
    expect(call.where.ownerId).toBe("owner1");
  });
});
