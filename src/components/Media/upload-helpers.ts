"use client";

import * as tus from "tus-js-client";
import { compressImageIfNeeded } from "@/lib/image-compress";
import { probeAudioDuration } from "@/utils/probe-audio-duration";
import { probeVideoHeight } from "@/utils/probe-video-height";

/**
 * Shared client upload primitives for the three media kinds (D-246). Extracted
 * from MediaSourceDialog so both the lesson/quiz insert dialogs AND the
 * /teach/multimedia upload dialog register uploads through the same code path —
 * every route already creates a MediaAsset row + enforces the storage quota.
 * Each helper throws on failure; the caller owns UI state (busy/error/progress).
 */
export interface UploadedAsset {
  url: string;
  bunnyVideoId: string | null;
  durationSec: number | null;
  /** MediaAsset id for a freshly-uploaded file (audio/video); null for image
   *  (the image route doesn't return it) — used by the replace flow. */
  assetId: string | null;
}

export const VIDEO_ACCEPT = "video/mp4,video/quicktime,video/webm,video/x-matroska";
export const AUDIO_ACCEPT = "audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/ogg";
export const IMAGE_ACCEPT = "image/*";

// Encoding poll bounds. Bunny reports progress through our status route; a route
// that keeps failing (expired session, 500) or a video stuck mid-encode must not
// spin forever behind a locked dialog (D-199).
const POLL_INTERVAL_MS = 3000;
const POLL_DEADLINE_MS = 10 * 60 * 1000;
const POLL_MAX_CONSECUTIVE_ERRORS = 3;

/** Bunny reported the encode itself failed — terminal, never retried. */
class EncodeFailedError extends Error {}

/**
 * Poll Bunny's encoding status until the video is ready, resolving its encoded
 * length. Throws on a failed encode, a short run of failed status calls, or the
 * deadline — it must always terminate, since the caller's dialog is locked while
 * it runs.
 */
async function pollUntilEncoded(
  videoId: string,
  t: (key: string) => string,
): Promise<number | null> {
  const deadline = Date.now() + POLL_DEADLINE_MS;
  let consecutiveErrors = 0;
  for (;;) {
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
    try {
      const s = await fetch(`/api/media/video/${videoId}/status`);
      const sj = await s.json();
      if (!s.ok || !sj?.success) throw new Error(sj?.error ?? "status request failed");
      consecutiveErrors = 0;
      if (sj.data?.failed) throw new EncodeFailedError(t("editor.video.processFailed"));
      if (sj.data?.finished) {
        return typeof sj.data.durationSec === "number" ? sj.data.durationSec : null;
      }
    } catch (e) {
      if (e instanceof EncodeFailedError) throw e;
      // A failed status *call* is transient until it isn't.
      if (++consecutiveErrors >= POLL_MAX_CONSECUTIVE_ERRORS) {
        throw new Error(t("editor.video.processStatusError"));
      }
    }
    if (Date.now() >= deadline) throw new Error(t("editor.video.processTimeout"));
  }
}

/** Upload an image (server-side Cloudinary, registered READY). */
export async function uploadImageFile(file: File): Promise<UploadedAsset> {
  // Nén TRƯỚC khi gửi: một mình trần 4 MB sẽ chặn đúng ảnh chụp điện thoại
  // (3–8 MB là bình thường), mà thứ giáo viên cần là ảnh lên được, không phải
  // một bài học về nén ảnh.
  const prepared = await compressImageIfNeeded(file);
  const fd = new FormData();
  fd.append("file", prepared);
  const res = await fetch("/api/media/upload-image", { method: "POST", body: fd });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json.error ?? "Upload failed");
  return { url: json.data.url as string, bunnyVideoId: null, durationSec: null, assetId: null };
}

/**
 * Upload an audio file to R2 via a presigned PUT, then mark the asset READY.
 *
 * Độ dài đo tại trình duyệt TRƯỚC khi upload (cùng khuôn `probeVideoHeight` của
 * video) và gửi kèm lúc xin presigned URL, nên row có con số ngay từ lúc tạo.
 */
export async function uploadAudioFile(
  file: File,
  courseId?: string | null,
): Promise<UploadedAsset> {
  const durationSec = await probeAudioDuration(file);
  const res = await fetch("/api/media/audio-upload-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fileName: file.name,
      contentType: file.type,
      size: file.size,
      courseId: courseId ?? null,
      durationSec: durationSec || null,
    }),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json.error ?? "Upload failed");
  const put = await fetch(json.data.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type },
    body: file,
  });
  if (!put.ok) throw new Error("Upload failed");
  // Bits đã nằm trong R2 ⇒ asset READY. Thiếu bước này thì mọi tệp audio kẹt
  // `UPLOADING` vĩnh viễn — đo 2026-08-19: 3/3 tệp thật trên production đang kẹt.
  //
  // Lỗi ở đây KHÔNG được làm hỏng cả lần upload: bits đã lên rồi, và bắt giáo viên
  // upload lại vì một cú ping trượt là tệ hơn hẳn. Script backfill và bước hoàn tất
  // lần sau đều dọn được.
  if (json.data.assetId) {
    try {
      await fetch(`/api/media/assets/${json.data.assetId}/complete`, { method: "POST" });
    } catch {
      /* bỏ qua có chủ ý — xem chú thích trên */
    }
  }
  return {
    url: json.data.publicUrl as string,
    bunnyVideoId: null,
    durationSec: durationSec || null,
    assetId: json.data.assetId ?? null,
  };
}

/** Provision a Bunny video, TUS-upload the bytes, then poll until encoded. */
export async function uploadVideoFile(
  file: File,
  opts: {
    courseId?: string | null;
    onProgress?: (pct: number) => void;
    onPhase?: (phase: "uploading" | "processing") => void;
    t: (key: string) => string;
  },
): Promise<UploadedAsset> {
  const { courseId, onProgress, onPhase, t } = opts;
  onPhase?.("uploading");
  const sourceHeight = await probeVideoHeight(file);
  const res = await fetch("/api/media/video/create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: file.name,
      size: file.size,
      sourceHeight,
      courseId: courseId ?? null,
    }),
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json.error ?? t("editor.video.uploadError"));
  const { videoId, libraryId, signature, expiration, hlsUrl, assetId } = json.data;
  await new Promise<void>((resolve, reject) => {
    const upload = new tus.Upload(file, {
      endpoint: "https://video.bunnycdn.com/tusupload",
      retryDelays: [0, 3000, 5000, 10000],
      headers: {
        AuthorizationSignature: signature,
        AuthorizationExpire: String(expiration),
        VideoId: videoId,
        LibraryId: String(libraryId),
      },
      metadata: { filetype: file.type, title: file.name },
      onError: reject,
      onProgress: (sent, total) => onProgress?.(Math.round((sent / total) * 100)),
      onSuccess: () => resolve(),
    });
    upload.start();
  });
  onPhase?.("processing");
  const durationSec = await pollUntilEncoded(videoId, t);
  return {
    url: hlsUrl as string,
    bunnyVideoId: videoId as string,
    durationSec,
    assetId: assetId ?? null,
  };
}
