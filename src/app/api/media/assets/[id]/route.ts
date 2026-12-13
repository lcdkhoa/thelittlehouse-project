import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { logAdminAction } from "@/lib/admin-audit";
import { requireAuth } from "@/lib/auth";
import { TRANSCRIPT_MAX_LEN } from "@/lib/audio-transcript";
import { canManageAsset } from "@/lib/media-assets";
import { purgeAsset } from "@/lib/media-trash";
import { countUsage, findUsage } from "@/lib/media-usage";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Messages are i18n KEYS (D-317): the client resolves them under the matching
// box, and raw zod English would degrade to "Invalid data." there.
const mediaAssetPatchSchema = z.object({
  name: z
    .string()
    .min(1, "errors.field.mediaNameRequired")
    .max(300, "errors.field.mediaNameRequired")
    .optional(),
  description: z.string().max(2000, "errors.field.mediaDescriptionTooLong").nullable().optional(),
  // Transcript of an AUDIO asset (D-251). Free on every plan; null clears it.
  transcript: z
    .string()
    .max(TRANSCRIPT_MAX_LEN, "errors.field.transcriptTooLong")
    .nullable()
    .optional(),
});

/**
 * Ai đang hỏi — `findUsage` chỉ liệt kê những nơi người này được phép xem (spec
 * §6). Admin thấy hết; giáo viên chỉ thấy khoá học mình sở hữu hoặc đang co-teach.
 */
const viewerOf = (user: { id: string; role: string }) => ({
  userId: user.id,
  isAdmin: user.role === "admin",
});

const DETAIL_SELECT = {
  id: true,
  kind: true,
  provider: true,
  status: true,
  bunnyVideoId: true,
  url: true,
  providerKey: true,
  name: true,
  description: true,
  transcript: true,
  transcriptSource: true,
  // Ba cột trạng thái ASR (D-394) để giao diện biết đang chạy / hỏng vì sao.
  // `transcriptVtt` CỐ Ý KHÔNG có mặt: nó tới ~366 KB cho tệp 60 phút và không màn
  // hình nào đọc nó.
  transcriptStatus: true,
  transcriptError: true,
  sizeBytes: true,
  durationSec: true,
  width: true,
  height: true,
  ownerId: true,
  courseId: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

// GET /api/media/assets/[id] — asset detail + the lessons/questions it's used in.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;

    const asset = await prisma.mediaAsset.findUnique({ where: { id }, select: DETAIL_SELECT });
    // Phạm vi theo ĐỘI DẠY, không theo một chủ sở hữu (D-394): admin bỏ qua (D-196),
    // chủ sở hữu và trợ giảng ACCEPTED của khoá đều thấy. Tệp không tồn tại và tệp
    // của người khác đều trả 404 — không rò rỉ sự tồn tại.
    if (!asset || !(await canManageAsset(user, asset))) {
      return jsonError(404, "Asset not found");
    }

    const { refs, hiddenCount } = await findUsage(
      { id: asset.id, kind: asset.kind, bunnyVideoId: asset.bunnyVideoId, url: asset.url },
      viewerOf(user),
    );

    return jsonOk({
      asset: {
        ...asset,
        createdAt: asset.createdAt.toISOString(),
        updatedAt: asset.updatedAt.toISOString(),
      },
      usage: refs,
      // Nơi có tham chiếu nhưng người hỏi không được xem (spec §6): vẫn ĐẾM đủ,
      // chỉ giới hạn phần LIỆT KÊ ⇒ UI nói "và n nơi khác".
      usageHidden: hiddenCount,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/media/assets/[id]", req);
  }
}

// PATCH /api/media/assets/[id] — edit the human metadata (name/description) only.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;

    const asset = await prisma.mediaAsset.findUnique({
      where: { id },
      select: { ownerId: true, courseId: true },
    });
    if (!asset || !(await canManageAsset(user, asset))) {
      return jsonError(404, "Asset not found");
    }

    const patch = mediaAssetPatchSchema.parse(await req.json());
    const updated = await prisma.mediaAsset.update({
      where: { id },
      data: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        // `transcriptSource` is stamped alongside the text so a future ASR pass can
        // tell machine output from a human edit without another migration (D-251).
        ...(patch.transcript !== undefined
          ? patch.transcript === null || patch.transcript.trim() === ""
            ? { transcript: null, transcriptSource: null }
            : { transcript: patch.transcript, transcriptSource: "manual" }
          : {}),
      },
      select: DETAIL_SELECT,
    });

    return jsonOk({
      asset: {
        ...updated,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    return handleApiError(error, "PATCH /api/media/assets/[id]", req);
  }
}

// DELETE /api/media/assets/[id] — bỏ vào THÙNG RÁC (spec 2026-08-08). Bits trên
// provider không bị đụng; chỉ `?permanent=1` trên một row đã ở thùng rác mới xoá
// thật (và đó là chỗ duy nhất trong route này gọi provider cleanup).
//
// Chặn khi đang dùng áp ở BƯỚC BỎ VÀO THÙNG RÁC — đó là lúc nội dung bắt đầu ẩn
// (spec §5.4), nên đó là lúc phải chặn. Admin `?force=1` vượt đúng cái 409 đó và
// KHÔNG null-out ref nào: bits còn nguyên nên bài học vẫn trỏ vào file, và khôi
// phục phải trả lại đúng trạng thái trước đó.
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;

    const asset = await prisma.mediaAsset.findUnique({ where: { id }, select: DETAIL_SELECT });
    if (!asset || !(await canManageAsset(user, asset))) {
      return jsonError(404, "Asset not found");
    }

    const forced = req.nextUrl.searchParams.get("force") === "1" && user.role === "admin";
    const permanent = req.nextUrl.searchParams.get("permanent") === "1";

    // Hai chốt trạng thái. `permanent` chỉ hợp lệ trên row ĐÃ ở thùng rác — nếu
    // không, một cú bấm sẽ xoá vĩnh viễn và cả thùng rác thành vô nghĩa.
    if (permanent && !asset.deletedAt) return jsonError(409, "NOT_TRASHED");
    if (!permanent && asset.deletedAt) return jsonError(409, "ALREADY_TRASHED");

    if (permanent) {
      const { refs } = await purgeAsset(
        {
          id: asset.id,
          kind: asset.kind,
          bunnyVideoId: asset.bunnyVideoId,
          url: asset.url,
          providerKey: asset.providerKey,
        },
        viewerOf(user),
      );
      // Ghi audit khi admin ra tay HOẶC khi vừa tạo ra một cái lỗ trong nội dung —
      // sau khi row biến mất thì đây là dấu vết duy nhất còn lại.
      if (forced || user.role === "admin" || refs.length) {
        await logAdminAction({
          actor: { id: user.id, email: user.email },
          action: "media_asset.delete",
          resource: "media_asset",
          targetId: asset.id,
          targetLabel: asset.name,
          detail: { kind: asset.kind, permanent: true, refs: refs.length },
        });
      }
      return jsonOk({ deleted: true });
    }

    // Lượt dùng tính live (spec §3/§6). Từ PHA B nhánh này chạm CẢ ẢNH: chốt 409 ở
    // bước bỏ vào thùng rác chính là thứ THAY CHO việc ẩn ảnh bìa / ảnh nền / media
    // câu hỏi — một ảnh đang làm cover thì không vào được thùng rác, nên không cần
    // đụng 28 chỗ đọc `coverImage` (spec §5.4). Chốt chỉ nhìn `count`, KHÔNG quan
    // tâm `complete`: chưa soi hết mà đã thấy một nơi thì vẫn phải chặn.
    const usage = await countUsage(
      [{ id: asset.id, kind: asset.kind, bunnyVideoId: asset.bunnyVideoId, url: asset.url }],
      // Cầu chì tính trên phạm vi CHỦ SỞ HỮU của asset — người đang bấm có thể là
      // admin, nhưng câu hỏi "ảnh này đã soi hết chưa" thuộc về kho của chủ nó.
      { ownerId: asset.ownerId },
    );
    const usedCount = usage.get(asset.id)?.count ?? 0;

    if (usedCount > 0 && !forced) {
      const { refs, hiddenCount } = await findUsage(
        { id: asset.id, kind: asset.kind, bunnyVideoId: asset.bunnyVideoId, url: asset.url },
        viewerOf(user),
      );
      return jsonError(409, "IN_USE", { usedCount, usage: refs, usageHidden: hiddenCount });
    }

    await prisma.mediaAsset.update({
      where: { id: asset.id },
      data: { deletedAt: new Date(), deletedById: user.id, purgeWarnedAt: null },
    });

    // Audit khi admin vượt rào (D-198). Hành động khác trước: chỉ là "ẩn + hẹn 7
    // ngày", nên tên action cũng phải khác `media_asset.delete`.
    if (forced) {
      await logAdminAction({
        actor: { id: user.id, email: user.email },
        action: "media_asset.trash",
        resource: "media_asset",
        targetId: asset.id,
        targetLabel: asset.name,
        detail: { kind: asset.kind, forced: true, usedCount },
      });
    }

    return jsonOk({ trashed: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/media/assets/[id]", req);
  }
}
