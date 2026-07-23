import "server-only";
import type { AuthUser } from "@/lib/auth";
import { getTenantDb } from "@/lib/tenant/db";

type Kind = "VIDEO" | "AUDIO" | "IMAGE";
type Provider = "BUNNY" | "R2" | "CLOUDINARY";

/**
 * Whose storage quota this upload eats: the course owner for a course-scoped
 * upload, else the actor (mirrors the owner-tier convention, spec §4/§10).
 */
export async function resolveOwnerId(actor: AuthUser, courseId: string | null): Promise<string> {
  if (courseId) {
    const course = await getTenantDb().course.findUnique({
      where: { id: courseId },
      select: { ownerId: true },
    });
    if (course?.ownerId) return course.ownerId;
  }
  return actor.id;
}

export interface CreateMediaAssetInput {
  kind: Kind;
  provider: Provider;
  bunnyVideoId?: string | null;
  url?: string | null;
  providerKey?: string | null;
  name: string;
  sizeBytes?: number | null;
  durationSec?: number | null;
  width?: number | null;
  height?: number | null;
  /** READY for a server-side upload (image); UPLOADING for async (video/audio). */
  status?: "UPLOADING" | "READY";
  actor: AuthUser;
  courseId: string | null;
}

/** Record an upload. Returns the new asset id. */
export async function createMediaAsset(input: CreateMediaAssetInput): Promise<{ id: string }> {
  const ownerId = await resolveOwnerId(input.actor, input.courseId);
  const asset = await getTenantDb().mediaAsset.create({
    data: {
      kind: input.kind,
      provider: input.provider,
      status: input.status ?? "UPLOADING",
      bunnyVideoId: input.bunnyVideoId ?? null,
      url: input.url ?? null,
      providerKey: input.providerKey ?? null,
      name: input.name,
      sizeBytes: input.sizeBytes ?? null,
      durationSec: input.durationSec ?? null,
      width: input.width ?? null,
      height: input.height ?? null,
      ownerId,
      uploadedById: input.actor.id,
      courseId: input.courseId,
    },
    select: { id: true },
  });
  return asset;
}

/** Mark a video asset READY (or FAILED) once Bunny finishes encoding. */
export async function completeMediaAsset(
  bunnyVideoId: string,
  patch: { durationSec?: number | null; status?: "READY" | "FAILED" },
): Promise<void> {
  await getTenantDb().mediaAsset.updateMany({
    where: { bunnyVideoId },
    data: {
      status: patch.status ?? "READY",
      ...(patch.durationSec !== undefined ? { durationSec: patch.durationSec } : {}),
    },
  });
}
