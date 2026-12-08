import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { logAdminAction } from "@/lib/admin-audit";
import { requirePermission } from "@/lib/auth";
import { getCourseOwner } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { recordCourseEdit } from "@/lib/course-edit-log";
import { generateShareToken } from "@/lib/share-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

function shareUrl(slug: string, token: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  return `${base}/courses/${slug}/learn?share=${token}`;
}

// POST — enable the self-enrollment share link (idempotent) or rotate it.
// Body: { rotate?: boolean }. Owner-only power (co-teachers included via the
// team-aware requireOwner logic); never tier-gated (free for all teachers).
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const owner = await getCourseOwner(id);
    if (!owner) return jsonError(404, "Course not found");
    const ctx = await requirePermission(req, "update", "course", {
      courseId: id,
      requireOwner: true,
    });

    const body = (await req.json().catch(() => ({}))) as { rotate?: boolean };
    const course = await prisma.course.findUnique({
      where: { id },
      select: { shareToken: true, slug: true, title: true },
    });
    if (!course) return jsonError(404, "Course not found");

    let token = course.shareToken;
    // Rotate when explicitly asked, or when there is no token yet (first enable).
    const rotating = Boolean(body.rotate) || !token;
    if (rotating) {
      const fresh = generateShareToken();
      const updated = await prisma.course.update({
        where: { id },
        data: { shareToken: fresh },
        select: { slug: true, shareToken: true },
      });
      token = updated.shareToken;
      await logAdminAction({
        actor: ctx.user!,
        action: course.shareToken ? "course.share.rotate" : "course.share.enable",
        resource: "course",
        targetId: id,
        targetLabel: updated.slug,
      });
      try {
        await recordCourseEdit({
          courseId: id,
          actor: { id: ctx.user!.id, impersonatedBy: ctx.user!.impersonatedBy },
          targetType: "COURSE",
          targetId: id,
          targetLabel: course.title,
          action: "UPDATE",
          fields: ["shareToken"],
        });
      } catch {
        /* best-effort */
      }
    }
    return jsonOk({ token, url: shareUrl(course.slug, token!) });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/share", req);
  }
}

// DELETE — disable the share link (token → null). Never tier-gated so a
// downgraded owner can always turn it off.
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const owner = await getCourseOwner(id);
    if (!owner) return jsonError(404, "Course not found");
    const ctx = await requirePermission(req, "update", "course", {
      courseId: id,
      requireOwner: true,
    });
    const existing = await prisma.course.findUnique({
      where: { id },
      select: { shareToken: true, title: true },
    });
    await prisma.course.update({ where: { id }, data: { shareToken: null } });
    await logAdminAction({
      actor: ctx.user!,
      action: "course.share.disable",
      resource: "course",
      targetId: id,
    });
    if (existing?.shareToken) {
      try {
        await recordCourseEdit({
          courseId: id,
          actor: { id: ctx.user!.id, impersonatedBy: ctx.user!.impersonatedBy },
          targetType: "COURSE",
          targetId: id,
          targetLabel: existing.title,
          action: "UPDATE",
          fields: ["shareToken"],
        });
      } catch {
        /* best-effort */
      }
    }
    return jsonOk({ disabled: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/courses/[id]/share", req);
  }
}
