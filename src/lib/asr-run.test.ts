import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/asr", () => ({ transcribeObject: vi.fn() }));

import { runTranscription } from "./asr-run";
import { transcribeObject } from "@/lib/asr";
import { DomainError } from "@/lib/domain-error";

const mockedTranscribe = vi.mocked(transcribeObject);

const OK = {
  text: "Xin chao cac ban",
  vtt: "WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nXin chao\n",
  durationSec: 613,
  language: "vi",
  neurons: 476.3,
};

/** Lấy đối số `data` của lần `update` thứ n (0 = đóng dấu RUNNING). */
const dataOf = (n: number) => prismaMock.mediaAsset.update.mock.calls[n][0].data;

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  prismaMock.mediaAsset.findUnique.mockResolvedValue({ id: "m1", providerKey: "audio/a.mp3" });
  prismaMock.mediaAsset.update.mockResolvedValue({});
  mockedTranscribe.mockResolvedValue(OK);
});

describe("runTranscription", () => {
  it("đóng dấu RUNNING trước khi gọi model", async () => {
    await runTranscription("m1");

    expect(dataOf(0)).toEqual({ transcriptStatus: "RUNNING" });
  });

  it("ghi text, vtt và nguồn 'asr' khi thành công", async () => {
    await runTranscription("m1");

    expect(dataOf(1)).toMatchObject({
      transcript: "Xin chao cac ban",
      transcriptVtt: OK.vtt,
      transcriptSource: "asr",
      transcriptStatus: "DONE",
      transcriptError: null,
    });
  });

  // `durationSec` đang có là do CLIENT khai (`probeAudioDuration`), tức gợi ý.
  // `transcription_info.duration` là số đo của chính model — và cũng là thứ Cloudflare
  // tính hạn mức — nên nó phải thắng.
  it("ghi đè durationSec bằng số đo của model", async () => {
    await runTranscription("m1");

    expect(dataOf(1)).toMatchObject({ durationSec: 613 });
  });

  it("model trả duration 0 ⇒ KHÔNG đụng tới durationSec đang có", async () => {
    mockedTranscribe.mockResolvedValue({ ...OK, durationSec: 0 });

    await runTranscription("m1");

    expect(dataOf(1)).not.toHaveProperty("durationSec");
  });

  it("text rỗng ⇒ ghi null chứ không ghi chuỗi rỗng", async () => {
    mockedTranscribe.mockResolvedValue({ ...OK, text: "" });

    await runTranscription("m1");

    expect(dataOf(1)).toMatchObject({ transcript: null });
  });

  it("DomainError hạ cánh thành FAILED kèm đúng KHOÁ i18n", async () => {
    mockedTranscribe.mockRejectedValue(new DomainError("ASR_UPSTREAM", 502));

    await runTranscription("m1");

    expect(dataOf(1)).toEqual({ transcriptStatus: "FAILED", transcriptError: "ASR_UPSTREAM" });
  });

  // Câu tiếng Anh của thư viện KHÔNG được rơi vào cột này: nó được hiển thị cho giáo
  // viên qua bảng i18n, nên chỉ khoá mới dịch được (D-317).
  it("lỗi lạ hạ cánh thành ASR_UNKNOWN, không phải message thô", async () => {
    mockedTranscribe.mockRejectedValue(new Error("socket hang up"));

    await runTranscription("m1");

    expect(dataOf(1)).toEqual({ transcriptStatus: "FAILED", transcriptError: "ASR_UNKNOWN" });
  });

  // Người gọi là `void runTranscription(id)` sau khi route đã trả 202. Một promise bị
  // từ chối ở đó thành unhandled rejection và giết cả tiến trình Node.
  it("KHÔNG BAO GIỜ ném, kể cả khi chính lần ghi lỗi cũng hỏng", async () => {
    mockedTranscribe.mockRejectedValue(new Error("boom"));
    prismaMock.mediaAsset.update
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error("DB mat ket noi"));

    await expect(runTranscription("m1")).resolves.toBeUndefined();
  });

  it("asset biến mất giữa chừng ⇒ im lặng dừng, không gọi model", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(null);

    await runTranscription("m1");

    expect(mockedTranscribe).not.toHaveBeenCalled();
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("asset không có providerKey ⇒ không có bits để đọc, dừng", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ id: "m1", providerKey: null });

    await runTranscription("m1");

    expect(mockedTranscribe).not.toHaveBeenCalled();
  });

  it("truyền đúng providerKey sang lib", async () => {
    await runTranscription("m1");

    expect(mockedTranscribe).toHaveBeenCalledWith("audio/a.mp3");
  });
});
