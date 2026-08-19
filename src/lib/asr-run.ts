import "server-only";
import { transcribeObject } from "@/lib/asr";
import { DomainError } from "@/lib/domain-error";
import { prisma } from "@/lib/prisma";

/**
 * Chạy một lần ASR rồi hạ cánh kết quả vào DB (D-394).
 *
 * **Hàm này KHÔNG BAO GIỜ ném.** Người gọi là `void runTranscription(id)` chạy sau khi
 * route đã trả 202, nên một promise bị từ chối ở đó thành unhandled rejection và giết
 * cả tiến trình Node. Ngay cả lần ghi lỗi cuối cùng cũng được bọc.
 *
 * Tách khỏi route để test được mà không phải đi vòng qua HTTP, và để cron `asr-sweep`
 * gọi lại đúng cùng một đường khi một job kẹt.
 */
export async function runTranscription(assetId: string): Promise<void> {
  try {
    const asset = await prisma.mediaAsset.findUnique({
      where: { id: assetId },
      select: { id: true, providerKey: true },
    });
    // Row biến mất (bị xoá/thay giữa chừng) hoặc không có bits để đọc ⇒ im lặng dừng.
    // Không ghi FAILED: không còn gì để giáo viên thử lại, và một dòng đỏ vô cớ trong
    // giao diện còn khó hiểu hơn là không có gì.
    if (!asset?.providerKey) return;

    await prisma.mediaAsset.update({
      where: { id: assetId },
      data: { transcriptStatus: "RUNNING" },
    });

    const out = await transcribeObject(asset.providerKey);
    await prisma.mediaAsset.update({
      where: { id: assetId },
      data: {
        transcript: out.text || null,
        transcriptVtt: out.vtt,
        transcriptSource: "asr",
        transcriptStatus: "DONE",
        transcriptError: null,
        // Ghi đè độ dài bằng số của model: giá trị đang có do CLIENT khai
        // (`probeAudioDuration`) nên chỉ là gợi ý, còn `transcription_info.duration`
        // là số đo thật và cũng chính là thứ Cloudflare tính hạn mức. Model trả 0
        // nghĩa là nó không đo được ⇒ giữ nguyên giá trị cũ thay vì xoá đi.
        ...(out.durationSec > 0 ? { durationSec: out.durationSec } : {}),
      },
    });
  } catch (error) {
    // Ghi KHOÁ i18n, không ghi câu tiếng Anh của thư viện: cột này được hiển thị cho
    // giáo viên qua bảng dịch, nên chỉ khoá mới dịch được (D-317).
    const code = error instanceof DomainError ? error.message : "ASR_UNKNOWN";
    await prisma.mediaAsset
      .update({
        where: { id: assetId },
        data: { transcriptStatus: "FAILED", transcriptError: code },
      })
      .catch(() => {
        /* row đã biến mất, hoặc DB đang hỏng — không còn chỗ nào để ghi lỗi nữa */
      });
  }
}
