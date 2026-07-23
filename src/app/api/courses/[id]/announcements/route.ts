import type { NextRequest } from "next/server";
import { FEATURES } from "@/configs/features";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { getCourseOwner } from "@/lib/course-access";
import { sendEmail } from "@/lib/email";
import { requireFeatureForTier } from "@/lib/entitlements";
import { createCourseAnnouncement, listCourseAnnouncements } from "@/lib/notifications";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { enforceRateLimit } from "@/lib/rate-limit";
import { effectiveTier } from "@/lib/subscription-core";
import { courseAnnouncementSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/announcements ──────────────────────────────────────
// A teacher's sent-announcement history for a course. Owner/co-teacher/admin only
// (gated as a course write so students don't read the compose history — they see
// each announcement on their bell instead).
async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const owner = await getCourseOwner(id);
    if (!owner) return jsonError(404, "Course not found");

    await requirePermission(req, "update", "course", { courseId: id });
    const items = await listCourseAnnouncements(id);
    return jsonOk(items);
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/announcements");
  }
}

// ─── POST /api/courses/[id]/announcements ─────────────────────────────────────
// Compose a course announcement (owner/co-teacher/admin). Creates a single
// COURSE-audience notification fanned out to enrolled learners + the teaching
// team. Optionally emails enrolled students (Ultra-gated on the OWNER's tier).
async function POST$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const owner = await getCourseOwner(id);
    if (!owner) return jsonError(404, "Course not found");

    const ctx = await requirePermission(req, "create", "course", { courseId: id });
    // Bell-spam brake: cap announcements per course (not per user — co-teachers share it).
    await enforceRateLimit(`announce:${id}`, { name: "announce", limit: 10, windowSec: 3600 });

    const {
      title,
      body,
      ctaUrl,
      publishAt,
      sendEmail: alsoEmail,
    } = courseAnnouncementSchema.parse(await req.json());

    const course = await getTenantDb().course.findUnique({
      where: { id },
      select: { title: true, owner: { select: { tier: true, tierExpiresAt: true } } },
    });

    // Emailing enrolled students is an Ultra add-on resolved on the OWNER's tier.
    // Admin requesters bypass, matching the other owner-tier gates.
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
      title,
      body,
      ctaUrl: ctaUrl ?? null,
      publishAt: publishAt ?? null,
      createdBy: ctx.user!.id,
    });

    if (alsoEmail) {
      const students = await getTenantDb().enrollment.findMany({
        where: { courseId: id },
        select: { user: { select: { email: true } } },
      });
      const subject = `[${course?.title ?? "Khóa học"}] ${title}`;
      const html = `<p>${escapeHtml(body)}</p>`;
      await Promise.allSettled(
        students
          .map((s) => s.user?.email)
          .filter((e): e is string => !!e)
          .map((to) => sendEmail({ to, subject, html, text: body })),
      );
    }

    return jsonOk({ id: notificationId }, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/announcements");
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

export const GET = withTenant(GET$route);
export const POST = withTenant(POST$route);
