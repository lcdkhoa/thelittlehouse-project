# Media Library — Upload (single/bulk) + Reuse-from-Library Tabs — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let teachers/admins upload media directly on `/teach/multimedia` (single + bulk, with a pre-upload total-size quota check), and let every media-insert dialog (image / audio / video, in the block editor and in the quiz builder) pick an already-uploaded file from the media library, filtered by type.

**Architecture:** Build on the existing D-198 media registry — every upload already creates a `MediaAsset` row and the server already enforces the `storage_max_mb` quota (`assertStorageWithin`), so this work is almost entirely **client + one server relaxation**. Extract the upload primitives into a shared `upload-helpers.ts` (DRY: today the TUS/poll video flow lives only inside `MediaSourceDialog`), generalize `VideoLibraryPicker` into a kind-parameterised `MediaLibraryPicker`, add library tabs to the dialogs, unify the quiz's two bespoke media dialogs onto the shared `MediaSourceDialog`, and teach `VideoEmbed` to play Bunny HLS so a reused library video works inside a quiz.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 + Emotion, TypeScript, Prisma 7, `tus-js-client`, `hls.js` (via `src/utils/attach-hls.ts`), Cloudflare R2 (audio), Bunny Stream (video), Cloudinary (image).

## Global Constraints

- **NO NEW TESTS this epic (D-245).** Owner has paused writing new unit/route/component tests to prioritise feature delivery. Do **not** add `.test.ts(x)` files for the code below. Because there is no test safety net, **self-review every change against its call-sites**, and gate each task on `npm run build` + `npm run lint` being green. **Do not touch or delete existing passing tests** except where a file they cover is deleted (Task 3). **Never lower `coverage-baseline.json` or the 90% floor in `vitest.config.ts`.**
- **i18n (vi + en) for every user-facing string** — add to both `src/i18n/messages/en.ts` and `src/i18n/messages/vi.ts`. Never hardcode copy in a component.
- **Owner-tier gating unchanged** — storage/upload caps resolve on the course-owner tier when a `courseId` is present, else the actor; admin bypasses. Do not read `user.tier` outside the entitlement layer.
- **Design system** — reuse `Modern*` primitives (`ModernDialog`, `ModernTabs`, `ModernTextField`, `ModernAlert`, `ModernButton`, `ModernEmptyState`); pull colours/sizes from `theme.*`, never hardcode. Light-only (no `applyStyles("dark")`).
- **MUI 9** — layout via `sx` (no system props); `Outlined` icon names.
- **Verify before "done"** — run `npm run build` (catches the stale-`.next` semantic-check gap that local `tsc` misses — see MEMORY `run-full-build-before-push`) and `npm run lint` before every commit; smoke-test the described flow in `npm run dev`.
- **Git** — commit author `lcdkhoa <lcdkhoa@hotmail.com>`, **no** `Co-Authored-By` trailer. Branch off `master` (do not commit straight to `master`).

---

## File Structure

**New files**
- `src/components/Media/upload-helpers.ts` — pure client upload primitives (image/audio/video), incl. the TUS + encode-poll video flow moved out of `MediaSourceDialog`. One responsibility: "given a File, upload it through the right route and return the registered asset".
- `src/components/Media/MediaLibraryPicker.tsx` — kind-parameterised reuse grid/list (generalises `VideoLibraryPicker`).
- `src/components/Media/MediaUploadDialog.tsx` — the `/teach/multimedia` Single/Bulk upload dialog with the pre-upload size check.

**Modified files**
- `src/app/api/media/video/create/route.ts` — allow non-admin uploads with no `courseId` (cap/quota on the actor tier).
- `src/components/Media/MediaSourceDialog.tsx` — consume `upload-helpers`; add a Library tab for **audio** (video already has one) via `MediaLibraryPicker`.
- `src/components/Media/ImagePickerDialog.tsx` — add a third "From library" tab (`MediaLibraryPicker` kind=IMAGE).
- `src/components/content/VideoEmbed.tsx` — play `.m3u8` via `attachHls`.
- `src/app/teach/components/QuizEditor.tsx` — replace the inline video `ModernDialog` + `AudioSourceDialog` with the shared `MediaSourceDialog`.
- `src/app/teach/multimedia/MediaManager.tsx` — add the Upload entry point + wire `MediaUploadDialog`.
- `src/i18n/messages/en.ts`, `src/i18n/messages/vi.ts` — new keys.
- `docs/changelogs.html` — Decision Log entry at the end.

**Deleted files**
- `src/components/Media/VideoLibraryPicker.tsx` + `src/components/Media/VideoLibraryPicker.test.tsx` — superseded by `MediaLibraryPicker` (Task 3). Deleting a component's own test is allowed here (it's not lowering coverage of retained code).

---

## Task 1: Allow video upload with no course (server)

**Why:** `/teach/multimedia` uploads are not course-scoped. `POST /api/media/video/create` currently rejects a non-admin with no `courseId` (`return jsonError(400, "Missing courseId")`), so a teacher could never upload a video from the library page. Mirror the actor-tier branch that `audio-upload-url` already has.

**Files:**
- Modify: `src/app/api/media/video/create/route.ts:36-51`

**Interfaces:**
- Produces: unchanged response shape `{ videoId, libraryId, signature, expiration, hlsUrl, assetId }`. New accepted input: `courseId` omitted/null for a non-admin teacher.

- [ ] **Step 1: Replace the tier-resolution block** so a missing `courseId` falls back to the actor's tier instead of 400.

Replace lines 36–51 (`if (user.role === "admin") { … } else { if (!courseId) return jsonError(400 …) … }`) with:

```ts
    let capMb: number;
    let allow4k: boolean;
    let ownerTier: string | null = null;
    if (user.role === "admin") {
      capMb = Number.MAX_SAFE_INTEGER;
      allow4k = true;
    } else if (courseId) {
      const course = await prisma.course.findUnique({
        where: { id: courseId },
        select: { owner: { select: { tier: true, tierExpiresAt: true } } },
      });
      if (!course) return jsonError(404, "Course not found");
      // Effective tier: a paid tier that has expired (before the daily cron
      // flips the column) reads as free, so it can't grant a larger cap / 4k.
      ownerTier = effectiveTier(course.owner?.tier, course.owner?.tierExpiresAt, new Date());
      capMb = await getLimitForTier(ownerTier, "video_upload_max_mb");
      allow4k = (await getFeatureValueForTier(ownerTier, "video_upload_max_resolution")) === "4k";
    } else {
      // Library-page upload (no course): resolve on the actor's own tier, exactly
      // as audio-upload-url does for a question-bank upload.
      ownerTier = user.tier;
      capMb = await getLimitForTier(ownerTier, "video_upload_max_mb");
      allow4k = (await getFeatureValueForTier(ownerTier, "video_upload_max_resolution")) === "4k";
    }
```

Everything below (the `capMb <= 0` guard, size/resolution checks, `resolveOwnerId`, `assertStorageWithin`, `createBunnyVideo`, `createMediaAsset`) is unchanged — `resolveOwnerId(user, null)` already resolves to the actor.

- [ ] **Step 2: Self-review.** Confirm: admin still bypasses; a course upload still resolves owner tier (regression check the co-teacher case — owner tier, not actor); the `else` branch never calls `prisma.course.findUnique`. Confirm `user.tier` is the only new read and it flows straight into `getLimitForTier` (entitlement layer), satisfying the "no raw tier gate" rule.

- [ ] **Step 3: Verify build + lint.**

Run: `npm run build && npm run lint`
Expected: both green.

- [ ] **Step 4: Commit.**

```bash
git add src/app/api/media/video/create/route.ts
git commit -m "feat(media): allow video upload with no courseId (actor-tier cap) for the library page"
```

---

## Task 2: Extract shared upload helpers + refactor MediaSourceDialog

**Why (DRY):** the video TUS-upload + encode-poll flow and the audio presign+PUT flow live only inside `MediaSourceDialog`. Task 7's upload dialog needs the same logic; duplicating the TUS/poll code invites drift. Extract once, consume in both.

**Files:**
- Create: `src/components/Media/upload-helpers.ts`
- Modify: `src/components/Media/MediaSourceDialog.tsx` (remove the inlined `pollUntilEncoded`/`uploadVideo`/`uploadAudio`, call the helpers)

**Interfaces:**
- Produces (consumed by MediaSourceDialog + Task 7):

```ts
export interface UploadedAsset {
  url: string;
  bunnyVideoId: string | null;
  durationSec: number | null;
  assetId: string | null;
}
export const VIDEO_ACCEPT = "video/mp4,video/quicktime,video/webm,video/x-matroska";
export const AUDIO_ACCEPT = "audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/ogg";
export const IMAGE_ACCEPT = "image/*";

export async function uploadImageFile(file: File): Promise<UploadedAsset>;
export async function uploadAudioFile(file: File, courseId?: string | null): Promise<UploadedAsset>;
export async function uploadVideoFile(
  file: File,
  opts: {
    courseId?: string | null;
    onProgress?: (pct: number) => void;
    onPhase?: (phase: "uploading" | "processing") => void;
    t: (key: string) => string;
  },
): Promise<UploadedAsset>;
```

- [ ] **Step 1: Create `upload-helpers.ts`.** Move the poll + upload logic verbatim from `MediaSourceDialog.tsx` (lines 46–209), adapting to plain functions that throw on error (the dialog keeps owning the try/catch + state).

```ts
"use client";

import * as tus from "tus-js-client";
import { probeVideoHeight } from "@/utils/probe-video-height";

export interface UploadedAsset {
  url: string;
  bunnyVideoId: string | null;
  durationSec: number | null;
  assetId: string | null;
}

export const VIDEO_ACCEPT = "video/mp4,video/quicktime,video/webm,video/x-matroska";
export const AUDIO_ACCEPT = "audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/ogg";
export const IMAGE_ACCEPT = "image/*";

const POLL_INTERVAL_MS = 3000;
const POLL_DEADLINE_MS = 10 * 60 * 1000;
const POLL_MAX_CONSECUTIVE_ERRORS = 3;

class EncodeFailedError extends Error {}

async function pollUntilEncoded(videoId: string, t: (k: string) => string): Promise<number | null> {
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
      if (++consecutiveErrors >= POLL_MAX_CONSECUTIVE_ERRORS) {
        throw new Error(t("editor.video.processStatusError"));
      }
    }
    if (Date.now() >= deadline) throw new Error(t("editor.video.processTimeout"));
  }
}

export async function uploadImageFile(file: File): Promise<UploadedAsset> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch("/api/media/upload-image", { method: "POST", body: fd });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json.error ?? "Upload failed");
  return { url: json.data.url, bunnyVideoId: null, durationSec: null, assetId: null };
}

export async function uploadAudioFile(file: File, courseId?: string | null): Promise<UploadedAsset> {
  const res = await fetch("/api/media/audio-upload-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fileName: file.name,
      contentType: file.type,
      size: file.size,
      courseId: courseId ?? null,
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
  return { url: json.data.publicUrl, bunnyVideoId: null, durationSec: null, assetId: json.data.assetId };
}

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
    body: JSON.stringify({ title: file.name, size: file.size, sourceHeight, courseId: courseId ?? null }),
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
  return { url: hlsUrl, bunnyVideoId: videoId, durationSec, assetId };
}
```

- [ ] **Step 2: Refactor `MediaSourceDialog.tsx` to use the helpers.** Delete the local `POLL_*` consts, `EncodeFailedError`, `pollUntilEncoded`, the `probeVideoHeight`/`tus` imports, and the bodies of `uploadVideo`/`uploadAudio`. Keep the component's `phase`/`progress`/`error` state and rewrite the two uploaders as thin wrappers. Import `VIDEO_ACCEPT`/`AUDIO_ACCEPT` from the helper (remove the local copies at lines 28–29):

```ts
import { AUDIO_ACCEPT, VIDEO_ACCEPT, uploadAudioFile, uploadVideoFile } from "./upload-helpers";
```

```ts
  const uploadVideo = async (file: File) => {
    setError(null);
    setProgress(0);
    try {
      const result = await uploadVideoFile(file, {
        courseId,
        onProgress: setProgress,
        onPhase: setPhase,
        t,
      });
      onSelect(result);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("editor.video.uploadError"));
      setPhase("idle");
    }
  };

  const uploadAudio = async (file: File) => {
    setError(null);
    setPhase("uploading");
    try {
      const result = await uploadAudioFile(file, courseId);
      onSelect({ url: result.url, bunnyVideoId: null, assetId: result.assetId });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("editor.audio.uploadError"));
      setPhase("idle");
    }
  };
```

Note `MediaSourceResult` already matches `UploadedAsset`'s fields (`url`/`bunnyVideoId`/`durationSec`/`assetId`), so `onSelect(result)` type-checks for video.

- [ ] **Step 3: Self-review.** Diff-read: no behavioural change to the dialog (same routes, same error strings, same `phase` transitions). Confirm the `AUDIO_EXT` regex and `isHttpUrl` still live in the dialog (link-tab validation stays there — they were not moved). Confirm no remaining reference to the deleted local `pollUntilEncoded`.

- [ ] **Step 4: Verify build + lint.**

Run: `npm run build && npm run lint`
Expected: both green.

- [ ] **Step 5: Smoke.** In `npm run dev`, open a reading lesson's video block → upload a small mp4 → it uploads, processes, inserts. Upload an audio in an audio lesson. Confirm no regression.

- [ ] **Step 6: Commit.**

```bash
git add src/components/Media/upload-helpers.ts src/components/Media/MediaSourceDialog.tsx
git commit -m "refactor(media): extract shared upload helpers; MediaSourceDialog consumes them"
```

---

## Task 3: Generalise VideoLibraryPicker → MediaLibraryPicker

**Why:** the reuse grid is video-only. Make it work for AUDIO and IMAGE so every dialog can offer a "From library" tab.

**Files:**
- Create: `src/components/Media/MediaLibraryPicker.tsx`
- Modify: `src/components/Media/MediaSourceDialog.tsx` (use it for the video tab **and** add an audio Library tab)
- Modify: `src/i18n/messages/en.ts`, `src/i18n/messages/vi.ts`
- Delete: `src/components/Media/VideoLibraryPicker.tsx`, `src/components/Media/VideoLibraryPicker.test.tsx`

**Interfaces:**
- Produces:

```ts
export interface PickedLibraryAsset {
  url: string;
  bunnyVideoId: string | null;
  durationSec: number | null;
  name: string;
}
export default function MediaLibraryPicker(props: {
  kind: "VIDEO" | "AUDIO" | "IMAGE";
  onPick: (asset: PickedLibraryAsset) => void;
}): JSX.Element;
```

- [ ] **Step 1: Add i18n keys.** In `src/i18n/messages/en.ts` under `editor.media` (the object holding `tabUpload`/`tabLink`/`tabLibrary`/`library*` at ~lines 2533–2540), make the library strings kind-neutral and add per-kind empties + the image tab:

```ts
      tabLibrary: "From library",
      libraryEmpty: "No uploaded files yet",
      libraryEmptyVideo: "No uploaded videos yet",
      libraryEmptyAudio: "No uploaded audio yet",
      libraryEmptyImage: "No uploaded images yet",
      libraryHint: "Files you upload appear here to reuse without uploading again.",
      librarySearch: "Search your files…",
      libraryError: "Couldn't load your library. Please try again.",
```

Mirror in `vi.ts`:

```ts
      tabLibrary: "Từ thư viện",
      libraryEmpty: "Chưa có tệp nào",
      libraryEmptyVideo: "Chưa có video nào",
      libraryEmptyAudio: "Chưa có âm thanh nào",
      libraryEmptyImage: "Chưa có hình ảnh nào",
      libraryHint: "Các tệp bạn đã tải lên sẽ hiện ở đây để dùng lại mà không cần tải lại.",
      librarySearch: "Tìm tệp của bạn…",
      libraryError: "Không tải được thư viện. Vui lòng thử lại.",
```

Add the image-dialog tab label under `editor.image` (see Task 4 for where): `tabLibrary` in both files.

- [ ] **Step 2: Create `MediaLibraryPicker.tsx`.** Generalise the fetch + grid from `VideoLibraryPicker`. Fetch `/api/media/assets?kind=${kind}&status=READY`; keep rows with a usable `url` (video also needs `bunnyVideoId`). Render a thumbnail grid for VIDEO/IMAGE and a name list for AUDIO.

```tsx
"use client";

import AudiotrackOutlinedIcon from "@mui/icons-material/AudiotrackOutlined";
import PermMediaOutlinedIcon from "@mui/icons-material/PermMediaOutlined";
import { Box, CircularProgress, Grid, Stack, Typography } from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";

export interface PickedLibraryAsset {
  url: string;
  bunnyVideoId: string | null;
  durationSec: number | null;
  name: string;
}

interface AssetRow {
  bunnyVideoId: string | null;
  url: string | null;
  name: string;
  thumbnailUrl: string | null;
  durationSec: number | null;
}

export default function MediaLibraryPicker({
  kind,
  onPick,
}: {
  kind: "VIDEO" | "AUDIO" | "IMAGE";
  onPick: (asset: PickedLibraryAsset) => void;
}) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<AssetRow[] | null>(null);
  const [error, setError] = useState(false);
  const [q, setQ] = useState("");

  useEffect(() => {
    let cancelled = false;
    setRows(null);
    setError(false);
    (async () => {
      try {
        const res = await fetch(`/api/media/assets?kind=${kind}&status=READY`);
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok || !json.success) throw new Error();
        const list = (json.data.assets as AssetRow[]).filter((a) =>
          kind === "VIDEO" ? a.bunnyVideoId && a.url : !!a.url,
        );
        setRows(list);
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [kind]);

  const filtered = useMemo(() => {
    if (!rows) return [];
    const needle = q.trim().toLowerCase();
    return needle ? rows.filter((r) => r.name.toLowerCase().includes(needle)) : rows;
  }, [rows, q]);

  const pick = (r: AssetRow) =>
    onPick({ url: r.url as string, bunnyVideoId: r.bunnyVideoId, durationSec: r.durationSec, name: r.name });

  if (error) return <ModernAlert severity="error">{t("editor.media.libraryError")}</ModernAlert>;
  if (rows === null)
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
        <CircularProgress size={28} />
      </Box>
    );
  if (rows.length === 0) {
    const emptyKey =
      kind === "VIDEO"
        ? "editor.media.libraryEmptyVideo"
        : kind === "AUDIO"
          ? "editor.media.libraryEmptyAudio"
          : "editor.media.libraryEmptyImage";
    return (
      <ModernEmptyState
        icon={kind === "AUDIO" ? <AudiotrackOutlinedIcon /> : <PermMediaOutlinedIcon />}
        title={t(emptyKey)}
        description={t("editor.media.libraryHint")}
      />
    );
  }

  return (
    <Stack spacing={2}>
      <ModernTextField
        placeholder={t("editor.media.librarySearch")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        fullWidth
        size="small"
      />
      {kind === "AUDIO" ? (
        <Stack spacing={0.75} sx={{ maxHeight: 360, overflowY: "auto" }}>
          {filtered.map((r, i) => (
            <Box
              key={`${r.url}-${i}`}
              role="button"
              tabIndex={0}
              onClick={() => pick(r)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") pick(r);
              }}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1,
                p: 1,
                borderRadius: 2,
                border: "1px solid",
                borderColor: "divider",
                cursor: "pointer",
                "&:hover": { borderColor: "primary.main" },
                "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main" },
              }}
            >
              <AudiotrackOutlinedIcon fontSize="small" />
              <Typography variant="body2" noWrap sx={{ flex: 1 }}>
                {r.name}
              </Typography>
            </Box>
          ))}
        </Stack>
      ) : (
        <Grid container spacing={1.5} sx={{ maxHeight: 360, overflowY: "auto" }}>
          {filtered.map((r, i) => (
            <Grid key={`${r.url}-${i}`} size={{ xs: 6, sm: 4 }}>
              <Box
                role="button"
                tabIndex={0}
                onClick={() => pick(r)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") pick(r);
                }}
                sx={{
                  cursor: "pointer",
                  borderRadius: 2,
                  overflow: "hidden",
                  border: "1px solid",
                  borderColor: "divider",
                  "&:hover": { borderColor: "primary.main" },
                  "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main" },
                }}
              >
                <Box
                  component="img"
                  src={(kind === "IMAGE" ? r.url : r.thumbnailUrl) ?? undefined}
                  alt=""
                  sx={{
                    width: "100%",
                    aspectRatio: "16 / 9",
                    objectFit: "cover",
                    display: "block",
                    bgcolor: "action.hover",
                  }}
                />
                <Box sx={{ p: 0.75 }}>
                  <Typography variant="caption" sx={{ display: "block" }} noWrap>
                    {r.name}
                  </Typography>
                </Box>
              </Box>
            </Grid>
          ))}
        </Grid>
      )}
    </Stack>
  );
}
```

- [ ] **Step 3: Point `MediaSourceDialog` at it + add the audio Library tab.** Replace `import VideoLibraryPicker from "./VideoLibraryPicker";` with `import MediaLibraryPicker from "./MediaLibraryPicker";`. Make the Library tab available for **both** media types (remove the `isVideo ? [...] : []` guard around the library tab item, so audio gets it too):

```tsx
            {
              value: "library" as TabKey,
              label: t("editor.media.tabLibrary"),
              icon: <VideoLibraryOutlined />,
              disabled: busy,
            },
```

Replace the video-only library panel (lines 328–339) with a kind-aware one:

```tsx
        {tab === "library" ? (
          <MediaLibraryPicker
            kind={isVideo ? "VIDEO" : "AUDIO"}
            onPick={(a) => {
              onSelect({ url: a.url, bunnyVideoId: a.bunnyVideoId, durationSec: a.durationSec });
              onClose();
            }}
          />
        ) : null}
```

- [ ] **Step 4: Delete the old picker + its test.**

```bash
git rm src/components/Media/VideoLibraryPicker.tsx src/components/Media/VideoLibraryPicker.test.tsx
```

- [ ] **Step 5: Self-review.** Grep for stray `VideoLibraryPicker` references (`git grep VideoLibraryPicker -- 'src/**'` must return nothing). Confirm the audio Library tab returns a plain audio URL that `onSelect` accepts. Confirm `useEffect` re-fetches when `kind` changes (it does — `kind` in deps) so an image/audio/video picker can't show stale rows.

- [ ] **Step 6: Verify build + lint.**

Run: `npm run build && npm run lint`
Expected: both green.

- [ ] **Step 7: Smoke.** Reading-lesson audio block → "Từ thư viện" tab lists the existing mp3 → pick → inserts. Video tab still works.

- [ ] **Step 8: Commit.**

```bash
git add -A src/components/Media src/i18n
git commit -m "feat(media): kind-aware MediaLibraryPicker; audio gets a library tab"
```

---

## Task 4: Add a "From library" tab to ImagePickerDialog

**Why:** the image insert dialog (block editor cover/image, quiz image) has only Upload + URL. Add library reuse (owner's request; Phase-2 in the D-198 spec, pulled forward).

**Files:**
- Modify: `src/components/Media/ImagePickerDialog.tsx`
- Modify: `src/i18n/messages/en.ts`, `src/i18n/messages/vi.ts` (add `editor.image.tabLibrary` if not added in Task 3)

**Interfaces:**
- Consumes: `MediaLibraryPicker` (Task 3), `editor.image.tabLibrary`.
- Produces: no signature change — `onSelect({ url, alt, caption })` unchanged; every caller (`CourseEditor`, `QuizEditor`, `ImageNode`, `CourseSettingsDialog`, block `Toolbar`) is unaffected.

- [ ] **Step 1: Add state + a third tab.** Add `const [libraryUrl, setLibraryUrl] = useState("");` and reset it in `reset()`. Add the tab item (value `2`):

```tsx
            {
              value: 2,
              label: t("editor.image.tabLibrary"),
              icon: <PermMediaOutlinedIcon />,
            },
```

(import `PermMediaOutlinedIcon from "@mui/icons-material/PermMediaOutlined"` and `MediaLibraryPicker from "./MediaLibraryPicker"`.)

- [ ] **Step 2: Render the library panel** after the URL branch. When a file is picked, store its url + drive the existing `preview`:

```tsx
        {tab === 2 ? (
          <MediaLibraryPicker
            kind="IMAGE"
            onPick={(a) => {
              setLibraryUrl(a.url);
              setPreview(a.url);
            }}
          />
        ) : null}
```

- [ ] **Step 3: Wire submit.** Update `canSubmit` and `confirm` to handle tab 2:

```tsx
  const canSubmit = tab === 0 ? !!file : tab === 1 ? !!directUrl.trim() : !!libraryUrl;
```

```tsx
  const confirm = async () => {
    const url = tab === 0 ? await upload() : tab === 1 ? directUrl.trim() : libraryUrl;
    if (!url) return;
    onSelect({ url, alt, caption });
    close();
  };
```

The `withMeta` alt/caption fields already render below the tab body, so a library pick can still get alt/caption before confirm.

- [ ] **Step 4: Self-review.** Confirm the preview `<img>` shows for a library pick, that switching back to Upload/URL tab doesn't submit a stale `libraryUrl` (the `tab` guard in `canSubmit`/`confirm` prevents this), and that the picked URL is a Cloudinary URL (fine for cover/bg reuse).

- [ ] **Step 5: Verify build + lint.**

Run: `npm run build && npm run lint`
Expected: both green.

- [ ] **Step 6: Smoke.** Block-editor image insert → "Từ thư viện" → pick → alt/caption → Insert. Course cover picker (`CourseEditor`) → library tab → pick → saves.

- [ ] **Step 7: Commit.**

```bash
git add src/components/Media/ImagePickerDialog.tsx src/i18n
git commit -m "feat(media): image insert dialog can reuse a library image"
```

---

## Task 5: Play Bunny HLS in VideoEmbed

**Why:** a reused library video is a Bunny `.m3u8` HLS URL. `VideoEmbed.parseVideoUrl` classifies any non-YouTube/Vimeo URL as `direct` and binds it straight to `<video src>`, which won't play HLS in most browsers. Attach `hls.js` for `.m3u8` (helper already exists at `src/utils/attach-hls.ts`, used by the player + MediaManager preview). This is prerequisite for the quiz video Library tab (Task 6) and benefits every VideoEmbed render.

**Files:**
- Modify: `src/components/content/VideoEmbed.tsx`

- [ ] **Step 1: Add the HLS effect.** Add imports + a ref + effect; in the `direct` branch, render `<video ref>` **without** a static `src` (the effect sets it).

```tsx
import { useEffect, useRef } from "react";
import { attachHls, isHlsUrl } from "@/utils/attach-hls";
```

Inside the component, before `return`:

```tsx
  const videoRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const v = videoRef.current;
    if (type !== "direct" || !v) return;
    let instance: Awaited<ReturnType<typeof attachHls>> | null = null;
    if (isHlsUrl(embedUrl)) {
      void attachHls(v, embedUrl).then((i) => {
        instance = i;
      });
    } else {
      v.src = embedUrl;
    }
    return () => {
      instance?.destroy();
    };
  }, [type, embedUrl]);
```

Change the direct `<Box component="video" … src={embedUrl} … />` to `<Box component="video" ref={videoRef} … />` (drop `src`; keep `controls preload="metadata" title` and the `sx`).

- [ ] **Step 2: Self-review.** Confirm YouTube/Vimeo (iframe branch) is untouched. Confirm a normal `.mp4` still plays (falls to `v.src = embedUrl`). Confirm the cleanup destroys the hls instance (no leak on re-render / unmount). `VideoEmbed` is `"use client"` already, so hooks are valid.

- [ ] **Step 3: Verify build + lint.**

Run: `npm run build && npm run lint`
Expected: both green.

- [ ] **Step 4: Smoke.** In a reading lesson, paste a Bunny `.m3u8` into a video block (or reuse one) → it plays. Paste a normal mp4/YouTube → still play.

- [ ] **Step 5: Commit.**

```bash
git add src/components/content/VideoEmbed.tsx
git commit -m "feat(media): VideoEmbed plays Bunny HLS (.m3u8) via attach-hls"
```

---

## Task 6: Unify the quiz media dialogs onto MediaSourceDialog

**Why:** the quiz builder uses a bespoke inline video `ModernDialog` (URL-only) and `AudioSourceDialog` (upload + URL, no library). Owner chose to consolidate onto the shared `MediaSourceDialog` (Upload · Link · Library) so audio+video get uploads, links, and library reuse in one consistent place. Image stays on `ImagePickerDialog` (now with a library tab from Task 4).

**Files:**
- Modify: `src/app/teach/components/QuizEditor.tsx` (the media dialogs region ~lines 3353–3425; imports; the `videoUrl` state)

**Interfaces:**
- Consumes: `MediaSourceDialog` (`onSelect: (r: MediaSourceResult) => void`), `mediaTarget: { kind: "IMAGE"|"VIDEO"|"AUDIO"; onPick: (url: string) => void }`.
- The quiz stores media as a plain `mediaUrl` string; a library/uploaded video yields an HLS URL that renders through `QuizFieldMedia` → `VideoEmbed` (now HLS-capable, Task 5).

- [ ] **Step 1: Swap imports.** Replace `import AudioSourceDialog from "@/components/Media/AudioSourceDialog";` with `import MediaSourceDialog from "@/components/Media/MediaSourceDialog";`. Keep the `ImagePickerDialog` import.

- [ ] **Step 2: Replace the VIDEO `ModernDialog` (lines 3364–3413) and the `AudioSourceDialog` (lines 3418–3425) with one shared dialog.** Insert (after the `ImagePickerDialog` at 3354–3362, replacing both old blocks):

```tsx
      {/* Video/audio attach = shared upload · link · library dialog (D-246). A
          library/uploaded video is a Bunny HLS URL, rendered by QuizFieldMedia →
          VideoEmbed. No courseId here → caps resolve on the actor's tier. */}
      {mediaTarget?.kind === "VIDEO" || mediaTarget?.kind === "AUDIO" ? (
        <MediaSourceDialog
          open
          onClose={() => setMediaTarget(null)}
          mediaType={mediaTarget.kind === "VIDEO" ? "video" : "audio"}
          onSelect={({ url }) => {
            mediaTarget?.onPick(url);
            setMediaTarget(null);
          }}
        />
      ) : null}
```

- [ ] **Step 3: Remove the now-dead `videoUrl` state + `VideoEmbed` preview usage** that only the old inline video dialog used. Grep first: `git grep -n "videoUrl\|VideoEmbed\|setVideoUrl" src/app/teach/components/QuizEditor.tsx`. Remove the `const [videoUrl, setVideoUrl] = useState(...)` declaration and, **only if** the grep shows no other user, the `VideoEmbed` import. If `VideoEmbed` is used elsewhere in the file, leave the import.

- [ ] **Step 4: Self-review (highest-risk task — do it thoroughly).**
  - Both call-sites that build the media picker (`onOpenMediaPicker("VIDEO"/"AUDIO", …)` at ~lines 599–601 and ~1367–1369) still pass an `onPick(url)`; the new dialog calls `mediaTarget.onPick(url)` with the resolved URL — unchanged contract.
  - The dialog is rendered once, keyed off `mediaTarget?.kind`; opening for IMAGE still hits `ImagePickerDialog` (its `open` prop already gates on `mediaTarget?.kind === "IMAGE"`).
  - `MediaSourceDialog` resets its own tab/url state on `open` (its `useEffect`), so reopening for a different field is clean.
  - Confirm the save-flow mapping (`mediaUrl: o.media?.url ?? null` etc. at ~2901/2913) is unaffected — we only changed how the URL is captured, not where it's stored.
  - Confirm no leftover references to `teach.quiz.insert.videoDialogTitle`/`videoUrlLabel`/`videoUrlHint`/`videoInsert` are required (they may stay in i18n unused; do **not** delete them this pass to avoid churn — note as cleanup debt).

- [ ] **Step 5: Verify build + lint.**

Run: `npm run build && npm run lint`
Expected: both green.

- [ ] **Step 6: Smoke (all three media kinds, both add-question paths).** In the quiz builder: attach an **image** to a prompt (Upload / URL / Library). Attach **audio** (Upload / Link / Library). Attach **video** via Library (pick the reused Bunny video) → save the quiz → open the quiz as a learner (`/courses/[slug]/learn`) → the prompt video **plays** (HLS) and the audio plays. This exercises the D-213 concern (learner exam-serve path vs teacher preview) manually since we're not writing tests.

- [ ] **Step 7: Commit.**

```bash
git add src/app/teach/components/QuizEditor.tsx
git commit -m "feat(quiz): unify question audio/video attach onto the shared MediaSourceDialog (upload/link/library)"
```

---

## Task 7: MediaUploadDialog — single + bulk upload with pre-upload size check

**Why:** the core ask — upload media directly on `/teach/multimedia`, single or bulk, and warn **before** uploading if the selected files would exceed the storage quota. Bulk is audio + image only (owner's choice); single also supports video (via the Task 2 helper).

**Files:**
- Create: `src/components/Media/MediaUploadDialog.tsx`
- Modify: `src/i18n/messages/en.ts`, `src/i18n/messages/vi.ts`

**Interfaces:**
- Consumes: `uploadImageFile`, `uploadAudioFile`, `uploadVideoFile`, `IMAGE_ACCEPT`, `AUDIO_ACCEPT`, `VIDEO_ACCEPT` from `upload-helpers` (Task 2).
- Produces:

```ts
export default function MediaUploadDialog(props: {
  open: boolean;
  onClose: () => void;
  onUploaded: () => void;   // parent reloads the list + quota bar
  remainingBytes: number;   // capBytes - usedBytes (Infinity-safe for admin)
  isAdmin: boolean;         // admin skips the client pre-check (server bypasses anyway)
}): JSX.Element;
```

- [ ] **Step 1: Add i18n keys.** Under `teach.media` in both files (en shown; mirror vi):

```ts
      uploadCta: "Upload",
      uploadTitle: "Upload media",
      uploadSingle: "Single file",
      uploadBulk: "Bulk (audio & images)",
      uploadPick: "Choose file",
      uploadPickMany: "Choose files",
      uploadDrop: "Click or drop files here",
      uploadHintSingle: "Image, audio or video.",
      uploadHintBulk: "Multiple audio and image files. Videos must be uploaded one at a time.",
      uploadStart: "Upload",
      uploadBusy: "Uploading…",
      uploadImageTooBig: "{name}: images must be 5 MB or smaller.",
      uploadVideoInBulk: "{name}: videos can only be uploaded one at a time (skipped).",
      uploadOverQuota:
        "Selected files ({size}) exceed your remaining storage ({remaining}). Remove some files.",
      uploadDoneSome: "Uploaded {ok} file(s); {failed} failed.",
      uploadDoneAll: "Uploaded {ok} file(s).",
```

vi mirror (e.g. `uploadCta: "Tải lên"`, `uploadOverQuota: "Các tệp đã chọn ({size}) vượt quá dung lượng còn lại ({remaining}). Hãy bớt tệp."`, …).

- [ ] **Step 2: Create the dialog.** A `ModernDialog` with `ModernTabs` (Single | Bulk). Compute the selected total, run the pre-check, disable "Upload" when over quota or a hard per-file rule fails. `formatBytes` is duplicated from MediaManager — import it instead: export `formatBytes` from a shared spot. To keep scope tight, **add `export` to the existing `formatBytes` in `MediaManager.tsx`** and import it here (`import { formatBytes } from "@/app/teach/multimedia/MediaManager"`). If that circular-ish import is awkward at build, inline a local copy (note the duplication as debt).

```tsx
"use client";

import CloudUploadOutlined from "@mui/icons-material/CloudUploadOutlined";
import { Box, Button, LinearProgress, Stack, Typography } from "@mui/material";
import { useMemo, useRef, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernTabs from "@/components/ModernTabs";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import {
  AUDIO_ACCEPT,
  IMAGE_ACCEPT,
  VIDEO_ACCEPT,
  uploadAudioFile,
  uploadImageFile,
  uploadVideoFile,
} from "./upload-helpers";

const IMAGE_MAX = 5 * 1024 * 1024;

function kindOf(file: File): "IMAGE" | "AUDIO" | "VIDEO" | null {
  if (file.type.startsWith("image/")) return "IMAGE";
  if (file.type.startsWith("audio/")) return "AUDIO";
  if (file.type.startsWith("video/")) return "VIDEO";
  return null;
}

function fmt(bytes: number): string {
  const u = ["B", "KB", "MB", "GB"];
  let n = bytes;
  let i = 0;
  while (n >= 1024 && i < u.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n.toFixed(i === 0 || n >= 10 ? 0 : 1)} ${u[i]}`;
}

type Mode = "single" | "bulk";

export default function MediaUploadDialog({
  open,
  onClose,
  onUploaded,
  remainingBytes,
  isAdmin,
}: {
  open: boolean;
  onClose: () => void;
  onUploaded: () => void;
  remainingBytes: number;
  isAdmin: boolean;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [mode, setMode] = useState<Mode>("single");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setFiles([]);
    setBusy(false);
    setPct(null);
    if (inputRef.current) inputRef.current.value = "";
  };
  const close = () => {
    if (busy) return;
    reset();
    onClose();
  };

  const totalBytes = useMemo(() => files.reduce((s, f) => s + f.size, 0), [files]);
  const overQuota = !isAdmin && totalBytes > remainingBytes;
  const oversizeImages = files.filter((f) => kindOf(f) === "IMAGE" && f.size > IMAGE_MAX);
  const bulkVideos = mode === "bulk" ? files.filter((f) => kindOf(f) === "VIDEO") : [];
  const unsupported = files.filter((f) => kindOf(f) === null);
  const canUpload =
    files.length > 0 && !busy && !overQuota && oversizeImages.length === 0 && unsupported.length === 0;

  const pickFiles = (list: FileList | null) => {
    if (!list) return;
    const arr = Array.from(list);
    setFiles(mode === "single" ? arr.slice(0, 1) : arr);
  };

  const uploadOne = async (file: File): Promise<boolean> => {
    const k = kindOf(file);
    try {
      if (k === "IMAGE") await uploadImageFile(file);
      else if (k === "AUDIO") await uploadAudioFile(file, null);
      else if (k === "VIDEO")
        await uploadVideoFile(file, { courseId: null, onProgress: setPct, onPhase: () => setPct(0), t });
      else return false;
      return true;
    } catch {
      return false;
    }
  };

  const start = async () => {
    setBusy(true);
    // Bulk skips videos (owner's rule); single handles whatever one file it has.
    const queue = mode === "bulk" ? files.filter((f) => kindOf(f) !== "VIDEO") : files;
    let ok = 0;
    let failed = 0;
    for (const f of queue) {
      const done = await uploadOne(f);
      if (done) ok += 1;
      else failed += 1;
      setPct(null);
    }
    setBusy(false);
    if (failed === 0) snackbar.success(t("teach.media.uploadDoneAll", { ok }));
    else snackbar.error(t("teach.media.uploadDoneSome", { ok, failed }));
    onUploaded();
    reset();
    onClose();
  };

  return (
    <ModernDialog
      open={open}
      onClose={close}
      maxWidth="sm"
      title={t("teach.media.uploadTitle")}
      icon={<CloudUploadOutlined />}
      footer={
        <>
          <ModernButton buttonVariant="ghost" onClick={close} disabled={busy}>
            {t("common.cancel")}
          </ModernButton>
          <Button variant="contained" onClick={start} disabled={!canUpload}>
            {busy ? t("teach.media.uploadBusy") : t("teach.media.uploadStart")}
          </Button>
        </>
      }
    >
      <Box>
        <ModernTabs<Mode>
          value={mode}
          onChange={(m) => {
            setMode(m);
            setFiles([]);
          }}
          fullWidth
          sx={{ mb: 2 }}
          items={[
            { value: "single", label: t("teach.media.uploadSingle"), disabled: busy },
            { value: "bulk", label: t("teach.media.uploadBulk"), disabled: busy },
          ]}
        />
        <input
          ref={inputRef}
          type="file"
          hidden
          multiple={mode === "bulk"}
          accept={mode === "bulk" ? `${IMAGE_ACCEPT},${AUDIO_ACCEPT}` : `${IMAGE_ACCEPT},${AUDIO_ACCEPT},${VIDEO_ACCEPT}`}
          onChange={(e) => pickFiles(e.target.files)}
        />
        <Box
          onClick={() => !busy && inputRef.current?.click()}
          sx={{
            border: "2px dashed",
            borderColor: "divider",
            borderRadius: 2,
            p: 3,
            textAlign: "center",
            cursor: busy ? "default" : "pointer",
            "&:hover": { borderColor: busy ? "divider" : "primary.main" },
          }}
        >
          <CloudUploadOutlined sx={{ fontSize: 40, color: "text.disabled", mb: 1 }} />
          <Typography variant="body2" color="text.secondary">
            {t("teach.media.uploadDrop")}
          </Typography>
          <Typography variant="caption" color="text.disabled">
            {mode === "bulk" ? t("teach.media.uploadHintBulk") : t("teach.media.uploadHintSingle")}
          </Typography>
        </Box>

        {files.length > 0 ? (
          <Stack spacing={0.5} sx={{ mt: 2 }}>
            {files.map((f, i) => (
              <Stack key={i} direction="row" sx={{ justifyContent: "space-between" }}>
                <Typography variant="body2" noWrap sx={{ flex: 1 }} title={f.name}>
                  {f.name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {fmt(f.size)}
                </Typography>
              </Stack>
            ))}
            <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5 }}>
              {fmt(totalBytes)}
            </Typography>
          </Stack>
        ) : null}

        {overQuota ? (
          <ModernAlert severity="error" sx={{ mt: 2 }}>
            {t("teach.media.uploadOverQuota", { size: fmt(totalBytes), remaining: fmt(Math.max(0, remainingBytes)) })}
          </ModernAlert>
        ) : null}
        {oversizeImages.map((f) => (
          <ModernAlert key={f.name} severity="warning" sx={{ mt: 1 }}>
            {t("teach.media.uploadImageTooBig", { name: f.name })}
          </ModernAlert>
        ))}
        {bulkVideos.map((f) => (
          <ModernAlert key={f.name} severity="info" sx={{ mt: 1 }}>
            {t("teach.media.uploadVideoInBulk", { name: f.name })}
          </ModernAlert>
        ))}
        {busy && pct !== null ? <LinearProgress variant="determinate" value={pct} sx={{ mt: 2 }} /> : null}
        {busy && pct === null ? <LinearProgress sx={{ mt: 2 }} /> : null}
      </Box>
    </ModernDialog>
  );
}
```

- [ ] **Step 2b: Decide the `formatBytes` source.** Prefer exporting the existing one from `MediaManager.tsx` and importing it; if the import direction is awkward, keep the local `fmt` above (already written) and skip touching MediaManager. Either is acceptable — do not create a third copy.

- [ ] **Step 3: Self-review.**
  - Pre-check is client-side courtesy; the server (`assertStorageWithin` in all three routes) is still the real gate — good, because our `remainingBytes` can be slightly stale.
  - Bulk explicitly filters out videos before uploading and shows the "skipped" info per video — matches the owner's "bulk = audio+image" decision.
  - `overQuota` uses the **total** of selected files vs remaining; the per-file image cap (5 MB) is the only hard per-file rule enforced client-side (audio/video per-file caps are left to the server to avoid duplicating tier logic — note this in the smoke test).
  - Admin: `isAdmin` disables the quota block (server bypasses too).
  - Sequential queue (not parallel) keeps video encode-polling sane and avoids hammering the routes.

- [ ] **Step 4: Verify build + lint.**

Run: `npm run build && npm run lint`
Expected: both green.

- [ ] **Step 5: Commit.**

```bash
git add src/components/Media/MediaUploadDialog.tsx src/i18n
git commit -m "feat(media): MediaUploadDialog with single/bulk upload + pre-upload quota check"
```

---

## Task 8: Wire the Upload entry point into MediaManager

**Why:** surface `MediaUploadDialog` on `/teach/multimedia` and refresh the list + quota bar after an upload.

**Files:**
- Modify: `src/app/teach/multimedia/MediaManager.tsx`

**Interfaces:**
- Consumes: `MediaUploadDialog` (Task 7). `capBytes`/`usedBytes` already computed in the component; `remainingBytes = Math.max(0, capBytes - usedBytes)`.

- [ ] **Step 1: Add state + import.** `import MediaUploadDialog from "@/components/Media/MediaUploadDialog";` and `const [uploadOpen, setUploadOpen] = useState(false);`.

- [ ] **Step 2: Add the Upload button to the panel toolbar.** In the `ModernPanel` `toolbar` Stack, prepend an Upload CTA:

```tsx
            <ModernButton buttonVariant="primary" onClick={() => setUploadOpen(true)}>
              {t("teach.media.uploadCta")}
            </ModernButton>
```

- [ ] **Step 3: Render the dialog** (near the other dialogs at the end of the JSX):

```tsx
      <MediaUploadDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => void load()}
        remainingBytes={Math.max(0, capBytes - usedBytes)}
        isAdmin={isAdmin}
      />
```

- [ ] **Step 4: Self-review.** `load()` re-fetches the list AND `usedBytes` (the list route returns `usedBytes`), so the quota bar updates after upload. Confirm `capBytes` is already in scope (`const capBytes = capMb * 1024 * 1024`). For admin, `capMb` from `useLimit` is the generous admin value → `remainingBytes` large → no false block.

- [ ] **Step 5: Verify build + lint.**

Run: `npm run build && npm run lint`
Expected: both green.

- [ ] **Step 6: Smoke (the headline flow).** `/teach/multimedia` → Upload → Single: pick an image → see size → Upload → row appears, quota bar rises. Bulk: pick several images + an mp3 → Upload → all appear. Force over-quota: (on a free/200 MB account) select files summing > remaining → the error shows and Upload is **disabled** before any request goes out. Pick a >5 MB image → per-file warning + Upload disabled.

- [ ] **Step 7: Commit.**

```bash
git add src/app/teach/multimedia/MediaManager.tsx
git commit -m "feat(media): Upload button + dialog on /teach/multimedia with live quota refresh"
```

---

## Task 9: Decision Log + docs

**Files:**
- Modify: `docs/changelogs.html` (append `D-246` before the `];` tail — do not read the whole file)
- Modify: `MEMORY.md` in the memory dir (one index line) + a small memory file for this epic's state

- [ ] **Step 1: Append the Decision Log entry.** Edit the `];` tail of `DECISIONS[]`:

```
  ,{ "id":"D-246", "date":"2026-07-24", "decision":"**Media library gets direct upload (single + bulk) + reuse-from-library tabs everywhere.** On `/teach/multimedia` teachers can now upload media directly: a **single** dialog (image/audio/video) and a **bulk** dialog (audio + images only — video stays one-at-a-time because of the Bunny TUS + encode-poll flow), both with a **client-side pre-upload size check** against remaining `storage_max_mb` (server `assertStorageWithin` remains the real gate). Every media-insert dialog now offers a **'From library'** tab filtered by kind: audio in `MediaSourceDialog` (video already had it), images in `ImagePickerDialog` (pulled forward from D-198 Phase 2), and the **quiz builder's** audio+video pickers were **unified onto the shared `MediaSourceDialog`** (upload · link · library), replacing the bespoke inline video dialog + `AudioSourceDialog`. `VideoLibraryPicker` generalised to a kind-aware `MediaLibraryPicker`; upload primitives extracted to `Media/upload-helpers.ts` (DRY). `VideoEmbed` now plays Bunny **HLS** (`.m3u8`) via `attach-hls`, so a reused library video works inside a quiz. Server: `POST /api/media/video/create` now allows a non-admin upload with **no `courseId`** (caps resolve on the actor tier) so the library page can upload video.", "notes":"Built under the D-245 test-pause (NO new tests this epic — self-review + build/lint + manual smoke instead; test debt tracked). i18n vi+en added under `editor.media.*`/`editor.image.tabLibrary`/`teach.media.upload*`. Owner decisions: bulk=audio+image; unify quiz dialogs; HLS in quiz video; image library tab now. Deleted `VideoLibraryPicker(.tsx/.test.tsx)`. Cleanup debt: unused `teach.quiz.insert.video*` i18n keys left in place.", "tags":["Media","Authoring","Quiz"] }
```

- [ ] **Step 2: Update memory.** Add an index line to `MEMORY.md` and a short `media-upload-reuse-epic.md` capturing: shipped D-246, no-test (debt), files touched, the two gotchas fixed (video/create courseId, VideoEmbed HLS), and the open cleanup debt.

- [ ] **Step 3: Commit.**

```bash
git add docs/changelogs.html
git commit -m "docs: log D-246 (media upload + reuse-from-library)"
```

(Blueprint docs `docs/html|md/` are intentionally **not** updated — per CLAUDE.md, they change only for large structural shifts to a covered area; this is additive UI + one route relaxation.)

---

## Test Debt (D-245) — repay before this epic is "truly done"

Not part of this plan's execution, but record as the top TODO for the test-resumption pass:
- `upload-helpers.ts` unit tests (image/audio/video happy + error paths, mocked `fetch`/`tus`).
- `MediaLibraryPicker` (per-kind render, empty, error, pick callback), `MediaUploadDialog` (pre-check block, bulk skips video, per-file image cap), route test for `video/create` no-courseId actor-tier branch.
- Quiz media behavior tests across roles/modes (D-213): teacher attaches via MediaSourceDialog; learner exam-serve renders + **plays HLS video** and audio.
- `ImagePickerDialog` library-tab submit; `VideoEmbed` HLS branch.

---

## Self-Review (author check against the request)

- **"single upload và bulk upload" on /teach/multimedia** → Tasks 7 + 8. ✅ (single = image/audio/video; bulk = audio/image per owner.)
- **"kiểm tra tổng dung lượng … thông báo trước khi up để tránh vượt"** → Task 7 pre-check (`overQuota`, Upload disabled, error alert) with server backstop. ✅
- **"thêm 1 tab là từ thư viện media với type tương ứng" in every insert dialog** → audio (Task 3), image (Task 4), quiz audio+video via unified dialog (Task 6), video-in-lesson already had it. ✅
- **Owner decisions** (bulk=audio+image, unify quiz dialogs, HLS in quiz video, image library now) → Tasks 7/6/5/4. ✅
- **No-test directive (D-245)** → every task uses self-review + build/lint + smoke, no `.test` files; debt recorded. ✅
- **Hidden conflicts surfaced** → `video/create` `courseId` requirement (Task 1) and `VideoEmbed` HLS gap (Task 5) fixed before they bite. ✅
