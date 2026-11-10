import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { AuthError, getAuthContext } from "@/lib/auth";
import { clientIp } from "@/lib/client-ip";
import { getLessonGate } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createTransactionalNotification } from "@/lib/notifications";
import { recordVideoPlay } from "@/lib/usage-metering";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/video-play ────────────────────────────────────────
// Meter one video play against the course OWNER's monthly bandwidth allowance
// (D-272). Bunny only reports library-wide totals, so delivery volume is
// estimated in-app: duration x bitrate for the clip's resolution, added once at
// play start.
//
// This endpoint NEVER blocks playback. It returns 200 even when the owner is
// over quota, and it deliberately reports nothing about the quota to the caller
// — the viewer is a student who did nothing wrong, and the owner's commercial
// standing is not their business. Crossing 80%/100% notifies the OWNER instead.
//
// Failure here must never break the lesson, so the whole metering block is
// best-effort: a metering error is logged and swallowed.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const { user } = await getAuthContext(req);
    const shareToken = req.nextUrl.searchParams.get("share");
    const isGuest = !user && !!shareToken;

    if (!user && !isGuest) {
      throw new AuthError(401, "Authentication required");
    }

    // Cheap brake: a hostile client could otherwise inflate a teacher's usage
    // (and trigger warning spam) by hammering this route.
    if (isGuest) {
      await enforceRateLimit("guest-video-play:" + clientIp(req), {
        name: "video-play",
        limit: 60,
        windowSec: 60,
      });
    } else {
      await enforceRateLimit(user!.id, { name: "video-play", limit: 60, windowSec: 60 });
    }

    // Same view gate as any other lesson read: no access, no metering, and no
    // signal about whether the lesson exists.
    const gate = await getLessonGate(id, user, { guestToken: isGuest ? shareToken : undefined });
    if (!gate?.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const lesson = await prisma.lesson.findUnique({
      where: { id },
      select: {
        bunnyVideoId: true,
        module: { select: { course: { select: { ownerId: true } } } },
      },
    });
    const ownerId = lesson?.module?.course?.ownerId;
    if (!ownerId) return jsonOk({ recorded: false });

    // Only UPLOADED video costs us bandwidth. A YouTube/Vimeo embed is served by
    // someone else's CDN, so metering it would bill the teacher for our cost of
    // zero. Owner/admin previews are metered too: the bytes are real.
    if (!lesson.bunnyVideoId) return jsonOk({ recorded: false });

    // Duration/height come from the registered asset, never from the client —
    // otherwise a caller could declare a 6-hour 4K clip and burn the quota.
    const asset = await prisma.mediaAsset.findUnique({
      where: { bunnyVideoId: lesson.bunnyVideoId },
      select: { durationSec: true, height: true },
    });
    if (!asset) return jsonOk({ recorded: false });

    const result = await recordVideoPlay({
      ownerId,
      durationSec: asset.durationSec,
      height: asset.height,
    });

    if (result?.crossedPct != null) {
      await createTransactionalNotification({
        userId: ownerId,
        title:
          result.crossedPct >= 100
            ? "Bạn đã dùng hết băng thông tháng này"
            : "Bạn đã dùng 80% băng thông tháng này",
        body:
          `Đã dùng khoảng ${result.usedGb.toFixed(1)} GB trên ${result.limitGb} GB của gói. ` +
          `Học sinh vẫn xem được bình thường — đây chỉ là cảnh báo để bạn cân nhắc nâng gói.`,
        ctaUrl: "/teach/usage",
        icon: "CloudOutlined",
      });
    }

    return jsonOk({ recorded: result != null });
  } catch (err) {
    return handleApiError(err, "lessons:video-play");
  }
}
