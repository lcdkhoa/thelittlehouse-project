import { after, type NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { notifyClassInvitees } from "@/lib/class-invite-notify";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { DomainError } from "@/lib/domain-error";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { classInviteCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/classes/[id]/invites ────────────────────────────────────────────
// Lời mời của một lớp. Dữ liệu quản lý ⇒ gác như phép GHI (S4: courseId từ classId).
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    await requirePermission(req, "update", "class", { courseId });

    const rows = await prisma.classInvite.findMany({
      where: { classId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        email: true,
        status: true,
        createdAt: true,
        respondedAt: true,
        invitedById: true,
      },
    });
    return jsonOk(rows);
  } catch (error) {
    return handleApiError(error, "GET /api/classes/[id]/invites", req);
  }
}

// ─── POST /api/classes/[id]/invites ───────────────────────────────────────────
// Tạo/upsert ClassInvite PENDING. CHƯA tiêu ghế — ghế chỉ mất khi accept (§5.1).
// Invites are all-or-nothing (same F3 pattern as POST …/members).
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    const ctx = await requirePermission(req, "create", "class", { courseId });
    await enforceRateLimit(ctx.user!.id, { name: "class-invites", limit: 30, windowSec: 60 });
    const { emails } = classInviteCreateSchema.parse(await req.json().catch(() => ({})));

    // Refuse invites on OPEN / ENDED — accept would 409 anyway, but leaving
    // PENDING rows on a dead class confuses the learner inbox.
    const cls = await prisma.class.findUnique({
      where: { id: classId },
      select: { kind: true, status: true },
    });
    if (!cls) throw new DomainError("CLASS_NOT_FOUND", 404);
    if (cls.kind === "OPEN") throw new DomainError("CLASS_OPEN_IMMUTABLE", 403);
    if (cls.status === "ENDED") throw new DomainError("CLASS_ALREADY_ENDED", 409);

    const invitedById = ctx.user?.id ?? null;
    await prisma.$transaction(async (tx) => {
      await tx.classInvite.updateMany({
        where: { classId, email: { in: emails } },
        data: { status: "PENDING", respondedAt: null, invitedById },
      });
      await tx.classInvite.createMany({
        data: emails.map((email) => ({
          classId,
          courseId,
          email,
          invitedById,
        })),
        skipDuplicates: true,
      });
    });

    // Người được mời phải BIẾT là mình được mời. Khóa PRIVATE không cho họ mở trang
    // giới thiệu, nên CTA trỏ về /my-learning — nơi luôn mở với tài khoản đã đăng nhập.
    // H3: chuyển loop gửi thông báo ra khỏi response path dùng after() từ next/server
    // để response không phải chờ thông báo và tránh rò rỉ timing.
    const inviteEmailsForNotify = [...emails];
    const inviterId = ctx.user?.id ?? null;
    after(() =>
      notifyClassInvitees({
        emails: inviteEmailsForNotify,
        courseId,
        classId,
        createdBy: inviterId,
      }),
    );

    return jsonOk({ invited: emails }, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/classes/[id]/invites", req);
  }
}
