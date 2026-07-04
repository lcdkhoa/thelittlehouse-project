import type { NextRequest } from "next/server";
import { FEATURES } from "@/configs/features";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth, requirePermission } from "@/lib/auth";
import { getCourseOwner } from "@/lib/course-access";
import { requireFeatureForTier } from "@/lib/entitlements";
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
          select: { id: true },
        },
      },
    });
    if (!course) return jsonError(404, "Course not found");

    const isTeamOrAdmin =
      user.role === "admin" ||
      course.ownerId === user.id ||
      course.teachers.length > 0;
    const isEnrolled = course.enrollments.length > 0;
    if (!isTeamOrAdmin && !isEnrolled) {
      return jsonError(403, "Not enrolled in this course");
    }

    const sessions = await prisma.liveSession.findMany({
      where: { courseId: id },
      orderBy: { startsAt: "asc" },
      select: {
        id: true,
        title: true,
        url: isTeamOrAdmin,
        note: true,
        startsAt: true,
        durationMinutes: true,
        createdAt: true,
      },
    });

    // For students: expose the URL only within the join window (±duration).
    const now = Date.now();
    const result = sessions.map((s) => {
      if (isTeamOrAdmin) return s;
      const startMs = new Date(s.startsAt).getTime();
      const endMs = startMs + s.durationMinutes * 60_000;
      const inWindow = now >= startMs - s.durationMinutes * 60_000 && now <= endMs;
      return { ...s, url: inWindow ? undefined : undefined };
    });

    // For students, fetch url separately and expose it conditionally.
    if (!isTeamOrAdmin) {
      const withUrls = await prisma.liveSession.findMany({
        where: { courseId: id },
        select: { id: true, url: true, startsAt: true, durationMinutes: true },
      });
      const urlMap = new Map(withUrls.map((s) => [s.id, s]));
      for (const s of result) {
        const raw = urlMap.get(s.id);
        if (raw) {
          const startMs = new Date(raw.startsAt).getTime();
          const endMs = startMs + raw.durationMinutes * 60_000;
          const inWindow = now >= startMs - raw.durationMinutes * 60_000 && now <= endMs;
          (s as Record<string, unknown>).url = inWindow ? raw.url : null;
        }
      }
    }

    return jsonOk(result);
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/sessions");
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
        owner: { select: { tier: true, tierExpiresAt: true } },
      },
    });
    const ownerTier = effectiveTier(
      course?.owner?.tier,
      course?.owner?.tierExpiresAt,
      new Date(),
    );
    await requireFeatureForTier(ownerTier, FEATURES.LIVE_SESSIONS);

    const data = liveSessionSchema.parse(await req.json());

    // startsAt must be in the future.
    if (data.startsAt.getTime() <= Date.now()) {
      return jsonError(400, "STARTS_AT_FUTURE");
    }

    const session = await prisma.liveSession.create({
      data: {
        courseId: id,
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
      title: "Buổi học trực tuyến sắp bắt đầu",
      body: `"${data.title}" của ${course?.title ?? ""} sắp bắt đầu.`,
      ctaUrl: `/courses/${id}`,
      publishAt: reminderAt > new Date() ? reminderAt : new Date(),
      createdBy: ctx.user!.id,
    });

    return jsonOk({ id: session.id }, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/sessions");
  }
}
