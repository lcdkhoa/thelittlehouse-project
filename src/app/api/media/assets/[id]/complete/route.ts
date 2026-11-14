import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { canManageAsset } from "@/lib/media-assets";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/media/assets/[id]/complete — đóng dấu READY cho một upload AUDIO sau khi
// client đã PUT xong bits lên R2.
//
// Vì sao AUDIO cần route này mà VIDEO thì không: vòng đời video do Bunny đóng dấu qua
// `media/video/[id]/status` (D-199), còn audio đi thẳng lên R2 bằng presigned PUT nên
// KHÔNG có ai báo lại. Hệ quả đo được 2026-08-19 trên production: 3/3 asset AUDIO
// đang kẹt `UPLOADING`, và `durationSec` null ở cả ba.
//
// Định nghĩa "sẵn sàng" của audio là "bits đã ở R2", tức là có `url` — chính định
// nghĩa mà `assets/[id]/replace/route.ts` đã dùng để cho phép thay tệp audio.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;

    const asset = await prisma.mediaAsset.findUnique({
      where: { id },
      select: { id: true, kind: true, url: true, status: true, ownerId: true, courseId: true },
    });
    if (!asset || !(await canManageAsset(user, asset))) return jsonError(404, "Asset not found");
    if (asset.kind !== "AUDIO") return jsonError(400, "errors.media.completeAudioOnly");
    if (!asset.url) return jsonError(409, "errors.media.completeNoBits");

    // Idempotent. Client gọi route này trong một khối try/catch không chặn, nên gọi
    // trùng là bình thường; coi đó là lỗi sẽ đẻ ra toast vô nghĩa cho giáo viên.
    if (asset.status !== "READY") {
      await prisma.mediaAsset.update({ where: { id }, data: { status: "READY" } });
    }
    return jsonOk({ status: "READY" });
  } catch (error) {
    return handleApiError(error, "POST /api/media/assets/[id]/complete", req);
  }
}
