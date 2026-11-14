import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { evaluateForCourse } from "@/lib/owner-transfer";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/owner-transfers/[id] ────────────────────────────────────────────
// Detail + a FRESH evaluation for the accept screen. Anyone who is not the
// invitee (or an admin) gets 404 — never leak that the invite exists.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);

    const row = await prisma.courseOwnerTransfer.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        keepAsCoTeacher: true,
        message: true,
        expiresAt: true,
        toUserId: true,
        from: { select: { name: true, email: true } },
        course: { select: { id: true, title: true, excerpt: true, coverImage: true } },
      },
    });
    if (!row || (row.toUserId !== user.id && user.role !== "admin")) {
      return jsonError(404, "Transfer not found");
    }

    const expired = row.status === "PENDING" && row.expiresAt.getTime() < Date.now();
    const recipient = await prisma.user.findUnique({
      where: { id: row.toUserId },
      select: { id: true, tier: true, tierExpiresAt: true, themePreset: true },
    });

    const [evaluation, enrollmentCount] = await Promise.all([
      row.status === "PENDING" && !expired && recipient
        ? evaluateForCourse(row.course.id, recipient, row.keepAsCoTeacher)
        : Promise.resolve(null),
      prisma.enrollment.count({ where: { courseId: row.course.id } }),
    ]);

    return jsonOk({
      id: row.id,
      status: expired ? "EXPIRED" : row.status,
      keepAsCoTeacher: row.keepAsCoTeacher,
      message: row.message,
      expiresAt: row.expiresAt,
      fromName: row.from.name || row.from.email,
      course: row.course,
      enrollmentCount,
      blockers: evaluation?.blockers ?? [],
      warnings: evaluation?.warnings ?? [],
      effects: evaluation?.effects ?? [],
    });
  } catch (error) {
    return handleApiError(error, "GET /api/owner-transfers/[id]", req);
  }
}
