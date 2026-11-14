import type { NextRequest } from "next/server";
import { FEATURES } from "@/configs/features";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth, requirePermission } from "@/lib/auth";
import { getCourseOwner } from "@/lib/course-access";
import { requireFeatureForTier } from "@/lib/entitlements";
import { resolveSessionClassId } from "@/lib/live-session-class";
import { upsertLiveSessionReminder } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { effectiveTier } from "@/lib/subscription-core";
import { liveSessionSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/sessions ───────────────────────────────────────────
// List live sessions. Teaching team sees all; enrolled students see all
// (scheduled or past). Unauthenticated users 403.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);

    // Verify the course exists and user has some relationship.
    const course = await prisma.course.findUnique({
      where: { id },
      select: {
        ownerId: true,
        teachers: {
          where: { userId: user.id, status: "ACCEPTED" },
          select: { id: true },
        },
        enrollments: {
          where: { userId: user.id },
          select: { id: true, classId: true },
        },
      },
    });
    if (!course) return jsonError(404, "Course not found");

    // Hai khái niệm KHÁC NHAU, đừng gộp lại (D-373):
    //  · `isTeamMember` = tư cách thành viên, KHÔNG phụ thuộc vai trò đang hoạt
    //    động. Dùng cho cổng 403 để chủ khoá vừa tự chuyển sang `student` không
    //    bị khoá khỏi buổi học của chính khóa mình.
    //  · `isPrivilegedTeacher` = ĐẶC QUYỀN giáo viên (thấy URL ngoài khung giờ),
    //    đòi vai trò đang hoạt động là teacher/admin — cùng luật với
    //    `isOwnerOrAdmin` ở `course-access.ts`/`get-course-*.ts`.
    const isTeamMember =
      user.role === "admin" || course.ownerId === user.id || course.teachers.length > 0;
    const isPrivilegedTeacher =
      user.role === "admin" ||
      (user.role === "teacher" && (course.ownerId === user.id || course.teachers.length > 0));
    const isEnrolled = course.enrollments.length > 0;
    if (!isTeamMember && !isEnrolled) {
      return jsonError(403, "Not enrolled in this course");
    }

    const now = Date.now();
    const sessions = await prisma.liveSession.findMany({
      where: { courseId: id },
      orderBy: { startsAt: "asc" },
      select: {
        id: true,
        title: true,
        url: true,
        note: true,
        startsAt: true,
        durationMinutes: true,
        classId: true,
        createdAt: true,
      },
    });

    // A session with a classId is for that class only (P3-5). The teaching team
    // sees every session; a learner sees whole-course sessions plus those of
    // the class they currently belong to.
    const myClassId = course.enrollments[0]?.classId ?? null;
    const visible = isTeamMember
      ? sessions
      : sessions.filter((s) => s.classId == null || s.classId === myClassId);

    // The teaching team (with an ACTIVE teacher role) + admins always see the
    // external join URL. Everyone else — including a team member who switched
    // their own role to `student` (D-373) — sees it only within the join window:
    // from `duration` before start until `duration` after start (otherwise
    // `url` is nulled out).
    const result = visible.map((s) => {
      if (isPrivilegedTeacher) return s;
      const startMs = new Date(s.startsAt).getTime();
      const endMs = startMs + s.durationMinutes * 60_000;
      const inWindow = now >= startMs - s.durationMinutes * 60_000 && now <= endMs;
      return { ...s, url: inWindow ? s.url : null };
    });

    return jsonOk(result);
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/sessions", req);
  }
}

// ─── POST /api/courses/[id]/sessions ──────────────────────────────────────────
// Create a live session. Owner/co-teacher, `live_sessions` gate on owner tier.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const owner = await getCourseOwner(id);
    if (!owner) return jsonError(404, "Course not found");

    const ctx = await requirePermission(req, "create", "course", { courseId: id });

    // Feature gate on the course OWNER's tier.
    const course = await prisma.course.findUnique({
      where: { id },
      select: {
        title: true,
        slug: true,
        owner: { select: { tier: true, tierExpiresAt: true } },
      },
    });
    if (ctx.user!.role !== "admin") {
      const ownerTier = effectiveTier(
        course?.owner?.tier,
        course?.owner?.tierExpiresAt,
        new Date(),
      );
      await requireFeatureForTier(ownerTier, FEATURES.LIVE_SESSIONS);
    }

    const data = liveSessionSchema.parse(await req.json());

    // startsAt must be in the future.
    if (data.startsAt.getTime() <= Date.now()) {
      return jsonError(400, "STARTS_AT_FUTURE");
    }

    // Validates the class belongs to this course, is MANAGED and not ENDED.
    const classId = await resolveSessionClassId(id, data.classId ?? null);

    const session = await prisma.liveSession.create({
      data: {
        courseId: id,
        classId,
        title: data.title,
        url: data.url,
        note: data.note ?? null,
        startsAt: data.startsAt,
        durationMinutes: data.durationMinutes,
        createdById: ctx.user!.id,
      },
    });

    // Upsert the COURSE reminder (publishAt = startsAt - 30min).
    const reminderAt = new Date(data.startsAt.getTime() - 30 * 60_000);
    await upsertLiveSessionReminder({
      liveSessionId: session.id,
      courseId: id,
      classId,
      title: "Buổi học trực tuyến sắp bắt đầu",
      body: `"${data.title}" của ${course?.title ?? ""} sắp bắt đầu.`,
      // The player resolves by slug, not id (see /courses/[slug]).
      ctaUrl: course?.slug ? `/courses/${course.slug}` : `/courses/${id}`,
      publishAt: reminderAt > new Date() ? reminderAt : new Date(),
      createdBy: ctx.user!.id,
    });

    return jsonOk({ id: session.id }, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/sessions", req);
  }
}
