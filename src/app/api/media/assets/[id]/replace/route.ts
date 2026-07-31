import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteBunnyVideo } from "@/utils/bunny-stream";
import { deleteObject } from "@/utils/cloudflare-bucket";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({ newAssetId: z.string().min(1) });

const ASSET_SELECT = {
  id: true,
  ownerId: true,
  kind: true,
  status: true,
  provider: true,
  bunnyVideoId: true,
  url: true,
  providerKey: true,
  sizeBytes: true,
  durationSec: true,
} as const;

// POST /api/media/assets/[id]/replace — swap asset A's file bits for those of a
// freshly-uploaded asset B, re-pointing every reference in one transaction
// (spec §8). Video/audio only; owner-or-admin on BOTH assets.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;
    const { newAssetId } = bodySchema.parse(await req.json());

    const [a, b] = await Promise.all([
      prisma.mediaAsset.findUnique({ where: { id }, select: ASSET_SELECT }),
      prisma.mediaAsset.findUnique({ where: { id: newAssetId }, select: ASSET_SELECT }),
    ]);

    const owns = (asset: { ownerId: string | null } | null) =>
      asset && (user.role === "admin" || asset.ownerId === user.id);
    if (!owns(a) || !owns(b)) return jsonError(404, "Asset not found");
    // Non-null after the guard above.
    const A = a!;
    const B = b!;

    if (A.kind === "IMAGE") return jsonError(400, "Image replace is not supported yet");
    if (A.kind !== B.kind) return jsonError(400, "The replacement must be the same media type");
    // Audio has no server-side processing step, so an audio asset NEVER leaves
    // UPLOADING (spec §5 — no completion ping); only VIDEO/IMAGE reach READY.
    // Gating audio on READY therefore rejected every real audio replacement —
    // same root cause as the "library shows nothing" bug (D-247), which fixed the
    // read side only. Readiness for audio is "the bits are in R2", i.e. has a url.
    const bReady = B.kind === "AUDIO" ? Boolean(B.url) : B.status === "READY";
    if (!bReady) return jsonError(400, "The replacement is still uploading");

    // Order matters (spec §8): re-point (unconstrained columns) → delete B (frees
    // the @unique bunnyVideoId/url) → copy B's bits onto A.
    await prisma.$transaction(async (tx) => {
      if (A.kind === "VIDEO" && A.bunnyVideoId) {
        await tx.lesson.updateMany({
          where: { bunnyVideoId: A.bunnyVideoId },
          data: { bunnyVideoId: B.bunnyVideoId, videoUrl: B.url },
        });
      }
      if (A.kind === "AUDIO" && A.url) {
        await tx.lesson.updateMany({ where: { audioUrl: A.url }, data: { audioUrl: B.url } });
        await tx.question.updateMany({ where: { mediaUrl: A.url }, data: { mediaUrl: B.url } });
        await tx.questionOption.updateMany({
          where: { mediaUrl: A.url },
          data: { mediaUrl: B.url },
        });
        await tx.bankQuestion.updateMany({ where: { mediaUrl: A.url }, data: { mediaUrl: B.url } });
        await tx.bankQuestionOption.updateMany({
          where: { mediaUrl: A.url },
          data: { mediaUrl: B.url },
        });
      }

      await tx.mediaAsset.delete({ where: { id: B.id } });

      await tx.mediaAsset.update({
        where: { id: A.id },
        data: {
          bunnyVideoId: B.bunnyVideoId,
          url: B.url,
          providerKey: B.providerKey,
          sizeBytes: B.sizeBytes,
          durationSec: B.durationSec,
        },
      });
    });

    // Delete A's OLD provider bits after commit (best-effort — the DB is correct).
    try {
      if (A.kind === "VIDEO" && A.bunnyVideoId && A.bunnyVideoId !== B.bunnyVideoId) {
        await deleteBunnyVideo(A.bunnyVideoId);
      } else if (A.kind === "AUDIO" && A.providerKey && A.providerKey !== B.providerKey) {
        await deleteObject(A.providerKey);
      }
    } catch (err) {
      console.error("[media] replace: old-bits cleanup failed for", A.id, err);
    }

    return jsonOk({ replaced: true, assetId: A.id });
  } catch (error) {
    return handleApiError(error, "POST /api/media/assets/[id]/replace");
  }
}
