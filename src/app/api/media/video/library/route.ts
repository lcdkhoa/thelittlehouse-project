import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { bunnySignedThumbUrl } from "@/utils/bunny-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/media/video/library — distinct Bunny videos the signed-in teacher has
// uploaded (across their owned courses), so a new lesson can reuse one instead of
// re-uploading. Owner-scoped; admins see their own uploads too.
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");

    const rows = await prisma.lesson.findMany({
      where: {
        bunnyVideoId: { not: null },
        module: { course: { ownerId: user.id } },
      },
      select: {
        bunnyVideoId: true,
        videoUrl: true,
        title: true,
        estimatedMinutes: true,
        updatedAt: true,
        module: { select: { course: { select: { title: true } } } },
      },
      orderBy: { updatedAt: "desc" },
      take: 300,
    });

    // Dedupe by bunnyVideoId (a video reused across lessons appears once).
    const seen = new Set<string>();
    const videos = [];
    for (const r of rows) {
      if (!r.bunnyVideoId || seen.has(r.bunnyVideoId)) continue;
      seen.add(r.bunnyVideoId);
      videos.push({
        bunnyVideoId: r.bunnyVideoId,
        url: r.videoUrl ?? "",
        title: r.title,
        courseTitle: r.module?.course?.title ?? "",
        thumbnailUrl: bunnySignedThumbUrl(r.bunnyVideoId),
        // So reusing a video carries its duration over instead of blanking it.
        durationMinutes: r.estimatedMinutes ?? null,
        updatedAt: r.updatedAt.toISOString(),
      });
      if (videos.length >= 100) break;
    }
    return jsonOk({ videos });
  } catch (error) {
    return handleApiError(error, "GET /api/media/video/library");
  }
}
