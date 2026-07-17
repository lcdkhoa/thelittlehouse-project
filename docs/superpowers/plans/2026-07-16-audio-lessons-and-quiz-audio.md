# Audio Lessons & Quiz Audio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a first-class `AUDIO` lesson type (R2-uploaded or linked audio with in-audio quiz checkpoints, anti-seek, speed + A-B loop) and `AUDIO` quiz media (prompt/option/matching + dictation), reusing the existing video-lesson engine and `quiz_media` system.

**Architecture:** A plain `<audio>` element exposes the same native media API as the existing `"direct"` video branch, so `VideoLessonPlayer`'s tick/checkpoint/anti-seek/notes engine (D-143/145) is reused unchanged — we only add an audio render branch plus two audio-only controls (speed, A-B loop). Audio files upload via a presigned PUT straight to Cloudflare R2 and are served from a public R2 domain. Quiz audio extends the `quiz_media` (D-140) `mediaKind` union with `AUDIO`.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9, TypeScript, Prisma 7 (PostgreSQL/Supabase), Cloudflare R2 (`@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`), Vitest + React Testing Library.

## Global Constraints

- **Spec:** `docs/superpowers/specs/2026-07-16-audio-lessons-and-quiz-audio-design.md`. Follow it; deviations require updating it.
- **Branch:** work on `feat/audio-lessons-quiz-audio` (already created).
- **i18n hard rule:** every user-facing string added to BOTH `src/i18n/messages/vi.ts` and `src/i18n/messages/en.ts`; never hardcode in a component.
- **No hardcoded colors/sizes:** pull from `theme.palette.*` / `theme.typography.*` via `sx`.
- **Reuse, don't fork:** extend `VideoLessonPlayer` and `QuizFieldMedia`; never add a parallel audio player or quiz renderer (repo rule; D-183/187).
- **Never run `npm run format`** (reformats the whole repo). Prettier only the files you changed: `npx prettier --write <file>`.
- **Migrations are non-interactive:** hand-author migration SQL under `prisma/migrations/<timestamp>_<name>/migration.sql` and apply with `npm run db:migrate:deploy` (see CLAUDE.md "Migrations note"). Run `npm run db:generate` after schema edits.
- **API route contract:** DB routes set `export const runtime = "nodejs"` and `export const dynamic = "force-dynamic"`, wrap the body in try/catch → `handleApiError`, return `jsonOk`/`jsonError`, and validate with zod before touching the DB. Writes route through `requireAuth`/`requirePermission`.
- **Gating:** per-file size cap only, via new numeric feature `audio_upload_max_mb` (free 10 / premium 50 / ultra 200). Resolve on the **course-owner** tier for course-scoped uploads, on the **actor** tier for bank uploads. Admin bypasses. No other audio feature is tier-gated.
- **Keep green:** `npm run lint`, `npm run build`, and `npm run test:features` must pass before finishing.

---

### Task 1: Schema — AUDIO lesson type, `Lesson.audioUrl`, AUDIO media kind

**Files:**

- Modify: `prisma/schema.prisma` (`enum LessonType` ~line 305; `model Lesson` ~line 731; `enum QuizMediaKind` ~line 346)
- Create: `prisma/migrations/20260716120000_audio_lessons/migration.sql`

**Interfaces:**

- Produces: `LessonType.AUDIO`, `Lesson.audioUrl String?`, `QuizMediaKind.AUDIO` — consumed by every later task.

- [ ] **Step 1: Add the enum values and column to `schema.prisma`**

In `enum LessonType`:

```prisma
enum LessonType {
  READING
  VIDEO
  AUDIO
  QUIZ
  DISCUSSION
  ASSIGNMENT

  @@schema("littlehouse")
}
```

(Keep the existing `@@schema` line if present; only add `AUDIO`.)

In `enum QuizMediaKind`, add `AUDIO`:

```prisma
enum QuizMediaKind {
  IMAGE
  VIDEO
  AUDIO

  @@schema("littlehouse")
}
```

In `model Lesson`, add `audioUrl` right after `videoUrl` (line 731) and update the comment:

```prisma
  // VIDEO lessons: external/uploaded URL. READING bodies live in R2 (block JSON).
  videoUrl         String?
  // AUDIO lessons: R2 public URL (uploaded) or external direct-file URL (.mp3…).
  audioUrl         String?
```

Also extend the completion-rule doc comment block above `completionRule` to add:

```prisma
  //   AUDIO:      MANUAL | WATCH_END   (+ optional in-audio quiz checkpoints)
```

- [ ] **Step 2: Hand-author the migration SQL**

Create `prisma/migrations/20260716120000_audio_lessons/migration.sql`:

```sql
-- Add AUDIO to the lesson type + quiz media kind enums, and Lesson.audioUrl.
ALTER TYPE "littlehouse"."LessonType" ADD VALUE IF NOT EXISTS 'AUDIO';
ALTER TYPE "littlehouse"."QuizMediaKind" ADD VALUE IF NOT EXISTS 'AUDIO';

ALTER TABLE "littlehouse"."lessons" ADD COLUMN IF NOT EXISTS "audioUrl" TEXT;
```

> Note: `ALTER TYPE … ADD VALUE` cannot run inside a transaction with other statements on some Postgres versions. If `db:migrate:deploy` errors on the mixed file, split into two migration folders — one per `ALTER TYPE`, then one for the column. Verify the exact enum type name against the `_init` migration (schema-qualified `"littlehouse"."LessonType"`).

- [ ] **Step 3: Apply the migration and regenerate the client**

Run: `npm run db:migrate:deploy && npm run db:generate`
Expected: migration applied, Prisma client regenerated with `audioUrl` and the new enum members.

- [ ] **Step 4: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260716120000_audio_lessons
git commit -m "feat(db): AUDIO lesson type, Lesson.audioUrl, AUDIO quiz media kind"
```

---

### Task 2: Feature `audio_upload_max_mb` (registry + seed + i18n + sync)

**Files:**

- Modify: `src/configs/features.ts` (`FEATURE_REGISTRY`, after `course_backup_restore` ~line 257)
- Modify: `prisma/seed-content/plans.ts` (`SEED_FEATURES` array; `SEED_MATRIX` free/premium/ultra)
- Modify: `src/i18n/messages/vi.ts` and `src/i18n/messages/en.ts` (`features.names.*`)
- Test: `npm run test:features`

**Interfaces:**

- Produces: `FEATURES.AUDIO_UPLOAD_MAX_MB === "audio_upload_max_mb"` (number feature, default 10) — consumed by Tasks 4 and 9/11 for the size cap.

- [ ] **Step 1: Add the feature to the registry**

In `src/configs/features.ts`, add before the closing `} as const satisfies …`:

```ts
  // Max size (MB) of a single audio file a teacher may upload for an AUDIO
  // lesson or a quiz audio attachment (D-192). free 10 / premium 50 / ultra 200.
  // Resolved on the course-OWNER tier for course-scoped uploads, actor tier for
  // question-bank uploads. Direct-link audio (no upload) is never gated.
  audio_upload_max_mb: {
    key: "audio_upload_max_mb",
    type: "number",
    default: 10,
    unit: "MB",
    category: FeatureCategory.Authoring,
  },
```

- [ ] **Step 2: Seed the feature row + per-plan values**

In `prisma/seed-content/plans.ts`, append to `SEED_FEATURES` (use the next `order` value after the current max):

```ts
  {
    key: "audio_upload_max_mb",
    name: "Dung lượng tối đa mỗi file audio tải lên",
    category: "Soạn thảo",
    icon: "AudiotrackOutlined",
    order: 30,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "MB",
  },
```

> If `order: 30` collides with an existing entry, use `max(existing order) + 1`.

Add to `SEED_MATRIX`:

```ts
// free:
    audio_upload_max_mb: { enabled: true, value: "10" },
// premium:
    audio_upload_max_mb: { enabled: true, value: "50" },
// ultra:
    audio_upload_max_mb: { enabled: true, value: "200" },
```

- [ ] **Step 3: Add the i18n display name**

In `src/i18n/messages/vi.ts`, in the `features.names` object (near line 2157):

```ts
      audio_upload_max_mb: "Dung lượng tối đa mỗi file audio tải lên",
```

In `src/i18n/messages/en.ts`, the matching `features.names` entry:

```ts
      audio_upload_max_mb: "Max size per uploaded audio file",
```

- [ ] **Step 4: Run the sync guard**

Run: `npm run test:features`
Expected: `✓ feature registry ↔ seed in sync (N features).` — no errors.

- [ ] **Step 5: Reseed locally so the DB has the feature (optional if DB is reused)**

Run: `npm run db:seed`
Expected: seed completes; `planFeature` rows for `audio_upload_max_mb` upserted.

- [ ] **Step 6: Commit**

```bash
git add src/configs/features.ts prisma/seed-content/plans.ts src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(entitlements): audio_upload_max_mb (free 10 / premium 50 / ultra 200)"
```

---

### Task 3: R2 presign + public-URL helpers

**Files:**

- Modify: `src/utils/cloudflare-bucket.ts` (add helpers + import presigner)
- Modify: `.env.sample` (document `CLOUDFLARE_R2_PUBLIC_URL`)
- Test: `src/utils/cloudflare-bucket.test.ts` (create)

**Interfaces:**

- Produces:
  - `presignAudioPut(key: string, contentType: string): Promise<string>` — presigned PUT URL (600s expiry).
  - `publicUrlFor(key: string): string` — public GET URL from `CLOUDFLARE_R2_PUBLIC_URL`.
  - `buildAudioKey(opts: { courseId?: string; userId: string; ext: string }): string` — object key.
- Consumes: `getR2Client()`, `getR2Bucket()`, `buildObjectKey()` (existing).

- [ ] **Step 1: Write the failing test**

Create `src/utils/cloudflare-bucket.test.ts`:

```ts
import { describe, it, expect, beforeEach } from "vitest";
import { publicUrlFor, buildAudioKey } from "./cloudflare-bucket";

describe("cloudflare-bucket audio helpers", () => {
  beforeEach(() => {
    process.env.CLOUDFLARE_R2_PUBLIC_URL = "https://media.example.com";
  });

  it("publicUrlFor joins the public base and key without a double slash", () => {
    expect(publicUrlFor("courses/c1/audio/abc.mp3")).toBe(
      "https://media.example.com/courses/c1/audio/abc.mp3",
    );
  });

  it("buildAudioKey scopes to the course when courseId is given", () => {
    const key = buildAudioKey({ courseId: "c1", userId: "u1", ext: "mp3" });
    expect(key).toMatch(/^courses\/c1\/audio\/[a-z0-9]+\.mp3$/);
  });

  it("buildAudioKey scopes to the user when no courseId (bank)", () => {
    const key = buildAudioKey({ userId: "u1", ext: "m4a" });
    expect(key).toMatch(/^audio\/u1\/[a-z0-9]+\.m4a$/);
  });
});
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx vitest run src/utils/cloudflare-bucket.test.ts`
Expected: FAIL — `publicUrlFor` / `buildAudioKey` not exported.

- [ ] **Step 3: Implement the helpers**

In `src/utils/cloudflare-bucket.ts`, add at the top with the other imports:

```ts
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createId } from "@paralleldrive/cuid2";
```

> If `@paralleldrive/cuid2` is not a dependency, generate the id with `crypto.randomUUID().replace(/-/g, "")` instead — no new dependency.

Append these exports:

```ts
/** Public base for browser-fetchable media (audio). Cloudflare-fronted → free egress. */
function requirePublicBase(): string {
  const base = process.env.CLOUDFLARE_R2_PUBLIC_URL?.trim();
  if (!base) {
    throw new Error("Missing CLOUDFLARE_R2_PUBLIC_URL. Add the public R2 domain to .env.local.");
  }
  return base.replace(/\/+$/, "");
}

/** Public GET URL for an object key served from the public R2 domain. */
export function publicUrlFor(key: string): string {
  return `${requirePublicBase()}/${key.replace(/^\/+/, "")}`;
}

/** Unguessable object key for an audio upload (course-scoped, else user/bank-scoped). */
export function buildAudioKey(opts: { courseId?: string; userId: string; ext: string }): string {
  const id = createId(); // or: crypto.randomUUID().replace(/-/g, "")
  const folder = opts.courseId ? `courses/${opts.courseId}/audio` : `audio/${opts.userId}`;
  return buildObjectKey(folder, `${id}.${opts.ext}`);
}

/** Presigned PUT URL for a direct client→R2 upload (10-minute expiry). */
export function presignAudioPut(key: string, contentType: string): Promise<string> {
  return getSignedUrl(
    getR2Client(),
    new PutObjectCommand({ Bucket: getR2Bucket(), Key: key, ContentType: contentType }),
    { expiresIn: 600 },
  );
}
```

- [ ] **Step 4: Run the test to confirm it passes**

Run: `npx vitest run src/utils/cloudflare-bucket.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Document the env var**

In `.env.sample`, in the Cloudflare R2 section, add:

```
# Public (Cloudflare-fronted) R2 domain that serves uploaded audio to browsers.
# e.g. https://media.yourdomain.com  (must map to the same R2 bucket).
CLOUDFLARE_R2_PUBLIC_URL=
```

- [ ] **Step 6: Commit**

```bash
git add src/utils/cloudflare-bucket.ts src/utils/cloudflare-bucket.test.ts .env.sample
git commit -m "feat(r2): presignAudioPut + publicUrlFor + buildAudioKey helpers"
```

---

### Task 4: Upload route `POST /api/media/audio-upload-url`

**Files:**

- Create: `src/app/api/media/audio-upload-url/route.ts`
- Test: `src/app/api/media/audio-upload-url/route.test.ts`

**Interfaces:**

- Consumes: `requireAuth` (`src/lib/auth`), `getLimit`/`getLimitForTier` (`src/lib/entitlements`), `presignAudioPut`/`publicUrlFor`/`buildAudioKey` (Task 3), `jsonOk`/`jsonError`/`handleApiError` (`src/lib/api-helpers`).
- Produces: `POST` accepting `{ fileName, contentType, size, courseId? }` → `{ uploadUrl, publicUrl, key }`. Consumed by Tasks 9 (lesson editor) and 11 (quiz editor).

- [ ] **Step 1: Write the failing test**

Create `src/app/api/media/audio-upload-url/route.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
}));
vi.mock("@/lib/entitlements", () => ({
  getLimit: vi.fn(),
  getLimitForTier: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: { course: { findUnique: vi.fn() } },
}));
vi.mock("@/utils/cloudflare-bucket", () => ({
  presignAudioPut: vi.fn(async () => "https://r2.example.com/PUT"),
  publicUrlFor: (k: string) => `https://media.example.com/${k}`,
  buildAudioKey: () => "audio/u1/abc.mp3",
}));

import { POST } from "./route";
import { requireAuth } from "@/lib/auth";
import { getLimit } from "@/lib/entitlements";

const req = (body: unknown) =>
  new Request("http://x/api/media/audio-upload-url", {
    method: "POST",
    body: JSON.stringify(body),
  }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  (requireAuth as ReturnType<typeof vi.fn>).mockResolvedValue({
    id: "u1",
    role: "teacher",
    tier: "free",
  });
  (getLimit as ReturnType<typeof vi.fn>).mockResolvedValue(10);
});

describe("POST /api/media/audio-upload-url", () => {
  it("rejects students", async () => {
    (requireAuth as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "u1",
      role: "student",
      tier: "free",
    });
    const res = await POST(req({ fileName: "a.mp3", contentType: "audio/mpeg", size: 1000 }));
    expect(res.status).toBe(403);
  });

  it("rejects a non-audio content type", async () => {
    const res = await POST(req({ fileName: "a.txt", contentType: "text/plain", size: 1000 }));
    expect(res.status).toBe(400);
  });

  it("rejects a file over the tier cap", async () => {
    const res = await POST(
      req({ fileName: "a.mp3", contentType: "audio/mpeg", size: 11 * 1024 * 1024 }),
    );
    expect(res.status).toBe(413);
  });

  it("returns a presigned url for a valid request", async () => {
    const res = await POST(
      req({ fileName: "a.mp3", contentType: "audio/mpeg", size: 5 * 1024 * 1024 }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.uploadUrl).toContain("PUT");
    expect(json.data.publicUrl).toContain("audio/u1/abc.mp3");
  });
});
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx vitest run src/app/api/media/audio-upload-url/route.test.ts`
Expected: FAIL — `./route` has no `POST` export.

- [ ] **Step 3: Implement the route**

Create `src/app/api/media/audio-upload-url/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getLimit, getLimitForTier } from "@/lib/entitlements";
import { buildAudioKey, presignAudioPut, publicUrlFor } from "@/utils/cloudflare-bucket";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Allowed audio MIME types → canonical file extension.
const AUDIO_MIME_EXT: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/ogg": "ogg",
};

const bodySchema = z.object({
  fileName: z.string().trim().min(1).max(300),
  contentType: z.string().trim().min(1),
  size: z.number().int().positive(),
  courseId: z.string().min(1).nullable().optional(),
});

// POST /api/media/audio-upload-url
// Returns a presigned R2 PUT URL for a teacher/admin audio upload. Size capped by
// audio_upload_max_mb on the course-OWNER tier (course-scoped) or the actor tier
// (bank). The client PUTs the file to `uploadUrl`, then saves `publicUrl`.
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission to upload");

    const { fileName, contentType, size, courseId } = bodySchema.parse(await req.json());

    const ext = AUDIO_MIME_EXT[contentType.toLowerCase()];
    if (!ext) return jsonError(400, "Only audio files (mp3, m4a, wav, ogg) are allowed");

    // Cap on the course-owner tier for course uploads; actor tier for bank uploads.
    let capMb: number;
    if (user.role === "admin") {
      capMb = Number.MAX_SAFE_INTEGER;
    } else if (courseId) {
      const course = await prisma.course.findUnique({
        where: { id: courseId },
        select: { owner: { select: { tier: true } } },
      });
      if (!course) return jsonError(404, "Course not found");
      capMb = await getLimitForTier(course.owner?.tier, "audio_upload_max_mb");
    } else {
      capMb = await getLimit(req, "audio_upload_max_mb");
    }
    if (size > capMb * 1024 * 1024) {
      return jsonError(413, `Audio must be ${capMb} MB or smaller on your plan`);
    }

    const key = buildAudioKey({ courseId: courseId ?? undefined, userId: user.id, ext });
    const uploadUrl = await presignAudioPut(key, contentType);
    return jsonOk({ uploadUrl, publicUrl: publicUrlFor(key), key });
  } catch (error) {
    return handleApiError(error, "POST /api/media/audio-upload-url");
  }
}
```

> Verify the `Course` model's owner relation field name (`owner` vs `user`/`teacher`) against `prisma/schema.prisma` and adjust the `select`. If the owner is stored as `ownerId` with a relation named differently, match it.

- [ ] **Step 4: Run the test to confirm it passes**

Run: `npx vitest run src/app/api/media/audio-upload-url/route.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/app/api/media/audio-upload-url
git commit -m "feat(api): POST /api/media/audio-upload-url (presigned R2 audio upload, size-capped)"
```

---

### Task 5: Validation schemas — AUDIO lesson type, `audioUrl`, AUDIO media kind

**Files:**

- Modify: `src/lib/validation.ts` (`LESSON_TYPES` line 118, lesson schema `videoUrl` line 166, `MEDIA_KINDS` line 216)
- Test: `src/lib/validation.test.ts` (append cases)

**Interfaces:**

- Produces: `LESSON_TYPES` includes `"AUDIO"`; lesson schema accepts `audioUrl`; `MEDIA_KINDS` includes `"AUDIO"`. Consumed by the lesson/quiz write routes and the editors.

- [ ] **Step 1: Write the failing test**

Append to `src/lib/validation.test.ts`:

```ts
import { LESSON_TYPES, MEDIA_KINDS } from "./validation";

describe("audio validation (D-192)", () => {
  it("LESSON_TYPES includes AUDIO", () => {
    expect(LESSON_TYPES).toContain("AUDIO");
  });
  it("MEDIA_KINDS includes AUDIO", () => {
    expect(MEDIA_KINDS).toContain("AUDIO");
  });
});
```

> If `LESSON_TYPES`/`MEDIA_KINDS` are already imported at the top of the test file, drop the duplicate import.

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx vitest run src/lib/validation.test.ts`
Expected: FAIL — AUDIO not in the arrays.

- [ ] **Step 3: Update the schemas**

`src/lib/validation.ts` line 118:

```ts
export const LESSON_TYPES = [
  "READING",
  "VIDEO",
  "AUDIO",
  "QUIZ",
  "DISCUSSION",
  "ASSIGNMENT",
] as const;
```

Line 216:

```ts
export const MEDIA_KINDS = ["IMAGE", "VIDEO", "AUDIO"] as const;
```

After the `videoUrl` field (line 166) in the lesson schema, add:

```ts
  audioUrl: z.string().trim().url().nullable().optional(),
```

- [ ] **Step 4: Run the test to confirm it passes**

Run: `npx vitest run src/lib/validation.test.ts`
Expected: PASS.

- [ ] **Step 5: Wire `audioUrl` through the lesson write route**

Search the lesson create/update route for `videoUrl` (`src/app/api/lessons/route.ts` and `src/app/api/lessons/[id]/route.ts`). Everywhere `videoUrl` is read from the validated body and written to Prisma `data`, add a sibling `audioUrl` handled identically (persist `audioUrl` only for `type === "AUDIO"`, else `null`, mirroring the existing `videoUrl` null-on-other-types logic).

Run: `npm run lint` — Expected: no new errors.

- [ ] **Step 6: Commit**

```bash
git add src/lib/validation.ts src/lib/validation.test.ts src/app/api/lessons
git commit -m "feat(validation): AUDIO lesson type, audioUrl, AUDIO media kind"
```

---

### Task 6: `VideoLessonPlayer` audio render branch

**Files:**

- Modify: `src/app/courses/components/VideoLessonPlayer.tsx`
- Test: `src/app/courses/components/VideoLessonPlayer.test.tsx` (append)

**Interfaces:**

- Consumes: existing `VideoLessonPlayer` props.
- Produces: a new optional prop `mediaTag?: "video" | "audio"` (default `"video"`). When `"audio"`, the player renders an `<audio>` element wired to the same `Controller`, reusing all tick/checkpoint/anti-seek logic. Consumed by Task 8 (LessonPane).

- [ ] **Step 1: Write the failing test**

Append to `src/app/courses/components/VideoLessonPlayer.test.tsx`:

```ts
it("renders an <audio> element when mediaTag=audio", () => {
  const { container } = render(
    <VideoLessonPlayer
      lessonId="l1"
      url="https://media.example.com/audio/a.mp3"
      title="Listening 1"
      watchThresholdPct={90}
      watchEnforced={false}
      completed={false}
      isAuthenticated
      preview={false}
      onWatchedEnough={() => {}}
      mediaTag="audio"
    />,
  );
  expect(container.querySelector("audio")).toBeTruthy();
  expect(container.querySelector("video")).toBeNull();
});
```

> Match the existing test file's `render` import and any `fetch` mock setup (the component fetches `/api/lessons/:id/quiz` on mount — reuse the file's existing mock).

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx vitest run src/app/courses/components/VideoLessonPlayer.test.tsx -t "audio"`
Expected: FAIL — no `<audio>` rendered / `mediaTag` unknown.

- [ ] **Step 3: Add the `mediaTag` prop and treat audio like `direct`**

In the props type (after `preview: boolean;`), add:

```ts
  /** Render an <audio> element instead of <video> (AUDIO lessons). Default "video". */
  mediaTag?: "video" | "audio";
```

In the destructure, add `mediaTag = "video",`.

`kindOf` currently returns `youtube | vimeo | direct`. Force audio to the direct-media path:

```ts
const kind: VideoKind = mediaTag === "audio" ? "direct" : kindOf(url);
```

(Replace the existing `const kind = kindOf(url);` at line 205.)

- [ ] **Step 4: Render `<audio>` in the direct branch**

At the render (line 929), the `kind === "direct"` branch renders `<Box component="video" …>`. Change it to switch the element by `mediaTag`, keeping the SAME `ref`, event handlers, `controls`, `preload`, and `src`:

```tsx
{kind === "direct" ? (
  <Box
    component={mediaTag === "audio" ? "audio" : "video"}
    ref={videoRef as React.Ref<HTMLMediaElement>}
    controls
    preload="metadata"
    src={url}
    title={title}
    onTimeUpdate={() => {
      const v = videoRef.current;
      if (v) tick(v.currentTime, v.duration || 0);
    }}
    onSeeked={() => {
      const v = videoRef.current;
      if (v) tick(v.currentTime, v.duration || 0);
    }}
    onEnded={handleEnded}
    sx={{
      width: "100%",
      ...(mediaTag === "audio"
        ? {}
        : {
            borderRadius: 3,
            backgroundColor: "common.black",
            border: (theme) =>
              `1px solid rgba(${(theme.vars || theme).palette.primary.mainChannel} / 0.18)`,
          }),
    }}
  />
) : ( /* …existing iframe host branch unchanged… */ )}
```

> `videoRef` is typed `HTMLVideoElement | null`. Widen it to `HTMLMediaElement | null` (both `<video>` and `<audio>` are `HTMLMediaElement`, so `currentTime`/`duration`/`play`/`pause` all resolve). Update the `useRef<HTMLVideoElement | null>(null)` at line 216 to `useRef<HTMLMediaElement | null>(null)`.

- [ ] **Step 5: Run the test to confirm it passes**

Run: `npx vitest run src/app/courses/components/VideoLessonPlayer.test.tsx -t "audio"`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/app/courses/components/VideoLessonPlayer.tsx src/app/courses/components/VideoLessonPlayer.test.tsx
git commit -m "feat(player): audio render branch in VideoLessonPlayer (reuses checkpoint/anti-seek engine)"
```

---

### Task 7: Audio controls — playback speed + A-B loop

**Files:**

- Create: `src/app/courses/components/AudioControls.tsx`
- Modify: `src/app/courses/components/VideoLessonPlayer.tsx` (render `AudioControls` when `mediaTag==="audio"`; enforce the A-B loop in `tick`)
- Modify: `src/i18n/messages/vi.ts` + `en.ts` (`courses.audio.*`)
- Test: `src/app/courses/components/AudioControls.test.tsx`

**Interfaces:**

- Produces: `AudioControls` — a control strip taking `{ getTime, seekTo, setRate, loop, onSetA, onSetB, onClearLoop, t }`. The parent owns loop A/B state (so `tick` can read it via a ref) and passes it down.

- [ ] **Step 1: Write the failing test**

Create `src/app/courses/components/AudioControls.test.tsx`:

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import AudioControls from "./AudioControls";

const t = (k: string) => k;

describe("AudioControls", () => {
  it("calls setRate when a speed is chosen", () => {
    const setRate = vi.fn();
    render(
      <AudioControls
        getTime={() => 5}
        seekTo={() => {}}
        setRate={setRate}
        loop={null}
        onSetA={() => {}}
        onSetB={() => {}}
        onClearLoop={() => {}}
        t={t}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "1.5×" }));
    expect(setRate).toHaveBeenCalledWith(1.5);
  });

  it("captures the current time as loop A on Set A", () => {
    const onSetA = vi.fn();
    render(
      <AudioControls
        getTime={() => 12}
        seekTo={() => {}}
        setRate={() => {}}
        loop={null}
        onSetA={onSetA}
        onSetB={() => {}}
        onClearLoop={() => {}}
        t={t}
      />,
    );
    fireEvent.click(screen.getByText("courses.audio.setA"));
    expect(onSetA).toHaveBeenCalledWith(12);
  });
});
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx vitest run src/app/courses/components/AudioControls.test.tsx`
Expected: FAIL — `./AudioControls` not found.

- [ ] **Step 3: Implement `AudioControls`**

Create `src/app/courses/components/AudioControls.tsx`:

```tsx
"use client";

import { Box, Stack, Typography } from "@mui/material";
import ModernButton from "@/components/ModernButton";
import type { TFn } from "@/contexts/LocaleContext";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5] as const;

export interface AbLoop {
  a: number;
  b: number | null;
}

/**
 * Audio-only control strip (D-192): playback speed + A-B segment loop. Loop A/B
 * state is owned by the parent player (so its tick loop can seek back to A when
 * time ≥ B); this component just captures times and fires callbacks.
 */
export default function AudioControls({
  getTime,
  setRate,
  loop,
  onSetA,
  onSetB,
  onClearLoop,
  t,
}: {
  getTime: () => number;
  seekTo: (s: number) => void;
  setRate: (r: number) => void;
  loop: AbLoop | null;
  onSetA: (t: number) => void;
  onSetB: (t: number) => void;
  onClearLoop: () => void;
  t: TFn;
}) {
  const fmt = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, "0")}`;
  };

  return (
    <Stack
      direction={{ xs: "column", sm: "row" }}
      spacing={2}
      sx={{ mt: 1.5, alignItems: { sm: "center" }, flexWrap: "wrap" }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {t("courses.audio.speed")}
        </Typography>
        {SPEEDS.map((s) => (
          <ModernButton key={s} size="small" buttonVariant="secondary" onClick={() => setRate(s)}>
            {`${s}×`}
          </ModernButton>
        ))}
      </Box>

      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {t("courses.audio.loop")}
        </Typography>
        <ModernButton size="small" buttonVariant="secondary" onClick={() => onSetA(getTime())}>
          {t("courses.audio.setA")}
        </ModernButton>
        <ModernButton
          size="small"
          buttonVariant="secondary"
          disabled={!loop}
          onClick={() => onSetB(getTime())}
        >
          {t("courses.audio.setB")}
        </ModernButton>
        {loop ? (
          <>
            <Typography variant="caption">
              {fmt(loop.a)}
              {loop.b != null ? ` – ${fmt(loop.b)}` : ""}
            </Typography>
            <ModernButton size="small" buttonVariant="secondary" onClick={onClearLoop}>
              {t("courses.audio.clearLoop")}
            </ModernButton>
          </>
        ) : null}
      </Box>
    </Stack>
  );
}
```

> Confirm `TFn` is exported from `@/contexts/LocaleContext` (LessonPane imports a `TFn` type); if it lives elsewhere, import from the same place LessonPane does.

- [ ] **Step 4: Wire it into `VideoLessonPlayer`**

In `VideoLessonPlayer.tsx`, add loop state + a ref near the other refs:

```ts
const [abLoop, setAbLoop] = useState<import("./AudioControls").AbLoop | null>(null);
const abLoopRef = useRef(abLoop);
useEffect(() => {
  abLoopRef.current = abLoop;
}, [abLoop]);
```

In `tick`, at the very top (after reading `qs`), enforce the loop before anything else:

```ts
const loop = abLoopRef.current;
if (loop && loop.b != null && time >= loop.b) {
  controllerRef.current?.seekTo(loop.a);
  lastTimeRef.current = loop.a;
  return; // backward seek to A — never counts as forward progress
}
```

Render the controls under the media element, only for audio:

```tsx
{
  mediaTag === "audio" && controllerRef.current ? (
    <AudioControls
      getTime={() => controllerRef.current?.getTime() ?? 0}
      seekTo={(s) => controllerRef.current?.seekTo(s)}
      setRate={(r) => {
        if (videoRef.current) videoRef.current.playbackRate = r;
      }}
      loop={abLoop}
      onSetA={(a) => setAbLoop({ a, b: null })}
      onSetB={(b) => setAbLoop((prev) => (prev ? { ...prev, b } : { a: 0, b }))}
      onClearLoop={() => setAbLoop(null)}
      t={t}
    />
  ) : null;
}
```

Add the import: `import AudioControls from "./AudioControls";`.

- [ ] **Step 5: Add i18n keys**

`src/i18n/messages/vi.ts` under a new `courses.audio` group (nest beside `courses.video`):

```ts
      audio: {
        speed: "Tốc độ",
        loop: "Lặp đoạn",
        setA: "Đặt A",
        setB: "Đặt B",
        clearLoop: "Xóa lặp",
      },
```

`src/i18n/messages/en.ts`:

```ts
      audio: {
        speed: "Speed",
        loop: "Loop",
        setA: "Set A",
        setB: "Set B",
        clearLoop: "Clear loop",
      },
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/app/courses/components/AudioControls.test.tsx src/app/courses/components/VideoLessonPlayer.test.tsx`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/app/courses/components/AudioControls.tsx src/app/courses/components/AudioControls.test.tsx src/app/courses/components/VideoLessonPlayer.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(player): audio speed control + A-B segment loop"
```

---

### Task 8: LessonPane AUDIO branch + type label/icon + notes parity

**Files:**

- Modify: `src/lib/lesson-completion.ts` (`rulesForType` add AUDIO)
- Modify: `src/app/courses/components/LessonPane.tsx` (AUDIO render branch, notes, label; `LessonBody` gets `audioUrl`)
- Modify: `src/i18n/messages/vi.ts` + `en.ts` (`courses.player.type.audio`, `courses.player.noAudioSource`)
- Test: `src/app/courses/components/LessonPane.test.tsx` (append) + `src/lib/lesson-completion.test.ts` if present

**Interfaces:**

- Consumes: `VideoLessonPlayer` with `mediaTag="audio"` (Task 6/7).
- Produces: AUDIO lessons play in the course player with checkpoints/notes.

- [ ] **Step 1: Add AUDIO to `rulesForType`**

`src/lib/lesson-completion.ts`, in the `switch (type)` (line 16), add a case sharing VIDEO's rules:

```ts
    case "VIDEO":
    case "AUDIO":
      return ["MANUAL", "WATCH_END"];
```

- [ ] **Step 2: Write the failing test**

Append to `src/app/courses/components/LessonPane.test.tsx` a case that renders a lesson with `type: "AUDIO"` and `audioUrl` set, asserting an `<audio>` element appears (mirror the existing VIDEO-lesson test's setup and mocks).

```ts
it("renders the audio player for an AUDIO lesson", async () => {
  // …build the same PlayerLesson fixture the VIDEO test uses, but with:
  //   type: "AUDIO", audioUrl: "https://media.example.com/audio/a.mp3", videoUrl: null
  // then:
  expect(container.querySelector("audio")).toBeTruthy();
});
```

> Reuse the existing test's provider wrappers and `/api/lessons/:id/quiz` fetch mock.

- [ ] **Step 3: Thread `audioUrl` into `LessonBody` and add the branch**

In `LessonPane.tsx`:

- Add `audioUrl` to the `LessonBody` props type (beside `videoUrl: string | null;`) and pass `audioUrl={lesson.audioUrl}` where `videoUrl={lesson.videoUrl}` is passed (line 383).
- Add the render branch right after the `type === "VIDEO"` block (line 608):

```tsx
if (type === "AUDIO") {
  return audioUrl ? (
    <VideoLessonPlayer
      key={lessonId}
      lessonId={lessonId}
      url={audioUrl}
      title={title}
      mediaTag="audio"
      watchThresholdPct={watchThresholdPct}
      watchEnforced={watchEnforced}
      completed={status === "COMPLETED"}
      isAuthenticated={isAuthenticated}
      preview={preview}
      onWatchedEnough={onWatchedEnough}
      onRequiredQuizChange={onRequiredQuizChange}
      onControllerReady={onControllerReady}
    />
  ) : (
    <EmptyNote text={t("courses.player.noAudioSource")} />
  );
}
```

- Enable notes for AUDIO: change `notesEnabled && lesson.type === "VIDEO"` (line 410) to `notesEnabled && (lesson.type === "VIDEO" || lesson.type === "AUDIO")`.
- Add the type label: in `labelForType` (line 776) add:

```tsx
    case "AUDIO":
      return t("courses.player.type.audio");
```

- The hint line at 236 (`lesson.type === "VIDEO" && videoRequiredQuiz`): change to `(lesson.type === "VIDEO" || lesson.type === "AUDIO") && videoRequiredQuiz`.

- [ ] **Step 4: Add i18n keys**

`vi.ts`: `courses.player.type.audio: "Âm thanh"`, `courses.player.noAudioSource: "Bài học này chưa có nguồn âm thanh."`
`en.ts`: `courses.player.type.audio: "Audio"`, `courses.player.noAudioSource: "This lesson has no audio source yet."`

- [ ] **Step 5: Ensure the player loader selects `audioUrl`**

Grep the player data loader (`src/utils/get-course-player.ts`) for `videoUrl` and add `audioUrl` to the lesson `select`/mapping so `lesson.audioUrl` reaches `LessonPane`.

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/app/courses/components/LessonPane.test.tsx src/lib/lesson-completion.test.ts`
Expected: PASS (skip the second path if the file doesn't exist).

- [ ] **Step 7: Commit**

```bash
git add src/lib/lesson-completion.ts src/app/courses/components/LessonPane.tsx src/utils/get-course-player.ts src/i18n/messages/vi.ts src/i18n/messages/en.ts src/app/courses/components/LessonPane.test.tsx
git commit -m "feat(player): AUDIO lesson branch, notes parity, type label"
```

---

### Task 9: Authoring — AudioSourceDialog + LessonEditor AUDIO type

**Files:**

- Create: `src/components/Media/AudioSourceDialog.tsx`
- Modify: `src/app/teach/components/LessonEditor.tsx` (AUDIO type option, audio source field, persist `audioUrl`)
- Modify: `src/i18n/messages/vi.ts` + `en.ts` (`editor.audio.*`, `teach.lesson.*` as needed)
- Test: `src/components/Media/AudioSourceDialog.test.tsx`

**Interfaces:**

- Consumes: `POST /api/media/audio-upload-url` (Task 4).
- Produces: `AudioSourceDialog` — `{ open, onClose, onSelect: (url: string) => void, initialUrl?, courseId? }`. On upload it requests a presigned URL, PUTs the file, and calls `onSelect(publicUrl)`; on link it validates the extension and calls `onSelect(url)`.

- [ ] **Step 1: Write the failing test**

Create `src/components/Media/AudioSourceDialog.test.tsx`:

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import AudioSourceDialog from "./AudioSourceDialog";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

describe("AudioSourceDialog", () => {
  it("accepts a direct audio link and calls onSelect", () => {
    const onSelect = vi.fn();
    render(<AudioSourceDialog open onClose={() => {}} onSelect={onSelect} />);
    fireEvent.change(screen.getByLabelText("editor.audio.urlLabel"), {
      target: { value: "https://x.com/a.mp3" },
    });
    fireEvent.click(screen.getByText("editor.audio.insert"));
    expect(onSelect).toHaveBeenCalledWith("https://x.com/a.mp3");
  });

  it("rejects a non-audio link (insert stays disabled)", () => {
    render(<AudioSourceDialog open onClose={() => {}} onSelect={() => {}} />);
    fireEvent.change(screen.getByLabelText("editor.audio.urlLabel"), {
      target: { value: "https://x.com/page.html" },
    });
    expect(screen.getByText("editor.audio.insert").closest("button")).toBeDisabled();
  });
});
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx vitest run src/components/Media/AudioSourceDialog.test.tsx`
Expected: FAIL — component missing.

- [ ] **Step 3: Implement `AudioSourceDialog`**

Create `src/components/Media/AudioSourceDialog.tsx` modeled on `VideoUrlDialog.tsx` (same `ModernDialog` + `ModernTextField` shell), with two modes — paste link and upload file:

```tsx
"use client";

import AudiotrackOutlinedIcon from "@mui/icons-material/AudiotrackOutlined";
import { Box, Button, Stack } from "@mui/material";
import { useEffect, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";

const AUDIO_EXT = /\.(mp3|m4a|wav|ogg)(\?.*)?$/i;
const AUDIO_ACCEPT = "audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/ogg";

export default function AudioSourceDialog({
  open,
  onClose,
  onSelect,
  initialUrl = "",
  courseId,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (url: string) => void;
  initialUrl?: string;
  courseId?: string;
}) {
  const { t } = useTranslation();
  const [url, setUrl] = useState(initialUrl);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setUrl(initialUrl);
      setError(null);
    }
  }, [open, initialUrl]);

  const linkValid = AUDIO_EXT.test(url.trim());

  const handleFile = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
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
      if (!res.ok || !json.success) throw new Error(json.error ?? t("editor.audio.uploadError"));
      const put = await fetch(json.data.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!put.ok) throw new Error(t("editor.audio.uploadError"));
      onSelect(json.data.publicUrl);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("editor.audio.uploadError"));
    } finally {
      setUploading(false);
    }
  };

  return (
    <ModernDialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      title={t("editor.audio.title")}
      icon={<AudiotrackOutlinedIcon />}
      footer={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button
            variant="contained"
            disabled={!linkValid || uploading}
            onClick={() => {
              onSelect(url.trim());
              onClose();
            }}
          >
            {t("editor.audio.insert")}
          </Button>
        </>
      }
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        <Button component="label" variant="outlined" disabled={uploading}>
          {uploading ? t("editor.audio.uploading") : t("editor.audio.uploadButton")}
          <input
            type="file"
            hidden
            accept={AUDIO_ACCEPT}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
            }}
          />
        </Button>
        <ModernTextField
          label={t("editor.audio.urlLabel")}
          placeholder="https://…/audio.mp3"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          fullWidth
        />
        {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
        {url.trim() && !linkValid ? (
          <ModernAlert severity="warning">{t("editor.audio.invalidUrl")}</ModernAlert>
        ) : null}
        <Box sx={{ minHeight: 4 }} />
      </Stack>
    </ModernDialog>
  );
}
```

- [ ] **Step 4: Wire into `LessonEditor.tsx`**

- Add `"AUDIO"` to the lesson-type selector options (find where `LESSON_TYPES` drives the type dropdown/segmented control and ensure AUDIO appears with an icon `AudiotrackOutlined` and label `teach.lesson.type.audio`).
- Add state mirroring video: `const [audioUrl, setAudioUrl] = useState(lesson.audioUrl ?? "");` and `const [audioDialog, setAudioDialog] = useState(false);`. Add `audioUrl: string | null;` to the `lesson` prop type (line 78 area).
- In the type-specific authoring section, add a `type === "AUDIO"` branch (parallel to the `type === "VIDEO"` block at line 1091) that renders a source preview + an "add/replace/remove" affordance opening `AudioSourceDialog`:

```tsx
) : type === "AUDIO" ? (
  <>
    <Box sx={{ mb: 4, maxWidth: 640 }}>
      <Typography variant="h5" sx={{ mb: 1.5 }}>
        {t("teach.lesson.audioSource")}
      </Typography>
      {audioUrl ? (
        <Stack spacing={1}>
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <audio controls src={audioUrl} style={{ width: "100%" }} />
          <Stack direction="row" spacing={1}>
            <Button size="small" onClick={() => setAudioDialog(true)}>
              {t("common.replace")}
            </Button>
            <Button size="small" color="error" onClick={() => setAudioUrl("")}>
              {t("common.remove")}
            </Button>
          </Stack>
        </Stack>
      ) : (
        <Button variant="outlined" onClick={() => setAudioDialog(true)}>
          {t("teach.lesson.addAudio")}
        </Button>
      )}
    </Box>
    <AudioSourceDialog
      open={audioDialog}
      onClose={() => setAudioDialog(false)}
      initialUrl={audioUrl}
      courseId={lesson.courseId}
      onSelect={(u) => setAudioUrl(u)}
    />
  </>
) : type === "DISCUSSION" ? (
```

> Confirm the editor has access to the owning `courseId` (it needs it for the size cap). If `lesson.courseId` isn't on the prop, thread it through from the parent page (`src/app/teach/lessons/[id]/page.tsx`).

- In the save payload (lines 441 and 474), add `audioUrl: type === "AUDIO" ? audioUrl || null : null,` next to the existing `videoUrl` field.
- In the dirty-tracking (line 385 block), add an AUDIO analogue:

```ts
if (type === "AUDIO") {
  if ((audioUrl || null) !== lesson.audioUrl) changes.push("audioUrl");
}
```

- Extend `canAutoDuration` / `autoMinutes` (lines 203-208) so AUDIO can auto-fill duration too if desired — optional; if skipped, AUDIO uses manual minutes (acceptable for v1).

- [ ] **Step 5: Add i18n keys**

`editor.audio.{title,insert,urlLabel,invalidUrl,uploadButton,uploading,uploadError}`, `teach.lesson.{audioSource,addAudio}`, `teach.lesson.type.audio`, `common.{replace,remove}` (add only the ones that don't already exist) — in BOTH vi.ts and en.ts.

- [ ] **Step 6: Run the tests + lint**

Run: `npx vitest run src/components/Media/AudioSourceDialog.test.tsx && npm run lint`
Expected: PASS, no new lint errors.

- [ ] **Step 7: Commit**

```bash
git add src/components/Media/AudioSourceDialog.tsx src/components/Media/AudioSourceDialog.test.tsx src/app/teach/components/LessonEditor.tsx src/app/teach/lessons/[id]/page.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(teach): AUDIO lesson authoring (upload/link source dialog)"
```

---

### Task 10: `QuizFieldMedia` AUDIO case

**Files:**

- Modify: `src/components/quiz/QuizFieldMedia.tsx`
- Test: `src/components/quiz/QuizFieldMedia.test.tsx` (create)

**Interfaces:**

- Produces: `QuizFieldMedia` renders `<audio controls>` when `kind === "AUDIO"`. Consumed by QuizRunner / checkpoint dialog / MatchingField automatically.

- [ ] **Step 1: Write the failing test**

Create `src/components/quiz/QuizFieldMedia.test.tsx`:

```tsx
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import QuizFieldMedia from "./QuizFieldMedia";

describe("QuizFieldMedia", () => {
  it("renders <audio> for an AUDIO attachment", () => {
    const { container } = render(
      <QuizFieldMedia media={{ url: "https://x.com/a.mp3", kind: "AUDIO" }} />,
    );
    expect(container.querySelector("audio")).toBeTruthy();
  });

  it("renders nothing for an unknown kind", () => {
    const { container } = render(
      <QuizFieldMedia media={{ url: "https://x.com/a.bin", kind: "OTHER" }} />,
    );
    expect(container.firstChild).toBeNull();
  });
});
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx vitest run src/components/quiz/QuizFieldMedia.test.tsx`
Expected: FAIL — no `<audio>` (AUDIO not handled).

- [ ] **Step 3: Add the AUDIO case**

In `src/components/quiz/QuizFieldMedia.tsx`, update the guard on line 34 and add the branch:

```tsx
if (!url || (kind !== "IMAGE" && kind !== "VIDEO" && kind !== "AUDIO")) return null;

if (kind === "AUDIO") {
  return (
    <Box sx={{ my: 0.75 }}>
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio controls preload="metadata" src={url} style={{ width: "100%" }} />
    </Box>
  );
}

if (kind === "VIDEO") {
  /* …unchanged… */
}
```

- [ ] **Step 4: Run the test to confirm it passes**

Run: `npx vitest run src/components/quiz/QuizFieldMedia.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/quiz/QuizFieldMedia.tsx src/components/quiz/QuizFieldMedia.test.tsx
git commit -m "feat(quiz): render AUDIO attachments via <audio> in QuizFieldMedia"
```

---

### Task 11: QuizEditor AUDIO media picker (prompt / option / matching) + dictation

**Files:**

- Modify: `src/app/teach/components/QuizEditor.tsx`
- Modify: `src/app/teach/components/BankPickerDialog.tsx` (widen `BankMedia` kind union)
- Modify: `src/lib/course-backup-schema.ts` if it pins the media kind union (grep for `"VIDEO"`)
- Test: existing QuizEditor tests must still pass; add a focused unit test if practical (avoid the known-flaky `QuizEditor.test.tsx` case).

**Interfaces:**

- Consumes: `AudioSourceDialog` (Task 9), `AUDIO` media kind (Task 1/5).
- Produces: teachers can attach AUDIO to a question prompt, each option, and matching cards; a dictation question is a `FILL_BLANK` whose prompt carries AUDIO.

- [ ] **Step 1: Widen the media-kind unions**

In `QuizEditor.tsx`:

- Line 69: `type Media = { url: string; kind: "IMAGE" | "VIDEO" | "AUDIO" };`
- Line 77: `type OpenMediaPicker = (kind: "IMAGE" | "VIDEO" | "AUDIO", onPick: (url: string) => void) => void;`
- Line 219: `return url && (kind === "IMAGE" || kind === "VIDEO" || kind === "AUDIO") ? { url, kind } : null;`
- Line 2215 (and any other `kind: "IMAGE" | "VIDEO"` literal): add `| "AUDIO"`.

In `BankPickerDialog.tsx` line 23: `type BankMedia = { url: string; kind: "IMAGE" | "VIDEO" | "AUDIO" } | null;`.

- [ ] **Step 2: Route AUDIO through the media picker**

`onOpenMediaPicker` currently branches IMAGE→image upload, VIDEO→`VideoUrlDialog`. Add an AUDIO branch that opens `AudioSourceDialog` and calls the picker's `onPick(publicUrl)`. Find the media-picker host (where `VideoUrlDialog` is rendered inside `QuizEditor`) and add a parallel `AudioSourceDialog` instance driven by the same `openMediaPicker` state, keyed on `kind === "AUDIO"`. Pass the quiz's `courseId` to `AudioSourceDialog` for the size cap.

- [ ] **Step 3: Add the "Audio" affordance next to the existing Image/Video buttons**

Wherever the prompt/option/matching media toolbar renders `onImage`/`onVideo` triggers (e.g. lines 576, 1300, 1815), add an `onAudio` trigger:

```tsx
onAudio={() => onOpenMediaPicker("AUDIO", (url) => setMedia({ url, kind: "AUDIO" }))}
```

and for options (line 1815 pattern):

```tsx
onOpenMediaPicker("AUDIO", (url) => setOption(oi, { media: { url, kind: "AUDIO" } }));
```

Add the `onAudio` prop to the small media-toolbar component that currently exposes `onImage`/`onVideo`, rendering an audio icon button (`AudiotrackOutlined`, label `teach.quiz.media.audio`).

- [ ] **Step 4: Confirm dictation needs no new type**

Verify a `FILL_BLANK` question with prompt media renders the prompt audio: the shared `QuizQuestionItem` renders prompt media above the answer inputs for every type. No code change beyond Steps 1-3 — add a one-line comment in `QuizEditor.tsx` near the FILL_BLANK editor noting "dictation = FILL_BLANK + audio prompt (D-192)".

- [ ] **Step 5: Update the backup schema if it enumerates the kind**

Run: `grep -n '"VIDEO"' src/lib/course-backup-schema.ts`. If the media kind is a hardcoded `z.enum(["IMAGE","VIDEO"])` there, add `"AUDIO"` (the spec notes copy-on-use snapshots carry media). If it re-exports `mediaFields` from `validation.ts` (Task 5), no change is needed.

- [ ] **Step 6: Run the quiz tests + build**

Run: `npx vitest run src/app/teach/components/QuizEditor.test.tsx` (expect the known pre-existing flaky case only; no NEW failures), then `npm run build`.
Expected: build passes; no new test failures.

- [ ] **Step 7: Commit**

```bash
git add src/app/teach/components/QuizEditor.tsx src/app/teach/components/BankPickerDialog.tsx src/lib/course-backup-schema.ts src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(quiz): AUDIO media picker for prompt/option/matching (dictation via FILL_BLANK)"
```

---

### Task 12: Decision Log + verification

**Files:**

- Modify: `docs/learning-platform-redesign.md` (add Decision Log entry D-192)

- [ ] **Step 1: Add the Decision Log entry**

Append after D-187 in `docs/learning-platform-redesign.md`:

```markdown
- **D-192 (2026-07-16): Audio lessons + quiz audio.** New `LessonType.AUDIO`
  (dedicated `Lesson.audioUrl`) reusing `VideoLessonPlayer`'s checkpoint/anti-seek/
  notes engine via a `mediaTag="audio"` `<audio>` branch, plus audio-only speed +
  A-B loop controls. New `QuizMediaKind.AUDIO` extends `quiz_media` (D-140) to
  prompt/option/matching; dictation = `FILL_BLANK` + audio prompt (no new type).
  Uploads go presigned client→R2, served from a public R2 domain
  (`CLOUDFLARE_R2_PUBLIC_URL`), size-capped by the numeric feature
  `audio_upload_max_mb` (free 10 / premium 50 / ultra 200), resolved on the
  course-owner tier (actor tier for bank). Spec:
  `docs/superpowers/specs/2026-07-16-audio-lessons-and-quiz-audio-design.md`.
```

- [ ] **Step 2: Full verification pass**

Run in order:

```bash
npm run test:features
npx vitest run
npm run lint
npm run build
```

Expected: feature sync OK; tests pass (except the one documented pre-existing flaky `QuizEditor` case); lint clean; build succeeds. If the build fails on stale routes, delete `.next` and rebuild.

- [ ] **Step 3: Manual smoke test (dev)**

Run `npm run dev`, then as a teacher: create an AUDIO lesson (upload a small mp3), add an in-audio checkpoint question, and verify as a learner that (a) audio plays, (b) speed + A-B loop work, (c) the checkpoint pauses and grades, (d) a quiz question with an AUDIO prompt plays. Confirm a free-tier upload over 10 MB is rejected with the cap message.

- [ ] **Step 4: Commit**

```bash
git add docs/learning-platform-redesign.md
git commit -m "docs: Decision Log D-192 (audio lessons + quiz audio)"
```

---

## Self-Review Notes

- **Spec coverage:** data model (T1), feature/gating (T2), R2 helpers (T3), upload route (T4), validation (T5), audio player + reuse (T6), speed/A-B loop (T7), player wiring + notes parity (T8), authoring (T9), quiz audio render (T10), quiz audio authoring + dictation (T11), Decision Log (T12). Transcript, video-host, and cumulative storage quota are intentionally excluded (separate sub-projects).
- **Type consistency:** the media-kind union `"IMAGE" | "VIDEO" | "AUDIO"` is widened in T1 (Prisma), T5 (zod `MEDIA_KINDS`), T10 (`QuizFieldMedia`), and T11 (`QuizEditor`/`BankPickerDialog`) — all four must agree. `mediaTag: "video" | "audio"` is introduced in T6 and consumed only in T8. `AbLoop` is defined in T7 and used only within `VideoLessonPlayer`.
- **Assumptions to verify during implementation (flagged inline):** the `Course` owner relation field name (T4), `TFn` import location (T7), `lesson.courseId` availability in the editor (T9), and whether `course-backup-schema.ts` hardcodes the media-kind enum (T11).
