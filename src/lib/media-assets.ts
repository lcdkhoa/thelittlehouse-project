import "server-only";
import { isCourseTeacher, type AuthUser } from "@/lib/auth";
import { mediaUsageKey } from "@/lib/media-usage-key";
import { prisma } from "@/lib/prisma";

type Kind = "VIDEO" | "AUDIO" | "IMAGE";
type Provider = "BUNNY" | "R2" | "CLOUDINARY";

/**
 * Whose storage quota this upload eats: the course owner for a course-scoped
 * upload, else the actor (mirrors the owner-tier convention, spec §4/§10).
 */
export async function resolveOwnerId(actor: AuthUser, courseId: string | null): Promise<string> {
  if (courseId) {
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { ownerId: true },
    });
    if (course?.ownerId) return course.ownerId;
  }
  return actor.id;
}

/**
 * Ai được quản lí một asset.
 *
 * `createMediaAsset` gán `ownerId` = CHỦ KHOÁ cho upload thuộc khoá (xem
 * `resolveOwnerId` ngay trên), nên phép so `asset.ownerId === user.id` một mình
 * khoá trợ giảng ra khỏi chính tệp họ vừa tải lên. Đơn vị đúng là ĐỘI DẠY — cùng
 * tiền lệ với `media/video/[id]/status` (D-199).
 *
 * Asset KHÔNG thuộc khoá nào (`courseId` null) không có đội, nên chỉ chủ sở hữu và
 * admin quản lí được: đó là tệp trong kho cá nhân, không phải tệp của một khoá.
 * Trường hợp này thoát SỚM để không phải hỏi DB thêm một lần.
 */
export async function canManageAsset(
  user: { id: string; role: string },
  asset: { ownerId: string | null; courseId: string | null },
): Promise<boolean> {
  if (user.role === "admin") return true;
  if (asset.ownerId && asset.ownerId === user.id) return true;
  if (!asset.courseId) return false;
  return isCourseTeacher(user.id, asset.courseId);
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
  const usageKey = mediaUsageKey(input.url);
  const asset = await prisma.mediaAsset.create({
    data: {
      kind: input.kind,
      provider: input.provider,
      status: input.status ?? "UPLOADING",
      bunnyVideoId: input.bunnyVideoId ?? null,
      url: input.url ?? null,
      providerKey: input.providerKey ?? null,
      // Khoá join với MediaBodyRef (spec §7). Null cho VIDEO — Bunny không lưu url.
      usageKey,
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

  // LATE BINDING (spec §7). Ref có thể đã được ghi TRƯỚC khi row này tồn tại —
  // ảnh Cloudinary cũ chưa backfill, hoặc URL dán tay vào thân bài. Không nối ở
  // đây thì `bodyRefs: { none: {} }` coi asset là chưa dùng ⇒ vào thùng rác ⇒ mất.
  //
  // `updateMany` (không phải `update`): về lý thuyết nhiều ref cùng một khoá, và
  // `assetId: null` trong `where` để không bao giờ cướp ref đã nối vào asset khác.
  if (usageKey) {
    await prisma.mediaBodyRef.updateMany({
      where: { usageKey, assetId: null },
      data: { assetId: asset.id },
    });
  }
  return asset;
}

/** Mark a video asset READY (or FAILED) once Bunny finishes encoding. */
export async function completeMediaAsset(
  bunnyVideoId: string,
  patch: { durationSec?: number | null; status?: "READY" | "FAILED" },
): Promise<void> {
  await prisma.mediaAsset.updateMany({
    where: { bunnyVideoId },
    data: {
      status: patch.status ?? "READY",
      ...(patch.durationSec !== undefined ? { durationSec: patch.durationSec } : {}),
    },
  });
}
