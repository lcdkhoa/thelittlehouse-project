import { Prisma } from "@prisma/client";
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth, requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { integrityReviewSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/integrity-review ──────────────────────────────────
// Mark a quiz lesson's integrity warnings as reviewed (teaching team / admin, D-441).
// `userId` absent ⇒ every unreviewed warning of the lesson.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);

    const lesson = await prisma.lesson.findUnique({
      where: { id },
      select: { id: true, type: true, module: { select: { courseId: true } } },
    });
    if (!lesson || lesson.type !== "QUIZ") {
      return jsonError(404, "Lesson not found");
    }

    const courseId = lesson.module.courseId;
    await requirePermission(req, "update", "submission", { courseId });

    const { userId } = integrityReviewSchema.parse(await req.json().catch(() => ({})));

    const res = await prisma.quizAttempt.updateMany({
      where: {
        lessonId: id,
        integrity: { not: Prisma.DbNull },
        integrityReviewedAt: null,
        ...(userId ? { userId } : {}),
      },
      data: { integrityReviewedAt: new Date(), integrityReviewedById: user.id },
    });

    return jsonOk({ reviewed: res.count });
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/integrity-review");
  }
}
