import { v2 as cloudinary } from "cloudinary";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { logAdminAction } from "@/lib/admin-audit";
import { requireAuth } from "@/lib/auth";
import { TRANSCRIPT_MAX_LEN } from "@/lib/audio-transcript";
import { countUsage, findUsage } from "@/lib/media-usage";
import { prisma } from "@/lib/prisma";
import { deleteBunnyVideo } from "@/utils/bunny-stream";
import { deleteObject } from "@/utils/cloudflare-bucket";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Messages are i18n KEYS (D-317): the client resolves them under the matching
// box, and raw zod English would degrade to "Invalid data." there.
const patchSchema = z.object({
  name: z
    .string()
    .min(1, "errors.field.mediaNameRequired")
    .max(300, "errors.field.mediaNameRequired")
    .optional(),
  description: z.string().max(2000, "errors.field.mediaDescriptionTooLong").nullable().optional(),
  // Transcript of an AUDIO asset (D-251). Free on every plan; null clears it.
  transcript: z
    .string()
    .max(TRANSCRIPT_MAX_LEN, "errors.field.transcriptTooLong")
    .nullable()
    .optional(),
});

const DETAIL_SELECT = {
  id: true,
  kind: true,
  provider: true,
  status: true,
  bunnyVideoId: true,
  url: true,
  providerKey: true,
  name: true,
  description: true,
  transcript: true,
  transcriptSource: true,
  sizeBytes: true,
  durationSec: true,
  width: true,
  height: true,
  ownerId: true,
  courseId: true,
  createdAt: true,
  updatedAt: true,
} as const;

// GET /api/media/assets/[id] — asset detail + the lessons/questions it's used in.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;

    const asset = await prisma.mediaAsset.findUnique({ where: { id }, select: DETAIL_SELECT });
    // Owner scoping: admins bypass (D-196); a teacher only sees their own — a
    // missing OR someone else's asset is 404 either way (don't leak existence).
    if (!asset || (user.role !== "admin" && asset.ownerId !== user.id)) {
      return jsonError(404, "Asset not found");
    }

    const usage = await findUsage({
      id: asset.id,
      kind: asset.kind,
      bunnyVideoId: asset.bunnyVideoId,
      url: asset.url,
    });

    return jsonOk({
      asset: {
        ...asset,
        createdAt: asset.createdAt.toISOString(),
        updatedAt: asset.updatedAt.toISOString(),
      },
      usage,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/media/assets/[id]");
  }
}

// PATCH /api/media/assets/[id] — edit the human metadata (name/description) only.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;

    const asset = await prisma.mediaAsset.findUnique({ where: { id }, select: { ownerId: true } });
    if (!asset || (user.role !== "admin" && asset.ownerId !== user.id)) {
      return jsonError(404, "Asset not found");
    }

    const patch = patchSchema.parse(await req.json());
    const updated = await prisma.mediaAsset.update({
      where: { id },
      data: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        // `transcriptSource` is stamped alongside the text so a future ASR pass can
        // tell machine output from a human edit without another migration (D-251).
        ...(patch.transcript !== undefined
          ? patch.transcript === null || patch.transcript.trim() === ""
            ? { transcript: null, transcriptSource: null }
            : { transcript: patch.transcript, transcriptSource: "manual" }
          : {}),
      },
      select: DETAIL_SELECT,
    });

    return jsonOk({
      asset: {
        ...updated,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    return handleApiError(error, "PATCH /api/media/assets/[id]");
  }
}

// DELETE /api/media/assets/[id] — remove the asset + its provider bits.
// A teacher is blocked (409) while the file is referenced; an admin may pass
// ?force=1 to delete anyway, which clears every reference in one transaction
// and writes an audit row (D-196/D-198).
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;

    const asset = await prisma.mediaAsset.findUnique({ where: { id }, select: DETAIL_SELECT });
    if (!asset || (user.role !== "admin" && asset.ownerId !== user.id)) {
      return jsonError(404, "Asset not found");
    }

    const forced = req.nextUrl.searchParams.get("force") === "1" && user.role === "admin";

    // Usage is computed live (spec §3/§6). Images always report unknown, so they
    // are never blocked here — the UI warns the teacher first.
    const usage = await countUsage([
      { id: asset.id, kind: asset.kind, bunnyVideoId: asset.bunnyVideoId, url: asset.url },
    ]);
    const usedCount = usage.get(asset.id) ?? 0;

    if (usedCount > 0 && !forced) {
      const refs = await findUsage({
        id: asset.id,
        kind: asset.kind,
        bunnyVideoId: asset.bunnyVideoId,
        url: asset.url,
      });
      return jsonError(409, "IN_USE", { usedCount, usage: refs });
    }

    // Clear references (force path only ever has usedCount>0) + delete the row
    // atomically. Never delete-then-recreate — this is a targeted null-out.
    await prisma.$transaction(async (tx) => {
      if (forced) {
        if (asset.kind === "VIDEO" && asset.bunnyVideoId) {
          await tx.lesson.updateMany({
            where: { bunnyVideoId: asset.bunnyVideoId },
            data: { bunnyVideoId: null, videoUrl: null },
          });
        }
        if (asset.kind === "AUDIO" && asset.url) {
          await tx.lesson.updateMany({ where: { audioUrl: asset.url }, data: { audioUrl: null } });
          await tx.question.updateMany({
            where: { mediaUrl: asset.url },
            data: { mediaUrl: null, mediaKind: null },
          });
          await tx.questionOption.updateMany({
            where: { mediaUrl: asset.url },
            data: { mediaUrl: null, mediaKind: null },
          });
          await tx.bankQuestion.updateMany({
            where: { mediaUrl: asset.url },
            data: { mediaUrl: null, mediaKind: null },
          });
          await tx.bankQuestionOption.updateMany({
            where: { mediaUrl: asset.url },
            data: { mediaUrl: null, mediaKind: null },
          });
        }
      }
      await tx.mediaAsset.delete({ where: { id: asset.id } });
    });

    // Best-effort provider cleanup (never fails the request — the DB row is gone).
    try {
      if (asset.kind === "VIDEO" && asset.bunnyVideoId) {
        await deleteBunnyVideo(asset.bunnyVideoId);
      } else if (asset.kind === "AUDIO" && asset.providerKey) {
        await deleteObject(asset.providerKey);
      } else if (asset.kind === "IMAGE" && asset.providerKey) {
        await cloudinary.uploader.destroy(asset.providerKey);
      }
    } catch (err) {
      console.error("[media] provider cleanup failed for", asset.id, err);
    }

    // Audit the admin override after commit (best-effort, D-198).
    if (forced) {
      await logAdminAction({
        actor: { id: user.id, email: user.email },
        action: "media_asset.delete",
        resource: "media_asset",
        targetId: asset.id,
        targetLabel: asset.name,
        detail: { kind: asset.kind, forced: true, usedCount },
      });
    }

    return jsonOk({ deleted: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/media/assets/[id]");
  }
}
