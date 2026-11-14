import type { NextRequest } from "next/server";
import { FEATURES } from "@/configs/features";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { getClassMemberIds, listClasses, resolveClassForCourse } from "@/lib/class-roster";
import { getCourseOwner } from "@/lib/course-access";
import { sendEmail } from "@/lib/email";
import { requireFeatureForTier } from "@/lib/entitlements";
import { createCourseAnnouncement, listCourseAnnouncements } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { effectiveTier } from "@/lib/subscription-core";
import { courseAnnouncementSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/announcements ──────────────────────────────────────
// Teacher history + canAnnounce (S6a). Optional ?class= filters by class.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const owner = await getCourseOwner(id);
    if (!owner) return jsonError(404, "Course not found");

    await requirePermission(req, "update", "course", { courseId: id });

    const classFilter = req.nextUrl.searchParams.get("class") ?? undefined;
    if (classFilter) {
      const resolved = await resolveClassForCourse(classFilter, id);
      if (!resolved) return jsonError(404, "Class not found");
    }

    const [items, classes] = await Promise.all([
      listCourseAnnouncements(id, { classId: classFilter }),
      listClasses(id),
    ]);
    // No MANAGED class ⇒ nobody to announce to (free learners never get class
    // announcements, §5.9). UI must lock Send with an explanation (S6a).
    const canAnnounce = classes.some((c) => c.kind === "MANAGED");
    return jsonOk({ items, canAnnounce, classes });
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/announcements", req);
  }
}

// ─── POST /api/courses/[id]/announcements ─────────────────────────────────────
// Compose a class-scoped announcement. classId required (S6a); S4 via
// resolveClassForCourse. Ultra email goes only to class members.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const owner = await getCourseOwner(id);
    if (!owner) return jsonError(404, "Course not found");

    const ctx = await requirePermission(req, "create", "course", { courseId: id });
    await enforceRateLimit(`announce:${id}`, { name: "announce", limit: 10, windowSec: 3600 });

    const {
      title,
      body,
      ctaUrl,
      publishAt,
      sendEmail: alsoEmail,
      classId,
    } = courseAnnouncementSchema.parse(await req.json());

    const resolved = await resolveClassForCourse(classId, id);
    if (!resolved) return jsonError(404, "Class not found");

    const course = await prisma.course.findUnique({
      where: { id },
      select: { title: true, owner: { select: { tier: true, tierExpiresAt: true } } },
    });

    if (alsoEmail && ctx.user!.role !== "admin") {
      const ownerTier = effectiveTier(
        course?.owner?.tier,
        course?.owner?.tierExpiresAt,
        new Date(),
      );
      await requireFeatureForTier(ownerTier, FEATURES.ANNOUNCEMENT_EMAIL);
    }

    const notificationId = await createCourseAnnouncement({
      courseId: id,
      classId,
      title,
      body,
      ctaUrl: ctaUrl ?? null,
      publishAt: publishAt ?? null,
      createdBy: ctx.user!.id,
    });

    if (alsoEmail) {
      const memberIds = await getClassMemberIds(classId);
      const students = memberIds.length
        ? await prisma.user.findMany({
            where: { id: { in: memberIds } },
            select: { email: true },
          })
        : [];
      const subject = `[${course?.title ?? "Khoá học"}] ${title}`;
      const html = `<p>${escapeHtml(body)}</p>`;
      await Promise.allSettled(
        students
          .map((s) => s.email)
          .filter((e): e is string => !!e)
          .map((to) => sendEmail({ to, subject, html, text: body })),
      );
    }

    return jsonOk({ id: notificationId }, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/announcements", req);
  }
}

/** Minimal HTML escaping for the plain-text announcement body in the email. */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
