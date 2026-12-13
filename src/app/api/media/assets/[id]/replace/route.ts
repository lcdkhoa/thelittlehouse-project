import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const replaceAssetBodySchema = z.object({ newAssetId: z.string().min(1) });

const ASSET_SELECT = {
  id: true,
  name: true,
  ownerId: true,
  courseId: true,
  kind: true,
  status: true,
  provider: true,
  bunnyVideoId: true,
  url: true,
  providerKey: true,
  sizeBytes: true,
  durationSec: true,
  deletedAt: true,
  // Transcript thuộc về BITS (D-394), nên nó phải đi theo trong phép hoán đổi dưới.
  transcript: true,
  transcriptSource: true,
  transcriptVtt: true,
  transcriptStatus: true,
  transcriptError: true,
  transcriptRequestedAt: true,
} as const;

// POST /api/media/assets/[id]/replace — swap asset A's file bits for those of a
// freshly-uploaded asset B, re-pointing every reference in one transaction
// (spec §8). Video/audio only; owner-or-admin on BOTH assets.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;
    const { newAssetId } = replaceAssetBodySchema.parse(await req.json());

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
    // Không thay bằng/thay cho một file đang chờ purge — trạng thái sau đó không ai
    // giải thích được (bits của A đi vào thùng rác trong khi A đã ở thùng rác).
    if (A.deletedAt || B.deletedAt) return jsonError(409, "ASSET_TRASHED");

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
          // Transcript thuộc về FILE, không thuộc về row (`src/lib/audio-transcript.ts`).
          // A vừa nhận bits của B nên A nhận luôn lời của B — thường là null, vì B là
          // tệp vừa tải lên. Giữ nguyên lời cũ ở đây chính là bug có từ D-251: giáo
          // viên và học sinh đọc transcript của một tệp KHÁC.
          transcript: B.transcript,
          transcriptSource: B.transcriptSource,
          transcriptVtt: B.transcriptVtt,
          transcriptStatus: B.transcriptStatus,
          transcriptError: B.transcriptError,
          transcriptRequestedAt: B.transcriptRequestedAt,
        },
      });

      // Bits GỐC của A đi vào THÙNG RÁC, không bị xoá nữa. Route này từng gọi
      // deleteBunnyVideo/deleteObject ngay sau commit, nên "thay video bằng bản
      // mới" là mất bản gốc lập tức, không hoàn tác — đúng loại tổn hại mà thùng
      // rác tồn tại để chặn (spec bất biến #4).
      //
      // Row lưu trữ CHỈ được mang handle mà A **không còn giữ**: `bunnyVideoId` và
      // `url` đều là `@unique`, nên nếu A và B trùng handle (thay bằng chính nó,
      // hoặc chỉ đổi url) thì chép nguyên sang row mới là vi phạm unique ngay trên
      // DB thật. Đây đúng ba phép so mà đường cleanup cũ đã cẩn thận làm.
      const staleVideoId = A.bunnyVideoId !== B.bunnyVideoId ? A.bunnyVideoId : null;
      const staleUrl = A.url !== B.url ? A.url : null;
      const staleKey = A.providerKey !== B.providerKey ? A.providerKey : null;
      if (staleVideoId || staleUrl || staleKey) {
        await tx.mediaAsset.create({
          data: {
            kind: A.kind,
            provider: A.provider,
            status: A.status,
            bunnyVideoId: staleVideoId,
            url: staleUrl,
            providerKey: staleKey,
            name: `${A.name} (bản trước)`,
            sizeBytes: A.sizeBytes,
            durationSec: A.durationSec,
            // Row này giữ bits CŨ của A ⇒ nó giữ luôn lời cũ của A. Khôi phục từ
            // thùng rác vì thế trả lại đúng cặp bits + lời, không phải bits mồ côi.
            transcript: A.transcript,
            transcriptSource: A.transcriptSource,
            transcriptVtt: A.transcriptVtt,
            ownerId: A.ownerId,
            uploadedById: user.id,
            courseId: A.courseId,
            deletedAt: new Date(),
            deletedById: user.id,
          },
        });
      }
    });

    return jsonOk({ replaced: true, assetId: A.id });
  } catch (error) {
    return handleApiError(error, "POST /api/media/assets/[id]/replace", req);
  }
}
