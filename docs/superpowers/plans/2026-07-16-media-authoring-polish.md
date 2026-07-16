# Media Authoring Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the video/audio authoring bugs the owner found (audio false "no content", broken auto-duration) and improve the UX: one shared tabbed media dialog, a reusable "your uploads" video picker, a tidy source display, and a viewer quality selector defaulting to 720p.

**Architecture:** All work is on the teacher authoring surface (`LessonEditor` + a new shared `MediaSourceDialog`) and the shared player (`attach-hls` + `VideoLessonPlayer`), plus two small server touches (Bunny status returns duration; a new "my uploaded videos" list route). Video hosting stays Bunny Stream; audio stays R2. No schema change is required.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 + Emotion, TypeScript, Prisma 7, Bunny Stream (TUS + HLS via hls.js), Cloudflare R2, Vitest + React Testing Library.

## Global Constraints

- **i18n (hard rule):** every user-facing string goes through `useTranslation()` with keys added to **both** `src/i18n/messages/vi.ts` and `src/i18n/messages/en.ts`. Never hardcode copy in a component. (`[[i18n-all-text]]`)
- **Reuse, don't fork:** prefer existing `Modern*` primitives (`ModernDialog`, `ModernTextField`, `ModernButton`, `ModernAlert`, `ModernTabs`/tabs, `ModernEmptyState`, `ModernHelpTooltip`). Extend a component (add a prop) rather than duplicating; ask before extending a shared primitive.
- **MUI 9:** style via `sx` (no system shorthand props); `Drawer` uses `slotProps.paper`; use `Outlined` icon names.
- **Write routes** go through `requireAuth`/`requirePermission`, return `jsonOk`/`jsonError`, validate with zod, and set `runtime="nodejs"` + `dynamic="force-dynamic"`.
- **Never persist a signed Bunny URL.** The canonical stored value is the token-free `playlist.m3u8` (`videoUrl`); playback URLs are minted per request from `bunnyVideoId`. (D-194)
- **Do not run `npm run format`** (reformats the whole repo). Prettier only the files you changed. (`[[npm-format-reformats-whole-repo]]`)
- **Verify green** before finishing each phase: `npm run lint` and `npm run build`. Run changed tests with `npx vitest run <path>`.
- **Decision Log:** append a new entry (next id after D-194) in `docs/learning-platform-redesign.md` when the work lands (Task 12).

---

## File Structure

**Create**
- `src/components/Media/MediaSourceDialog.tsx` — one tabbed dialog (Upload / Insert link / Your uploads) serving both video and audio. Replaces `VideoSourceDialog.tsx` + `AudioSourceDialog.tsx`.
- `src/app/api/media/video/library/route.ts` — `GET`: the signed-in teacher's distinct uploaded Bunny videos, for the reuse picker.
- `src/app/courses/components/QualityMenu.tsx` — a small hls.js quality selector (Auto / 1080p / 720p …) shared by the player and the teacher preview.

**Modify**
- `src/utils/get-course-readiness.ts:49-56` — add an `AUDIO` branch (bug A1).
- `src/utils/bunny-stream.ts` — `getBunnyVideoStatus` returns `{ status, length }`; add `bunnySignedThumbUrl(videoId)`.
- `src/app/api/media/video/[id]/status/route.ts` — return `durationSec` from the video length.
- `src/app/api/lessons/[id]/route.ts:64-78, 96-116` — guard Bunny delete against videos still referenced by another lesson (reuse safety).
- `src/app/teach/components/LessonEditor.tsx` — duration plumbing for uploaded video + audio (bug A2), swap both dialogs for `MediaSourceDialog`, tidy the source display in `VideoPreview`, add the quality menu to the preview.
- `src/app/courses/components/VideoLessonPlayer.tsx` — mount `QualityMenu` for the `hls` kind.
- `src/utils/attach-hls.ts` — accept `{ preferredHeight }` and default the initial level to 720p.
- `src/i18n/messages/vi.ts` + `src/i18n/messages/en.ts` — new keys (each task lists them).

**Delete (Task 6)**
- `src/components/Media/VideoSourceDialog.tsx`
- `src/components/Media/AudioSourceDialog.tsx`
- `src/components/Media/VideoUrlDialog.tsx` (already superseded/unused — confirm no imports first)

---

## Phase 0 — Bug fixes (ship first, low risk)

### Task 1: Fix audio false "Chưa có nội dung" (bug A1)

**Files:**
- Modify: `src/utils/get-course-readiness.ts:47-57`
- Test: `src/utils/get-course-readiness.test.ts` (create if absent)

**Root cause:** the readiness switch has no `AUDIO` branch, so audio lessons fall through to the READING-only `readingReady` map → `undefined` → `false`, even when `audioUrl` is set.

- [ ] **Step 1: Write the failing test**

```ts
// src/utils/get-course-readiness.test.ts
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: { quiz: { findMany: vi.fn().mockResolvedValue([]) } } }));
vi.mock("./cloudflare-bucket", () => ({ objectExists: vi.fn().mockResolvedValue(false) }));
vi.mock("./lesson-content", () => ({ lessonContentKey: () => "k" }));

import { getCourseReadiness } from "./get-course-readiness";

function course(lessons: any[]) {
  return { id: "c1", modules: [{ lessons }] } as any;
}

describe("getCourseReadiness — AUDIO", () => {
  it("marks an audio lesson ready when audioUrl is set", async () => {
    const map = await getCourseReadiness(
      course([{ id: "a1", type: "AUDIO", audioUrl: "https://cdn/x.mp3" }]),
    );
    expect(map?.["a1"]).toBe(true);
  });
  it("marks an audio lesson not-ready when audioUrl is empty", async () => {
    const map = await getCourseReadiness(course([{ id: "a2", type: "AUDIO", audioUrl: null }]));
    expect(map?.["a2"]).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/utils/get-course-readiness.test.ts`
Expected: FAIL — `a1` is `false` (no AUDIO branch).

- [ ] **Step 3: Add the AUDIO branch**

In `src/utils/get-course-readiness.ts`, replace the assignment in the `for` loop (lines 49-56):

```ts
      map[l.id] =
        l.type === "DISCUSSION"
          ? true
          : l.type === "VIDEO"
            ? !!l.videoUrl
            : l.type === "AUDIO"
              ? !!l.audioUrl
              : l.type === "QUIZ"
                ? quizReady.has(l.id)
                : (readingReady.get(l.id) ?? false);
```

Also update the doc comment (lines 12-16) to add: `AUDIO — an audioUrl is set`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/utils/get-course-readiness.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/utils/get-course-readiness.ts src/utils/get-course-readiness.test.ts
git commit -m "fix(readiness): count AUDIO lessons with audioUrl as having content"
```

---

### Task 2: Uploaded-video duration from Bunny (bug A2, video)

**Files:**
- Modify: `src/utils/bunny-stream.ts:122-129`
- Modify: `src/app/api/media/video/[id]/status/route.ts:16-17`
- Test: `src/app/api/media/video/[id]/status/route.test.ts` (create)

**Interfaces:**
- Produces: `getBunnyVideoStatus(videoId) → Promise<{ status: number; length: number }>`; status route JSON `data: { status, finished, failed, durationSec }`.

**Root cause:** the client probe set a `.m3u8` URL on a bare `<video>` (no hls.js, unsigned) → `onerror` → `null`. Bunny already knows the encoded length; read it server-side instead.

- [ ] **Step 1: Change `getBunnyVideoStatus` to also return length**

In `src/utils/bunny-stream.ts` replace the function (122-129):

```ts
/** Bunny encoding status (0..4 finished, 5 failed) plus encoded length in seconds. */
export async function getBunnyVideoStatus(
  videoId: string,
): Promise<{ status: number; length: number }> {
  const res = await fetch(`${API_BASE}/library/${libraryId()}/videos/${videoId}`, {
    headers: { AccessKey: requireEnv("BUNNY_STREAM_API_KEY"), Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Bunny status failed: ${res.status}`);
  const json = (await res.json()) as { status?: number; length?: number };
  return {
    status: typeof json.status === "number" ? json.status : -1,
    length: typeof json.length === "number" ? json.length : 0,
  };
}
```

- [ ] **Step 2: Return `durationSec` from the status route**

In `src/app/api/media/video/[id]/status/route.ts` replace lines 15-17:

```ts
    const { id } = await params;
    const { status, length } = await getBunnyVideoStatus(id);
    return jsonOk({ status, finished: status === 4, failed: status === 5, durationSec: length });
```

- [ ] **Step 3: Write the test**

```ts
// src/app/api/media/video/[id]/status/route.test.ts
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ requireAuth: vi.fn().mockResolvedValue({ role: "teacher" }) }));
vi.mock("@/utils/bunny-stream", () => ({
  getBunnyVideoStatus: vi.fn().mockResolvedValue({ status: 4, length: 123 }),
}));

import { GET } from "./route";

describe("GET /api/media/video/[id]/status", () => {
  it("returns finished + durationSec from Bunny length", async () => {
    const res = await GET({} as any, { params: Promise.resolve({ id: "g" }) });
    const json = await res.json();
    expect(json.data).toMatchObject({ status: 4, finished: true, failed: false, durationSec: 123 });
  });
});
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run "src/app/api/media/video/[id]/status/route.test.ts"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/utils/bunny-stream.ts "src/app/api/media/video/[id]/status/route.ts" "src/app/api/media/video/[id]/status/route.test.ts"
git commit -m "feat(video): expose encoded duration from Bunny status"
```

---

### Task 3: Plumb duration into the editor for uploaded video + audio (bug A2)

**Files:**
- Modify: `src/components/Media/VideoSourceDialog.tsx` (temporary — carried into `MediaSourceDialog` in Task 5) OR do this directly in the new dialog. **Do Task 3 as part of `MediaSourceDialog` if Phase 1 is executed in the same batch; otherwise patch `VideoSourceDialog` now.**
- Modify: `src/app/teach/components/LessonEditor.tsx` (duration state/effects/handlers)

**Interfaces:**
- Consumes: status route `durationSec` (Task 2).
- Produces: `MediaSourceResult` / `VideoSourceResult` gains `durationSec?: number | null`; editor state `audioSeconds`.

**Note on the broken direct-HLS probe:** the existing effect (`LessonEditor.tsx:268-282`) tries to probe HLS natively and always errors. After this task it must **skip** HLS URLs (duration now comes from Bunny at upload time and is persisted as `estimatedMinutes`).

- [ ] **Step 1: Add `durationSec` to the upload result**

In `VideoSourceDialog.tsx` (or `MediaSourceDialog`), extend the result type and pass the polled duration:

```ts
export interface VideoSourceResult {
  url: string;
  bunnyVideoId: string | null;
  durationSec?: number | null;
}
```

In the polling loop, capture the duration and hand it back:

```ts
      let durationSec: number | null = null;
      for (;;) {
        await new Promise((r) => setTimeout(r, 3000));
        const s = await fetch(`/api/media/video/${videoId}/status`);
        const sj = await s.json();
        if (sj?.data?.finished) {
          durationSec = typeof sj.data.durationSec === "number" ? sj.data.durationSec : null;
          break;
        }
        if (sj?.data?.failed) throw new Error(t("editor.video.processFailed"));
      }
      onSelect({ url: hlsUrl, bunnyVideoId: videoId, durationSec });
```

- [ ] **Step 2: Editor — add an audio-duration helper and state**

In `LessonEditor.tsx`, near the other duration derivations (around line 213-223), add:

```ts
  const [audioSeconds, setAudioSeconds] = useState<number | null>(null);
  const audioMinutes = audioSeconds != null ? Math.max(1, Math.round(audioSeconds / 60)) : 0;
```

Replace `autoMinutes` / `canAutoDuration` (lines 217-218):

```ts
  const autoMinutes =
    type === "READING" ? readingMinutes : type === "VIDEO" ? videoMinutes : type === "AUDIO" ? audioMinutes : 0;
  const canAutoDuration = type === "READING" || type === "VIDEO" || type === "AUDIO";
```

Add a small module-level predicate (top of file, near other helpers) and use it in the two `(lesson.type === "READING" || lesson.type === "VIDEO")` spots (lines 222 and 816-818):

```ts
const AUTO_DURATION_TYPES = new Set(["READING", "VIDEO", "AUDIO"]);
const isAutoDurationType = (t: string) => AUTO_DURATION_TYPES.has(t);
```

Line 221-223 becomes:

```ts
  const [autoDuration, setAutoDuration] = useState(
    isAutoDurationType(lesson.type) && lesson.estimatedMinutes == null,
  );
```

And the dirty-comparison at 816-818 becomes:

```ts
                    autoDuration !== (isAutoDurationType(lesson.type) && lesson.estimatedMinutes == null)
```

- [ ] **Step 3: Editor — probe audio length; skip the broken HLS video probe**

Replace the direct branch inside the video effect (`LessonEditor.tsx:268-282`) so HLS is left to Bunny:

```ts
    if (provider === "direct") {
      // Bunny HLS can't be probed natively (needs hls.js + a signed URL); its
      // duration is captured from Bunny at upload time and persisted. Only probe
      // a plain progressive file (a pasted .mp4 link).
      if (isHlsUrl(videoUrl)) {
        setVideoSeconds(null);
        return;
      }
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => {
        if (!cancelled) setVideoSeconds(Number.isFinite(v.duration) ? v.duration : null);
      };
      v.onerror = () => {
        if (!cancelled) setVideoSeconds(null);
      };
      v.src = videoUrl;
      return () => {
        cancelled = true;
        v.removeAttribute("src");
      };
    }
```

(Ensure `isHlsUrl` is imported from `@/utils/attach-hls` — it already is per the preview code.)

Add a new effect right after the video effect for audio length:

```ts
  // Detect real audio length from the R2 file (a plain progressive file — probes
  // natively, unlike Bunny HLS).
  useEffect(() => {
    if (type !== "AUDIO" || !audioUrl) {
      setAudioSeconds(null);
      return;
    }
    let cancelled = false;
    const a = document.createElement("audio");
    a.preload = "metadata";
    a.onloadedmetadata = () => {
      if (!cancelled) setAudioSeconds(Number.isFinite(a.duration) ? a.duration : null);
    };
    a.onerror = () => {
      if (!cancelled) setAudioSeconds(null);
    };
    a.src = audioUrl;
    return () => {
      cancelled = true;
      a.removeAttribute("src");
    };
  }, [type, audioUrl]);
```

- [ ] **Step 4: Editor — apply the upload's duration immediately**

In `handleVideoChange` (line 483), after `setBunnyVideoId(newBunnyId)`, seed the length and pre-compute minutes so the PATCH persists it:

```ts
  const handleVideoChange = async (result: VideoSourceResult) => {
    const newUrl = result.url;
    const newBunnyId = result.bunnyVideoId;
    setVideoUrl(newUrl);
    setBunnyVideoId(newBunnyId);
    if (typeof result.durationSec === "number") setVideoSeconds(result.durationSec);
    // If auto-duration is on, persist the freshly computed minutes with this same PATCH.
    const autoMin =
      autoDuration && typeof result.durationSec === "number"
        ? Math.max(1, Math.round(result.durationSec / 60))
        : null;
    if (autoMin != null) setMinutes(String(autoMin));
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/lessons/${lesson.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          type,
          optional,
          estimatedMinutes: autoMin ?? (minutes ? Number(minutes) : null),
          videoUrl: newUrl || null,
          bunnyVideoId: newBunnyId,
          sectionId: sectionId || null,
          completionRule: rule,
          completionThreshold:
            ruleHasThreshold(rule) && completionThreshold ? Number(completionThreshold) : null,
          completionEnforced,
        }),
      });
      // …unchanged…
```

Audio's `estimatedMinutes` is handled by the existing sync effect (lines 246-250) once `audioSeconds` resolves and `autoDuration` is on — no change to `handleAudioChange` beyond it already sending `estimatedMinutes: minutes ? Number(minutes) : null` on the next meta save. (The switch now renders for AUDIO because `canAutoDuration` includes it.)

- [ ] **Step 5: Manual verification (no unit test — media metadata needs a browser)**

Run `npm run dev`, open a VIDEO lesson, upload a short clip → after "processing" the duration field auto-fills. Open an AUDIO lesson, add a file → the "lấy theo độ dài" switch appears and the duration auto-fills. Confirm no console error from the old HLS probe.

- [ ] **Step 6: Commit**

```bash
git add src/app/teach/components/LessonEditor.tsx src/components/Media/VideoSourceDialog.tsx
git commit -m "fix(duration): auto-fill lesson duration for uploaded video (Bunny length) and audio (<audio> probe)"
```

---

## Phase 1 — Unified tabbed media dialog (B1)

### Task 4: Create `MediaSourceDialog` (shared, tabbed)

**Files:**
- Create: `src/components/Media/MediaSourceDialog.tsx`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface MediaSourceResult { url: string; bunnyVideoId: string | null; durationSec?: number | null; }
  export default function MediaSourceDialog(props: {
    open: boolean; onClose: () => void;
    onSelect: (result: MediaSourceResult) => void;
    mediaType: "video" | "audio";
    initialUrl?: string; courseId?: string;
  }): JSX.Element;
  ```
- Consumes (Task 7, wired in Task 8): `GET /api/media/video/library`.

**Design:** a `ModernDialog` with tabs. Video tabs = **Tải lên** / **Chèn liên kết** / **Video đã tải lên**; audio tabs = **Tải lên** / **Chèn liên kết** (no library tab for audio in v1). The Upload and Link bodies are the existing `VideoSourceDialog`/`AudioSourceDialog` logic split by tab and branched on `mediaType`. The footer's Insert button applies only on the Link tab (upload and library select immediately).

- [ ] **Step 1: Add i18n keys** (both `vi.ts` and `en.ts`)

Under an `editor.media` group:

```ts
// vi.ts
media: {
  tabUpload: "Tải lên",
  tabLink: "Chèn liên kết",
  tabLibrary: "Video đã tải lên",
  libraryEmpty: "Bạn chưa tải lên video nào.",
  libraryHint: "Chọn lại một video đã tải lên để khỏi tải lại.",
  librarySearch: "Tìm theo tên bài học…",
  reuse: "Dùng lại",
  libraryError: "Không tải được danh sách video.",
},
```

```ts
// en.ts
media: {
  tabUpload: "Upload",
  tabLink: "Insert link",
  tabLibrary: "Your uploads",
  libraryEmpty: "You haven't uploaded any videos yet.",
  libraryHint: "Reuse a video you've already uploaded instead of uploading again.",
  librarySearch: "Search by lesson name…",
  reuse: "Reuse",
  libraryError: "Couldn't load your videos.",
},
```

(Reuse existing `editor.video.*` and `editor.audio.*` keys for titles, upload button, url label, states, errors.)

- [ ] **Step 2: Write the component**

```tsx
"use client";

import AudiotrackOutlinedIcon from "@mui/icons-material/AudiotrackOutlined";
import VideoFileOutlinedIcon from "@mui/icons-material/VideoFileOutlined";
import { Box, Button, LinearProgress, Stack, Tab, Tabs } from "@mui/material";
import { useEffect, useState } from "react";
import * as tus from "tus-js-client";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import VideoLibraryPicker from "./VideoLibraryPicker"; // Task 8

export interface MediaSourceResult {
  url: string;
  bunnyVideoId: string | null;
  durationSec?: number | null;
}

const VIDEO_ACCEPT = "video/mp4,video/quicktime,video/webm,video/x-matroska";
const AUDIO_ACCEPT = "audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/ogg";
const AUDIO_EXT = /\.(mp3|m4a|wav|ogg)(\?.*)?$/i;

function probeHeight(file: File): Promise<number> {
  return new Promise((resolve) => {
    const el = document.createElement("video");
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      resolve(el.videoHeight || 0);
      URL.revokeObjectURL(el.src);
    };
    el.onerror = () => resolve(0);
    el.src = URL.createObjectURL(file);
  });
}

type Tabkey = "upload" | "link" | "library";

/**
 * One tabbed dialog for both video and audio (D-195). Upload and Insert-link are
 * split into tabs (they were a confusing single screen). Video adds a "Your
 * uploads" tab to reuse an already-uploaded Bunny video. Replaces the separate
 * VideoSourceDialog + AudioSourceDialog.
 */
export default function MediaSourceDialog({
  open,
  onClose,
  onSelect,
  mediaType,
  initialUrl = "",
  courseId,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (result: MediaSourceResult) => void;
  mediaType: "video" | "audio";
  initialUrl?: string;
  courseId?: string;
}) {
  const { t } = useTranslation();
  const isVideo = mediaType === "video";
  const ns = isVideo ? "editor.video" : "editor.audio";

  const [tab, setTab] = useState<Tabkey>("upload");
  const [url, setUrl] = useState(initialUrl);
  const [phase, setPhase] = useState<"idle" | "uploading" | "processing">("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab("upload");
      setUrl(initialUrl);
      setError(null);
      setPhase("idle");
      setProgress(0);
    }
  }, [open, initialUrl]);

  const busy = phase !== "idle";
  const linkValid = isVideo ? !!url.trim() : AUDIO_EXT.test(url.trim());

  const uploadVideo = async (file: File) => {
    setError(null);
    setPhase("uploading");
    setProgress(0);
    try {
      const sourceHeight = await probeHeight(file);
      const res = await fetch("/api/media/video/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: file.name, size: file.size, sourceHeight, courseId: courseId ?? null }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("editor.video.uploadError"));
      const { videoId, libraryId, signature, expiration, hlsUrl } = json.data;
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
          onProgress: (sent, total) => setProgress(Math.round((sent / total) * 100)),
          onSuccess: () => resolve(),
        });
        upload.start();
      });
      setPhase("processing");
      let durationSec: number | null = null;
      for (;;) {
        await new Promise((r) => setTimeout(r, 3000));
        const s = await fetch(`/api/media/video/${videoId}/status`);
        const sj = await s.json();
        if (sj?.data?.finished) {
          durationSec = typeof sj.data.durationSec === "number" ? sj.data.durationSec : null;
          break;
        }
        if (sj?.data?.failed) throw new Error(t("editor.video.processFailed"));
      }
      onSelect({ url: hlsUrl, bunnyVideoId: videoId, durationSec });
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
      const res = await fetch("/api/media/audio-upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, contentType: file.type, size: file.size, courseId: courseId ?? null }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("editor.audio.uploadError"));
      const put = await fetch(json.data.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
      if (!put.ok) throw new Error(t("editor.audio.uploadError"));
      onSelect({ url: json.data.publicUrl, bunnyVideoId: null });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("editor.audio.uploadError"));
      setPhase("idle");
    }
  };

  const handleFile = (file: File) => (isVideo ? void uploadVideo(file) : void uploadAudio(file));

  return (
    <ModernDialog
      open={open}
      onClose={busy ? () => {} : onClose}
      maxWidth="sm"
      title={t(`${ns}.title`)}
      icon={isVideo ? <VideoFileOutlinedIcon /> : <AudiotrackOutlinedIcon />}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          {tab === "link" ? (
            <Button
              variant="contained"
              disabled={!linkValid || busy}
              onClick={() => {
                onSelect({ url: url.trim(), bunnyVideoId: null });
                onClose();
              }}
            >
              {t(`${ns}.insert`)}
            </Button>
          ) : null}
        </>
      }
    >
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab value="upload" label={t("editor.media.tabUpload")} disabled={busy} />
        <Tab value="link" label={t("editor.media.tabLink")} disabled={busy} />
        {isVideo ? <Tab value="library" label={t("editor.media.tabLibrary")} disabled={busy} /> : null}
      </Tabs>

      {tab === "upload" ? (
        <Stack spacing={2}>
          <Button component="label" variant="outlined" disabled={busy}>
            {phase === "uploading"
              ? t(`${ns}.uploading`)
              : phase === "processing"
                ? t("editor.video.processing")
                : t(`${ns}.uploadButton`)}
            <input
              type="file"
              hidden
              accept={isVideo ? VIDEO_ACCEPT : AUDIO_ACCEPT}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />
          </Button>
          {phase === "uploading" ? <LinearProgress variant="determinate" value={progress} /> : null}
          {phase === "processing" ? <LinearProgress /> : null}
          {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
          <Box sx={{ minHeight: 4 }} />
        </Stack>
      ) : null}

      {tab === "link" ? (
        <Stack spacing={2}>
          <ModernTextField
            label={t(`${ns}.urlLabel`)}
            placeholder={isVideo ? "https://…/video.mp4  •  YouTube / Vimeo" : "https://…/audio.mp3"}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            fullWidth
            disabled={busy}
          />
          {!isVideo && url.trim() && !linkValid ? (
            <ModernAlert severity="warning">{t("editor.audio.invalidUrl")}</ModernAlert>
          ) : null}
          {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
          <Box sx={{ minHeight: 4 }} />
        </Stack>
      ) : null}

      {tab === "library" && isVideo ? (
        <VideoLibraryPicker
          onPick={(v) => {
            onSelect({ url: v.url, bunnyVideoId: v.bunnyVideoId });
            onClose();
          }}
        />
      ) : null}
    </ModernDialog>
  );
}
```

> If Tabs styling should match the app's underline tabs, check for an existing `ModernTabs` wrapper first and use it instead of raw MUI `Tabs` (per the reuse rule). `VideoLibraryPicker` is created in Task 8; if Phase 2 is deferred, stub the `library` tab out (drop the tab) and add it later.

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit` (or `npm run build`)
Expected: passes (aside from the not-yet-created `VideoLibraryPicker` import — create it in Task 8, or comment the library tab until then).

- [ ] **Step 4: Commit**

```bash
git add src/components/Media/MediaSourceDialog.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(media): unified tabbed MediaSourceDialog for video + audio"
```

---

### Task 5: Wire `LessonEditor` to `MediaSourceDialog`; retire the old dialogs

**Files:**
- Modify: `src/app/teach/components/LessonEditor.tsx:45-46, 1168-1174, 1219-1225, 483, 519`

- [ ] **Step 1: Swap imports** (lines 45-46)

```ts
import MediaSourceDialog, { type MediaSourceResult } from "@/components/Media/MediaSourceDialog";
```

Remove the `VideoSourceDialog` and `AudioSourceDialog` imports. Update `handleVideoChange`'s param type to `MediaSourceResult`.

- [ ] **Step 2: Replace the video dialog** (1168-1174)

```tsx
          <MediaSourceDialog
            mediaType="video"
            open={videoDialog}
            onClose={() => setVideoDialog(false)}
            initialUrl={videoUrl}
            courseId={lesson.courseId}
            onSelect={handleVideoChange}
          />
```

- [ ] **Step 3: Replace the audio dialog** (1219-1225)

```tsx
          <MediaSourceDialog
            mediaType="audio"
            open={audioDialog}
            onClose={() => setAudioDialog(false)}
            initialUrl={audioUrl}
            courseId={lesson.courseId}
            onSelect={(r) => handleAudioChange(r.url)}
          />
```

- [ ] **Step 4: Verify no other importers, then delete the old dialogs**

Run: `git grep -n "VideoSourceDialog\|AudioSourceDialog\|VideoUrlDialog" -- src`
Expected: only the (now-updated) `LessonEditor` and the files themselves. Then:

```bash
git rm src/components/Media/VideoSourceDialog.tsx src/components/Media/AudioSourceDialog.tsx src/components/Media/VideoUrlDialog.tsx
```

(If a test references the deleted files, update or remove it.)

- [ ] **Step 5: Build + manual check**

Run: `npm run build` → passes. In dev, both video and audio "add/change" buttons open the tabbed dialog; Upload, Insert link, and (video) Your uploads tabs all work.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "refactor(editor): use MediaSourceDialog; remove VideoSourceDialog/AudioSourceDialog"
```

---

## Phase 2 — Tidy source display + reuse library (B2)

### Task 6: Replace the raw URL caption with a tidy source row

**Files:**
- Modify: `src/app/teach/components/LessonEditor.tsx:1508-1514` (`VideoPreview`)
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

- [ ] **Step 1: Add i18n keys** (both files, under `teach.lesson`)

```ts
// vi.ts
sourceUploaded: "Đã tải lên",
sourceYoutube: "YouTube",
sourceVimeo: "Vimeo",
sourceLink: "Liên kết ngoài",
copyUrl: "Sao chép đường dẫn",
urlCopied: "Đã sao chép đường dẫn",
```

```ts
// en.ts
sourceUploaded: "Uploaded",
sourceYoutube: "YouTube",
sourceVimeo: "Vimeo",
sourceLink: "External link",
copyUrl: "Copy link",
urlCopied: "Link copied",
```

- [ ] **Step 2: Replace the caption** (`VideoPreview`, lines 1508-1514)

Compute a friendly source label and render a chip + copy button instead of the raw URL. `VideoPreview` needs `useSnackbar` (import at top of file already available) — pass a small copy handler:

```tsx
      <Stack direction="row" spacing={1} sx={{ mt: 1, alignItems: "center" }}>
        <Chip
          size="small"
          icon={<PlayIcon size={14} />}
          label={
            yt
              ? t("teach.lesson.sourceYoutube")
              : isVimeo
                ? t("teach.lesson.sourceVimeo")
                : isHls
                  ? t("teach.lesson.sourceUploaded")
                  : t("teach.lesson.sourceLink")
          }
          variant="outlined"
        />
        <Tooltip title={t("teach.lesson.copyUrl")}>
          <IconButton
            size="small"
            onClick={() => {
              void navigator.clipboard.writeText(url);
              snackbar.success(t("teach.lesson.urlCopied"));
            }}
          >
            <CopyIcon size={16} />
          </IconButton>
        </Tooltip>
      </Stack>
```

Add the needed imports (`Chip`, `Tooltip`, `IconButton` from `@mui/material`; a `CopyIcon` from the project's icon set — check `src/components` icon exports and reuse the existing copy/clipboard icon). Thread `snackbar` into `VideoPreview` (either read `useSnackbar()` inside it or pass `onCopy`). Prefer calling `useSnackbar()` inside `VideoPreview` to keep the signature small.

Keep the existing "Thay đổi video" / "Xóa" buttons row below unchanged.

- [ ] **Step 3: Build + manual check**

Run: `npm run build`. In dev, the video preview shows a "Đã tải lên"/"YouTube" chip + copy button, not the raw m3u8 string.

- [ ] **Step 4: Commit**

```bash
git add src/app/teach/components/LessonEditor.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(editor): tidy video source row (chip + copy) instead of raw URL"
```

---

### Task 7: `GET /api/media/video/library` — the teacher's uploaded videos

**Files:**
- Create: `src/app/api/media/video/library/route.ts`
- Modify: `src/utils/bunny-stream.ts` (add `bunnySignedThumbUrl`)
- Test: `src/app/api/media/video/library/route.test.ts`

**Interfaces:**
- Produces: `GET → jsonOk({ videos: Array<{ bunnyVideoId: string; url: string; title: string; courseTitle: string; thumbnailUrl: string; updatedAt: string }> })`, newest first, deduped by `bunnyVideoId`, owner-scoped, limit 100.

- [ ] **Step 1: Add the thumbnail helper** to `src/utils/bunny-stream.ts`

```ts
/** Signed thumbnail URL for a Bunny video (same directory token as playback). */
export function bunnySignedThumbUrl(videoId: string): string {
  const auth = signBunnyDir(videoId);
  const url = `https://${pullZoneHost()}/${videoId}/thumbnail.jpg`;
  return auth ? `${url}?${auth}` : url;
}
```

- [ ] **Step 2: Write the route**

```ts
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
        updatedAt: r.updatedAt.toISOString(),
      });
      if (videos.length >= 100) break;
    }
    return jsonOk({ videos });
  } catch (error) {
    return handleApiError(error, "GET /api/media/video/library");
  }
}
```

> Verify the Prisma relation path `Lesson → module → course → ownerId/title` against `prisma/schema.prisma` before finishing (the `Course.title` field may be a `LocalizedString` JSON — if so, return it raw and let the client `resolveLocale` it). Confirm `Lesson.updatedAt` exists; if not, order by `createdAt`.

- [ ] **Step 3: Write the test**

```ts
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ requireAuth: vi.fn().mockResolvedValue({ id: "u1", role: "teacher" }) }));
vi.mock("@/utils/bunny-stream", () => ({ bunnySignedThumbUrl: (id: string) => `thumb:${id}` }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    lesson: {
      findMany: vi.fn().mockResolvedValue([
        { bunnyVideoId: "v1", videoUrl: "u1", title: "L1", updatedAt: new Date("2026-07-16"), module: { course: { title: "C" } } },
        { bunnyVideoId: "v1", videoUrl: "u1", title: "L1 dup", updatedAt: new Date("2026-07-15"), module: { course: { title: "C" } } },
        { bunnyVideoId: "v2", videoUrl: "u2", title: "L2", updatedAt: new Date("2026-07-14"), module: { course: { title: "C" } } },
      ]),
    },
  },
}));

import { GET } from "./route";

describe("GET /api/media/video/library", () => {
  it("returns distinct videos with signed thumbnails", async () => {
    const res = await GET({} as any);
    const json = await res.json();
    expect(json.data.videos).toHaveLength(2);
    expect(json.data.videos[0]).toMatchObject({ bunnyVideoId: "v1", thumbnailUrl: "thumb:v1" });
  });
});
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run src/app/api/media/video/library/route.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/media/video/library/route.ts src/app/api/media/video/library/route.test.ts src/utils/bunny-stream.ts
git commit -m "feat(video): list a teacher's uploaded videos for reuse"
```

---

### Task 8: `VideoLibraryPicker` — the reuse UI (wired into the dialog's library tab)

**Files:**
- Create: `src/components/Media/VideoLibraryPicker.tsx`
- (Uses the `library` tab already present in `MediaSourceDialog` from Task 4.)

**Interfaces:**
- Consumes: `GET /api/media/video/library` (Task 7).
- Produces: `VideoLibraryPicker({ onPick }: { onPick: (v: { bunnyVideoId: string; url: string }) => void })`.

- [ ] **Step 1: Write the component**

```tsx
"use client";

import { Box, CircularProgress, Grid, Stack, Typography } from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { resolveLocale } from "@/utils/resolve-locale";
import { useLocale } from "@/contexts/LocaleContext";

interface LibraryVideo {
  bunnyVideoId: string;
  url: string;
  title: string;
  courseTitle: string;
  thumbnailUrl: string;
  updatedAt: string;
}

export default function VideoLibraryPicker({
  onPick,
}: {
  onPick: (v: { bunnyVideoId: string; url: string }) => void;
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const [videos, setVideos] = useState<LibraryVideo[] | null>(null);
  const [error, setError] = useState(false);
  const [q, setQ] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/media/video/library");
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok || !json.success) throw new Error();
        setVideos(json.data.videos);
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    if (!videos) return [];
    const needle = q.trim().toLowerCase();
    if (!needle) return videos;
    return videos.filter((v) => {
      const title = String(resolveLocale(v.title as never, locale) ?? v.title).toLowerCase();
      return title.includes(needle);
    });
  }, [videos, q, locale]);

  if (error) return <ModernAlert severity="error">{t("editor.media.libraryError")}</ModernAlert>;
  if (videos === null)
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
        <CircularProgress size={28} />
      </Box>
    );
  if (videos.length === 0)
    return <ModernEmptyState title={t("editor.media.libraryEmpty")} description={t("editor.media.libraryHint")} />;

  return (
    <Stack spacing={2}>
      <ModernTextField
        placeholder={t("editor.media.librarySearch")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        fullWidth
        size="small"
      />
      <Grid container spacing={1.5} sx={{ maxHeight: 360, overflowY: "auto" }}>
        {filtered.map((v) => (
          <Grid key={v.bunnyVideoId} size={{ xs: 6, sm: 4 }}>
            <Box
              role="button"
              tabIndex={0}
              onClick={() => onPick({ bunnyVideoId: v.bunnyVideoId, url: v.url })}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") onPick({ bunnyVideoId: v.bunnyVideoId, url: v.url });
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
                src={v.thumbnailUrl}
                alt=""
                sx={{ width: "100%", aspectRatio: "16 / 9", objectFit: "cover", display: "block", bgcolor: "common.black" }}
              />
              <Typography variant="caption" sx={{ display: "block", p: 0.75, noWrap: true }} noWrap>
                {String(resolveLocale(v.title as never, locale) ?? v.title)}
              </Typography>
            </Box>
          </Grid>
        ))}
      </Grid>
    </Stack>
  );
}
```

> Confirm `ModernEmptyState`'s prop names (`title`/`description`) against its definition and adjust. Confirm `useLocale`/`resolveLocale` import paths. If `Course.title`/`Lesson.title` are plain strings in this codebase, drop the `resolveLocale` wrapper.

- [ ] **Step 2: Build + manual check**

Run: `npm run build`. In dev, open the video dialog → "Video đã tải lên" tab lists your uploads with thumbnails; clicking one inserts it without re-uploading. Empty account shows the empty state.

- [ ] **Step 3: Commit**

```bash
git add src/components/Media/VideoLibraryPicker.tsx
git commit -m "feat(media): reusable uploaded-video picker in the media dialog"
```

---

### Task 9: Guard Bunny cleanup against shared (reused) videos

**Files:**
- Modify: `src/app/api/lessons/[id]/route.ts:64-78` (replace path) and `:96-116` (delete path)
- Test: `src/app/api/lessons/[id]/route.test.ts` (extend)

**Why:** with reuse, two lessons can share one `bunnyVideoId`. The current replace/delete unconditionally calls `deleteBunnyVideo`, which would orphan the video still used by the other lesson. Only delete when no other lesson references it.

- [ ] **Step 1: Write failing tests** (add to the existing suite)

```ts
it("does NOT delete a Bunny video still referenced by another lesson (delete path)", async () => {
  // prisma.lesson.findUnique → { bunnyVideoId: "shared" }
  // prisma.lesson.count (other refs) → 1
  // after DELETE: expect(mockedDeleteBunnyVideo).not.toHaveBeenCalled();
});
it("deletes a Bunny video when no other lesson references it", async () => {
  // count → 0 → expect(mockedDeleteBunnyVideo).toHaveBeenCalledWith("solo");
});
```

Wire the mocks to whatever `prisma.lesson.count` shape the existing test harness uses (mirror the file's existing `prisma` mock).

- [ ] **Step 2: Add the guard — replace path** (`route.ts`, after line 69)

```ts
    if (existing?.bunnyVideoId && existing.bunnyVideoId !== data.bunnyVideoId) {
      const stillUsed = await prisma.lesson.count({
        where: { bunnyVideoId: existing.bunnyVideoId, id: { not: id } },
      });
      if (stillUsed === 0) {
        try {
          await deleteBunnyVideo(existing.bunnyVideoId);
        } catch (err) {
          console.error("[PATCH /api/lessons/[id]] Bunny cleanup (replace) failed:", err);
        }
      }
    }
```

- [ ] **Step 3: Add the guard — delete path** (`route.ts`, around line 109)

```ts
    if (lesson?.bunnyVideoId) {
      const stillUsed = await prisma.lesson.count({
        where: { bunnyVideoId: lesson.bunnyVideoId, id: { not: id } },
      });
      if (stillUsed === 0) {
        try {
          await deleteBunnyVideo(lesson.bunnyVideoId);
        } catch (err) {
          console.error("[DELETE /api/lessons/[id]] Bunny cleanup failed:", err);
        }
      }
    }
```

(For DELETE, run the `count` **before** `prisma.lesson.delete` so the deleted row isn't accidentally excluded — the `id: { not: id }` filter already excludes it, so either order is safe; keep it before the delete for clarity.)

- [ ] **Step 4: Run tests**

Run: `npx vitest run "src/app/api/lessons/[id]/route.test.ts"`
Expected: PASS (existing tests still green + the two new ones).

- [ ] **Step 5: Commit**

```bash
git add "src/app/api/lessons/[id]/route.ts" "src/app/api/lessons/[id]/route.test.ts"
git commit -m "fix(video): don't delete a Bunny video still reused by another lesson"
```

---

## Phase 3 — Viewer quality selector (B3)

### Task 10: Default HLS playback to 720p in `attach-hls`

**Files:**
- Modify: `src/utils/attach-hls.ts:54-67`

**Interfaces:**
- Produces: `attachHls(video, url, opts?: { preferredHeight?: number }) → Promise<Hls | null>`. Default `preferredHeight = 720`. Sets the initial level to the highest rendition ≤ preferredHeight; ABR still allowed to move up once the user picks Auto.

- [ ] **Step 1: Extend `attachHls`**

```ts
export async function attachHls(
  video: HTMLMediaElement,
  url: string,
  opts?: { preferredHeight?: number },
): Promise<import("hls.js").default | null> {
  const { default: Hls } = await import("hls.js");
  if (!Hls.isSupported()) {
    video.src = url;
    return null;
  }
  const hls = new Hls({ loader: authLoader(Hls, url) });
  const preferred = opts?.preferredHeight ?? 720;
  hls.on(Hls.Events.MANIFEST_PARSED, () => {
    // Start at the highest rendition ≤ preferred (e.g. 720p), so the default
    // isn't the top rendition on first play. The quality menu can switch to Auto.
    const levels = hls.levels;
    if (!levels.length) return;
    let idx = -1;
    let best = -1;
    levels.forEach((lvl, i) => {
      if (lvl.height <= preferred && lvl.height > best) {
        best = lvl.height;
        idx = i;
      }
    });
    if (idx >= 0) hls.currentLevel = idx;
  });
  hls.loadSource(url);
  hls.attachMedia(video);
  return hls;
}
```

- [ ] **Step 2: Build**

Run: `npm run build`
Expected: passes. Existing callers (no opts) now default to 720p.

- [ ] **Step 3: Commit**

```bash
git add src/utils/attach-hls.ts
git commit -m "feat(player): default HLS playback to 720p (with ABR opt-in via Auto)"
```

---

### Task 11: `QualityMenu` and mount it in the player + preview

**Files:**
- Create: `src/app/courses/components/QualityMenu.tsx`
- Modify: `src/app/courses/components/VideoLessonPlayer.tsx` (capture the hls instance, render the menu for the `hls` kind)
- Modify: `src/app/teach/components/LessonEditor.tsx` (`VideoPreview` — render the menu under the frame)
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Interfaces:**
- Produces: `QualityMenu({ hls }: { hls: import("hls.js").default | null })`.

- [ ] **Step 1: Add i18n keys** (both files, under a `player` group)

```ts
// vi.ts
player: { quality: "Chất lượng", qualityAuto: "Tự động" },
// en.ts
player: { quality: "Quality", qualityAuto: "Auto" },
```

- [ ] **Step 2: Write `QualityMenu`**

```tsx
"use client";

import SettingsOutlinedIcon from "@mui/icons-material/SettingsOutlined";
import { IconButton, Menu, MenuItem, Tooltip } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * hls.js quality selector. Lists each rendition height plus "Auto" (ABR). Reads
 * `hls.levels` after the manifest parses and drives `hls.currentLevel`
 * (-1 = auto). Renders nothing until at least two renditions exist.
 */
export default function QualityMenu({ hls }: { hls: import("hls.js").default | null }) {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const [levels, setLevels] = useState<number[]>([]);
  const [current, setCurrent] = useState(-1);

  useEffect(() => {
    if (!hls) return;
    const sync = () => {
      setLevels(hls.levels.map((l) => l.height));
      setCurrent(hls.autoLevelEnabled ? -1 : hls.currentLevel);
    };
    // hls.js constants are on the instance's constructor.
    const Hls = (hls.constructor as unknown as { Events: Record<string, string> }).Events;
    hls.on(Hls.MANIFEST_PARSED as never, sync);
    hls.on(Hls.LEVEL_SWITCHED as never, sync);
    sync();
    return () => {
      hls.off(Hls.MANIFEST_PARSED as never, sync);
      hls.off(Hls.LEVEL_SWITCHED as never, sync);
    };
  }, [hls]);

  if (!hls || levels.length < 2) return null;

  const pick = (idx: number) => {
    hls.currentLevel = idx; // -1 = auto
    setCurrent(idx);
    setAnchor(null);
  };

  return (
    <>
      <Tooltip title={t("player.quality")}>
        <IconButton size="small" onClick={(e) => setAnchor(e.currentTarget)} aria-label={t("player.quality")}>
          <SettingsOutlinedIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        <MenuItem selected={current === -1} onClick={() => pick(-1)}>
          {t("player.qualityAuto")}
        </MenuItem>
        {levels.map((h, i) => (
          <MenuItem key={i} selected={current === i} onClick={() => pick(i)}>
            {h}p
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
```

- [ ] **Step 3: Expose the hls instance in `VideoLessonPlayer` and render the menu**

In `VideoLessonPlayer.tsx`, where the `hls` kind calls `attachHls(...)`, store the returned instance in state and render `<QualityMenu hls={hlsInstance} />` alongside the player's control row (only for the `hls` kind). Concretely: add `const [hlsInstance, setHlsInstance] = useState<import("hls.js").default | null>(null);`, set it in the attach effect's `.then(instance => { …; setHlsInstance(instance); })`, clear it on teardown, and place `<QualityMenu hls={hlsInstance} />` in the controls overlay. Import `QualityMenu` at the top.

> Read the attach site in `VideoLessonPlayer.tsx` (search `attachHls`) and mirror its existing cleanup exactly — don't change the anti-seek/checkpoint logic, only add the instance capture + menu.

- [ ] **Step 4: Render the menu in the teacher preview**

In `LessonEditor.tsx` `VideoPreview`, capture the instance from the existing `attachHls(...).then(instance => …)` effect (add `const [hlsInstance, setHlsInstance] = useState(...)`, set it, destroy on cleanup) and render `<QualityMenu hls={hlsInstance} />` in the button row (only when `isHls`).

- [ ] **Step 5: Build + manual check**

Run: `npm run build`. In dev, play an uploaded (Bunny) video in both the learner player and the teacher preview → a gear menu lists Auto / 1080p / 720p …, defaulting to 720p; switching changes the rendition. YouTube/Vimeo/plain-mp4 sources show no menu.

- [ ] **Step 6: Commit**

```bash
git add src/app/courses/components/QualityMenu.tsx src/app/courses/components/VideoLessonPlayer.tsx src/app/teach/components/LessonEditor.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(player): HLS quality selector (Auto/1080p/720p…) defaulting to 720p"
```

---

## Phase 4 — Docs

### Task 12: Decision Log + verification

**Files:**
- Modify: `docs/learning-platform-redesign.md` (Decision Log §9)

- [ ] **Step 1: Append a Decision Log entry** (next id after D-194)

Summarize: unified tabbed `MediaSourceDialog` (upload / link / your-uploads) replacing the two per-type dialogs; uploaded-video reuse picker + Bunny-cleanup guard against shared `bunnyVideoId`; auto-duration fixed for uploaded video (Bunny `length`) and audio (`<audio>` probe); audio readiness bug fixed; HLS quality selector defaulting to 720p. Note that no schema change was needed.

- [ ] **Step 2: Full verification**

Run: `npm run lint` → clean (changed files).
Run: `npm run build` → passes.
Run: `npx vitest run src/utils/get-course-readiness.test.ts "src/app/api/media/video/[id]/status/route.test.ts" src/app/api/media/video/library/route.test.ts "src/app/api/lessons/[id]/route.test.ts"` → all pass.

- [ ] **Step 3: Commit**

```bash
git add docs/learning-platform-redesign.md
git commit -m "docs: log media authoring polish (D-195)"
```

---

## Self-Review

**Spec coverage:**
- B1 (unified tabbed dialog) → Tasks 4, 5.
- B2 (tidy source display) → Task 6; (reuse library) → Tasks 7, 8; (reuse safety) → Task 9.
- B3 (quality selector, default 720p) → Tasks 10, 11.
- A1 (audio false "no content") → Task 1.
- A2 (auto-duration: uploaded video + audio; "get by length" error) → Tasks 2, 3.
- Docs/Decision Log → Task 12.

**Verify-before-finishing anchors to confirm during execution (don't guess):**
- Prisma relation path `Lesson.module.course.ownerId/title` and whether `title` is `LocalizedString` (Task 7).
- `ModernEmptyState` / `ModernTextField` / tabs primitive prop names; prefer an existing `ModernTabs` if present (Tasks 4, 8).
- The exact `attachHls` call site + cleanup in `VideoLessonPlayer.tsx` (Task 11).
- Project icon exports for a copy/clipboard icon (Task 6).
- `hls.js` event constant access (`hls.constructor.Events`) — if the project imports `Hls` directly in these files, use `Hls.Events` instead (Task 11).

**Type consistency:** `MediaSourceResult` (dialog) ↔ `handleVideoChange` param ↔ `VideoSourceResult.durationSec` all carry `{ url, bunnyVideoId, durationSec? }`. `attachHls` signature change is backward-compatible (opts optional). `getBunnyVideoStatus` return type changed `number → { status, length }`; its only caller (status route) is updated in the same task.
