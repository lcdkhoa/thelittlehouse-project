# Uploaded Video Hosting (Bunny Stream) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let teachers upload their own FHD/4K video files to Bunny Stream and play them in the course player with the existing checkpoint / anti-seek / notes engine reused unchanged.

**Architecture:** Reuse `LessonType.VIDEO` (no new type). Add one nullable column `bunnyVideoId`. A server helper (`src/utils/bunny-stream.ts`, mirroring `cloudflare-bucket.ts`) creates the Bunny video, signs a TUS upload, polls encoding, deletes on cleanup, and builds the HLS URL. The client uploads directly to Bunny via TUS (resumable). `VideoLessonPlayer` gains an `hls` source kind (hls.js on a native `<video>`), so the whole engagement engine is reused. Tier gating uses two owner-tier features (`video_upload_max_mb`, `video_upload_max_resolution`); 4K is the paid capability.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Prisma 7 / PostgreSQL, Bunny Stream API, `tus-js-client`, `hls.js`, Vitest + RTL.

## Global Constraints

- **Design spec:** `docs/superpowers/specs/2026-07-16-video-upload-bunny-stream-design.md` (authoritative).
- **No new lesson type** — extend `LessonType.VIDEO`; source is distinguished by URL, as `kindOf(url)` already does.
- **Reuse the one player** — `src/app/courses/components/VideoLessonPlayer.tsx`. Never fork the checkpoint/anti-seek/notes engine (D-183/187/192 rule).
- **i18n for ALL user-facing strings** — every new string added to BOTH `vi` and `en`; never hardcode text in components (hard project rule).
- **API contract** — write routes: `export const runtime = "nodejs"`, `export const dynamic = "force-dynamic"`; validate with zod; wrap body in try/catch → `handleApiError`; envelopes via `jsonOk`/`jsonError`; auth via `requireAuth` + role check (students 403), like `src/app/api/media/audio-upload-url/route.ts`.
- **Feature registry ↔ seed must stay in sync** — any feature added to `src/configs/features.ts` MUST also be added to `prisma/seed-content/plans.ts` (SEED_FEATURES + SEED_MATRIX); `npm run test:features` guards this and must stay green.
- **Owner-tier resolution** — course-scoped media gates resolve on the course OWNER's tier (`getLimitForTier` / `requireFeatureForTier` / the new `getFeatureValueForTier`), not the requester's, matching `audio_upload_max_mb`.
- **Env secrets never reach the client** — `BUNNY_STREAM_API_KEY` is server-only; the browser uploads with a short-lived signed TUS signature only.
- **Migrations** — hand-author the additive migration SQL and apply with `npm run db:migrate:deploy` (the dev migrate is interactive/unreliable in this environment); then `npm run db:generate`.
- **Keep green:** `npm run lint` and `npm run build` must pass before finishing. Prettier only the files you changed (do NOT run `npm run format` — it reformats the whole repo).
- **Recommended tier values are runtime-tunable:** the per-plan values seeded below are sensible defaults; the owner can retune them later in `/admin/plans` (they live in the DB). The mechanism is what this plan fixes.

---

### Task 1: Schema — add `bunnyVideoId` to Lesson

**Files:**

- Modify: `prisma/schema.prisma` (the `Lesson` model, near `videoUrl` ~line 734)
- Create: `prisma/migrations/<timestamp>_lesson_bunny_video_id/migration.sql`
- Modify: `src/lib/validation.ts:173` (lesson schema — add `bunnyVideoId`)

**Interfaces:**

- Produces: `Lesson.bunnyVideoId: string | null` (Prisma field); `bunnyVideoId` accepted by the lesson create/update zod schema.

- [ ] **Step 1: Add the column to the Prisma schema**

In `prisma/schema.prisma`, in the `Lesson` model directly under the `videoUrl` field:

```prisma
  // VIDEO lessons uploaded to Bunny Stream: the Bunny video GUID. Used to poll
  // encoding status, delete the video on cleanup, and (future) request captions.
  // Null for YouTube/Vimeo/direct-file videos and non-VIDEO lessons.
  bunnyVideoId     String?
```

- [ ] **Step 2: Hand-author the migration SQL**

Create `prisma/migrations/<timestamp>_lesson_bunny_video_id/migration.sql` (use a timestamp later than the newest existing migration folder, format `YYYYMMDDHHMMSS`):

```sql
-- Add Bunny Stream video GUID to lessons (additive, nullable).
ALTER TABLE "littlehouse"."lesson" ADD COLUMN "bunnyVideoId" TEXT;
```

(Confirm the table's mapped name is `lesson` in the `littlehouse` schema — check the `@@map`/`@@schema` on the `Lesson` model and match it.)

- [ ] **Step 3: Apply the migration and regenerate the client**

Run: `npm run db:migrate:deploy && npm run db:generate`
Expected: migration applies without error; Prisma client regenerates. `prisma.lesson` now types `bunnyVideoId`.

- [ ] **Step 4: Add `bunnyVideoId` to the lesson validation schema**

In `src/lib/validation.ts`, directly after the `videoUrl` field (line 173):

```ts
  // Bunny Stream video GUID for uploaded VIDEO lessons (D-193).
  bunnyVideoId: z.string().trim().min(1).max(200).nullable().optional(),
```

- [ ] **Step 5: Verify it compiles**

Run: `npx tsc --noEmit`
Expected: no new type errors.

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations src/lib/validation.ts
git commit -m "feat(schema): add Lesson.bunnyVideoId for Bunny Stream uploads (D-193)"
```

---

### Task 2: Bunny Stream server helper

**Files:**

- Create: `src/utils/bunny-stream.ts`
- Test: `src/utils/bunny-stream.test.ts`

**Interfaces:**

- Produces:
  - `createBunnyVideo(title: string): Promise<{ videoId: string; libraryId: string }>`
  - `signTusUpload(videoId: string, expirySeconds?: number): { signature: string; expiration: number; libraryId: string }`
  - `getBunnyVideoStatus(videoId: string): Promise<number>` (Bunny `status`: 4 = finished, 5 = failed)
  - `deleteBunnyVideo(videoId: string): Promise<void>` (idempotent — swallows 404)
  - `bunnyHlsUrl(videoId: string): string` → `https://{pull_zone}/{videoId}/playlist.m3u8`
- Consumes: env `BUNNY_STREAM_LIBRARY_ID`, `BUNNY_STREAM_API_KEY`, `BUNNY_STREAM_PULL_ZONE`.

- [ ] **Step 1: Write the failing tests for the pure functions**

Create `src/utils/bunny-stream.test.ts`:

```ts
import { createHash } from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bunnyHlsUrl, signTusUpload } from "./bunny-stream";

describe("bunny-stream pure helpers", () => {
  beforeEach(() => {
    vi.stubEnv("BUNNY_STREAM_LIBRARY_ID", "12345");
    vi.stubEnv("BUNNY_STREAM_API_KEY", "test-api-key");
    vi.stubEnv("BUNNY_STREAM_PULL_ZONE", "vz-test.b-cdn.net");
  });

  it("builds the HLS playlist URL from the pull zone and video id", () => {
    expect(bunnyHlsUrl("abc-guid")).toBe("https://vz-test.b-cdn.net/abc-guid/playlist.m3u8");
  });

  it("strips a trailing slash / protocol from the pull zone", () => {
    vi.stubEnv("BUNNY_STREAM_PULL_ZONE", "https://vz-test.b-cdn.net/");
    expect(bunnyHlsUrl("g")).toBe("https://vz-test.b-cdn.net/g/playlist.m3u8");
  });

  it("signs a TUS upload as sha256(libraryId + apiKey + expiration + videoId)", () => {
    const now = 1_000_000;
    vi.spyOn(Date, "now").mockReturnValue(now * 1000);
    const { signature, expiration, libraryId } = signTusUpload("vid-1", 3600);
    expect(libraryId).toBe("12345");
    expect(expiration).toBe(now + 3600);
    const expected = createHash("sha256")
      .update("12345" + "test-api-key" + expiration + "vid-1")
      .digest("hex");
    expect(signature).toBe(expected);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/utils/bunny-stream.test.ts`
Expected: FAIL — module `./bunny-stream` not found.

- [ ] **Step 3: Implement the helper**

Create `src/utils/bunny-stream.ts`:

```ts
import "server-only";
import { createHash } from "crypto";

/**
 * Bunny Stream server helpers (D-193). Mirrors the shape of cloudflare-bucket.ts.
 *
 * Required env (.env.local / Vercel):
 *   BUNNY_STREAM_LIBRARY_ID   Numeric video library id.
 *   BUNNY_STREAM_API_KEY      Library API key (server-only — never sent to the client).
 *   BUNNY_STREAM_PULL_ZONE    Playback host, e.g. vz-xxxx.b-cdn.net.
 */

const API_BASE = "https://video.bunnycdn.com";

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}. Please add it to .env.local.`);
  }
  return value;
}

function libraryId(): string {
  return requireEnv("BUNNY_STREAM_LIBRARY_ID");
}

/** Normalized pull-zone host (no protocol, no trailing slash). */
function pullZoneHost(): string {
  return requireEnv("BUNNY_STREAM_PULL_ZONE")
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
}

/** HLS playlist URL for a Bunny video. */
export function bunnyHlsUrl(videoId: string): string {
  return `https://${pullZoneHost()}/${videoId}/playlist.m3u8`;
}

/**
 * A TUS upload signature so the browser can PUT the file straight to Bunny
 * without the API key: sha256(libraryId + apiKey + expiration + videoId).
 */
export function signTusUpload(
  videoId: string,
  expirySeconds = 3600,
): { signature: string; expiration: number; libraryId: string } {
  const lib = libraryId();
  const expiration = Math.floor(Date.now() / 1000) + expirySeconds;
  const signature = createHash("sha256")
    .update(lib + requireEnv("BUNNY_STREAM_API_KEY") + expiration + videoId)
    .digest("hex");
  return { signature, expiration, libraryId: lib };
}

/** Create an empty Bunny video object and return its GUID. */
export async function createBunnyVideo(
  title: string,
): Promise<{ videoId: string; libraryId: string }> {
  const lib = libraryId();
  const res = await fetch(`${API_BASE}/library/${lib}/videos`, {
    method: "POST",
    headers: {
      AccessKey: requireEnv("BUNNY_STREAM_API_KEY"),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ title }),
  });
  if (!res.ok) throw new Error(`Bunny create video failed: ${res.status}`);
  const json = (await res.json()) as { guid?: string };
  if (!json.guid) throw new Error("Bunny create video returned no guid");
  return { videoId: json.guid, libraryId: lib };
}

/** Bunny encoding status code (0..4 finished, 5 failed). */
export async function getBunnyVideoStatus(videoId: string): Promise<number> {
  const res = await fetch(`${API_BASE}/library/${libraryId()}/videos/${videoId}`, {
    headers: { AccessKey: requireEnv("BUNNY_STREAM_API_KEY"), Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Bunny status failed: ${res.status}`);
  const json = (await res.json()) as { status?: number };
  return typeof json.status === "number" ? json.status : -1;
}

/** Delete a Bunny video. Idempotent — a 404 (already gone) is not an error. */
export async function deleteBunnyVideo(videoId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/library/${libraryId()}/videos/${videoId}`, {
    method: "DELETE",
    headers: { AccessKey: requireEnv("BUNNY_STREAM_API_KEY"), Accept: "application/json" },
  });
  if (!res.ok && res.status !== 404) throw new Error(`Bunny delete failed: ${res.status}`);
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/utils/bunny-stream.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/utils/bunny-stream.ts src/utils/bunny-stream.test.ts
git commit -m "feat(bunny): server helper for Bunny Stream create/sign/status/delete (D-193)"
```

---

### Task 3: Feature registry + seed + enum-by-tier resolver

**Files:**

- Modify: `src/configs/features.ts` (add two features)
- Modify: `prisma/seed-content/plans.ts` (SEED_FEATURES + SEED_MATRIX)
- Modify: `src/lib/entitlements.ts` (add `getFeatureValueForTier`)
- Test: `src/lib/entitlements.test.ts` (or the nearest existing entitlements test file — create if none)

**Interfaces:**

- Produces:
  - Registry keys `video_upload_max_mb` (number, default `0`) and `video_upload_max_resolution` (enum, default `"1080p"`, options `["1080p","4k"]`).
  - `getFeatureValueForTier(tier: string | null | undefined, featureKey: string): Promise<string>`
- Consumes: existing `getLimitForTier` (Task 4 uses it for the MB cap).

- [ ] **Step 1: Add the two features to the registry**

In `src/configs/features.ts`, inside `FEATURE_REGISTRY`, directly after the `audio_upload_max_mb` block (before the closing `} as const`):

```ts
  // Max size (MB) of a single video a teacher may upload to Bunny Stream for a
  // VIDEO lesson (D-193). free 0 (= no upload; YouTube/Vimeo embeds stay free).
  // Resolved on the course-OWNER tier. Direct-link/embed video is never gated.
  video_upload_max_mb: {
    key: "video_upload_max_mb",
    type: "number",
    default: 0,
    unit: "MB",
    category: FeatureCategory.Authoring,
  },
  // Highest resolution a teacher may upload (D-193). "4k" is the paid capability
  // (Bunny premium encode $0.15/min). Enforced on the source height at upload.
  // Resolved on the course-OWNER tier.
  video_upload_max_resolution: {
    key: "video_upload_max_resolution",
    type: "enum",
    default: "1080p",
    options: ["1080p", "4k"] as const,
    category: FeatureCategory.Authoring,
  },
```

- [ ] **Step 2: Add the enum-by-tier resolver**

In `src/lib/entitlements.ts`, directly after `getFeatureValue` (~line 185):

```ts
/** Enum/string value resolved from a tier string directly (owner-tier gates). */
export async function getFeatureValueForTier(
  tier: string | null | undefined,
  featureKey: string,
): Promise<string> {
  const { catalog } = await getCatalog();
  const v = resolveValue(catalog, featureKey, { planKey: tier ?? "free", isAdmin: false });
  return typeof v === "string" ? v : String(v);
}
```

- [ ] **Step 3: Add the features + matrix cells to the seed**

In `prisma/seed-content/plans.ts`, append two entries to `SEED_FEATURES` (after `audio_upload_max_mb`, incrementing `order`):

```ts
  {
    key: "video_upload_max_mb",
    name: "Dung lượng tối đa mỗi video tải lên",
    category: "Soạn thảo",
    icon: "VideoFileOutlined",
    order: 26,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "MB",
  },
  {
    key: "video_upload_max_resolution",
    name: "Độ phân giải video tối đa",
    category: "Soạn thảo",
    icon: "HighQualityOutlined",
    order: 27,
    valueType: "enum",
    enumOptions: ["1080p", "4k"] as string[],
    unit: null,
  },
```

Then add cells to `SEED_MATRIX` (recommended runtime-tunable defaults):

```ts
// in free:
    video_upload_max_mb: { enabled: true, value: "0" },
    video_upload_max_resolution: { enabled: true, value: "1080p" },
// in premium:
    video_upload_max_mb: { enabled: true, value: "500" },
    video_upload_max_resolution: { enabled: true, value: "1080p" },
// in ultra:
    video_upload_max_mb: { enabled: true, value: "2000" },
    video_upload_max_resolution: { enabled: true, value: "4k" },
```

- [ ] **Step 4: Write a failing test for the resolver + no-drift**

In the entitlements test file, add:

```ts
import { getFeatureValueForTier } from "@/lib/entitlements";

it("resolves video_upload_max_resolution on the owner tier (4k only on ultra)", async () => {
  expect(await getFeatureValueForTier("ultra", "video_upload_max_resolution")).toBe("4k");
  expect(await getFeatureValueForTier("premium", "video_upload_max_resolution")).toBe("1080p");
  expect(await getFeatureValueForTier("free", "video_upload_max_resolution")).toBe("1080p");
});
```

(Follow the existing catalog-mock setup in that test file; if none exists, mirror the mock used by the other entitlements tests.)

- [ ] **Step 5: Run tests + the registry/seed drift guard**

Run: `npx vitest run src/lib/entitlements.test.ts && npm run test:features`
Expected: the new test PASSES; `test:features` reports no drift.

- [ ] **Step 6: Reseed so the DB has the new plan values**

Run: `npm run db:seed`
Expected: "✓ Seeded 3 plans, N features" with the two new features.

- [ ] **Step 7: Commit**

```bash
git add src/configs/features.ts src/lib/entitlements.ts prisma/seed-content/plans.ts src/lib/entitlements.test.ts
git commit -m "feat(entitlements): video upload MB + resolution features + enum-by-tier resolver (D-193)"
```

---

### Task 4: `POST /api/media/video/create` — gate + Bunny create + sign

**Files:**

- Create: `src/app/api/media/video/create/route.ts`
- Test: `src/app/api/media/video/create/route.test.ts`

**Interfaces:**

- Consumes: `createBunnyVideo`, `signTusUpload`, `bunnyHlsUrl` (Task 2); `getLimitForTier`, `getFeatureValueForTier` (Task 3).
- Produces: `POST /api/media/video/create` — body `{ title, size, sourceHeight, courseId }` → `{ success, data: { videoId, libraryId, signature, expiration, hlsUrl } }`.

- [ ] **Step 1: Write the failing test**

Create `src/app/api/media/video/create/route.test.ts`:

```ts
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(async () => ({ id: "u1", role: "teacher" })),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: { course: { findUnique: vi.fn(async () => ({ owner: { tier: "premium" } })) } },
}));
vi.mock("@/lib/entitlements", () => ({
  getLimitForTier: vi.fn(async () => 500),
  getFeatureValueForTier: vi.fn(async () => "1080p"),
}));
vi.mock("@/utils/bunny-stream", () => ({
  createBunnyVideo: vi.fn(async () => ({ videoId: "guid-1", libraryId: "12345" })),
  signTusUpload: vi.fn(() => ({ signature: "sig", expiration: 111, libraryId: "12345" })),
  bunnyHlsUrl: vi.fn(() => "https://vz.b-cdn.net/guid-1/playlist.m3u8"),
}));

import { POST } from "./route";

function req(body: unknown) {
  return new NextRequest("http://test/api/media/video/create", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

describe("POST /api/media/video/create", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates a video and returns signed TUS credentials within the size cap", async () => {
    const res = await POST(
      req({ title: "L1", size: 100 * 1024 * 1024, sourceHeight: 1080, courseId: "c1" }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.videoId).toBe("guid-1");
    expect(json.data.hlsUrl).toContain("playlist.m3u8");
  });

  it("rejects a file above the owner-tier MB cap (413)", async () => {
    const res = await POST(
      req({ title: "L1", size: 600 * 1024 * 1024, sourceHeight: 1080, courseId: "c1" }),
    );
    expect(res.status).toBe(413);
  });

  it("rejects a >1080p source when the owner tier lacks 4k (403)", async () => {
    const res = await POST(
      req({ title: "L1", size: 10 * 1024 * 1024, sourceHeight: 2160, courseId: "c1" }),
    );
    expect(res.status).toBe(403);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/app/api/media/video/create/route.test.ts`
Expected: FAIL — `./route` not found.

- [ ] **Step 3: Implement the route**

Create `src/app/api/media/video/create/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getFeatureValueForTier, getLimitForTier } from "@/lib/entitlements";
import { bunnyHlsUrl, createBunnyVideo, signTusUpload } from "@/utils/bunny-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  title: z.string().trim().min(1).max(300),
  size: z.number().int().positive(),
  // Source video height in pixels, probed client-side (0 if unknown).
  sourceHeight: z.number().int().nonnegative().default(0),
  courseId: z.string().min(1).nullable().optional(),
});

// POST /api/media/video/create — provisions a Bunny video + signs a TUS upload
// for a teacher/admin. Size capped by video_upload_max_mb and resolution capped
// by video_upload_max_resolution, both on the course-OWNER tier (admin bypass).
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission to upload");

    const { title, size, sourceHeight, courseId } = bodySchema.parse(await req.json());

    let capMb: number;
    let allow4k: boolean;
    if (user.role === "admin") {
      capMb = Number.MAX_SAFE_INTEGER;
      allow4k = true;
    } else {
      if (!courseId) return jsonError(400, "Missing courseId");
      const course = await prisma.course.findUnique({
        where: { id: courseId },
        select: { owner: { select: { tier: true } } },
      });
      if (!course) return jsonError(404, "Course not found");
      const tier = course.owner?.tier;
      capMb = await getLimitForTier(tier, "video_upload_max_mb");
      allow4k = (await getFeatureValueForTier(tier, "video_upload_max_resolution")) === "4k";
    }

    if (capMb <= 0) return jsonError(403, "Video upload is not available on your plan");
    if (size > capMb * 1024 * 1024) {
      return jsonError(413, `Video must be ${capMb} MB or smaller on your plan`);
    }
    if (sourceHeight > 1080 && !allow4k) {
      return jsonError(403, "4K upload requires a higher plan");
    }

    const { videoId, libraryId } = await createBunnyVideo(title);
    const { signature, expiration } = signTusUpload(videoId);
    return jsonOk({ videoId, libraryId, signature, expiration, hlsUrl: bunnyHlsUrl(videoId) });
  } catch (error) {
    return handleApiError(error, "POST /api/media/video/create");
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/app/api/media/video/create/route.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/app/api/media/video/create
git commit -m "feat(api): POST /api/media/video/create — gate + Bunny create/sign (D-193)"
```

---

### Task 5: `GET /api/media/video/[id]/status`

**Files:**

- Create: `src/app/api/media/video/[id]/status/route.ts`
- Test: `src/app/api/media/video/[id]/status/route.test.ts`

**Interfaces:**

- Consumes: `getBunnyVideoStatus` (Task 2).
- Produces: `GET /api/media/video/[id]/status` → `{ success, data: { status: number, finished: boolean, failed: boolean } }`.

- [ ] **Step 1: Write the failing test**

Create `src/app/api/media/video/[id]/status/route.test.ts`:

```ts
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(async () => ({ id: "u1", role: "teacher" })),
}));
vi.mock("@/utils/bunny-stream", () => ({
  getBunnyVideoStatus: vi.fn(async () => 4),
}));

import { GET } from "./route";

describe("GET /api/media/video/[id]/status", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reports finished when Bunny status is 4", async () => {
    const res = await GET(new NextRequest("http://test/api/media/video/g/status"), {
      params: Promise.resolve({ id: "g" }),
    });
    const json = await res.json();
    expect(json.data).toMatchObject({ status: 4, finished: true, failed: false });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run "src/app/api/media/video/[id]/status/route.test.ts"`
Expected: FAIL — `./route` not found.

- [ ] **Step 3: Implement the route**

Create `src/app/api/media/video/[id]/status/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getBunnyVideoStatus } from "@/utils/bunny-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/media/video/[id]/status — proxies Bunny encoding status so the editor
// can poll until the upload finishes (status 4) or fails (status 5).
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;
    const status = await getBunnyVideoStatus(id);
    return jsonOk({ status, finished: status === 4, failed: status === 5 });
  } catch (error) {
    return handleApiError(error, "GET /api/media/video/[id]/status");
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run "src/app/api/media/video/[id]/status/route.test.ts"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "src/app/api/media/video/[id]"
git commit -m "feat(api): GET /api/media/video/[id]/status — encoding poll (D-193)"
```

---

### Task 6: Cleanup — delete Bunny video on lesson delete / video replace

**Files:**

- Modify: `src/app/api/lessons/[id]/route.ts` (DELETE handler, and PATCH when `videoUrl`/`bunnyVideoId` changes)
- Test: `src/app/api/lessons/[id]/route.test.ts` (add cases; create if absent)

**Interfaces:**

- Consumes: `deleteBunnyVideo` (Task 2); the lesson's existing `bunnyVideoId`.

- [ ] **Step 1: Read the current handlers**

Open `src/app/api/lessons/[id]/route.ts` and locate the `DELETE` handler and the `PATCH` handler. Note how the lesson is loaded and how ownership is checked (`requirePermission`). The cleanup hooks attach right after the permission check, before/after the DB write as noted below.

- [ ] **Step 2: Write failing tests for cleanup**

In `src/app/api/lessons/[id]/route.test.ts`, add (mirroring the file's existing mock setup; mock `@/utils/bunny-stream`):

```ts
// DELETE removes the Bunny video when the lesson has a bunnyVideoId.
it("deletes the Bunny video on lesson delete", async () => {
  // arrange: lesson.findUnique → { id, bunnyVideoId: "g", course/permission ok }
  // act: call DELETE
  // assert: deleteBunnyVideo called with "g"
});

// PATCH removes the OLD Bunny video when a new upload replaces it.
it("deletes the previous Bunny video when videoUrl/bunnyVideoId is replaced", async () => {
  // arrange: existing lesson bunnyVideoId "old"; body sets bunnyVideoId "new"
  // assert: deleteBunnyVideo called with "old", not "new"
});
```

Fill the arrange/act/assert bodies using the existing test file's helpers (Prisma mock, request builder). If the file has no existing tests, create the mocks following `src/app/api/media/audio-upload-url/route.ts`'s dependencies.

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run "src/app/api/lessons/[id]/route.test.ts"`
Expected: FAIL — `deleteBunnyVideo` not called.

- [ ] **Step 4: Implement cleanup in DELETE**

In the DELETE handler, after the permission check and after loading the lesson (select `bunnyVideoId`), before returning success:

```ts
import { deleteBunnyVideo } from "@/utils/bunny-stream";
// ...
if (lesson.bunnyVideoId) {
  // Best-effort: a Bunny failure must not block deleting the lesson row.
  try {
    await deleteBunnyVideo(lesson.bunnyVideoId);
  } catch (e) {
    console.error("Bunny cleanup failed for lesson", lesson.id, e);
  }
}
```

- [ ] **Step 5: Implement cleanup in PATCH (replace)**

In the PATCH handler, load the existing lesson's `bunnyVideoId` before the update. After a successful update where the incoming `bunnyVideoId` differs from the old one and the old is non-null:

```ts
if (existing.bunnyVideoId && existing.bunnyVideoId !== data.bunnyVideoId) {
  try {
    await deleteBunnyVideo(existing.bunnyVideoId);
  } catch (e) {
    console.error("Bunny cleanup (replace) failed for lesson", existing.id, e);
  }
}
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npx vitest run "src/app/api/lessons/[id]/route.test.ts"`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add "src/app/api/lessons/[id]/route.ts" "src/app/api/lessons/[id]/route.test.ts"
git commit -m "feat(api): delete Bunny video on lesson delete/replace (D-193)"
```

---

### Task 7: Client `VideoSourceDialog` — upload (TUS) + poll + link

**Files:**

- Create: `src/components/Media/VideoSourceDialog.tsx`
- Test: `src/components/Media/VideoSourceDialog.test.tsx`
- Modify: `package.json` (add `tus-js-client`)

**Interfaces:**

- Produces: `<VideoSourceDialog open onClose onSelect initialUrl courseId />` where `onSelect(result: { url: string; bunnyVideoId: string | null })`.
- Consumes: `POST /api/media/video/create`, `GET /api/media/video/[id]/status`.

- [ ] **Step 1: Install the TUS client**

Run: `npm install tus-js-client`
Expected: added to dependencies.

- [ ] **Step 2: Write the failing test**

Create `src/components/Media/VideoSourceDialog.test.tsx` (mirror `AudioSourceDialog.test.tsx` structure; mock `fetch` and `tus-js-client`):

```tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import VideoSourceDialog from "./VideoSourceDialog";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

describe("VideoSourceDialog", () => {
  it("renders upload + link inputs and accepts a valid HLS/mp4 link", () => {
    render(
      <VideoSourceDialog open onClose={() => {}} onSelect={() => {}} courseId="c1" initialUrl="" />,
    );
    expect(screen.getByText("editor.video.uploadButton")).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/components/Media/VideoSourceDialog.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 4: Implement the dialog**

Create `src/components/Media/VideoSourceDialog.tsx`. Model it on `AudioSourceDialog.tsx`, with these differences:

- On file select: probe height via a temp `<video>` element (`videoWidth`/`videoHeight` after `loadedmetadata`), then `POST /api/media/video/create` with `{ title, size, sourceHeight, courseId }`.
- Upload the file with `tus-js-client` to `https://video.bunnycdn.com/tusupload`, headers `AuthorizationSignature`, `AuthorizationExpire`, `VideoId`, `LibraryId` (from the create response), showing a progress bar.
- After upload, poll `GET /api/media/video/[id]/status` every 3s until `finished` (then `onSelect({ url: hlsUrl, bunnyVideoId: videoId })`) or `failed` (show error).
- The paste-a-link path calls `onSelect({ url, bunnyVideoId: null })` for direct `.mp4`/`.m3u8` links and existing YouTube/Vimeo URLs (keep the current embed behavior).

```tsx
"use client";

import VideoFileOutlinedIcon from "@mui/icons-material/VideoFileOutlined";
import { Box, Button, LinearProgress, Stack } from "@mui/material";
import { useEffect, useState } from "react";
import * as tus from "tus-js-client";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";

export interface VideoSourceResult {
  url: string;
  bunnyVideoId: string | null;
}

const VIDEO_ACCEPT = "video/mp4,video/quicktime,video/webm,video/x-matroska";

/** Probe a video file's pixel height (0 if it can't be read). */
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

export default function VideoSourceDialog({
  open,
  onClose,
  onSelect,
  initialUrl = "",
  courseId,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (result: VideoSourceResult) => void;
  initialUrl?: string;
  courseId?: string;
}) {
  const { t } = useTranslation();
  const [url, setUrl] = useState(initialUrl);
  const [phase, setPhase] = useState<"idle" | "uploading" | "processing">("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setUrl(initialUrl);
      setError(null);
      setPhase("idle");
      setProgress(0);
    }
  }, [open, initialUrl]);

  const busy = phase !== "idle";

  const handleFile = async (file: File) => {
    setError(null);
    setPhase("uploading");
    setProgress(0);
    try {
      const sourceHeight = await probeHeight(file);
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
      // Poll encoding until finished/failed.
      for (;;) {
        await new Promise((r) => setTimeout(r, 3000));
        const s = await fetch(`/api/media/video/${videoId}/status`);
        const sj = await s.json();
        if (sj?.data?.finished) break;
        if (sj?.data?.failed) throw new Error(t("editor.video.processFailed"));
      }
      onSelect({ url: hlsUrl, bunnyVideoId: videoId });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("editor.video.uploadError"));
      setPhase("idle");
    }
  };

  return (
    <ModernDialog
      open={open}
      onClose={busy ? () => {} : onClose}
      maxWidth="sm"
      title={t("editor.video.title")}
      icon={<VideoFileOutlinedIcon />}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="contained"
            disabled={!url.trim() || busy}
            onClick={() => {
              onSelect({ url: url.trim(), bunnyVideoId: null });
              onClose();
            }}
          >
            {t("editor.video.insert")}
          </Button>
        </>
      }
    >
      <Stack spacing={2} sx={{ mt: 1 }}>
        <Button component="label" variant="outlined" disabled={busy}>
          {phase === "uploading"
            ? t("editor.video.uploading")
            : phase === "processing"
              ? t("editor.video.processing")
              : t("editor.video.uploadButton")}
          <input
            type="file"
            hidden
            accept={VIDEO_ACCEPT}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
            }}
          />
        </Button>
        {phase === "uploading" ? <LinearProgress variant="determinate" value={progress} /> : null}
        {phase === "processing" ? <LinearProgress /> : null}
        <ModernTextField
          label={t("editor.video.urlLabel")}
          placeholder="https://…/video.mp4  •  YouTube / Vimeo"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          fullWidth
          disabled={busy}
        />
        {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
        <Box sx={{ minHeight: 4 }} />
      </Stack>
    </ModernDialog>
  );
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/components/Media/VideoSourceDialog.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/components/Media/VideoSourceDialog.tsx src/components/Media/VideoSourceDialog.test.tsx package.json package-lock.json
git commit -m "feat(media): VideoSourceDialog — TUS upload + encoding poll (D-193)"
```

---

### Task 8: Wire `VideoSourceDialog` into `LessonEditor`

**Files:**

- Modify: `src/app/teach/components/LessonEditor.tsx` (VIDEO branch ~1133-1151; state + save payload)

**Interfaces:**

- Consumes: `VideoSourceDialog` + `VideoSourceResult` (Task 7).
- Produces: LessonEditor persists `videoUrl` + `bunnyVideoId` on save.

- [ ] **Step 1: Add `bunnyVideoId` state and thread it through**

Near the existing `const [videoUrl, setVideoUrl] = useState(lesson.videoUrl ?? "");` (line 104), add:

```tsx
const [bunnyVideoId, setBunnyVideoId] = useState<string | null>(lesson.bunnyVideoId ?? null);
```

Add `bunnyVideoId: string | null;` to the `lesson` prop type (near `videoUrl: string | null;`, line 79).

- [ ] **Step 2: Update the video-change handler + save payload**

Change `handleVideoChange` so it takes the dialog result and sets both fields (find its definition — it currently takes a URL string). New signature:

```tsx
const handleVideoChange = (result: { url: string; bunnyVideoId: string | null }) => {
  setVideoUrl(result.url);
  setBunnyVideoId(result.bunnyVideoId);
  // ... keep the existing dirty-tracking / dialog-close logic
};
```

Update its call sites: the remove button (`onRemove={() => handleVideoChange({ url: "", bunnyVideoId: null })}`) and the dialog `onSelect`.

In the save payload (line ~450 where `videoUrl: type === "VIDEO" ? videoUrl || null : null,`), add:

```tsx
          bunnyVideoId: type === "VIDEO" ? bunnyVideoId : null,
```

And include `"bunnyVideoId"` in the VIDEO change-detection list (line ~389-391) so a changed id marks the form dirty.

- [ ] **Step 3: Swap the dialog**

Replace the `VideoUrlDialog` usage (lines 1146-1151) with `VideoSourceDialog`:

```tsx
<VideoSourceDialog
  open={videoDialog}
  onClose={() => setVideoDialog(false)}
  initialUrl={videoUrl}
  courseId={lesson.courseId}
  onSelect={handleVideoChange}
/>
```

Update the import at the top of the file (replace the `VideoUrlDialog` import with `VideoSourceDialog`). Keep `VideoPreview` as-is.

- [ ] **Step 4: Verify the editor test still passes / compiles**

Run: `npx vitest run src/app/teach/components/LessonEditor.test.tsx && npx tsc --noEmit`
Expected: PASS / no new type errors. (Fix the LessonEditor test if it constructs a `lesson` without `bunnyVideoId` — add `bunnyVideoId: null`.)

- [ ] **Step 5: Commit**

```bash
git add src/app/teach/components/LessonEditor.tsx
git commit -m "feat(teach): wire VideoSourceDialog + persist bunnyVideoId (D-193)"
```

---

### Task 9: Player — `hls` source kind (hls.js)

**Files:**

- Modify: `src/app/courses/components/VideoLessonPlayer.tsx`
- Test: `src/app/courses/components/VideoLessonPlayer.test.tsx` (add a case)
- Modify: `package.json` (add `hls.js`)

**Interfaces:**

- Consumes: an HLS URL (`.m3u8`) in the existing `url` prop.
- Produces: `kindOf(url)` returns `"hls"` for `.m3u8`; the `hls` branch renders a native `<video>` and attaches hls.js, reusing the whole controller/tick engine.

- [ ] **Step 1: Install hls.js**

Run: `npm install hls.js`
Expected: added to dependencies.

- [ ] **Step 2: Write the failing test**

In `src/app/courses/components/VideoLessonPlayer.test.tsx`, add a case that mounts the player with an `.m3u8` URL and asserts a `<video>` element is rendered (the `hls` branch uses `<video>`, not the iframe host):

```tsx
it("renders a <video> element for an HLS (.m3u8) URL", () => {
  const { container } = render(
    <VideoLessonPlayer
      lessonId="l1"
      url="https://vz.b-cdn.net/g/playlist.m3u8"
      title="V"
      watchThresholdPct={90}
      watchEnforced={false}
      completed={false}
      isAuthenticated
      preview={false}
      onWatchedEnough={() => {}}
    />,
  );
  expect(container.querySelector("video")).toBeTruthy();
});
```

(Follow the existing test's mocks — the file already mocks `fetch` for `/quiz`. Mock `hls.js` with a default export class exposing `loadSource`, `attachMedia`, `on`, `destroy`, and static `isSupported: () => true`.)

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/app/courses/components/VideoLessonPlayer.test.tsx`
Expected: FAIL — no `<video>` (HLS URL currently falls into the iframe branch as `direct`? it would set `<video src=".m3u8">` which won't attach hls.js). Confirm it fails on the hls.js attach assertion or the branch.

- [ ] **Step 4: Add the `hls` kind**

In `VideoLessonPlayer.tsx`:

Extend the type and detector (lines 40, 57-61):

```ts
type VideoKind = "youtube" | "vimeo" | "direct" | "hls";
// ...
function kindOf(url: string): VideoKind {
  if (youTubeId(url)) return "youtube";
  if (vimeoId(url)) return "vimeo";
  if (/\.m3u8(\?.*)?$/i.test(url)) return "hls";
  return "direct";
}
```

The `mediaTag === "audio"` override stays `"direct"`.

- [ ] **Step 5: Render `<video>` for `hls` and attach hls.js**

The render check at line 955 currently is `kind === "direct"`. Change it to render the media element for both:

```tsx
      {kind === "direct" || kind === "hls" ? (
```

In the setup effect (line 623), extend the direct branch to also handle `hls`, attaching hls.js for `.m3u8` on browsers without native HLS:

```tsx
    if (kind === "direct" || kind === "hls") {
      const v = videoRef.current;
      if (v) {
        let hls: import("hls.js").default | null = null;
        if (kind === "hls" && !v.canPlayType("application/vnd.apple.mpegurl")) {
          void import("hls.js").then(({ default: Hls }) => {
            if (cancelled || !Hls.isSupported()) {
              // Safari path or unsupported → fall back to a direct src.
              v.src = url;
              return;
            }
            hls = new Hls();
            hls.loadSource(url);
            hls.attachMedia(v);
          });
        } else {
          v.src = url;
        }
        controllerRef.current = {
          getTime: () => v.currentTime,
          getDuration: () => v.duration || 0,
          pause: () => v.pause(),
          play: () => void v.play().catch(() => {}),
          seekTo: (s) => {
            v.currentTime = s;
          },
          destroy: () => {
            if (hls) hls.destroy();
          },
        };
        onControllerReadyRef.current?.(controllerRef.current);
        startPolling();
      }
    } else if (kind === "youtube") {
```

Note: for the `hls` branch the `<video>` must NOT also have a static `src={url}` attribute (hls.js sets it) — but for `direct` it still uses `src={url}`. Update the media element (lines 955-983) so `src` is only bound for `direct`/audio, not `hls`:

```tsx
          src={kind === "hls" ? undefined : url}
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npx vitest run src/app/courses/components/VideoLessonPlayer.test.tsx`
Expected: PASS (new case + existing cases stay green).

- [ ] **Step 7: Commit**

```bash
git add src/app/courses/components/VideoLessonPlayer.tsx src/app/courses/components/VideoLessonPlayer.test.tsx package.json package-lock.json
git commit -m "feat(player): HLS source kind (hls.js) reusing the engagement engine (D-193)"
```

---

### Task 10: i18n strings (vi + en)

**Files:**

- Modify: the i18n message files (locate via `src/contexts/LocaleContext` / the `t()` catalog — likely `src/i18n/*` or `src/locales/*`; grep for `editor.audio.title` to find the file and mirror its location).

**Interfaces:**

- Produces: every `t("editor.video.*")` key used in Tasks 7-9, in BOTH `vi` and `en`.

- [ ] **Step 1: Find the catalog**

Run: `grep -rl "editor.audio.title" src`
Add the new keys next to the existing `editor.audio.*` block, in both the `vi` and `en` trees.

- [ ] **Step 2: Add the keys (both locales)**

Keys and suggested copy (adjust wording to match the existing tone):

```
editor.video.title            vi "Nguồn video"                 en "Video source"
editor.video.uploadButton     vi "Tải video lên"               en "Upload video"
editor.video.uploading        vi "Đang tải lên…"               en "Uploading…"
editor.video.processing       vi "Đang xử lý video…"           en "Processing video…"
editor.video.processFailed    vi "Xử lý video thất bại"        en "Video processing failed"
editor.video.uploadError      vi "Tải video lên thất bại"      en "Video upload failed"
editor.video.urlLabel         vi "Hoặc dán liên kết"           en "Or paste a link"
editor.video.insert           vi "Chèn"                        en "Insert"
```

Also add a learner-side "processing" empty-state string used in Task 11's player guard:

```
courses.video.processing      vi "Video đang được xử lý, vui lòng quay lại sau." en "This video is being processed, please check back shortly."
```

- [ ] **Step 3: Verify no missing-key warnings + build**

Run: `npx tsc --noEmit`
Expected: no type errors (if the i18n catalog is typed, both locales must define every key).

- [ ] **Step 4: Commit**

```bash
git add src
git commit -m "i18n(video): upload/processing strings vi+en (D-193)"
```

---

### Task 11: Env docs, learner processing guard, Decision Log, memory

**Files:**

- Modify: `.env.sample` (Cloudflare/Bunny section)
- Modify: `src/app/courses/**` — the learner lesson view that renders `VideoLessonPlayer` (guard: if `type === "VIDEO"` and `bunnyVideoId` set but no playable `videoUrl` yet → `ModernEmptyState` with `courses.video.processing`). Locate via `grep -rl "VideoLessonPlayer" src/app/courses`.
- Modify: `docs/learning-platform-redesign.md` (Decision Log — add D-193)
- Modify: `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\audio-media-epic.md`

**Interfaces:** none (docs + a defensive UI guard).

- [ ] **Step 1: Document env vars**

In `.env.sample`, under the Cloudflare R2 section, add a Bunny Stream block:

```
# ── Bunny Stream (uploaded video hosting, D-193) ──
BUNNY_STREAM_LIBRARY_ID=
BUNNY_STREAM_API_KEY=
BUNNY_STREAM_PULL_ZONE=
# Optional — token auth / signed URLs for protected (private/paid) videos:
BUNNY_STREAM_TOKEN_AUTH_KEY=
```

- [ ] **Step 2: Add the learner processing guard**

In the learner lesson view (the file that renders `<VideoLessonPlayer>` for a VIDEO lesson), before rendering the player:

```tsx
if (lesson.type === "VIDEO" && lesson.bunnyVideoId && !lesson.videoUrl) {
  return <ModernEmptyState title={t("courses.video.processing")} />;
}
```

(Match the file's existing `ModernEmptyState` import and `t` usage. In practice `videoUrl` is only persisted after encoding finishes, so this is a rare defensive path.)

- [ ] **Step 3: Verify build**

Run: `npm run build`
Expected: build succeeds (delete `.next` and rebuild if a stale-route type error appears).

- [ ] **Step 4: Add Decision Log D-193**

In `docs/learning-platform-redesign.md`, append a Decision Log entry **D-193** summarizing: host = Bunny Stream (owner call), reuse `VIDEO` type + `bunnyVideoId`, hls.js `hls` kind reusing the engine, TUS upload, owner-tier gating (`video_upload_max_mb` + `video_upload_max_resolution`, 4K = paid), cleanup on delete/replace, transcript deferred to sub-project D. Reference the spec path.

- [ ] **Step 5: Update the epic memory**

In `audio-media-epic.md`, change the sub-project A line from "HOST CHOSEN … design pending" to "SHIPPED (D-193)" with a one-line summary of what landed and the remaining owner TODOs (tune per-tier values in /admin/plans; verify Bunny token-auth for protected videos; provision the library + 4 env vars on Vercel).

- [ ] **Step 6: Commit**

```bash
git add .env.sample docs/learning-platform-redesign.md src/app/courses
git commit -m "docs(video): env sample, learner processing guard, Decision Log D-193"
```

---

## Self-Review

**1. Spec coverage**

- §2 host decision → recorded in D-193 (Task 11) + spec already committed. ✓
- §3 data model (reuse VIDEO, add `bunnyVideoId`) → Task 1. ✓
- §4 upload flow (create/sign/TUS/poll + env) → Tasks 2, 4, 5, 7, 11. ✓
- §5 player hls.js → Task 9. ✓
- §6 gating (two owner-tier features, 4K source-height enforcement) → Tasks 3, 4. ✓
- §7 lifecycle cleanup → Task 6. Token-auth = flagged owner TODO (Task 11 memory), correctly deferred per spec. ✓
- §8 encoding-status UX (authoring poll + learner guard) → Tasks 7, 11. ✓
- §9 testing → each task is TDD; unit tests for signature/URL/gate, component tests for dialog/player. ✓
- §10 i18n → Task 10. ✓
- §11 owner open items → recorded in Task 11 memory + seed values marked runtime-tunable. ✓

**2. Placeholder scan** — Tasks 6, 8, 10, 11 reference "locate via grep / mirror existing" for spots that depend on the current file's private helpers (LessonEditor's `handleVideoChange` internals, the i18n catalog path, the learner lesson view path). These are lookups in existing code, not unimplemented logic — the exact edits and code are given. No "TODO/TBD/implement later" in any code step.

**3. Type consistency**

- `bunnyVideoId: string | null` consistent across schema, validation, LessonEditor state, save payload, cleanup.
- `VideoSourceResult { url, bunnyVideoId }` produced by Task 7, consumed by Task 8's `handleVideoChange`.
- Bunny helper signatures (`createBunnyVideo`, `signTusUpload`, `getBunnyVideoStatus`, `deleteBunnyVideo`, `bunnyHlsUrl`) consistent between Task 2 (definition) and Tasks 4/5/6 (consumers).
- `getFeatureValueForTier(tier, key)` defined in Task 3, consumed in Task 4.
- `kindOf` returns `"hls"` (Task 9) — matched by the render + setup-effect branches in the same task.
