# Sub-project A — Uploaded video hosting (Bunny Stream)

**Date:** 2026-07-16
**Status:** Design — approved, pending implementation plan
**Epic:** User-uploaded media (see memory `audio-media-epic.md`; sub-projects B+C shipped as D-192)
**Decision Log:** to be recorded as **D-193**

## 1. Goal & scope

Let teachers upload their own video files (FHD 1080p, optionally 4K) and play
them inside the course player with the **full existing engagement engine**
(in-video checkpoint quizzes, anti-seek, timestamped notes) — the same engine
that YouTube/Vimeo/direct-file videos and audio lessons already use.

**In scope**

- Upload pipeline to **Bunny Stream** (host chosen 2026-07-16 — see §2).
- Playback of Bunny HLS through the existing `VideoLessonPlayer` via a new
  `hls` source kind (hls.js), reusing the checkpoint / anti-seek / notes engine
  unchanged.
- Authoring UX in `LessonEditor` for the `VIDEO` lesson type: upload, async
  encoding status, replace, delete.
- Tier gating: two features (`video_upload_max_mb`, `video_upload_max_resolution`)
  resolved on the **course-owner** tier. 4K is a paid capability.
- Lifecycle cleanup (delete Bunny video when the lesson's video is
  replaced/removed) to avoid orphaned billable storage.

**Out of scope**

- Transcripts / captions — that is **sub-project D**. The design keeps
  `bunnyVideoId` on the row so Bunny **Transcribe AI** can be wired up later
  without a schema change.
- Live sessions, self-hosted transcode, migrating existing embed videos.

## 2. Host decision (recorded for traceability)

Host = **Bunny Stream**. Owner's call on 2026-07-16, overriding the assistant's
recommendation of Cloudflare Stream. Decision context:

- **Scale:** small — owner estimates **< 50 hr stored, < 500 hr viewing/month**.
- **Preference:** managed, minimal engineering (self-host R2 rejected).
- **Cost comparison at small scale** (all ~$30–45/mo, difference ≈ $15/mo, so
  cost was not decisive; owner picked cheapest):

  | Host                      | ~Monthly                                                       | Transcript                            |
  | ------------------------- | -------------------------------------------------------------- | ------------------------------------- |
  | Cloudflare Stream         | ~$45                                                           | AI captions free                      |
  | **Bunny Stream (chosen)** | ~$31                                                           | Transcribe AI add-on ($0.10/min/lang) |
  | Mux                       | ~$39 + $45 one-time encode                                     | auto captions                         |
  | Vimeo                     | rejected — 2026 pricing forces business → ~$20k/yr + API siege | —                                     |

- **Bunny pricing:** storage $0.01/GB·mo; delivery $0.01/GB (EU/NA) but
  **$0.03/GB Asia = our audience**; H.264 encode to **1080p is free**; premium
  encode for **1440p/2160p (4K) costs $0.15/min** (this is why 4K is gated as paid).

- **Gatekeeper verified:** Bunny exposes a direct HLS playlist
  `https://{pull_zone}.b-cdn.net/{videoId}/playlist.m3u8` (plus MP4 fallbacks
  `play_1080p.mp4`), playable with hls.js in our own `<video>` element → full
  native HTML5 media API → the checkpoint/anti-seek/notes engine is reused
  unchanged. This is the same requirement that disqualified Google-Drive embeds.

## 3. Data model

**Reuse `LessonType.VIDEO` — do NOT add a new lesson type.** The player,
authoring, gating, and quiz-checkpoint paths all already branch on
`type === "VIDEO"`; a new enum would fork all of that for no benefit (per the
D-183/187 "don't fork the renderer/branch" rule, and mirroring how AUDIO reused
`VideoLessonPlayer` via `mediaTag` in D-192).

Source is distinguished by the URL, exactly as the player already does
(`kindOf(url)` in `VideoLessonPlayer.tsx`): YouTube / Vimeo / direct-file (existing)
plus **HLS Bunny** (new).

`prisma/schema.prisma` — `Lesson` model:

- **Reuse `videoUrl String?`** — stores the Bunny HLS URL
  `https://{pull_zone}.b-cdn.net/{videoId}/playlist.m3u8`. No new required column.
- **Add `bunnyVideoId String?`** (nullable, additive column — migration does not
  drop/alter any non-empty table, so `db:migrate` is safe here). Used to poll
  encoding status, to delete the video on Bunny for cleanup, and (future) to
  request Transcribe AI.

No other schema changes. Run `db:generate` + a migration after editing the schema.

## 4. Upload flow (Bunny API)

Unlike audio-on-R2 (single presigned PUT), Bunny requires three stages and
transcodes **asynchronously**:

```
1. CREATE  → POST /api/media/video/create   (server, uses BUNNY_STREAM_API_KEY)
             → Bunny POST /library/{lib}/videos { title } → returns { guid }
             → server builds a TUS AuthorizationSignature (SHA256 of
               libraryId + apiKey + expiration + guid) so the client can upload
               WITHOUT the API key ever reaching the browser.
             → responds { videoId, libraryId, signature, expiration }

2. UPLOAD  → client uploads the file DIRECTLY to Bunny via TUS resumable
             (tus-js-client) — resumable + progress bar; chosen over a plain PUT
             because FHD/4K files are large and uploads must survive flaky networks.

3. POLL    → GET /api/media/video/[id]/status → Bunny GET /videos/{guid}
             → status (0..4; 4 = finished, 5 = failed).
             On finished: build the HLS URL, persist videoUrl + bunnyVideoId
             onto the lesson (existing lesson PATCH). On failed: allow re-upload.
```

**New server routes** (Node runtime, `force-dynamic`, through `handleApiError`;
writes validate with zod and go through `requireAuth` + role check like
`audio-upload-url`):

- `POST /api/media/video/create` — creates the Bunny video object + signs the
  TUS upload; enforces the gating in §6 before creating anything.
- `GET /api/media/video/[id]/status` — proxies Bunny encoding status.
- Cleanup (delete on Bunny) is wired into the lesson delete / video-replace
  paths (see §7), not a standalone public route.

**New env vars** (add to `.env.sample` + Vercel):

- `BUNNY_STREAM_LIBRARY_ID`
- `BUNNY_STREAM_API_KEY` — server-only; never sent to the client.
- `BUNNY_STREAM_PULL_ZONE` — e.g. `vz-xxxx.b-cdn.net`; used to build playback URLs.
- `BUNNY_STREAM_TOKEN_AUTH_KEY` — optional; signs protected-video URLs (see §7).

A small server helper module (e.g. `src/utils/bunny-stream.ts`, mirroring
`src/utils/cloudflare-bucket.ts`) owns: create-video, sign-TUS, status, delete,
build-HLS-URL, and (optional) build-signed-URL.

## 5. Player — hls.js integration

Extend `src/app/courses/components/VideoLessonPlayer.tsx`:

- Add a `hls` kind to `VideoKind` / `kindOf(url)`: a URL ending in `.m3u8` → `hls`.
- In the setup effect, the `hls` branch renders the same `<video>` element as
  `direct` and `dynamic import("hls.js")`, then attaches it
  (`hls.loadSource(url); hls.attachMedia(video)`).
  **Amended by D-194:** hls.js is preferred over Safari's _native_ HLS wherever
  MSE exists, because token-signed playback needs a request hook (`authLoader`)
  to re-attach the token query to each sub-playlist/segment — native HLS offers
  none. Native is now only the no-MSE fallback (iOS Safari < 17.1), where a
  signed URL plays just its master playlist (known gap; signed MP4 fallback is
  the fix if needed).
- The controller (`getTime/getDuration/pause/play/seekTo`) is identical to the
  `direct` branch (it operates on the `<video>` element), so **the entire
  checkpoint / anti-seek / notes / A-B-loop engine is reused with no changes**.
- Tear down the hls.js instance on cleanup alongside the existing controller
  teardown.
- Add `hls.js` to `package.json` (dynamic import keeps it out of the initial bundle).

## 6. Tier gating

Two new features in the code registry `src/configs/features.ts` (the single
source of truth; `npm run test:features` guards registry↔seed drift). Both are
resolved on the **course-owner** tier via `requireFeatureForTier` /
`getLimitForTier`, consistent with audio and the other owner-tier media gates.
Category: **Authoring**.

| Key                           | Type                   | free / premium / ultra                               | Enforced where                                                                                                                   |
| ----------------------------- | ---------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `video_upload_max_mb`         | number                 | **TBC** (owner to fill; `0` on free = no upload)     | `POST /api/media/video/create` — reject if `size > cap*MB`; `0` → 403 (free keeps YouTube/Vimeo embeds, which are free to Bunny) |
| `video_upload_max_resolution` | enum (`1080p` \| `4k`) | **TBC** (owner to fill; `4k` is the paid capability) | `POST /api/media/video/create` — see 4K enforcement below                                                                        |

_The tier numbers are deliberately left "TBC": the owner chose to lock the
**mechanism** now and fill the numeric/enum values after reviewing._ The
mechanism is fixed; only the per-plan values in the seed/`PlanFeature` remain to
be chosen.

**4K enforcement (cost control).** 4K (2160p) is Bunny premium encoding at
$0.15/min, so it must not be triggered for a tier without the capability. Enforce
at **create time on the source**: the client already probes a video's metadata
(see the `video-duration` flow in `LessonEditor`), so probe the source height and,
if the owner's `video_upload_max_resolution` is `1080p`, reject a source taller
than 1080p (clear upsell message) rather than letting Bunny encode a 4K rendition.
Bunny only encodes up to the source resolution, so capping the source caps the cost.

Client lock badges reuse `ModernPremiumFeature` + `useFeature`/`useLimit`, as
elsewhere. `admin` bypasses all tier checks.

## 7. Lifecycle, cleanup & security

- **Cleanup:** when a `VIDEO` lesson is deleted, or its video is replaced with a
  new upload, call Bunny's delete-video API with the stored `bunnyVideoId` to
  avoid orphaned, billable storage. Hook this into the existing lesson
  delete/PATCH paths. Best-effort: a failed Bunny delete is logged but does not
  block the DB write.
- **Security (protected videos): RESOLVED — see D-194 (2026-07-16).** Bunny CDN
  token authentication is enabled and playback URLs are **signed per request**
  (`bunnySignedHlsUrl`), never persisted (the token expires). Verified against
  the live CDN:

  ```
  token = base64url(sha256(tokenKey + dir + expires + "token_path=" + dir))
  url   = https://{vz-host}/{videoId}/playlist.m3u8?token=…&expires=…&token_path=%2F{videoId}%2F
  ```

  The token **must be directory-scoped** (`token_path`), not per-file: hls.js and
  native HLS resolve a playlist's relative URIs (`1080p/video.m3u8`, `video1.m4s`)
  against the playlist URL — which drops the query — and Bunny does not rewrite
  them, so a per-file token 403s on the first rendition. Two prerequisites on the
  Bunny library, both non-obvious:
  - `BUNNY_STREAM_PULL_ZONE` must be the **Stream library** host (`vz-xxxx.b-cdn.net`),
    **not** a Storage-zone pull zone → otherwise 404.
  - **"Block direct URL file access" must be OFF**, or every direct file 403s
    (thumbnail included) regardless of token, leaving only the iframe embed —
    which this design deliberately rejects.

  With no `BUNNY_STREAM_TOKEN_AUTH_KEY` set, plain unsigned URLs are used.

## 8. Encoding-status UX

- **Authoring:** after upload completes, show "Đang xử lý video…" and poll
  `video/[id]/status` every few seconds until `finished` (then persist
  `videoUrl`) or `failed` (show error, allow re-upload). Copy via i18n (vi + en),
  never hardcoded.
- **Learner:** if a lesson is opened while its video is still encoding (rare),
  show a `ModernEmptyState` "video is being processed" instead of a broken player.

## 9. Testing

Following the existing testing strategy (`docs/testing-strategy.md`):

- **Unit:** TUS `AuthorizationSignature` (SHA256) builder; HLS-URL builder;
  4K/size resolution gate; owner-tier feature resolution.
- **Component:** `VideoLessonPlayer` selects the `hls` kind for `.m3u8` URLs and
  wires the controller; `LessonEditor` encoding-status poll → persist.
- Reuse existing checkpoint/anti-seek tests unchanged (proving the engine reuse).

## 10. i18n

All new user-facing strings (upload button, processing/failed states, upsell/lock
copy, learner "processing" empty state) go through i18n in **both vi and en** —
never hardcoded in components (hard project rule).

## 11. Open items for the owner (fill before/at implementation)

1. Per-plan values for `video_upload_max_mb` and `video_upload_max_resolution`.
2. Confirm Bunny token-auth mechanism during implementation (protected videos).
3. Bunny library provisioning + the four env vars in Vercel.
