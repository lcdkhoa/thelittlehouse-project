import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext, requirePermission } from "@/lib/auth";
import { clientIp } from "@/lib/client-ip";
import { getLessonContext, getLessonGate } from "@/lib/course-access";
import { DomainError } from "@/lib/domain-error";
import { collectBlockedEmbedUrls } from "@/lib/embed-guard";
import { syncBodyMediaRefs } from "@/lib/media-body-refs";
import { collectBodyMediaUrls } from "@/lib/media-ref-keys";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { verifyShareToken } from "@/lib/share-access";
import { findTrashedImageUrls } from "@/lib/trashed-media";
import { lessonContentSchema } from "@/lib/validation";
import { readLessonContent, writeLessonContent } from "@/utils/lesson-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/lessons/[id]/content ────────────────────────────────────────────
// Reading body (block JSON) from R2, GATED: drafts are owner/admin only, and a
// locked module (password/schedule) returns 403 — owners/admins bypass gating.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getAuthContext(req);
    // Mô phỏng học sinh chặt (D-349). Chốt `if (gate.lock.locked)` bên dưới KHÔNG
    // cần sửa: nó vốn không có đường vòng cho nhân sự, vì computeModuleLock đã
    // trả sẵn câu trả lời đúng cho từng vai.
    const simulate = req.nextUrl.searchParams.get("simulate") === "1";
    const shareToken = req.nextUrl.searchParams.get("share");
    const isGuest = !ctx.user && !!shareToken;

    if (isGuest) {
      await enforceRateLimit("guest-content:" + clientIp(req), {
        name: "content",
        limit: 120,
        windowSec: 60,
      });
    }

    const gate = await getLessonGate(id, ctx.user, {
      simulate,
      guestToken: isGuest ? shareToken : undefined,
    });
    if (!gate) return jsonError(404, "Lesson not found");
    // Access via share token (D-233): a valid token grants read access to a
    // shared (e.g. PRIVATE) course's bodies in place of canView, regardless of login state.
    const hasShareAccess =
      gate.canView || (shareToken ? await verifyShareToken(gate.courseId, shareToken) : false);
    if (!hasShareAccess) return jsonError(404, "Lesson not found");
    if (gate.lock.locked) return jsonError(403, "This module is locked");

    const content = await readLessonContent(gate.courseId, id);
    // Sidecar: chỉ NÓI cho renderer biết URL nào đang ở thùng rác. KHÔNG sửa doc
    // — GET này cũng là bộ nạp của BlockEditor (`BlockEditor.tsx:75`) và autosave
    // sẽ PUT doc ngược lại (`:123`), nên một transform ở đây sẽ đóng đinh
    // placeholder lên R2 và xoá vĩnh viễn URL ảnh gốc.
    const trashedMedia = await findTrashedImageUrls(content);
    return jsonOk({ content, trashedMedia });
  } catch (error) {
    return handleApiError(error, "GET /api/lessons/[id]/content");
  }
}

// ─── PUT /api/lessons/[id]/content ────────────────────────────────────────────
// Owner/admin only. Stores the block JSON in R2.
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    await requirePermission(req, "update", "lesson", { courseId: ctx.courseId });
    const { content } = lessonContentSchema.parse(await req.json());

    // Gate AN TOÀN: URL nhúng ngoài allowlist bị từ chối, kể cả chủ khoá ultra
    // và admin. Gate THƯƠNG MẠI (external_embed) cố ý KHÔNG kiểm ở đây — chỉ ẩn
    // nút phía client, nếu không thì chủ khoá xuống hạng sẽ mất sạch embed cũ
    // ngay lần lưu kế tiếp (spec 2026-08-04 §6.2/§9.6).
    if (collectBlockedEmbedUrls(content).length > 0) {
      throw new DomainError("EMBED_SOURCE_NOT_ALLOWED", 400);
    }

    await writeLessonContent(ctx.courseId, id, content);

    // Index tham chiếu media (spec §7, pha C). Doc KHÔNG bị đụng — chỉ được ĐỌC
    // để rút khoá; bảng index nằm riêng (bất biến #2).
    //
    // Thứ tự BẮT BUỘC: đồng bộ ref TRƯỚC, đóng dấu cầu chì SAU. Hỏng ở bước dấu
    // ⇒ cầu chì vẫn mở ⇒ nhãn nói "Không xác định" (an toàn). Đảo lại thì bài học
    // khai "đã soi hết" mà chưa có ref nào ⇒ "Chưa dùng" sai ⇒ mất ảnh.
    await syncBodyMediaRefs({ source: "BODY", lessonId: id }, collectBodyMediaUrls(content));
    // Đóng dấu MỖI lượt lưu (một UPDATE có index), KHÔNG núp sau no-op guard của
    // `syncBodyMediaRefs`: một bài học chưa từng đóng dấu mà tập khoá tình cờ
    // khớp (cả hai đều rỗng) sẽ không bao giờ hạ được cầu chì.
    await prisma.lesson.update({ where: { id }, data: { bodyIndexedAt: new Date() } });

    return jsonOk({ ok: true });
  } catch (error) {
    return handleApiError(error, "PUT /api/lessons/[id]/content");
  }
}
