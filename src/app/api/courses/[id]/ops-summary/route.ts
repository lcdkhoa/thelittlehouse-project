import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { listCourseAnnouncements } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/ops-summary ───────────────────────────────────────
// Các con số trạng thái cho bảng "Quản lí khoá" ở đầu trình soạn khoá (D-330).
// Mỗi ô trong bảng nói ra tình trạng hiện tại thay vì chỉ là một cái nhãn, nên
// giáo viên không phải mở từng hộp thoại ra mới biết chứng chỉ đã bật chưa.
//
// CỐ Ý không nhét mấy con số này vào `getCourseDetail*`: đó là hàm dùng chung
// với cả phía học sinh, thêm 6 truy vấn vào đó là bắt mọi lượt xem khoá phải
// trả giá cho một cái menu của giáo viên.
//
// Quyền: "update course" — ĐÚNG mức mà GET /announcements đang dùng, nên
// co-teacher ACCEPTED qua được, student thì không. Admin bypass sẵn.
//
// KHÔNG có "lần sao lưu gần nhất": route backup không ghi gì vào DB và schema
// không có bảng lịch sử, nên con số đó hiện không tồn tại.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requirePermission(req, "update", "course", { courseId });

    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true },
    });
    if (!course) return jsonError(404, "Course not found");

    const [coTeachers, announcements, certConfig, certIssued, proctorConfig, attachments] =
      await Promise.all([
        prisma.courseTeacher.count({ where: { courseId, status: "ACCEPTED" } }),
        // Thông báo đi qua kho notification chứ không phải một bảng riêng, nên
        // dùng helper thay vì tự dựng where. Hỏng thì coi như 0: một cái menu
        // không đáng để làm sập cả trình soạn khoá.
        listCourseAnnouncements(courseId)
          .then((rows) => rows.length)
          .catch(() => 0),
        prisma.courseCertConfig.findUnique({
          where: { courseId },
          select: { enabled: true },
        }),
        // Chứng chỉ đã thu hồi không còn là "đã cấp" dưới mắt giáo viên.
        prisma.certificate.count({ where: { courseId, revoked: false } }),
        prisma.courseProctorConfig.findUnique({
          where: { courseId },
          select: { enabled: true },
        }),
        prisma.lessonAttachment.count({ where: { courseId } }),
      ]);

    return jsonOk({
      coTeachers,
      announcements,
      // Chưa cấu hình lần nào ⇒ chưa bật. Trả false chứ không trả null để client
      // khỏi phải phân biệt "tắt" với "chưa biết".
      certEnabled: certConfig?.enabled ?? false,
      certIssued,
      proctorEnabled: proctorConfig?.enabled ?? false,
      attachments,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/ops-summary", req);
  }
}
