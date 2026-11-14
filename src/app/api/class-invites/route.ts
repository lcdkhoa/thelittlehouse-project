import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/class-invites ───────────────────────────────────────────────────
// Lời mời PENDING của CHÍNH người đang đăng nhập (lọc theo email). Không
// requirePermission — đây là hộp thư của họ, không phải dữ liệu quản lý khóa.
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const rows = await prisma.classInvite.findMany({
      where: {
        email: user.email.toLowerCase(),
        status: "PENDING",
        // Lời mời vào một lớp đã đóng là rác: accept sẽ 409. Đừng hiện nút cho người
        // dùng bấm rồi ăn lỗi.
        class: { kind: "MANAGED", status: "ACTIVE" },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        classId: true,
        courseId: true,
        status: true,
        createdAt: true,
        class: {
          select: {
            title: true,
            status: true,
            course: { select: { title: true, slug: true } },
          },
        },
      },
    });

    return jsonOk(
      rows.map((r) => ({
        id: r.id,
        classId: r.classId,
        courseId: r.courseId,
        status: r.status,
        createdAt: r.createdAt,
        classTitle: r.class.title,
        classStatus: r.class.status,
        courseTitle: r.class.course.title,
        courseSlug: r.class.course.slug,
      })),
    );
  } catch (error) {
    return handleApiError(error, "GET /api/class-invites", req);
  }
}
