# Multimedia Library (`/teach/multimedia`) — Implementation Plan (D-198, Phase 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a teacher/admin asset manager for uploaded video + audio (images listed read-mostly), backed by a new `MediaAsset` registry, with accurate computed usage, safe delete, file-replace, and a per-plan storage quota.

**Architecture:** A single additive `MediaAsset` table records every upload. "In use" is **computed** with live aggregate queries against the existing reference columns (`Lesson.bunnyVideoId`, `Lesson.audioUrl`, the four quiz/bank `mediaUrl` columns) — never mirrored into an index (spec §3). The three existing upload routes each create/complete a row; a one-off backfill enumerates Bunny + R2 to register pre-existing files.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9, Prisma 7/Postgres, Vitest + RTL, Bunny Stream, Cloudflare R2, Cloudinary.

**Spec:** `docs/superpowers/specs/2026-07-17-multimedia-library-design.md` — read §3 (usage-is-computed decision), §7 (delete), §8 (replace), §10 (quota) before starting.

## Global Constraints

- **Never run `npm run format`** — it reformats the whole repo. Prettier only touched files: `npx prettier --write <file>`.
- **i18n is a hard rule.** `Messages = typeof vi`, so add every new key to `src/i18n/messages/vi.ts` **first**, then `src/i18n/messages/en.ts`. Both catalogs, both locales, no hardcoded UI strings.
- **Migration is hand-authored.** `prisma migrate dev` is unusable non-interactively (CLAUDE.md). Write the SQL under `prisma/migrations/<timestamp>_media_assets/migration.sql`, apply with `npm run db:migrate:deploy`, then `npm run db:generate`.
- **Writes route through `requireAuth`/`requirePermission`; admin bypasses ownership** (D-196). Responses use `jsonOk`/`jsonError`/`handleApiError`; validate with zod. DB routes set `runtime="nodejs"` + `dynamic="force-dynamic"`.
- **Server-only libs import `"server-only"`** (`src/lib/media-usage.ts`).
- **Run only affected test files:** `npx vitest run <path>`. Known noise: `QuizEditor.test.tsx` has one flaky test; `format:check` flags ~873 files (CRLF) — ignore both.
- **`npm run test:features` must stay green** (registry ↔ seed) after Task 2.
- Every task ends with a commit. Decision Log entry is **D-198**; the QA plan renumbers to D-199 (Task 13).

## Key facts (verified against the code, 2026-07-17)

- Feature registry: `src/configs/features.ts` — `FEATURE_REGISTRY` object `as const satisfies Record<string, FeatureDef>`; `FEATURES`/`FeatureKey` derive from it. Seed: `prisma/seed-content/plans.ts` — `SEED_FEATURES` array + `SEED_MATRIX` (`free`/`premium`/`ultra`, number cell = `{ enabled: true, value: "200" }`). Sync guard: `scripts/check-feature-sync.ts`.
- Storage quota is a **byte-sum vs cap**, NOT the count-based `requireWithin` (which tests `current >= limit`). Use an inline check: `if (usedBytes + newBytes > capMb*1024*1024) → 403`. `getLimitForTier(tier, key)` returns the MB cap.
- Upload routes today: `POST /api/media/video/create` (validates `size`, returns `{videoId, libraryId, signature, expiration, hlsUrl}`); `POST /api/media/audio-upload-url` (validates `size`, returns `{uploadUrl, publicUrl, key}`); `POST /api/media/upload-image` (server-side Cloudinary, returns `{url, publicId, width, height}` — `publicId`/dimensions currently dropped by the client).
- Bunny helper `src/utils/bunny-stream.ts`: `deleteBunnyVideo`, `getBunnyVideoStatus` → `{status, length}`, `bunnyHlsUrl(id)`, `bunnySignedThumbUrl(id)`. R2 helper `src/utils/cloudflare-bucket.ts`: `deleteObject(key)`, `buildAudioKey`, `publicUrlFor`, `getR2Client`, `getR2Bucket`. Cloudinary is configured inline in `upload-image/route.ts` (`cloudinary.uploader.upload`); no `.destroy` call exists yet.
- Teacher sub-nav: `src/app/teach/components/TeachNav.tsx` (a `SectionNav` with courses/questions/students).
- Table-management standard (D-189/190/191): `PageContainer tier="wide"` + `PageHeader` + `ModernPanel` (`title`/`count`/`toolbar` slot) + `<ModernTable flush>`. Reference: `src/app/teach/components/BankManager.tsx`.
- Prisma mock for route/lib tests: `test/prisma-mock.ts` (`prismaMock`, `resetPrismaMock`; lazy `vi.fn()` per method, `$transaction` passes the mock through). Depth from `src/app/api/media/<...>/route.test.ts` to `test/` = the existing status route uses `../../../../../../test/prisma-mock` — **count the `../` for each new file's actual depth**.

## File Structure

| File                                                            | Responsibility                                                                     | Tasks              |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------ |
| `prisma/schema.prisma`                                          | `MediaAsset` model + 3 enums + `User`/`Course` back-relations                      | 1                  |
| `prisma/migrations/<ts>_media_assets/migration.sql`             | Hand-authored additive migration                                                   | 1                  |
| `src/configs/features.ts`                                       | `storage_max_mb` registry entry                                                    | 2                  |
| `prisma/seed-content/plans.ts`                                  | `storage_max_mb` seed + matrix                                                     | 2                  |
| `src/i18n/messages/{vi,en}.ts`                                  | Feature name + all UI strings                                                      | 2, 5, 8, 9, 10, 11 |
| `src/lib/media-assets.ts`                                       | `"server-only"` — create/complete/owner-resolution helpers shared by upload routes | 3                  |
| `src/lib/media-usage.ts`                                        | `"server-only"` — `countUsage` / `findUsage` (the computed-usage core)             | 4                  |
| `src/lib/media-storage.ts`                                      | `"server-only"` — `usedBytesForOwner` + the quota gate                             | 5                  |
| `src/app/api/media/video/create/route.ts`                       | Register a VIDEO asset (UPLOADING) + quota                                         | 3, 5               |
| `src/app/api/media/video/[id]/status/route.ts`                  | On finish, complete the asset (READY + durationSec)                                | 3                  |
| `src/app/api/media/audio-upload-url/route.ts`                   | Register an AUDIO asset (UPLOADING) + quota                                        | 3, 5               |
| `src/app/api/media/upload-image/route.ts`                       | Register an IMAGE asset (READY) + quota                                            | 3, 5               |
| `src/app/api/media/assets/route.ts`                             | `GET` list (filters + usage)                                                       | 6                  |
| `src/app/api/media/assets/[id]/route.ts`                        | `GET` detail, `PATCH` meta, `DELETE` (+force)                                      | 7                  |
| `src/app/api/media/assets/[id]/replace/route.ts`                | `POST` replace bits                                                                | 8                  |
| `src/app/api/media/video/library/route.ts`                      | **Deleted** (Task 9)                                                               | 9                  |
| `src/components/Media/VideoLibraryPicker.tsx`                   | Reads `/api/media/assets?kind=VIDEO`                                               | 9                  |
| `src/app/teach/multimedia/page.tsx`                             | Server page shell                                                                  | 10                 |
| `src/app/teach/multimedia/MediaManager.tsx`                     | Client table + detail drawer + delete/replace dialogs                              | 10, 11             |
| `src/app/teach/components/TeachNav.tsx`                         | Add the multimedia tab                                                             | 10                 |
| `src/utils/bunny-stream.ts`                                     | `listBunnyVideos()` for backfill                                                   | 12                 |
| `src/utils/cloudflare-bucket.ts`                                | `listObjects(prefix)` for backfill                                                 | 12                 |
| `scripts/backfill-media-assets.ts`                              | One-off registration of pre-existing Bunny/R2 files                                | 12                 |
| `docs/learning-platform-redesign.md`                            | Decision Log D-198                                                                 | 13                 |
| `docs/superpowers/plans/2026-07-17-qa-media-authoring-fixes.md` | Renumber D-198→D-199                                                               | 13                 |

---

## Task 1: `MediaAsset` model + migration

**Files:**

- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260717000000_media_assets/migration.sql`

**Interfaces:**

- Produces: `MediaAsset` Prisma model + `MediaKind`/`MediaProvider`/`MediaStatus` enums, consumed by every later task.

- [ ] **Step 1: Add the enums + model to `prisma/schema.prisma`**

Place near the other content models. Use the exact shape from spec §4:

```prisma
enum MediaKind {
  VIDEO
  AUDIO
  IMAGE

  @@schema("littlehouse")
}

enum MediaProvider {
  BUNNY
  R2
  CLOUDINARY

  @@schema("littlehouse")
}

enum MediaStatus {
  UPLOADING
  READY
  FAILED

  @@schema("littlehouse")
}

model MediaAsset {
  id           String        @id @default(cuid())
  kind         MediaKind
  provider     MediaProvider
  status       MediaStatus   @default(UPLOADING)

  bunnyVideoId String?  @unique
  url          String?  @unique
  providerKey  String?

  name         String
  description  String?

  sizeBytes    Int?
  durationSec  Int?
  width        Int?
  height       Int?

  ownerId      String?
  owner        User?    @relation("MediaAssetOwner", fields: [ownerId], references: [id], onDelete: SetNull)
  uploadedById String?
  uploadedBy   User?    @relation("MediaAssetUploader", fields: [uploadedById], references: [id], onDelete: SetNull)
  courseId     String?
  course       Course?  @relation(fields: [courseId], references: [id], onDelete: SetNull)

  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  @@index([ownerId, kind])
  @@index([courseId])
  @@map("media_assets")
  @@schema("littlehouse")
}
```

- [ ] **Step 2: Add the back-relations to `User` and `Course`**

In `model User`, add (the two named relations above require named back-refs):

```prisma
  mediaAssetsOwned    MediaAsset[] @relation("MediaAssetOwner")
  mediaAssetsUploaded MediaAsset[] @relation("MediaAssetUploader")
```

In `model Course`, add:

```prisma
  mediaAssets MediaAsset[]
```

- [ ] **Step 3: Hand-author the migration**

Create `prisma/migrations/20260717000000_media_assets/migration.sql`:

```sql
-- Multimedia asset registry (D-198, phase 1). Additive: 3 enums + 1 table.
-- Records every uploaded video/audio/image so the /teach/multimedia manager can
-- list, show usage (computed live, not stored), delete and replace them.

-- CreateEnum
CREATE TYPE "littlehouse"."MediaKind" AS ENUM ('VIDEO', 'AUDIO', 'IMAGE');
CREATE TYPE "littlehouse"."MediaProvider" AS ENUM ('BUNNY', 'R2', 'CLOUDINARY');
CREATE TYPE "littlehouse"."MediaStatus" AS ENUM ('UPLOADING', 'READY', 'FAILED');

-- CreateTable
CREATE TABLE "littlehouse"."media_assets" (
    "id" TEXT NOT NULL,
    "kind" "littlehouse"."MediaKind" NOT NULL,
    "provider" "littlehouse"."MediaProvider" NOT NULL,
    "status" "littlehouse"."MediaStatus" NOT NULL DEFAULT 'UPLOADING',
    "bunnyVideoId" TEXT,
    "url" TEXT,
    "providerKey" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "sizeBytes" INTEGER,
    "durationSec" INTEGER,
    "width" INTEGER,
    "height" INTEGER,
    "ownerId" TEXT,
    "uploadedById" TEXT,
    "courseId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_bunnyVideoId_key" ON "littlehouse"."media_assets"("bunnyVideoId");
CREATE UNIQUE INDEX "media_assets_url_key" ON "littlehouse"."media_assets"("url");
CREATE INDEX "media_assets_ownerId_kind_idx" ON "littlehouse"."media_assets"("ownerId", "kind");
CREATE INDEX "media_assets_courseId_idx" ON "littlehouse"."media_assets"("courseId");

-- AddForeignKey
ALTER TABLE "littlehouse"."media_assets" ADD CONSTRAINT "media_assets_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "littlehouse"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."media_assets" ADD CONSTRAINT "media_assets_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "littlehouse"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."media_assets" ADD CONSTRAINT "media_assets_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
```

Note: verify the `users` / `courses` table names against `@@map` in the schema before applying (they map to `users`/`courses`). If a table name differs, match it.

- [ ] **Step 4: Apply the migration + regenerate the client**

Run:

```bash
npm run db:migrate:deploy
npm run db:generate
```

Expected: migration applies clean; client regenerates with `MediaAsset` available.

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors (the model + relations compile).

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260717000000_media_assets
git commit -m "feat(media): MediaAsset registry model + migration (D-198)"
```

---

## Task 2: `storage_max_mb` feature + quota plumbing constants

**Files:**

- Modify: `src/configs/features.ts`
- Modify: `prisma/seed-content/plans.ts`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Interfaces:**

- Produces: `FEATURES.STORAGE_MAX_MB === "storage_max_mb"`, resolvable via `getLimitForTier(tier, "storage_max_mb")`.

- [ ] **Step 1: Add the registry entry**

In `src/configs/features.ts`, inside `FEATURE_REGISTRY`, after `video_upload_max_resolution`:

```ts
  // Total storage (MB) a teacher's uploaded media (video+audio+image) may occupy
  // across Bunny/R2/Cloudinary (D-198). Summed from MediaAsset.sizeBytes on the
  // OWNER's tier; enforced at every upload route. free 200 / premium 5000 / ultra 50000.
  storage_max_mb: {
    key: "storage_max_mb",
    type: "number",
    default: 200,
    unit: "MB",
    category: FeatureCategory.Authoring,
  },
```

Note: `default` MUST equal the free value (200) — the registry contract in the file header.

- [ ] **Step 2: Add the seed feature + matrix cells**

In `prisma/seed-content/plans.ts`, append to `SEED_FEATURES` (after `video_upload_max_resolution`, bump `order` to 28):

```ts
  {
    key: "storage_max_mb",
    name: "Tổng dung lượng lưu trữ media",
    category: "Soạn thảo",
    icon: "CloudOutlined",
    order: 28,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "MB",
  },
```

In `SEED_MATRIX`, add a cell to each plan (next to `video_upload_max_mb`):

```ts
// free:
    storage_max_mb: { enabled: true, value: "200" },
// premium:
    storage_max_mb: { enabled: true, value: "5000" },
// ultra:
    storage_max_mb: { enabled: true, value: "50000" },
```

- [ ] **Step 3: Add the i18n feature name**

In `src/i18n/messages/vi.ts`, under `features.names`:

```ts
      storage_max_mb: "Tổng dung lượng lưu trữ media",
```

In `src/i18n/messages/en.ts`, under `features.names`:

```ts
      storage_max_mb: "Total media storage",
```

(If `features.names` does not carry the other upload keys, place this next to wherever `video_upload_max_mb` appears; match the existing structure.)

- [ ] **Step 4: Run the feature-sync guard**

Run: `npm run test:features`
Expected: `✓ feature registry ↔ seed in sync (30 features).` (29 before + 1).

- [ ] **Step 5: Reseed the matrix values (local DB)**

Run: `npm run db:seed`
Expected: completes; `storage_max_mb` rows + per-plan values written.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/configs/features.ts prisma/seed-content/plans.ts src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/configs/features.ts prisma/seed-content/plans.ts src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(media): storage_max_mb quota feature (free 200 / premium 5000 / ultra 50000)"
```

---

## Task 3: Register an asset at every upload

**Files:**

- Create: `src/lib/media-assets.ts`
- Create: `src/lib/media-assets.test.ts`
- Modify: `src/app/api/media/video/create/route.ts`
- Modify: `src/app/api/media/video/[id]/status/route.ts`
- Modify: `src/app/api/media/audio-upload-url/route.ts`
- Modify: `src/app/api/media/upload-image/route.ts`

**Interfaces:**

- Produces: `createMediaAsset(input): Promise<{ id: string }>`, `completeMediaAsset(bunnyVideoId, patch): Promise<void>`, `resolveOwnerId(user, courseId): Promise<string>`. Consumed by the upload routes and Task 5's quota gate.

- [ ] **Step 1: Write the failing lib test**

Create `src/lib/media-assets.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { createMediaAsset, completeMediaAsset, resolveOwnerId } from "./media-assets";

beforeEach(resetPrismaMock);

describe("resolveOwnerId", () => {
  it("uses the course owner for a course-scoped upload", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "owner-1" });
    expect(await resolveOwnerId({ id: "u2", role: "teacher" } as never, "c1")).toBe("owner-1");
  });

  it("falls back to the actor when there is no course", async () => {
    expect(await resolveOwnerId({ id: "u2", role: "teacher" } as never, null)).toBe("u2");
  });
});

describe("createMediaAsset", () => {
  it("creates an UPLOADING video asset owned by the course owner", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "owner-1" });
    prismaMock.mediaAsset.create.mockResolvedValue({ id: "m1" });

    const out = await createMediaAsset({
      kind: "VIDEO",
      provider: "BUNNY",
      bunnyVideoId: "g",
      name: "clip.mp4",
      sizeBytes: 1024,
      actor: { id: "u2", role: "teacher" } as never,
      courseId: "c1",
    });

    expect(out.id).toBe("m1");
    expect(prismaMock.mediaAsset.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          kind: "VIDEO",
          provider: "BUNNY",
          status: "UPLOADING",
          bunnyVideoId: "g",
          ownerId: "owner-1",
          uploadedById: "u2",
          courseId: "c1",
        }),
      }),
    );
  });
});

describe("completeMediaAsset", () => {
  it("marks a video READY with its encoded duration, keyed by bunnyVideoId", async () => {
    prismaMock.mediaAsset.updateMany.mockResolvedValue({ count: 1 });
    await completeMediaAsset("g", { durationSec: 250 });
    expect(prismaMock.mediaAsset.updateMany).toHaveBeenCalledWith({
      where: { bunnyVideoId: "g" },
      data: { status: "READY", durationSec: 250 },
    });
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/lib/media-assets.test.ts`
Expected: FAIL — module not found / functions undefined.

- [ ] **Step 3: Implement `src/lib/media-assets.ts`**

```ts
import "server-only";
import type { AuthUser } from "@/lib/auth";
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
  const asset = await prisma.mediaAsset.create({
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

/** Mark a video asset READY (or with any patch) once Bunny finishes encoding. */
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
```

- [ ] **Step 4: Run the lib test**

Run: `npx vitest run src/lib/media-assets.test.ts`
Expected: PASS.

- [ ] **Step 5: Wire the video create route**

In `src/app/api/media/video/create/route.ts`, after `const { videoId, libraryId } = await createBunnyVideo(title);` and before the return, register the asset. Add the import `import { createMediaAsset } from "@/lib/media-assets";` and:

```ts
const { videoId, libraryId } = await createBunnyVideo(title);
const { signature, expiration } = signTusUpload(videoId);
await createMediaAsset({
  kind: "VIDEO",
  provider: "BUNNY",
  bunnyVideoId: videoId,
  url: bunnyHlsUrl(videoId),
  name: title,
  sizeBytes: size,
  status: "UPLOADING",
  actor: user,
  courseId: courseId ?? null,
});
return jsonOk({ videoId, libraryId, signature, expiration, hlsUrl: bunnyHlsUrl(videoId) });
```

- [ ] **Step 6: Complete the asset on encode finish**

In `src/app/api/media/video/[id]/status/route.ts`, after computing `finished`, mark the asset READY. Add `import { completeMediaAsset } from "@/lib/media-assets";` and, right before the return:

```ts
const { status, length } = await getBunnyVideoStatus(id);
if (status === 4) await completeMediaAsset(id, { durationSec: length > 0 ? length : null });
else if (status === 5) await completeMediaAsset(id, { status: "FAILED" });
return jsonOk({ status, finished: status === 4, failed: status === 5, durationSec: length });
```

(This route also gains owner-scoping in the QA plan's Task 6 / D-199 — leave that for then; here only the completion write is added.)

- [ ] **Step 7: Wire the audio route**

In `src/app/api/media/audio-upload-url/route.ts`, after `const uploadUrl = await presignAudioPut(...)`, register the asset. Add `import { createMediaAsset } from "@/lib/media-assets";`, capture `fileName` from the body (already parsed), and:

```ts
const key = buildAudioKey({ courseId: courseId ?? undefined, userId: user.id, ext });
const uploadUrl = await presignAudioPut(key, contentType);
const publicUrl = publicUrlFor(key);
await createMediaAsset({
  kind: "AUDIO",
  provider: "R2",
  url: publicUrl,
  providerKey: key,
  name: fileName,
  sizeBytes: size,
  status: "UPLOADING",
  actor: user,
  courseId: courseId ?? null,
});
return jsonOk({ uploadUrl, publicUrl, key });
```

Audio has no separate "finished" callback; leaving it `UPLOADING` is acceptable for Phase 1 (the client PUTs directly to R2). The manager shows it and it counts toward quota. A follow-up "confirm" ping is out of scope.

- [ ] **Step 8: Wire the image route**

In `src/app/api/media/upload-image/route.ts`, after the Cloudinary upload, register a READY asset. Add `import { createMediaAsset } from "@/lib/media-assets";` and:

```ts
await createMediaAsset({
  kind: "IMAGE",
  provider: "CLOUDINARY",
  url: result.secure_url,
  providerKey: result.public_id,
  name: file.name,
  sizeBytes: file.size,
  width: result.width,
  height: result.height,
  status: "READY",
  actor: user,
  courseId: null,
});
return jsonOk({
  url: result.secure_url,
  publicId: result.public_id,
  width: result.width,
  height: result.height,
});
```

(Image has no `courseId` today — spec §5 "Known gap"; owner = uploader. Do not invent one.)

- [ ] **Step 9: Update the affected route tests**

Each modified route has a `route.test.ts` that mocks `@/lib/prisma` and the provider helpers. Add `vi.mock("@/lib/media-assets", () => ({ createMediaAsset: vi.fn().mockResolvedValue({ id: "m1" }), completeMediaAsset: vi.fn(), resolveOwnerId: vi.fn() }));` to each of the four, so existing assertions still pass. Then run:

```bash
npx vitest run src/app/api/media/video/create/route.test.ts "src/app/api/media/video/[id]/status/route.test.ts" src/app/api/media/audio-upload-url/route.test.ts src/app/api/media/upload-image/route.test.ts src/lib/media-assets.test.ts
```

Expected: PASS across all five.

- [ ] **Step 10: Commit**

```bash
npx prettier --write src/lib/media-assets.ts src/lib/media-assets.test.ts src/app/api/media/video/create/route.ts "src/app/api/media/video/[id]/status/route.ts" src/app/api/media/audio-upload-url/route.ts src/app/api/media/upload-image/route.ts
git add src/lib/media-assets.ts src/lib/media-assets.test.ts src/app/api/media/
git commit -m "feat(media): register a MediaAsset at every upload"
```

---

## Task 4: Computed usage core (`src/lib/media-usage.ts`)

**Files:**

- Create: `src/lib/media-usage.ts`
- Create: `src/lib/media-usage.test.ts`

**Interfaces:**

- Consumes: nothing from other tasks.
- Produces: `countUsage(assets: UsageAsset[]): Promise<Map<string, number>>` and `findUsage(asset: UsageAsset): Promise<UsageRef[]>`. `UsageAsset = { id: string; kind: "VIDEO"|"AUDIO"|"IMAGE"; bunnyVideoId: string|null; url: string|null }`; `UsageRef = { kind: "lesson"|"question"; lessonId?: string; lessonTitle?: string; courseId?: string; courseSlug?: string; label: string }`. Consumed by Tasks 6 and 7.

- [ ] **Step 1: Write the failing test**

Create `src/lib/media-usage.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { countUsage, findUsage } from "./media-usage";

beforeEach(resetPrismaMock);

describe("countUsage", () => {
  it("counts a video by matching lessons on bunnyVideoId", async () => {
    prismaMock.lesson.groupBy.mockResolvedValue([{ bunnyVideoId: "g", _count: { _all: 3 } }]);
    const map = await countUsage([{ id: "m1", kind: "VIDEO", bunnyVideoId: "g", url: null }]);
    expect(map.get("m1")).toBe(3);
  });

  it("sums an audio across lesson + question + bank references", async () => {
    // Lesson.audioUrl → 1, Question.mediaUrl → 2, others → 0.
    prismaMock.lesson.groupBy.mockResolvedValue([{ audioUrl: "u", _count: { _all: 1 } }]);
    prismaMock.question.groupBy.mockResolvedValue([{ mediaUrl: "u", _count: { _all: 2 } }]);
    prismaMock.questionOption.groupBy.mockResolvedValue([]);
    prismaMock.bankQuestion.groupBy.mockResolvedValue([]);
    prismaMock.bankQuestionOption.groupBy.mockResolvedValue([]);
    const map = await countUsage([{ id: "a1", kind: "AUDIO", bunnyVideoId: null, url: "u" }]);
    expect(map.get("a1")).toBe(3);
  });

  it("never reports a count for an image (usage is unknown, spec §6)", async () => {
    const map = await countUsage([{ id: "i1", kind: "IMAGE", bunnyVideoId: null, url: "u" }]);
    expect(map.has("i1")).toBe(false);
  });
});

describe("findUsage", () => {
  it("lists the lessons a video is used in", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      { id: "l1", title: "Lesson 1", module: { course: { id: "c1", slug: "s1" } } },
    ]);
    const refs = await findUsage({ id: "m1", kind: "VIDEO", bunnyVideoId: "g", url: null });
    expect(refs).toEqual([
      {
        kind: "lesson",
        lessonId: "l1",
        lessonTitle: "Lesson 1",
        courseId: "c1",
        courseSlug: "s1",
        label: "Lesson 1",
      },
    ]);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/lib/media-usage.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/lib/media-usage.ts`**

```ts
import "server-only";
import { prisma } from "@/lib/prisma";

export interface UsageAsset {
  id: string;
  kind: "VIDEO" | "AUDIO" | "IMAGE";
  bunnyVideoId: string | null;
  url: string | null;
}

export interface UsageRef {
  kind: "lesson" | "question";
  lessonId?: string;
  lessonTitle?: string;
  courseId?: string;
  courseSlug?: string;
  label: string;
}

/**
 * How many lessons/questions reference each asset. Computed live from the
 * reference columns — never a stored count (spec §3). IMAGE is intentionally
 * absent from the result: an image can be embedded in block JSON that SQL can't
 * read, so "unused" would be a lie (spec §6).
 */
export async function countUsage(assets: UsageAsset[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();

  const videoIds = assets
    .filter((a) => a.kind === "VIDEO" && a.bunnyVideoId)
    .map((a) => a.bunnyVideoId!) as string[];
  const audioUrls = assets
    .filter((a) => a.kind === "AUDIO" && a.url)
    .map((a) => a.url!) as string[];

  if (videoIds.length) {
    const rows = await prisma.lesson.groupBy({
      by: ["bunnyVideoId"],
      where: { bunnyVideoId: { in: videoIds } },
      _count: { _all: true },
    });
    const byVideo = new Map(rows.map((r) => [r.bunnyVideoId as string, r._count._all]));
    for (const a of assets) {
      if (a.kind === "VIDEO" && a.bunnyVideoId) counts.set(a.id, byVideo.get(a.bunnyVideoId) ?? 0);
    }
  }

  if (audioUrls.length) {
    // Sum the five columns an audio URL can appear in.
    const [lesson, q, qo, bq, bqo] = await Promise.all([
      prisma.lesson.groupBy({
        by: ["audioUrl"],
        where: { audioUrl: { in: audioUrls } },
        _count: { _all: true },
      }),
      prisma.question.groupBy({
        by: ["mediaUrl"],
        where: { mediaUrl: { in: audioUrls } },
        _count: { _all: true },
      }),
      prisma.questionOption.groupBy({
        by: ["mediaUrl"],
        where: { mediaUrl: { in: audioUrls } },
        _count: { _all: true },
      }),
      prisma.bankQuestion.groupBy({
        by: ["mediaUrl"],
        where: { mediaUrl: { in: audioUrls } },
        _count: { _all: true },
      }),
      prisma.bankQuestionOption.groupBy({
        by: ["mediaUrl"],
        where: { mediaUrl: { in: audioUrls } },
        _count: { _all: true },
      }),
    ]);
    const tally = new Map<string, number>();
    const add = (rows: { _count: { _all: number } }[], keyField: string) => {
      for (const r of rows) {
        const key = (r as Record<string, unknown>)[keyField] as string | null;
        if (key) tally.set(key, (tally.get(key) ?? 0) + r._count._all);
      }
    };
    add(lesson, "audioUrl");
    add(q, "mediaUrl");
    add(qo, "mediaUrl");
    add(bq, "mediaUrl");
    add(bqo, "mediaUrl");
    for (const a of assets) {
      if (a.kind === "AUDIO" && a.url) counts.set(a.id, tally.get(a.url) ?? 0);
    }
  }

  return counts;
}

/** The specific lessons/questions one asset is used in (detail view). */
export async function findUsage(asset: UsageAsset): Promise<UsageRef[]> {
  if (asset.kind === "VIDEO" && asset.bunnyVideoId) {
    const lessons = await prisma.lesson.findMany({
      where: { bunnyVideoId: asset.bunnyVideoId },
      select: {
        id: true,
        title: true,
        module: { select: { course: { select: { id: true, slug: true } } } },
      },
    });
    return lessons.map((l) => ({
      kind: "lesson",
      lessonId: l.id,
      lessonTitle: l.title,
      courseId: l.module?.course?.id,
      courseSlug: l.module?.course?.slug,
      label: l.title,
    }));
  }
  if (asset.kind === "AUDIO" && asset.url) {
    const lessons = await prisma.lesson.findMany({
      where: { audioUrl: asset.url },
      select: {
        id: true,
        title: true,
        module: { select: { course: { select: { id: true, slug: true } } } },
      },
    });
    return lessons.map((l) => ({
      kind: "lesson",
      lessonId: l.id,
      lessonTitle: l.title,
      courseId: l.module?.course?.id,
      courseSlug: l.module?.course?.slug,
      label: l.title,
    }));
    // Question/bank references contribute to the count but are not individually
    // linkable in Phase 1 — the detail list shows lessons, which is the actionable set.
  }
  return [];
}
```

- [ ] **Step 4: Run the test**

Run: `npx vitest run src/lib/media-usage.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/media-usage.ts src/lib/media-usage.test.ts
git add src/lib/media-usage.ts src/lib/media-usage.test.ts
git commit -m "feat(media): computed usage core (no index table)"
```

---

## Task 5: Storage quota gate (`src/lib/media-storage.ts`)

**Files:**

- Create: `src/lib/media-storage.ts`
- Create: `src/lib/media-storage.test.ts`
- Modify: `src/app/api/media/video/create/route.ts`, `src/app/api/media/audio-upload-url/route.ts`, `src/app/api/media/upload-image/route.ts`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts` (only if a new error string is needed; the FEATURE_LOCKED upsell is client-side and already localized)

**Interfaces:**

- Consumes: `getLimitForTier` from `@/lib/entitlements`, `FeatureError` from wherever entitlements throws it.
- Produces: `assertStorageWithin(opts: { ownerId: string; ownerTier: string | null; addBytes: number }): Promise<void>` — throws `FeatureError("storage_max_mb", …)` when the sum would exceed the cap.

- [ ] **Step 1: Write the failing test**

Create `src/lib/media-storage.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/entitlements", () => ({ getLimitForTier: vi.fn() }));

import { assertStorageWithin } from "./media-storage";
import { getLimitForTier } from "@/lib/entitlements";

const mockedLimit = vi.mocked(getLimitForTier);
mockedLimit.mockResolvedValue(200); // 200 MB free cap

describe("assertStorageWithin", () => {
  it("allows an upload that fits under the cap", async () => {
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 100 * 1024 * 1024 } });
    await expect(
      assertStorageWithin({ ownerId: "o1", ownerTier: "free", addBytes: 50 * 1024 * 1024 }),
    ).resolves.toBeUndefined();
  });

  it("throws FeatureError when the sum would exceed the cap", async () => {
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 180 * 1024 * 1024 } });
    await expect(
      assertStorageWithin({ ownerId: "o1", ownerTier: "free", addBytes: 50 * 1024 * 1024 }),
    ).rejects.toMatchObject({ name: "FeatureError", feature: "storage_max_mb" });
  });
});
```

Note: `FeatureError` (verified in `src/lib/entitlements-core.ts`) has `name = "FeatureError"`, `status = 403`, `feature`, `requiredPlan`, `limit`, `current` — there is **no** `code` field on the instance. `FEATURE_LOCKED` is the envelope code `handleApiError` emits. This test also needs the catalog mocked — add `vi.mock("@/lib/entitlements-core", …)` returning a stub `resolveValue`/`resolveRequiredPlan` OR mock `getCatalog`; see Step 3.

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/lib/media-storage.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/lib/media-storage.ts`**

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import { getLimitForTier } from "@/lib/entitlements";
import { FeatureError } from "@/lib/entitlements-core";

/**
 * Total bytes an owner's media already occupies (excludes FAILED rows).
 */
export async function usedBytesForOwner(ownerId: string): Promise<number> {
  const agg = await prisma.mediaAsset.aggregate({
    where: { ownerId, status: { not: "FAILED" } },
    _sum: { sizeBytes: true },
  });
  return agg._sum.sizeBytes ?? 0;
}

/**
 * Throw FeatureError (→ FEATURE_LOCKED upsell via handleApiError) when adding
 * `addBytes` would push the owner over their storage_max_mb cap. A byte-sum vs
 * cap, not the count-based requireWithin. `requiredPlan` is left null — the
 * upsell keys off `code`/`feature`, and storage isn't a single "unlock at plan X".
 */
export async function assertStorageWithin(opts: {
  ownerId: string;
  ownerTier: string | null;
  addBytes: number;
}): Promise<void> {
  const capMb = await getLimitForTier(opts.ownerTier, "storage_max_mb");
  const capBytes = capMb * 1024 * 1024;
  const used = await usedBytesForOwner(opts.ownerId);
  if (used + opts.addBytes > capBytes) {
    throw new FeatureError("storage_max_mb", null, {
      message: "Storage limit reached",
      limit: capMb,
      current: Math.round(used / (1024 * 1024)),
    });
  }
}
```

`FeatureError` signature (verified): `new FeatureError(feature, requiredPlan: {key,name}|null, details?: {message,limit,current})`.

- [ ] **Step 4: Run the test**

Run: `npx vitest run src/lib/media-storage.test.ts`
Expected: PASS.

- [ ] **Step 5: Gate the three upload routes**

In each upload route, before creating the Bunny video / presigning / uploading to Cloudinary, resolve the owner + tier and call the gate. For **video** (`video/create`), which already loads the course owner's tier for the resolution gate, reuse that `tier`:

```ts
// (admin bypasses; free video cap is 0 so this path only runs for paid tiers)
if (user.role !== "admin") {
  const ownerId = await resolveOwnerId(user, courseId ?? null);
  await assertStorageWithin({ ownerId, ownerTier: tier, addBytes: size });
}
```

For **audio** (`audio-upload-url`), it already resolves `capMb` from the owner tier — capture that tier and gate similarly (owner = course owner or actor). For **image** (`upload-image`), owner = actor; resolve the actor's tier via `getLimitForTier(user.tier, ...)` inside `assertStorageWithin` (pass `ownerTier: user.tier ?? null`).

Add imports `import { assertStorageWithin } from "@/lib/media-storage";` and `import { resolveOwnerId } from "@/lib/media-assets";` where needed. `handleApiError` already maps `FeatureError` → the FEATURE_LOCKED envelope, so no route-body change beyond the throw.

- [ ] **Step 6: Update the route tests**

Add `vi.mock("@/lib/media-storage", () => ({ assertStorageWithin: vi.fn() }));` to the three upload route tests so the gate is a no-op there (quota behaviour is unit-tested in `media-storage.test.ts`). Run:

```bash
npx vitest run src/app/api/media/video/create/route.test.ts src/app/api/media/audio-upload-url/route.test.ts src/app/api/media/upload-image/route.test.ts src/lib/media-storage.test.ts
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/lib/media-storage.ts src/lib/media-storage.test.ts src/app/api/media/video/create/route.ts src/app/api/media/audio-upload-url/route.ts src/app/api/media/upload-image/route.ts
git add src/lib/media-storage.ts src/lib/media-storage.test.ts src/app/api/media/
git commit -m "feat(media): enforce storage_max_mb on every upload (owner tier, admin bypass)"
```

---

## Task 6: `GET /api/media/assets` — the list

**Files:**

- Create: `src/app/api/media/assets/route.ts`
- Create: `src/app/api/media/assets/route.test.ts`

**Interfaces:**

- Consumes: `countUsage` (Task 4).
- Produces: `GET /api/media/assets?kind&courseId&q&unusedOnly&status&page` → `jsonOk({ assets: AssetRow[], total, usedBytes })`. `AssetRow` includes `usedCount: number | null` (null for images). Consumed by Tasks 9, 10.

- [ ] **Step 1: Write the failing test**

Create `src/app/api/media/assets/route.test.ts`:

```ts
import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", () => ({ requireAuth: vi.fn() }));
vi.mock("@/lib/media-usage", () => ({
  countUsage: vi.fn().mockResolvedValue(new Map([["m1", 3]])),
}));
vi.mock("@/utils/bunny-stream", () => ({ bunnySignedThumbUrl: (id: string) => `thumb:${id}` }));

import { GET } from "./route";
import { requireAuth } from "@/lib/auth";

const mockedAuth = vi.mocked(requireAuth);

function makeReq(url = "http://x/api/media/assets"): NextRequest {
  return { headers: new Headers(), nextUrl: new URL(url), url } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedAuth.mockResolvedValue({ id: "u1", role: "teacher" } as never);
  prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 1024 } });
});

describe("GET /api/media/assets", () => {
  it("scopes a teacher to their own assets and attaches usage counts", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([
      {
        id: "m1",
        kind: "VIDEO",
        bunnyVideoId: "g",
        url: null,
        name: "Clip",
        sizeBytes: 1024,
        provider: "BUNNY",
      },
    ]);
    prismaMock.mediaAsset.count.mockResolvedValue(1);

    const res = await GET(makeReq());
    const json = await res.json();

    expect(prismaMock.mediaAsset.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ ownerId: "u1" }) }),
    );
    expect(json.data.assets[0].usedCount).toBe(3);
  });

  it("lets an admin see every asset (no owner filter)", async () => {
    mockedAuth.mockResolvedValue({ id: "a1", role: "admin" } as never);
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);

    await GET(makeReq());

    const arg = prismaMock.mediaAsset.findMany.mock.calls[0][0];
    expect(arg.where.ownerId).toBeUndefined();
  });

  it("refuses a student", async () => {
    mockedAuth.mockResolvedValue({ id: "s1", role: "student" } as never);
    const res = await GET(makeReq());
    expect(res.status).toBe(403);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/app/api/media/assets/route.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/app/api/media/assets/route.ts`**

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { countUsage } from "@/lib/media-usage";
import { bunnySignedThumbUrl } from "@/utils/bunny-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 24;

// GET /api/media/assets — the multimedia manager's list. Teachers see only their
// own assets; admin sees everything (D-196). Usage is computed live (spec §3/§6).
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");

    const sp = req.nextUrl.searchParams;
    const kind = sp.get("kind");
    const courseId = sp.get("courseId");
    const q = sp.get("q")?.trim();
    const status = sp.get("status");
    const unusedOnly = sp.get("unusedOnly") === "1";
    const page = Math.max(1, Number(sp.get("page") ?? "1") || 1);

    const where: Record<string, unknown> = {};
    if (user.role !== "admin") where.ownerId = user.id;
    if (kind) where.kind = kind;
    if (courseId) where.courseId = courseId;
    if (status) where.status = status;
    if (q) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
      ];
    }

    const [rows, total, storageAgg] = await Promise.all([
      prisma.mediaAsset.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true,
          kind: true,
          provider: true,
          status: true,
          bunnyVideoId: true,
          url: true,
          name: true,
          description: true,
          sizeBytes: true,
          durationSec: true,
          width: true,
          height: true,
          ownerId: true,
          courseId: true,
          updatedAt: true,
          createdAt: true,
        },
      }),
      prisma.mediaAsset.count({ where }),
      prisma.mediaAsset.aggregate({
        where: user.role === "admin" ? {} : { ownerId: user.id, status: { not: "FAILED" } },
        _sum: { sizeBytes: true },
      }),
    ]);

    const usage = await countUsage(
      rows.map((r) => ({ id: r.id, kind: r.kind, bunnyVideoId: r.bunnyVideoId, url: r.url })),
    );

    const assets = rows.map((r) => ({
      ...r,
      updatedAt: r.updatedAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
      thumbnailUrl:
        r.kind === "VIDEO" && r.bunnyVideoId ? bunnySignedThumbUrl(r.bunnyVideoId) : null,
      // null = unknown (image); a number = the live count.
      usedCount: r.kind === "IMAGE" ? null : (usage.get(r.id) ?? 0),
    }));

    return jsonOk({
      assets,
      total,
      page,
      pageSize: PAGE_SIZE,
      usedBytes: storageAgg._sum.sizeBytes ?? 0,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/media/assets");
  }
}
```

Apply the `unusedOnly` filter after usage is computed (filter `assets` where `usedCount === 0`); note that shrinks the page — acceptable for Phase 1 (documented). If a cleaner behaviour is wanted, leave a comment; do not over-build.

- [ ] **Step 4: Run the test**

Run: `npx vitest run src/app/api/media/assets/route.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/api/media/assets/route.ts src/app/api/media/assets/route.test.ts
git add src/app/api/media/assets/route.ts src/app/api/media/assets/route.test.ts
git commit -m "feat(media): GET /api/media/assets list with computed usage"
```

---

## Task 7: `GET`/`PATCH`/`DELETE /api/media/assets/[id]`

**Files:**

- Create: `src/app/api/media/assets/[id]/route.ts`
- Create: `src/app/api/media/assets/[id]/route.test.ts`
- Modify: `src/configs/admin-audit-actions.ts` (register `media_asset` resource + `media_asset.delete` action — `logAdminAction` won't compile otherwise)
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts` (delete-blocked + image-unknown warnings + the `/admin/audits` action label)

**Interfaces:**

- Consumes: `findUsage`, `countUsage` (Task 4); `deleteBunnyVideo`, `deleteObject`, Cloudinary `destroy`.
- Produces: `GET` (detail + `usage: UsageRef[]`), `PATCH` ({name?, description?}), `DELETE` (?force=1).

- [ ] **Step 1: Write the failing tests**

Create `src/app/api/media/assets/[id]/route.test.ts` covering: teacher edits own name/desc; teacher blocked from another owner's asset (403/404); DELETE blocked with 409 + usage list when in use; admin force-delete clears references + audits; provider cleanup called by kind. Use the `prismaMock` pattern; mock `@/lib/media-usage`, `@/utils/bunny-stream`, `@/utils/cloudflare-bucket`, and the Cloudinary module.

```ts
import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", () => ({ requireAuth: vi.fn() }));
vi.mock("@/lib/media-usage", () => ({
  countUsage: vi.fn(),
  findUsage: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/utils/bunny-stream", () => ({ deleteBunnyVideo: vi.fn() }));
vi.mock("@/utils/cloudflare-bucket", () => ({ deleteObject: vi.fn() }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { GET, PATCH, DELETE } from "./route";
import { requireAuth } from "@/lib/auth";
import { countUsage } from "@/lib/media-usage";
import { deleteBunnyVideo } from "@/utils/bunny-stream";
import { logAdminAction } from "@/lib/admin-audit";

const mockedAuth = vi.mocked(requireAuth);
const mockedCount = vi.mocked(countUsage);
const params = { params: Promise.resolve({ id: "m1" }) };
function makeReq(body?: unknown, url = "http://x/api/media/assets/m1"): NextRequest {
  return {
    headers: new Headers(),
    json: async () => body,
    nextUrl: new URL(url),
    url,
  } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedAuth.mockResolvedValue({ id: "u1", role: "teacher", email: "t@x.com" } as never);
});

describe("PATCH /api/media/assets/[id]", () => {
  it("edits name/description on the teacher's own asset", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ id: "m1", ownerId: "u1" });
    prismaMock.mediaAsset.update.mockResolvedValue({ id: "m1", name: "New" });
    const res = await PATCH(makeReq({ name: "New" }), params);
    expect(res.status).toBe(200);
  });

  it("refuses another teacher's asset", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ id: "m1", ownerId: "other" });
    const res = await PATCH(makeReq({ name: "New" }), params);
    expect(res.status).toBe(403);
  });
});

describe("DELETE /api/media/assets/[id]", () => {
  it("blocks a teacher with 409 when the asset is in use", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      ownerId: "u1",
      kind: "VIDEO",
      bunnyVideoId: "g",
      provider: "BUNNY",
    });
    mockedCount.mockResolvedValue(new Map([["m1", 2]]));
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(409);
  });

  it("deletes an unused video and cleans up Bunny", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      ownerId: "u1",
      kind: "VIDEO",
      bunnyVideoId: "g",
      provider: "BUNNY",
      providerKey: null,
    });
    mockedCount.mockResolvedValue(new Map([["m1", 0]]));
    prismaMock.mediaAsset.delete.mockResolvedValue({ id: "m1" });
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect(deleteBunnyVideo).toHaveBeenCalledWith("g");
  });

  it("lets an admin force-delete an in-use asset and clear references", async () => {
    mockedAuth.mockResolvedValue({ id: "a1", role: "admin", email: "a@x.com" } as never);
    prismaMock.mediaAsset.findUnique.mockResolvedValue({
      id: "m1",
      name: "Clip",
      ownerId: "u1",
      kind: "VIDEO",
      bunnyVideoId: "g",
      url: null,
      provider: "BUNNY",
      providerKey: null,
    });
    mockedCount.mockResolvedValue(new Map([["m1", 2]]));
    prismaMock.mediaAsset.delete.mockResolvedValue({ id: "m1" });
    const res = await DELETE(makeReq(undefined, "http://x/api/media/assets/m1?force=1"), params);
    expect(res.status).toBe(200);
    expect(prismaMock.lesson.updateMany).toHaveBeenCalled(); // references cleared
    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: "media_asset.delete", resource: "media_asset" }),
    );
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run "src/app/api/media/assets/[id]/route.test.ts"`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the route**

First register the audit vocabulary in `src/configs/admin-audit-actions.ts`: add `"media_asset.delete"` to `ADMIN_AUDIT_ACTIONS` (keep alphabetical) and `"media_asset"` to `ADMIN_AUDIT_RESOURCES`. Add the label i18n `admin.audits.actionLabels.media_asset_delete` (vi/en) — `actionLabelKey("media_asset.delete") === "media_asset_delete"`.

Implement `GET` (detail + `findUsage`), `PATCH` (zod `{ name?: string.min(1).max(300), description?: string.max(2000).nullable() }`, owner-or-admin), `DELETE` (owner-or-admin; block with 409 + `findUsage` payload when `usedCount>0` and not `force`; on force by admin, clear references by kind + delete row in a `$transaction`, then log via `logAdminAction`; best-effort provider cleanup by `provider`). Owner scoping: load `ownerId`; `if (user.role !== "admin" && asset.ownerId !== user.id) return 404`.

Reference-clearing + delete transaction (the audit log is written **after** commit — `logAdminAction` is best-effort and catches its own errors, so it must not sit inside the transaction):

```ts
await prisma.$transaction(async (tx) => {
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
  await tx.mediaAsset.delete({ where: { id: asset.id } });
});
// After commit (best-effort, never fails the request):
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
```

For the image provider cleanup, configure Cloudinary inline exactly as `upload-image/route.ts` does and call `cloudinary.uploader.destroy(asset.providerKey)`. The test mocks `logAdminAction` from `@/lib/admin-audit`; `requireAuth`'s user must carry `email` (the mock returns `{ id, role, email }`).

- [ ] **Step 4: Add i18n strings**

`src/i18n/messages/vi.ts` + `en.ts`, under a new `teach.media` group (created here, extended in Tasks 10/11):

```ts
// vi
    media: {
      deleteBlocked: "Không thể xoá: tệp đang được dùng trong {count} bài học.",
      deleteImageUnknown: "Không kiểm tra được tệp ảnh có đang dùng trong nội dung bài giảng hay không. Bạn vẫn muốn xoá?",
    },
```

```ts
// en
    media: {
      deleteBlocked: "Can't delete: this file is used in {count} lesson(s).",
      deleteImageUnknown: "We can't check whether this image is used inside lesson content. Delete anyway?",
    },
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run "src/app/api/media/assets/[id]/route.test.ts"`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
npx prettier --write "src/app/api/media/assets/[id]/route.ts" "src/app/api/media/assets/[id]/route.test.ts" src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add "src/app/api/media/assets/[id]" src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(media): asset detail/edit/delete (teacher blocked in-use, admin force+audit)"
```

---

## Task 8: `POST /api/media/assets/[id]/replace`

**Files:**

- Create: `src/app/api/media/assets/[id]/replace/route.ts`
- Create: `src/app/api/media/assets/[id]/replace/route.test.ts`

**Interfaces:**

- Consumes: `deleteBunnyVideo`, `deleteObject`.
- Produces: `POST { newAssetId }` → re-points references, absorbs the new asset's bits into the existing row, deletes old bits. Consumed by Task 11's replace UI.

- [ ] **Step 1: Write the failing test**

Create `src/app/api/media/assets/[id]/replace/route.test.ts`. Cover: rejects mismatched kinds; rejects IMAGE; re-points references then deletes B then copies B's fields onto A (assert the order via call order); owner-or-admin scoping.

```ts
import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", () => ({ requireAuth: vi.fn() }));
vi.mock("@/utils/bunny-stream", () => ({ deleteBunnyVideo: vi.fn() }));
vi.mock("@/utils/cloudflare-bucket", () => ({ deleteObject: vi.fn() }));

import { POST } from "./route";
import { requireAuth } from "@/lib/auth";

const mockedAuth = vi.mocked(requireAuth);
const params = { params: Promise.resolve({ id: "A" }) };
function makeReq(body: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedAuth.mockResolvedValue({ id: "u1", role: "teacher" } as never);
});

describe("POST /api/media/assets/[id]/replace", () => {
  it("re-points references, deletes B, then copies B's bits onto A", async () => {
    prismaMock.mediaAsset.findUnique
      .mockResolvedValueOnce({
        id: "A",
        ownerId: "u1",
        kind: "VIDEO",
        bunnyVideoId: "old",
        url: "urlOld",
        providerKey: null,
        provider: "BUNNY",
      })
      .mockResolvedValueOnce({
        id: "B",
        ownerId: "u1",
        kind: "VIDEO",
        status: "READY",
        bunnyVideoId: "new",
        url: "urlNew",
        providerKey: null,
        sizeBytes: 9,
        durationSec: 12,
        provider: "BUNNY",
      });

    const res = await POST(makeReq({ newAssetId: "B" }), params);
    expect(res.status).toBe(200);
    expect(prismaMock.lesson.updateMany).toHaveBeenCalledWith({
      where: { bunnyVideoId: "old" },
      data: { bunnyVideoId: "new", videoUrl: "urlNew" },
    });
    expect(prismaMock.mediaAsset.delete).toHaveBeenCalledWith({ where: { id: "B" } });
    expect(prismaMock.mediaAsset.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "A" },
        data: expect.objectContaining({ bunnyVideoId: "new" }),
      }),
    );
  });

  it("rejects an IMAGE replace (Phase 2)", async () => {
    prismaMock.mediaAsset.findUnique
      .mockResolvedValueOnce({ id: "A", ownerId: "u1", kind: "IMAGE" })
      .mockResolvedValueOnce({ id: "B", ownerId: "u1", kind: "IMAGE", status: "READY" });
    const res = await POST(makeReq({ newAssetId: "B" }), params);
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run "src/app/api/media/assets/[id]/replace/route.test.ts"`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement** following spec §8's exact order (validate → re-point → delete B → copy onto A, inside `$transaction`; then best-effort delete A's old bits). Zod body `{ newAssetId: z.string().min(1) }`. Reject `kind === "IMAGE"` (400). Owner-or-admin on **both** A and B.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run "src/app/api/media/assets/[id]/replace/route.test.ts"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/media/assets/[id]/replace/route.ts" "src/app/api/media/assets/[id]/replace/route.test.ts"
git add "src/app/api/media/assets/[id]/replace"
git commit -m "feat(media): replace an asset's file, re-pointing every reference in one txn"
```

---

## Task 9: Point the reuse picker at the registry; delete the old library route

**Files:**

- Delete: `src/app/api/media/video/library/route.ts`, `src/app/api/media/video/library/route.test.ts`
- Modify: `src/components/Media/VideoLibraryPicker.tsx`

**Interfaces:**

- Consumes: `GET /api/media/assets?kind=VIDEO&status=READY` (Task 6).

- [ ] **Step 1: Repoint the picker fetch + shape**

In `src/components/Media/VideoLibraryPicker.tsx`, change the fetch to `/api/media/assets?kind=VIDEO&status=READY` and read `json.data.assets`. Map each asset to the grid's needs: `bunnyVideoId`, `url`, `title` = `name`, `courseTitle` (from a `courseId` lookup is out of scope — show `name` only, or keep `courseTitle` empty), `thumbnailUrl`. Drop any `durationMinutes` usage (the QA D-199 fix removes it; the asset has real `durationSec` if needed later). The `onPick` payload stays `{ bunnyVideoId, url }`.

- [ ] **Step 2: Delete the old route + its test**

```bash
git rm src/app/api/media/video/library/route.ts src/app/api/media/video/library/route.test.ts
```

- [ ] **Step 3: Verify nothing else imports the old route**

Run: `npx grep -rn "media/video/library" src` (or the Grep tool). Expected: no references except the picker you just changed. Fix any stragglers.

- [ ] **Step 4: Typecheck + the picker's own test if present**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/components/Media/VideoLibraryPicker.tsx
git add src/components/Media/VideoLibraryPicker.tsx src/app/api/media/video/library
git commit -m "refactor(media): reuse picker reads the asset registry; drop the lesson-scan library route"
```

---

## Task 10: `/teach/multimedia` page + nav + list table

**Files:**

- Create: `src/app/teach/multimedia/page.tsx`
- Create: `src/app/teach/multimedia/MediaManager.tsx`
- Create: `src/app/teach/multimedia/MediaManager.test.tsx`
- Modify: `src/app/teach/components/TeachNav.tsx`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Interfaces:**

- Consumes: `GET /api/media/assets` (Task 6).
- Produces: the client `MediaManager` (list + filters + storage bar), extended by Task 11.

- [ ] **Step 1: Add nav + i18n**

`TeachNav.tsx`: add an item `{ href: "/teach/multimedia", label: t("teach.nav.media"), icon: <ImageIcon size={ICON_SIZE} /> }` (import an existing icon; `ImageIcon` exists in `@/components/icons`). Add i18n under `teach.nav.media` (vi `"Thư viện media"` / en `"Media library"`) and the manager strings under `teach.media` (title, subtitle, columns, filters, storage bar `"Đã dùng {used} / {cap}"`, empty state). Both catalogs.

- [ ] **Step 2: Write the failing component test**

Create `src/app/teach/multimedia/MediaManager.test.tsx` following `BankManager.test.tsx`: mock `fetch` to return two assets (one video `usedCount: 2`, one image `usedCount: null`), assert the table renders both, the "in use" chip shows `2 bài` for the video and `Không xác định` for the image, and the storage bar renders. Mock `useTranslation` via `renderWithProviders`.

- [ ] **Step 3: Run to verify it fails**

Run: `npx vitest run src/app/teach/multimedia/MediaManager.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 4: Implement the page shell**

`page.tsx` (server): `runtime="nodejs"`, guard with `getCurrentUser` (redirect/notFound for students), render `<MediaManager />`. Follow the pattern of `src/app/teach/students/page.tsx` (or `/teach/questions`).

- [ ] **Step 5: Implement `MediaManager.tsx` (list only)**

Client component on the D-189/190/191 standard: `PageContainer tier="wide"` + `PageHeader` (title/subtitle + storage bar in a slot) + `ModernPanel` (`title`, `count`, `toolbar` slot with search + kind filter + unused-only) + `<ModernTable flush>` with the columns from spec §9 (preview, name+desc, kind chip, size, duration, in-use chip, updated, actions). Client-state fetch→filter loop like `BankManager`. Row click opens the detail drawer (Task 11). Format bytes with a small `formatBytes` helper; duration with the existing `formatDuration` pattern.

- [ ] **Step 6: Run the test**

Run: `npx vitest run src/app/teach/multimedia/MediaManager.test.tsx`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/app/teach/multimedia/ src/app/teach/components/TeachNav.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/teach/multimedia src/app/teach/components/TeachNav.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(media): /teach/multimedia manager — list, filters, storage bar"
```

---

## Task 11: Detail drawer + delete + two-step replace

**Files:**

- Modify: `src/app/teach/multimedia/MediaManager.tsx`
- Modify: `src/app/teach/multimedia/MediaManager.test.tsx`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Interfaces:**

- Consumes: `GET/PATCH/DELETE /api/media/assets/[id]` (Task 7), `POST …/replace` (Task 8), `MediaSourceDialog` for the replace upload.

- [ ] **Step 1: Add i18n for the drawer/dialogs**

Under `teach.media` (both catalogs): detail labels (usedBy, editName, editDescription, save), delete confirm, and the **two replace dialogs** — dialog 1 (`replaceWarn1Title`, `replaceWarn1Body` listing affected lessons) and dialog 2 (`replaceWarn2Title`, `replaceWarn2Body`), plus the note that `estimatedMinutes` is not auto-updated (spec §8).

- [ ] **Step 2: Write the failing tests**

Extend `MediaManager.test.tsx`: (a) opening a row shows the detail drawer with the "used by" list; (b) Delete on an in-use video is disabled / shows the blocked message; (c) the replace flow requires **two** confirmations before it POSTs (assert the fetch to `…/replace` fires only after both confirms).

- [ ] **Step 3: Run to verify they fail**

Run: `npx vitest run src/app/teach/multimedia/MediaManager.test.tsx`
Expected: FAIL on the new cases.

- [ ] **Step 4: Implement the drawer + dialogs**

Detail drawer (reuse `ModernFormDrawer`): preview (video via the shared `attachHls` helper — never a new player; `<audio>`; `<img>`), name/description form → `PATCH`, "used by" list linking to `/teach/lessons/[id]`, Delete button (disabled with the blocked message when `usedCount>0` for a teacher; admins get a force-delete confirm), and a Replace button that (1) opens `MediaSourceDialog` to upload a new asset, then (2) shows `ModernDialog` #1 (consequences + affected lessons), on confirm (3) `ModernDialog` #2 (final confirm), on confirm (4) `POST …/replace { newAssetId }`. Use `ModernDialog` for all confirms.

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/app/teach/multimedia/MediaManager.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/app/teach/multimedia/MediaManager.tsx src/app/teach/multimedia/MediaManager.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/teach/multimedia src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(media): asset detail drawer, safe delete, two-step file replace"
```

---

## Task 12: Backfill script for pre-existing Bunny/R2 files

**Files:**

- Modify: `src/utils/bunny-stream.ts` (add `listBunnyVideos`)
- Modify: `src/utils/cloudflare-bucket.ts` (add `listObjects`)
- Create: `scripts/backfill-media-assets.ts`
- Create: `scripts/backfill-media-assets.test.ts` (test the pure mapping core)

**Interfaces:**

- Consumes: `listBunnyVideos`, `listObjects`, `prisma`.
- Produces: an idempotent `--dry-run`-capable script; a pure `buildAssetFromBunnyVideo` / `buildAssetFromR2Object` core that is unit-tested.

- [ ] **Step 1: Write the failing test for the mapping core**

Create `scripts/backfill-media-assets.test.ts`: assert `buildAssetFromBunnyVideo` maps `{ guid, title, storageSize, length }` + a resolved owner into the asset shape, and that an unmatched video yields `ownerId: null`; assert `buildAssetFromR2Object` parses `courses/c1/audio/x.mp3` → `courseId: "c1"` and `audio/u1/x.mp3` → owner `u1`.

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run scripts/backfill-media-assets.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Add the provider list helpers**

`listBunnyVideos()` in `bunny-stream.ts`: paged `GET {API_BASE}/library/{libraryId}/videos?page=N&itemsPerPage=100`, returning `{ guid, title, storageSize, length }[]`. `listObjects(prefix)` in `cloudflare-bucket.ts`: S3 `ListObjectsV2Command` with continuation, returning `{ key, size }[]`.

- [ ] **Step 4: Implement the script**

`scripts/backfill-media-assets.ts` (tsx, like `prisma/seed.ts`): a pure core (`buildAssetFromBunnyVideo`, `buildAssetFromR2Object`, `parseAudioKeyOwner`) + an `async main()` that enumerates Bunny, matches `Lesson.bunnyVideoId` → owner/course/name (unmatched → `ownerId: null`), enumerates R2 under **only** `courses/*/audio/` and `audio/*/` (never `courses/*/lessons/*.json`, never submissions), upserts by `bunnyVideoId`/`url` (idempotent), and honours `--dry-run` (log, don't write). Images are **not** backfilled (Phase 2).

- [ ] **Step 5: Run the test**

Run: `npx vitest run scripts/backfill-media-assets.test.ts`
Expected: PASS.

- [ ] **Step 6: Add an npm script + commit**

Add to `package.json` scripts: `"backfill:media": "tsx scripts/backfill-media-assets.ts"`. Then:

```bash
npx prettier --write src/utils/bunny-stream.ts src/utils/cloudflare-bucket.ts scripts/backfill-media-assets.ts scripts/backfill-media-assets.test.ts package.json
git add src/utils/bunny-stream.ts src/utils/cloudflare-bucket.ts scripts/backfill-media-assets.ts scripts/backfill-media-assets.test.ts package.json
git commit -m "feat(media): backfill script registers pre-existing Bunny/R2 uploads"
```

Note: running the backfill against live providers is a manual go-live step, not part of this plan's automated verification.

---

## Task 13: Verify, log the decision, renumber the QA plan

**Files:**

- Modify: `docs/learning-platform-redesign.md` (Decision Log — append D-198)
- Modify: `docs/superpowers/plans/2026-07-17-qa-media-authoring-fixes.md` (renumber its D-198 → D-199)

- [ ] **Step 1: Run every test file this epic created or touched**

```bash
npx vitest run src/lib/media-assets.test.ts src/lib/media-usage.test.ts src/lib/media-storage.test.ts src/app/api/media/assets/route.test.ts "src/app/api/media/assets/[id]/route.test.ts" "src/app/api/media/assets/[id]/replace/route.test.ts" src/app/api/media/video/create/route.test.ts "src/app/api/media/video/[id]/status/route.test.ts" src/app/api/media/audio-upload-url/route.test.ts src/app/api/media/upload-image/route.test.ts src/app/teach/multimedia/MediaManager.test.tsx scripts/backfill-media-assets.test.ts
```

Expected: all green.

- [ ] **Step 2: Feature sync + lint + typecheck + build**

```bash
npm run test:features
npx tsc --noEmit
npx eslint src/lib/media-assets.ts src/lib/media-usage.ts src/lib/media-storage.ts src/app/api/media/assets src/app/teach/multimedia scripts/backfill-media-assets.ts
npm run build
```

Expected: all clean. (If the build trips on stale `.next`, delete it and rebuild — CLAUDE.md.)

- [ ] **Step 3: Append the Decision Log entry**

Add one row at the bottom of the Decision Log table in `docs/learning-platform-redesign.md` (newest at bottom — never edit history):

```markdown
| D-198 | 2026-07-17 | **Multimedia asset library (`/teach/multimedia`), phase 1 — video + audio.** A real asset manager for uploaded media, driven by cost: every upload occupies paid Bunny/R2/Cloudinary storage and nothing recorded that it existed. New additive `MediaAsset` registry (3 enums + 1 table, hand-authored migration) — every upload route now writes a row (video/audio `UPLOADING`→`READY`, image `READY`); an abandoned upload stays visible as an orphan instead of billing silently. **Usage is computed, never mirrored:** `src/lib/media-usage.ts` counts references with live `groupBy`s against the source columns (`Lesson.bunnyVideoId`, `Lesson.audioUrl`, the four quiz/bank `mediaUrl`s) rather than an index table — the QA sweep's two worst bugs were both a second copy of state that never rebased, and here that failure mode deletes a file that is still in use. Images show `Không xác định` (usage needs block-JSON parsing, deferred to phase 2). **Delete:** teacher blocked with a 409 + the usage list when in use; admin may force, clearing every reference in one transaction and writing an `AdminAuditLog` (`resource="media_asset"`). **Replace file bits** (video/audio): re-uses the normal upload to make a new asset, then re-points every reference and absorbs the new bits into the existing row in one transaction (unique-constraint-safe order: re-point → delete B → copy onto A), behind a two-step confirmation; `estimatedMinutes` is deliberately not auto-updated (D-197: auto-duration is UI-only, unpersisted). **Storage quota:** new numeric feature `storage_max_mb` (free 200 / premium 5000 / ultra 50000, owner-tier, admin bypass) enforced as a byte-sum at all three upload routes. The old lesson-scanning `GET /api/media/video/library` is deleted; the reuse picker reads `GET /api/media/assets?kind=VIDEO`. A `--dry-run` backfill script (`scripts/backfill-media-assets.ts`) enumerates Bunny + R2 (not our DB) to register pre-existing files, attributing orphans (`ownerId=null`) it can't trace. Phase 2 (separate spec) adds Cloudinary backfill, image replace via same-`public_id` overwrite, an image reuse tab, and optional exact image usage. Spec `docs/superpowers/specs/2026-07-17-multimedia-library-design.md`, plan `docs/superpowers/plans/2026-07-17-multimedia-library.md`. | Owner (2026-07-17, via `/qa-hunt` → `/brainstorming` → `/writing-plans`): asked for a resource manager with full CRUD + real metadata (name/description/dates) and accurate usage because uploads cost money; chose phase 1 = video+audio exact, images CRUD without exact usage; teacher delete blocked when in use, admin force-delete allowed; file-replace with a two-step confirm; per-plan storage quota on. |
```

- [ ] **Step 4: Renumber the QA plan**

In `docs/superpowers/plans/2026-07-17-qa-media-authoring-fixes.md`, this epic now owns D-198, so the QA sweep becomes **D-199**. Update its header/Decision-Log references from `D-198` to `D-199` (the plan's Task 11 Step 3 writes the log row and its Task 1–10 commit messages/comments reference the number). Do a find for `D-198` in that file and replace with `D-199`; also fold in the two shrink/删 notes from spec §15 (QA Task #4 shrinks — the asset now carries a real `durationSec`; QA Task #10 is dropped — the library route is gone).

- [ ] **Step 5: Commit**

```bash
git add docs/learning-platform-redesign.md docs/superpowers/plans/2026-07-17-qa-media-authoring-fixes.md docs/superpowers/plans/2026-07-17-multimedia-library.md
git commit -m "docs: log the multimedia library epic (D-198); renumber QA sweep to D-199"
```

---

## Self-review notes

- **Spec coverage:** §4 model → T1; §5 registration → T3; §6 usage → T4; §7 delete → T7; §8 replace → T8; §9 UI/API → T6/T10/T11, route deletion → T9; §10 quota → T2/T5; §11 backfill → T12; §12 phasing (images read-mostly) → honoured throughout; §15 QA impact → T13.
- **Blueprint docs (`docs/html/` + `docs/md/`) not updated** — per CLAUDE.md this is a new gated capability class, which _would_ qualify, but the blueprint set covers DB/auth/RBAC/enrollment/editor/subscription/payment — not media. No covered topic changes, so no blueprint edit. (If a reviewer disagrees, the `06-subscription` doc's feature list is the only candidate, for `storage_max_mb`.)
- **Ordering caveats made explicit** where they bite: the `@unique` release-before-take in replace (T8), the reference-clear-before-delete in force-delete (T7).
- **Left to the implementer to verify against real code (flagged inline):** the exact `FeatureError` constructor shape (T5), the `AdminAuditLog` field names (T7), the `../` depth of each new test file (stated in Key facts), and the `users`/`courses` table names in the FK SQL (T1).
- **No `estimatedMinutes` auto-update on replace** — deliberate, traced to D-197; called out in spec §8 and T8.
