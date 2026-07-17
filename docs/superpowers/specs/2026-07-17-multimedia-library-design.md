# Multimedia library (`/teach/multimedia`) — design

**Status:** approved 2026-07-17 · **Decision Log:** D-198 · **Phase 1 of 2**

## 1. Goal

Give teachers and admins a real asset manager for the files they upload — video, audio and images — with full CRUD, real metadata (name, description, created/updated), an accurate "is this in use?" answer, and a per-plan storage quota.

The driver is **cost**: every upload occupies paid storage on Bunny / R2 / Cloudinary. Today nothing records that an upload ever happened, so nobody can see what exists, what nothing points at, or how much a teacher is consuming.

This spec covers **Phase 1**. Phase 2 (images: reuse tab, replace, Cloudinary backfill) gets its own spec.

## 2. What exists today (verified 2026-07-17)

|                    | Video                                         | Audio                                                                                             | Image                                                                                                                                                       |
| ------------------ | --------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Host               | Bunny Stream                                  | Cloudflare R2                                                                                     | **Cloudinary**                                                                                                                                              |
| Upload route       | `POST /api/media/video/create` (+ direct TUS) | `POST /api/media/audio-upload-url` (presigned PUT)                                                | `POST /api/media/upload-image` (server-side)                                                                                                                |
| Recorded anywhere? | **No**                                        | **No**                                                                                            | **No**                                                                                                                                                      |
| Deletable in code? | `deleteBunnyVideo` ✅                         | `deleteObject` ✅                                                                                 | **No delete code exists** ❌                                                                                                                                |
| Referenced from    | `Lesson.bunnyVideoId`                         | `Lesson.audioUrl`, `Question/QuestionOption.mediaUrl`, `BankQuestion/BankQuestionOption.mediaUrl` | all of the audio ones **plus** `Course.coverImage`, `CourseSetting.bgImage`, `User.image`, `DiscussionMessage`, **and images embedded in block JSON on R2** |

Three consequences drive the design:

1. **Every upload route returns a URL and forgets it.** The only record of a file is wherever its URL happened to land. An abandoned upload (see D-199's M3) is invisible and bills forever.
2. **`Cloudinary public_id` is never stored** — `POST /api/media/upload-image` returns `publicId` and drops it. That is the mechanical reason no image has ever been deletable, including every replaced avatar and course cover. Image storage only grows.
3. **The reuse library derives its list from lesson references** (`GET /api/media/video/library` scans `Lesson` rows), so an asset no lesson points at cannot be listed — which is exactly why D-199's H1 could not simply "detach" a video.

## 3. Architecture decision: usage is computed, never mirrored

**Decision: compute "in use" with live aggregate queries against the reference columns themselves. Do not add a `MediaUsage` index table and do not denormalize a `usedCount` column.**

Rationale, grounded in this project's own history: the QA sweep that produced D-199 found its two worst bugs (`H2` — the passing score's Save button could never go clean; `D-197` — the auto-duration toggle stuck on "unsaved" forever) and **both had the same root cause: a second copy of state that was never rebased against the source of truth.** A usage index is that same pattern, but the failure mode is worse than a stuck button — a drifted index reports "unused" for a file that is in use, and the teacher deletes it.

`Lesson.bunnyVideoId`, `Lesson.audioUrl` and `Question.mediaUrl` **are** the truth about what references an asset. Ask them directly.

**Cost:** the list page needs one `groupBy` per reference column (6 total), each scoped to the identities on the current page — independent of how many assets exist. A detail view runs the same queries for one asset. This is cheap and cannot drift.

**Consequences for later:** if Phase 3 ever wants accurate image usage, the only unreachable reference is block JSON on R2. That would need an index — but only for that one case, and it can be added without touching this design.

### Rejected alternatives

- **`MediaUsage` index table synced at every write site** — needs sync code in lesson PATCH, quiz PUT, bank writes, course restore, and content PUT; one missed site silently corrupts the "unused" flag. Rejected: drift risk on a destructive operation.
- **Denormalized `usedCount` column** — same drift risk, fewer moving parts. Rejected for the same reason.

## 4. Data model

One new table. Hand-author the migration SQL under `prisma/migrations/<timestamp>_media_assets/migration.sql` and apply with `npm run db:migrate:deploy` (per CLAUDE.md — `migrate dev` is unusable non-interactively), then `npm run db:generate`. The change is purely additive: 3 enums + 1 table.

```prisma
enum MediaKind     { VIDEO AUDIO IMAGE }
enum MediaProvider { BUNNY R2 CLOUDINARY }
enum MediaStatus   { UPLOADING READY FAILED }

model MediaAsset {
  id           String        @id @default(cuid())
  kind         MediaKind
  provider     MediaProvider
  status       MediaStatus   @default(UPLOADING)

  // ── Identity: the join key the usage queries match on ──
  // VIDEO: the Bunny GUID (↔ Lesson.bunnyVideoId).
  bunnyVideoId String?  @unique
  // AUDIO/IMAGE: the canonical public URL (↔ Lesson.audioUrl, Question.mediaUrl…).
  // NULL for VIDEO — a Bunny playlist URL is derived from `bunnyVideoId` + the
  // pull-zone env at request time, never stored: a signed one's token expires and
  // a stored unsigned one goes stale when the pull zone changes (D-194). The list
  // route derives it with `bunnyHlsUrl(bunnyVideoId)`.
  url          String?  @unique
  // The handle needed to delete the bits: R2 object key / Cloudinary public_id.
  // Cloudinary's public_id has never been stored anywhere — this column is why
  // an image becomes deletable at all.
  providerKey  String?

  // ── Teacher-facing metadata ──
  name         String
  description  String?

  // ── Facts about the file ──
  sizeBytes    Int?
  durationSec  Int?     // VIDEO/AUDIO — the real encoded length, from Bunny
  width        Int?     // IMAGE
  height       Int?     // IMAGE

  // ── Ownership ──
  // Whose quota this eats: the course owner for a course-scoped upload, else the
  // uploader (mirrors the owner-tier convention of D-152/192/193).
  // NULL = an orphan discovered by the backfill whose owner cannot be recovered
  // (a Bunny video no lesson references). Admin-only, counts toward no quota.
  ownerId      String?
  uploadedById String?
  courseId     String?

  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  @@index([ownerId, kind])
  @@index([courseId])
  @@map("media_assets")
  @@schema("littlehouse")
}
```

Relations: `owner`/`uploadedBy` → `User` (`onDelete: SetNull`, so deleting a user surfaces their files as unowned orphans rather than silently dropping the only record of billable storage), `course` → `Course` (`onDelete: SetNull`).

**Why `ownerId` is nullable:** `buildAudioKey` embeds the owner in the R2 key (`courses/{courseId}/audio/…` or `audio/{userId}/…`), so audio ownership is always recoverable. Bunny stores no such hint, so a Bunny video that no lesson references has no discoverable owner. `NULL` states that honestly instead of inventing an owner; those rows are visible only to admins and are precisely the cost leak this feature exists to find.

## 5. Lifecycle — every upload registers

| Kind  | Row created                                                                                                                                  | Completed                                              |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Video | `POST /api/media/video/create` (it already validates `size`) → `UPLOADING`                                                                   | dialog polls Bunny → `PATCH` → `READY` + `durationSec` |
| Audio | `POST /api/media/audio-upload-url` (already validates `size`) → `UPLOADING`                                                                  | client PUT succeeds → `PATCH` → `READY`                |
| Image | `POST /api/media/upload-image` runs server-side and knows everything → `READY` immediately (with `width`/`height`/`sizeBytes`/`providerKey`) | —                                                      |

`name` defaults to the uploaded file name; the teacher can rename it later.

An abandoned upload leaves a row stuck at `UPLOADING`, which **shows up in the manager and can be deleted** — the structural fix for the orphan D-199's M3 leaves behind.

> **Known gap — image ownership.** `POST /api/media/upload-image` takes only a `file` (no `courseId`), so an image's `ownerId` is always the uploader, never the course owner. A co-teacher's image therefore eats their own quota rather than the course owner's — a divergence from the §10 rule that video and audio follow. It is tolerable in Phase 1 (images are capped at 5 MB each) and closes in Phase 2 by threading `courseId` through `ImagePickerDialog`'s callers. Do not "fix" it by guessing an owner.

## 6. Usage

**Video and audio: exact.** For a page of assets, one scoped `groupBy` per reference column:

| Asset kind | Counted from                                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------------- |
| VIDEO      | `Lesson.bunnyVideoId`                                                                                                     |
| AUDIO      | `Lesson.audioUrl`, `Question.mediaUrl`, `QuestionOption.mediaUrl`, `BankQuestion.mediaUrl`, `BankQuestionOption.mediaUrl` |

**Images: not computed in Phase 1.** The UI shows `Không xác định` — never `Chưa dùng` — because an image can be embedded in block JSON that SQL cannot read. Claiming "unused" there would be a confident lie that gets a lesson broken. Delete warns accordingly (§7).

Usage logic lives in `src/lib/media-usage.ts` (`"server-only"`), as a pure, testable unit:

- `countUsage(assets): Promise<Map<assetId, number>>` — the list page's 6 queries.
- `findUsage(asset): Promise<UsageRef[]>` — the detail view; `UsageRef = { kind: "lesson" | "question", lessonId, lessonTitle, courseId, courseSlug }`.

## 7. Delete

- **Teacher:** blocked while `usedCount > 0` → `409` carrying the usage list; the UI disables Delete and shows where it's used, each row linking to `/teach/lessons/[id]`.
- **Admin:** may force (`?force=1`). A force delete **also clears the references in the same transaction** (`Lesson.videoUrl`+`bunnyVideoId` → null, `Lesson.audioUrl` → null, the four `mediaUrl` columns → null), because a lesson pointing at deleted bits is not a coherent end state. Audited to `AdminAuditLog` (`resource="media_asset"`, per D-156).
- **Images (any role):** usage is unknown, so deletion always shows a warning that block-body images cannot be checked. No force flag needed — there is no count to block on.
- Provider cleanup by `provider`: `deleteBunnyVideo` / `deleteObject(providerKey)` / `cloudinary.uploader.destroy(providerKey)` (new — the first image deletion path in the codebase). Best-effort: a provider failure is logged and does not fail the row delete, matching the existing D-193 cleanup convention.
- RBAC: a teacher may only touch assets whose `ownerId` is their own; admin bypasses (D-196). Unowned (`ownerId = null`) assets are admin-only.

## 8. Replace the file's bits (video/audio, Phase 1)

Reuses the **existing upload flow** rather than adding a second one: the client uploads normally (producing a fully registered asset **B**), then calls `POST /api/media/assets/[id]/replace { newAssetId: B }`. There is never a moment when bits sit on a provider unregistered.

Server, in one transaction, in this order:

1. **Validate:** both assets exist, same `kind`, `B.status = READY`, requester owns both (or is admin). Reject `kind = IMAGE` (Phase 2).
2. **Re-point every reference** from A's old identity to B's values: `Lesson.bunnyVideoId` + `videoUrl`, `Lesson.audioUrl`, and the four quiz/bank `mediaUrl` columns. (Reference columns carry no unique constraint, so this is safe to do first.)
3. **Delete B's row.** This must happen _before_ step 4: `bunnyVideoId` and `url` are `@unique`, so B has to release those values before A can take them.
4. **Copy B's provider fields onto A** (`bunnyVideoId`, `url`, `providerKey`, `sizeBytes`, `durationSec`). A keeps its `id`, `name`, `description`, `createdAt`; `updatedAt` bumps.

After commit, delete A's **old** bits from the provider (best-effort).

**UI: two-step confirmation** (owner's requirement). Dialog 1 lists every affected lesson and states the consequence; on confirm, Dialog 2 asks once more; only then does it commit.

> **`estimatedMinutes` is deliberately not touched.** D-197 established that auto-duration is a **UI-only mode that is never persisted**, so the server cannot tell which lessons want the new length and which carry a teacher's hand-typed number. Silently overwriting would clobber deliberate values. Dialog 1 says so and lists the lessons to re-check.

## 9. UI + API

`/teach/multimedia`, built on the established table-management standard (D-189/190/191): `PageContainer tier="wide"` + `PageHeader` + `ModernPanel` (title + count + toolbar slot) + `<ModernTable flush>` + pagination. No new primitives.

- **Toolbar:** search (name/description) · kind filter · course filter · "unused only" filter.
- **Columns:** preview · name + description (2-line clamp) · kind (`ModernChip` + icon) · size · duration · **in use** (chip: `3 bài` / `Chưa dùng` / `Không xác định`) · updated · actions. Admin gets an **Owner** column.
- **Detail drawer:** preview (video via the shared `attachHls` helper — never a second player; `<audio>`; `<img>`) + name/description form + "used by" list with links.
- **Storage bar** in `PageHeader`: `Đã dùng 3.2 GB / 5 GB`.
- Empty state via `ModernEmptyState`. Every string through i18n (vi + en).
- Nav: a `/teach` entry alongside the existing teacher surfaces.

| Route                                   | Purpose                                                                                     |
| --------------------------------------- | ------------------------------------------------------------------------------------------- |
| `GET /api/media/assets`                 | List: pagination, filters, usage counts (§6)                                                |
| `GET /api/media/assets/[id]`            | Detail + `findUsage`                                                                        |
| `PATCH /api/media/assets/[id]`          | Edit `name` / `description`                                                                 |
| `DELETE /api/media/assets/[id]?force=1` | Delete (§7)                                                                                 |
| `POST /api/media/assets/[id]/replace`   | Replace bits (§8)                                                                           |
| ~~`GET /api/media/video/library`~~      | **Deleted** — `VideoLibraryPicker` moves to `GET /api/media/assets?kind=VIDEO&status=READY` |

All routes: `runtime="nodejs"`, `dynamic="force-dynamic"`, `jsonOk`/`jsonError`/`handleApiError`, zod validation, `requireAuth` + owner scoping with admin bypass.

## 10. Storage quota

New numeric feature `storage_max_mb` in `FEATURE_REGISTRY` (`src/configs/features.ts`), category **Authoring**. Proposed defaults — **free 200 / premium 5 000 / ultra 50 000** MB — tunable in `/admin/plans` (the D-193 convention: lock the mechanism now, tune numbers later). Requires a matching seed entry so `npm run test:features` stays green, plus i18n names (`features.names.storage_max_mb`).

Enforced in **all three** upload routes, resolved on the **owner's** tier (course owner when `courseId` is present, else the actor), admin bypasses:

```
used = SUM(sizeBytes) WHERE ownerId = <owner> AND status <> 'FAILED'
if (used + newFileBytes > cap) → 403 FEATURE_LOCKED  (upsell surface)
```

Unowned orphans (`ownerId = null`) count toward nobody, which is correct — we don't know whose they are.

## 11. Backfill

One-off idempotent script `scripts/backfill-media-assets.ts` (tsx, like `prisma/seed.ts`), with a `--dry-run` flag. **It enumerates the providers, not our database** — the thing being billed is what sits on Bunny/R2, including files our DB never knew about (failed uploads, replaced avatars). Discovering those is the point.

- **Bunny** — new helper `listBunnyVideos()` (paged `GET /library/{id}/videos`). For each: match `Lesson.bunnyVideoId` → `ownerId` = that course's owner, `courseId`, `name` = lesson title. No match → `ownerId = null`, `name` = Bunny's stored title. `sizeBytes` = `storageSize`, `durationSec` = `length`.
- **R2** — new helper `listObjects(prefix)` (S3 `ListObjectsV2`), over **only** the audio prefixes `courses/*/audio/` and `audio/*/` (never `courses/*/lessons/*.json` — those are block bodies — nor submission uploads). Parse the key for `courseId`/`userId` → owner. `sizeBytes` from the listing; `durationSec` null (not probeable server-side cheaply).
- Upsert by `bunnyVideoId` / `url`, so re-runs are safe.
- **Images are not backfilled in Phase 1** (Phase 2, via the Cloudinary Admin API).

Because every new upload registers itself (§5), this script is a one-time reconciliation, not an ongoing job.

## 12. Phasing

**Phase 1 (this spec):** the table + registration for all three kinds + Bunny/R2 backfill + quota + the manager UI (images listed and deletable, with the unknown-usage warning) + exact usage for video/audio + replace for video/audio + the video reuse tab reading from the registry.

**Phase 2 (separate spec):** Cloudinary backfill · image replace via same-`public_id` overwrite (URL unchanged, so every embed — including block JSON — picks up the new bits without re-pointing anything) · an image reuse tab in `ImagePickerDialog` · optionally, exact image usage by parsing block JSON.

## 13. Out of scope

- Tags / folders (revisit when libraries get large; the model can take it additively).
- Transcripts (the media epic's sub-project D).
- Any change to how playback works — `attach-hls`, token signing (D-194) and the player are untouched.
- Reclaiming files orphaned by a cascading `User`/`Course` delete: Prisma cascades rows without calling our cleanup code, so bits stay on the provider. `onDelete: SetNull` keeps the asset row alive so the manager can still surface and delete them. A true fix belongs with a reconcile job, not here.

## 14. Testing

- `src/lib/media-usage.ts` — unit tests with a mocked Prisma: counts per kind, the multi-column audio case, zero-usage, and that an IMAGE never reports a count.
- Route tests (`route.test.ts` pattern, mocked Prisma/auth) for list/detail/patch/delete/replace: owner scoping, admin bypass, the 409-when-used contract, admin force clearing references, and replace's re-point + unique-constraint ordering.
- Quota gate tests on all three upload routes (under, at, and over the cap; admin bypass; owner-tier vs actor-tier resolution).
- `scripts/backfill-media-assets.ts` core extracted so it is testable without live providers; assert orphan → `ownerId: null`, key parsing → owner, and idempotent re-run.
- Component tests for the manager table (render, filters, blocked delete, the two-step replace confirm) following `BankManager.test.tsx`.
- `npm run test:features` must stay green (registry ↔ seed).

## 15. Impact on the D-199 QA plan

This epic ships first, so it takes **D-198** and the QA sweep becomes **D-199** (`docs/superpowers/plans/2026-07-17-qa-media-authoring-fixes.md` must be renumbered).

| QA task                                 | Fate                                                                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------------------- |
| #4 (M2 — reuse carried a fake duration) | **Shrinks** — the asset carries a real `durationSec`; the fix becomes "read it from the registry" |
| #10 (L4 — library dedupe / `take: 300`) | **Deleted** — one row per asset; there is nothing to dedupe, and the route is gone                |
| #1, #2, #3, #5, #6, #7, #8, #9          | **Unchanged** — independent of this epic                                                          |

## 16. Known risks

- **The migration is the only irreversible step.** It is additive (3 enums + 1 table), so the rollback is a `DROP`. Hand-authored per CLAUDE.md.
- **Backfill misattribution:** a Bunny video referenced by a lesson in a course whose owner has since changed would be attributed to the current owner. Acceptable — ownership follows the course.
- **`sizeBytes` for audio comes from the client-declared `size`** at presign time (the same value the existing quota check already trusts). The backfill corrects it from R2's real listing.
- **Quota is only as good as registration.** Any future upload path must create a row; the three existing routes are the only ones today.
