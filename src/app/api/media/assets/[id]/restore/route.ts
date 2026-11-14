import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// POST /api/media/assets/[id]/restore — đưa file ra khỏi thùng rác (spec 2026-08-08).
// Khôi phục là tức thì và không mất gì: bits chưa bao giờ bị xoá, chỉ đường đọc bị
// chặn, nên ảnh/video trong bài học hiện lại đúng như trước.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;

    const asset = await prisma.mediaAsset.findUnique({
      where: { id },
      select: { id: true, ownerId: true, deletedAt: true },
    });
    // Scope cứng theo ownerId như GET/PATCH/DELETE: thiếu hoặc của người khác đều
    // là 404, không lộ sự tồn tại (admin bypass, D-196).
    if (!asset || (user.role !== "admin" && asset.ownerId !== user.id)) {
      return jsonError(404, "Asset not found");
    }
    if (!asset.deletedAt) return jsonError(409, "NOT_TRASHED");

    await prisma.mediaAsset.update({
      where: { id },
      // `purgeWarnedAt` phải reset: giữ lại thì lần bỏ vào thùng rác sau sẽ tới hạn
      // purge mà không có cảnh báo nào (cron chỉ purge row đã được cảnh báo ≥24h).
      data: { deletedAt: null, deletedById: null, purgeWarnedAt: null },
    });
    return jsonOk({ restored: true });
  } catch (error) {
    return handleApiError(error, "POST /api/media/assets/[id]/restore", req);
  }
}
