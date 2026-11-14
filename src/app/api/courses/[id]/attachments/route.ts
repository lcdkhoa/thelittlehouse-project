import type { NextRequest } from "next/server";
import { z } from "zod";
import { DomainError, handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getCurrentUser, requirePermission } from "@/lib/auth";
import { isAllowedAttachment } from "@/lib/attachment-mime";
import { clientIp } from "@/lib/client-ip";
import { getCourseViewAccess } from "@/lib/course-access";
import { getTrialLesson } from "@/lib/course-trial";
import { getLimitForTier } from "@/lib/entitlements";
import { assertStorageWithin, usedBytesForOwner } from "@/lib/media-storage";
import { loadViewerOverrides } from "@/lib/class-schedule";
import { computeAccessLock, lessonLockTiers } from "@/lib/module-gating";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { verifyShareToken } from "@/lib/share-access";
import { effectiveTier } from "@/lib/subscription-core";
import { attachmentObjectSize, deleteAttachmentObject } from "@/utils/attachment-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Hình dạng gửi ra client. KHÔNG có r2Key — handle nội bộ, không lộ. */
const DTO_SELECT = {
  id: true,
  name: true,
  fileName: true,
  mime: true,
  sizeBytes: true,
  lessonId: true,
  sortOrder: true,
  createdAt: true,
} as const;

type AttachmentRow = {
  id: string;
  name: string;
  fileName: string;
  mime: string;
  sizeBytes: number;
  lessonId: string | null;
  sortOrder: number;
  createdAt: Date;
};

/**
 * Map tường minh sang DTO thay vì chỉ tin `select` ở query. `select` chặn r2Key
 * lộ ra khi chạy thật (Prisma áp select ở tầng DB), nhưng nếu ai đó lỡ đổi
 * `DTO_SELECT` hoặc join thêm cột, phép map này là lớp chặn thứ hai không phụ
 * thuộc vào việc query có đúng hay không.
 */
function toAttachmentDto(row: AttachmentRow) {
  return {
    id: row.id,
    name: row.name,
    fileName: row.fileName,
    mime: row.mime,
    sizeBytes: row.sizeBytes,
    lessonId: row.lessonId,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
  };
}

const registerSchema = z.object({
  key: z.string().trim().min(1).max(600),
  fileName: z
    .string()
    .trim()
    .min(1, "errors.field.attachmentFileNameRequired")
    .max(300, "errors.field.attachmentFileNameRequired"),
  name: z
    .string()
    .trim()
    .min(1, "errors.field.attachmentNameRequired")
    .max(300, "errors.field.attachmentNameRequired"),
  mime: z.string().trim().min(1),
  sizeBytes: z.number().int().positive(),
  lessonId: z.string().min(1).nullable().optional(),
});

// ─── GET /api/courses/[id]/attachments ───────────────────────────────────────
// Danh sách tệp của khoá. `?lessonId=<id>` giới hạn về đúng bài đó; không truyền
// thì trả CẢ tệp cấp khoá lẫn tệp mọi bài (dùng cho màn quản lý của giáo viên).
//
// CỐ Ý dùng canViewContent (không phải canView): tệp đính kèm là NỘI DUNG bài
// học, nên với khoá PRIVATE chỉ được mời là chưa đủ — phải đã ghi danh (§1.4).
// Route này KHÔNG xét module lock: nó phục vụ màn quản lý và tab Tệp, còn việc
// che tệp của module đang khoá do get-course-player làm, và mọi lượt tải thật
// đều đi qua route download vốn tự kiểm lock.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await getCurrentUser();
    const url = new URL(req.url);
    const shareToken = url.searchParams.getAll("share").at(-1) ?? null;
    const anon = !user;

    if (anon) {
      await enforceRateLimit("guest-attachments:" + clientIp(req), {
        name: "attachments",
        limit: 60,
        windowSec: 60,
      });
    }

    const access = await getCourseViewAccess(courseId, user);
    if (!access) return jsonError(404, "Course not found");
    const hasValidShare = anon && shareToken ? await verifyShareToken(courseId, shareToken) : false;
    if (!access.canViewContent && !hasValidShare)
      return jsonError(403, "You do not have access to this course");

    // getAll().at(-1): `searchParams.get()` lấy giá trị ĐẦU còn nơi khác trong
    // repo lấy giá trị CUỐI — chốt về "cuối" cho nhất quán.
    const lessonId = url.searchParams.getAll("lessonId").at(-1);

    const rows = await prisma.lessonAttachment.findMany({
      where: {
        courseId,
        ...(lessonId === undefined
          ? {}
          : lessonId === "course"
            ? { lessonId: null }
            : { lessonId }),
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: DTO_SELECT,
    });

    // Player (get-course-player.ts:289) che rỗng attachments của bài trong module
    // đang khoá; route này (dùng cho cả Trung tâm tệp của giáo viên) trước đây
    // KHÔNG lọc, nên gọi trực tiếp lộ tên/dung lượng/id của tệp thuộc module
    // chưa tới hạn mở (M4, audit 2026-08-05). Tệp cấp khoá (lessonId null)
    // không thuộc module nào nên không bị lọc — khớp quy tắc của player.
    let visibleRows = rows;
    if (anon && !hasValidShare) {
      const trial = await getTrialLesson({ id: courseId });
      const trialLessonId = trial?.lessonId ?? null;
      visibleRows = visibleRows.filter((r) => r.lessonId !== null && r.lessonId === trialLessonId);
    }

    if (!access.isOwnerOrAdmin) {
      const lessonIds = [
        ...new Set(visibleRows.map((r) => r.lessonId).filter((v): v is string => !!v)),
      ];
      if (lessonIds.length > 0) {
        const lessons = await prisma.lesson.findMany({
          where: { id: { in: lessonIds } },
          // Khoá hiệu lực 3 tầng chương → nhóm → bài (D-410): mỗi tầng kèm unlock của
          // người xem.
          select: {
            id: true,
            passwordHash: true,
            availableFrom: true,
            availableUntil: true,
            unlocks: { where: { userId: user?.id ?? "" }, select: { id: true } },
            section: {
              select: {
                id: true,
                passwordHash: true,
                availableFrom: true,
                availableUntil: true,
                unlocks: { where: { userId: user?.id ?? "" }, select: { id: true } },
              },
            },
            module: {
              select: {
                id: true,
                passwordHash: true,
                availableFrom: true,
                availableUntil: true,
                unlocks: { where: { userId: user?.id ?? "" }, select: { id: true } },
              },
            },
          },
        });
        const overrides = await loadViewerOverrides(user?.id ?? null, courseId, { isStaff: false });
        const lockedLessonIds = new Set(
          lessons
            .filter((l) => {
              const unlockedIds = new Set<string>();
              if (l.module.unlocks.length > 0) unlockedIds.add(l.module.id);
              if (l.section && l.section.unlocks.length > 0) unlockedIds.add(l.section.id);
              if (l.unlocks.length > 0) unlockedIds.add(l.id);
              return computeAccessLock({
                tiers: lessonLockTiers(
                  { module: l.module, section: l.section, lesson: l },
                  overrides,
                ),
                unlockedIds,
                isOwnerOrAdmin: false,
              }).locked;
            })
            .map((l) => l.id),
        );
        if (lockedLessonIds.size > 0) {
          visibleRows = visibleRows.filter((r) => !r.lessonId || !lockedLessonIds.has(r.lessonId));
        }
      }
    }

    // Dung lượng chỉ tính khi Trung tâm tệp hỏi (?withStorage=1). Panel trong
    // trình soạn bài gọi route này liên tục, không nên bắt nó trả giá cho hai
    // truy vấn tổng hợp mà nó không hiển thị.
    //
    // Tính trên CHỦ KHOÁ chứ không phải người gọi: /api/teach/usage trả quota
    // của chính người đăng nhập, nên một co-teacher sẽ thấy con số của mình —
    // sai, và sai theo kiểu khó phát hiện. Cổng upload cũng tính trên chủ khoá.
    let storage: { usedMb: number; limitMb: number } | null | undefined;
    if (url.searchParams.get("withStorage") === "1") {
      const course = await prisma.course.findUnique({
        where: { id: courseId },
        select: { ownerId: true, owner: { select: { tier: true, tierExpiresAt: true } } },
      });
      if (!course?.ownerId) {
        // Khoá mồ côi (chủ đã bị xoá): không có ai để tính quota. Trả null để
        // client ẩn thanh dung lượng, thay vì hiện 0/0 trông như hết chỗ.
        storage = null;
      } else {
        const ownerTier = effectiveTier(
          course.owner?.tier,
          course.owner?.tierExpiresAt,
          new Date(),
        );
        const [usedBytes, limitMb] = await Promise.all([
          usedBytesForOwner(course.ownerId),
          getLimitForTier(ownerTier, "storage_max_mb"),
        ]);
        storage = {
          usedMb: Math.round((usedBytes / (1024 * 1024)) * 100) / 100,
          limitMb,
        };
      }
    }

    return jsonOk({
      attachments: visibleRows.map(toAttachmentDto),
      ...(storage === undefined ? {} : { storage }),
    });
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/attachments", req);
  }
}

// ─── POST /api/courses/[id]/attachments ──────────────────────────────────────
// Ghi nhận một tệp SAU KHI client đã PUT xong lên R2. Hai lớp chống giả mạo:
//   1. `key` phải nằm trong prefix `courses/<courseId>/attachments/` — chặn một
//      giáo viên trỏ row của khoá mình sang object của khoá khác.
//   2. object phải TỒN TẠI thật trên R2 — chặn việc đăng ký một row (ăn quota,
//      hiện trong danh sách) cho tệp chưa bao giờ được upload.
//
// Lỗi tầng field ném DomainError(code, status, "file") — jsonError(status, msg,
// {field}) sẽ lồng field dưới `details`, không lộ ở cấp gốc mà classifyApiError
// (src/lib/api-error.ts) cần để tô đỏ đúng ô (xem route upload-url).
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const { user } = await requirePermission(req, "create", "lesson", { courseId });
    const body = registerSchema.parse(await req.json());

    const prefix = `courses/${courseId}/attachments/`;
    if (!body.key.startsWith(prefix) || body.key.includes("..")) {
      throw new DomainError("errors.validation", 400, "file");
    }
    if (!isAllowedAttachment(body.mime, body.fileName)) {
      throw new DomainError("errors.field.attachmentTypeNotAllowed", 400, "file");
    }
    if (body.lessonId) {
      const lesson = await prisma.lesson.findUnique({
        where: { id: body.lessonId },
        select: { module: { select: { courseId: true } } },
      });
      if (lesson?.module.courseId !== courseId) {
        throw new DomainError("errors.validation", 400, "file");
      }
    }
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { ownerId: true, owner: { select: { tier: true, tierExpiresAt: true } } },
    });
    if (!course) return jsonError(404, "Course not found");

    // ── Kích cỡ: chân lý là R2, KHÔNG phải body (H3, audit 2026-08-05) ──
    // presign chỉ ký Key + ContentType nên presigned PUT không ràng buộc
    // content-length; `sizeBytes` client gửi trước đây được ghi thẳng vào DB, tức
    // một request khai 1 KB cho tệp 500 MB vừa vượt hạn mức gói, vừa làm lệch
    // `usedBytesForOwner` (cột này chính là cột quota).
    const realSize = await attachmentObjectSize(body.key);
    if (realSize == null) {
      throw new DomainError("errors.field.attachmentUploadIncomplete", 400, "file");
    }

    // Kiểm lại CẢ HAI hạn mức trên số thật. Admin bỏ qua, giống route upload-url.
    if (user!.role !== "admin") {
      const ownerTier = effectiveTier(course.owner?.tier, course.owner?.tierExpiresAt, new Date());
      const capMb = await getLimitForTier(ownerTier, "lesson_attachment_max_mb");
      if (realSize > capMb * 1024 * 1024) {
        await discardOrphanObject(body.key);
        throw new DomainError("errors.field.attachmentTooLarge", 413, "file");
      }
      try {
        await assertStorageWithin({
          ownerId: course.ownerId!,
          ownerTier,
          addBytes: realSize,
        });
      } catch (err) {
        await discardOrphanObject(body.key);
        throw err;
      }
    }

    const row = await prisma.lessonAttachment.create({
      data: {
        courseId,
        lessonId: body.lessonId ?? null,
        name: body.name,
        fileName: body.fileName,
        r2Key: body.key,
        mime: body.mime,
        sizeBytes: realSize,
        // Quota theo CHỦ KHOÁ, không theo người bấm upload (co-teacher).
        ownerId: course.ownerId,
        uploadedById: user!.id,
      },
      select: DTO_SELECT,
    });
    return jsonOk({ attachment: toAttachmentDto(row) });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/attachments", req);
  }
}

/**
 * Xoá bits của một upload bị từ chối. Best-effort: không xoá được thì chỉ log —
 * đã từ chối rồi, không có row nào ăn quota, nên đừng để lỗi dọn rác biến thành
 * lỗi trả về cho giáo viên.
 */
async function discardOrphanObject(key: string): Promise<void> {
  try {
    await deleteAttachmentObject(key);
  } catch (err) {
    console.error("[attachments] không xoá được object bị từ chối", key, err);
  }
}
