import type { NextRequest } from "next/server";
import { handleApiError, jsonError } from "@/lib/api-helpers";
import { getCurrentUser } from "@/lib/auth";
import { clientIp } from "@/lib/client-ip";
import { canDownloadAttachment } from "@/lib/lesson-attachments";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { presignAttachmentGet } from "@/utils/attachment-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/attachments/[id]/download ──────────────────────────────────────
// Cổng duy nhất để tải một tệp đính kèm. Kiểm quyền TRƯỚC, presign SAU: URL
// presigned bỏ qua mọi kiểm tra nên chỉ được phát ra khi đã chắc người này được
// phép. 302 (không phải JSON) để `<a href>` tải thẳng, không cần JS.
//
// Bits KHÔNG chảy qua route này — client đi thẳng tới R2 bằng URL đã ký, nên
// không có chuyện nạp cả file vào RAM của serverless function.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const attachment = await prisma.lessonAttachment.findUnique({
      where: { id },
      select: { courseId: true, lessonId: true, r2Key: true, fileName: true },
    });
    if (!attachment) return jsonError(404, "Attachment not found");

    const user = await getCurrentUser();
    const shareToken =
      req.nextUrl?.searchParams?.get("share") ??
      (req.url ? new URL(req.url).searchParams.get("share") : null);
    const isGuest = !user && !!shareToken;

    if (isGuest) {
      await enforceRateLimit("guest-download:" + clientIp(req), {
        name: "download",
        limit: 60,
        windowSec: 60,
      });
    }

    if (
      !(await canDownloadAttachment(attachment, user, {
        shareToken: isGuest ? shareToken : undefined,
      }))
    ) {
      return jsonError(403, "You do not have access to this file");
    }

    const url = await presignAttachmentGet(attachment.r2Key, attachment.fileName);
    return new Response(null, {
      status: 302,
      headers: {
        Location: url,
        // Phiếu ngắn hạn: proxy/CDN cache lại thì người khác dùng được URL đã ký.
        "Cache-Control": "no-store, must-revalidate",
      },
    });
  } catch (error) {
    return handleApiError(error, "GET /api/attachments/[id]/download");
  }
}
