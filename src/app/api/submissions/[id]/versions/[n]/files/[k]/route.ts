import type { NextRequest } from "next/server";
import { handleApiError, jsonError } from "@/lib/api-helpers";
import { isCourseTeacher, requireAuth } from "@/lib/auth";
import { getCourseOwner } from "@/lib/course-access";
import { requireFeatureForTier } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { getSubmissionFileUrl, isSubmissionFileKey } from "@/utils/submission-content";
import { FEATURES } from "@/configs/features";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; n: string; k: string }> };
type Attachment = { key: string; name: string; size: number; mime: string };

/** Ký tự điều khiển (Cc: C0/C1/DEL) và ký tự định dạng (Cf: U+202E RLO, …). */
const FORBIDDEN_NAME_CHARS = /[\p{Cc}\p{Cf}]/u;
const FORBIDDEN_NAME_ASCII = '/\\:*?"<>|';

/** Làm sạch tên: bỏ ký tự điều khiển/định dạng + ký tự cấm, cắt còn 150 ký tự. */
function sanitizeName(raw: string): string {
  return Array.from(raw)
    .filter((char) => !FORBIDDEN_NAME_CHARS.test(char) && !FORBIDDEN_NAME_ASCII.includes(char))
    .join("")
    .trim()
    .slice(0, 150);
}

/** Tên tải về: `?name=` rỗng sau khi làm sạch ⇒ tên gốc (cũng làm sạch), cuối cùng "file". */
function downloadName(raw: string | null, fallback: string): string {
  const requested = raw ? sanitizeName(raw) : "";
  if (requested) return requested;
  return sanitizeName(fallback) || "file";
}

// ─── GET /api/submissions/[id]/versions/[n]/files/[k] ───────────────────────
// Excel xuất danh sách bài nộp trỏ tới đây cho TỪNG BẢN NỘP: k là chỉ số 0-based
// trong `attachments` của bản thứ n. R2 là private nên KHÔNG nhúng URL đã ký
// vào tệp (chúng sẽ hết hạn): route kiểm quyền rồi 302 tới URL ký NGẮN HẠN
// (300 giây). Chỉ teaching team (owner/co-teacher/admin) — học sinh xem bài
// của mình qua GET /api/submissions/[id]. spec 2026-11-24 §7.3
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id, n, k } = await params;
    const user = await requireAuth(req);
    const sub = await prisma.submission.findUnique({
      where: { id },
      select: {
        id: true,
        userId: true,
        attachments: true,
        assignment: {
          select: {
            id: true,
            lesson: { select: { module: { select: { courseId: true } } } },
          },
        },
      },
    });
    if (!sub) return jsonError(404, "Submission not found");

    const courseId = sub.assignment.lesson.module.courseId;
    // Teaching team only. The learner who submitted gets 403 too — they review
    // their own submission via GET /api/submissions/[id].
    const isTeam = user.role === "admin" || (await isCourseTeacher(user.id, courseId));
    if (!isTeam) return jsonError(403, "errors.forbidden");

    // Feature gate on the COURSE OWNER's tier, exactly like the gradebook
    // export route (D-219, D-406); admin bypasses it.
    if (user.role !== "admin") {
      const owner = await getCourseOwner(courseId);
      await requireFeatureForTier(owner?.ownerTier, FEATURES.GRADEBOOK_EXPORT);
    }

    // Reject junk path params before any lookup (anti-enumeration).
    if (!/^\d+$/.test(n) || !/^\d+$/.test(k)) {
      return jsonError(404, "Submission file not found");
    }
    const versionNo = Number(n);
    const index = Number(k);

    const version = await prisma.submissionVersion.findUnique({
      where: { submissionId_versionNo: { submissionId: id, versionNo } },
      select: { attachments: true },
    });

    let attachments: unknown;
    if (version) {
      attachments = version.attachments;
    } else if (versionNo === 1) {
      // Legacy: a submission with ZERO versions keeps its files on the
      // Submission row itself — treat those as version 1.
      const versionCount = await prisma.submissionVersion.count({ where: { submissionId: id } });
      if (versionCount > 0) return jsonError(404, "Submission file not found");
      attachments = sub.attachments;
    } else {
      return jsonError(404, "Submission file not found");
    }

    const list = (Array.isArray(attachments) ? attachments : []) as unknown as Attachment[];
    const attachment = list[index];
    if (!attachment) return jsonError(404, "Submission file not found");

    // Never presign a foreign key: the object must live under THIS submission.
    if (!isSubmissionFileKey(attachment.key, courseId, sub.assignment.id, sub.userId)) {
      return jsonError(404, "Submission file not found");
    }

    const url = await getSubmissionFileUrl(
      attachment.key,
      downloadName(req.nextUrl.searchParams.get("name"), attachment.name),
      300,
    );
    if (!url) return jsonError(404, "Submission file not found");

    return new Response(null, {
      status: 302,
      headers: { Location: url, "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error, "GET /api/submissions/[id]/versions/[n]/files/[k]", req);
  }
}
