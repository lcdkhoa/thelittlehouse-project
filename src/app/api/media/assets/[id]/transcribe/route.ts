import { after, type NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { ASR_MAX_SECONDS, assertDailyBudget } from "@/lib/asr";
import { runTranscription } from "@/lib/asr-run";
import { requireAuth } from "@/lib/auth";
import { canManageAsset } from "@/lib/media-assets";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/media/assets/[id]/transcribe — xin một lần chạy ASR cho tệp audio (D-394).
//
// Trả **202 ngay** rồi chạy tiếp bằng promise trong cùng tiến trình. KHÔNG chạy đồng
// bộ: tệp 60 phút mất 124 giây ở phía Cloudflare (đo 2026-08-19), trong khi app đi qua
// Cloudflare Tunnel và biên Cloudflare cắt phản hồi gốc ở khoảng 100 giây. Bản đồng bộ
// vì thế sẽ chết đúng với loại tệp mà tính năng này sinh ra để phục vụ.
//
// **Miễn phí mọi gói** (D-394) — CỐ Ý không có `requireFeature`/`getLimit` ở đây, giống
// transcript gõ tay của D-251. Thứ chặn lạm dụng là hai trần theo NGÀY trong
// `assertDailyBudget`, không phải bậc thuê bao.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;

    const asset = await prisma.mediaAsset.findUnique({
      where: { id },
      select: {
        id: true,
        kind: true,
        url: true,
        providerKey: true,
        ownerId: true,
        courseId: true,
        durationSec: true,
        transcript: true,
        transcriptStatus: true,
        deletedAt: true,
      },
    });
    if (!asset || !(await canManageAsset(user, asset))) return jsonError(404, "Asset not found");
    if (asset.kind !== "AUDIO") return jsonError(400, "errors.asr.audioOnly");
    if (asset.deletedAt) return jsonError(409, "ASSET_TRASHED");
    if (!asset.providerKey) return jsonError(409, "errors.asr.noBits");
    if (asset.transcriptStatus === "PENDING" || asset.transcriptStatus === "RUNNING") {
      return jsonError(409, "ASR_ALREADY_RUNNING");
    }

    // Ghi đè công sức gõ tay của giáo viên phải là hành động CÓ Ý, không phải hệ quả
    // phụ của một cú bấm nhầm. Chuỗi toàn khoảng trắng không tính là "đã có".
    const overwrite = req.nextUrl.searchParams.get("overwrite") === "1";
    if (asset.transcript && asset.transcript.trim() && !overwrite) {
      return jsonError(409, "ASR_TRANSCRIPT_EXISTS");
    }

    // `durationSec` null là tệp cũ chưa từng đo. Khi đó không chặn được theo độ dài và
    // trần byte trong `transcribeObject` là hàng rào duy nhất — hạn chế đã biết, ghi ra
    // chứ không giấu.
    if (asset.durationSec && asset.durationSec > ASR_MAX_SECONDS) {
      return jsonError(413, "ASR_FILE_TOO_LONG");
    }
    await assertDailyBudget(asset.ownerId, asset.durationSec ?? 0, new Date());

    await prisma.mediaAsset.update({
      where: { id },
      data: {
        transcriptStatus: "PENDING",
        transcriptError: null,
        transcriptRequestedAt: new Date(),
      },
    });

    // `after` là API CHÍNH THỨC của Next cho việc chạy sau khi phản hồi đã gửi
    // (`next/server`, Next 16.2.12 — đã kiểm trong `node_modules`). Dùng nó thay cho
    // một promise thả trôi, vì nó là hợp đồng có tài liệu chứ không phải suy đoán về
    // vòng đời tiến trình.
    //
    // Đường lui có thật chứ không phải phòng xa: `after` NÉM khi được gọi ngoài request
    // scope (`workAsyncStorage` rỗng) — đúng tình huống unit test gọi thẳng handler.
    // Trên máy chủ Node dài hạn, promise thả trôi vẫn chạy tới nơi.
    //
    // Cả hai đường đều an toàn vì `runTranscription` được viết để KHÔNG BAO GIỜ ném.
    // Còn nếu tiến trình chết giữa chừng — một lần deploy là đủ — cron `asr-sweep`
    // nhặt lại job kẹt.
    try {
      after(() => runTranscription(id));
    } catch {
      void runTranscription(id);
    }

    return jsonOk({ status: "PENDING" }, 202);
  } catch (error) {
    return handleApiError(error, "POST /api/media/assets/[id]/transcribe", req);
  }
}
