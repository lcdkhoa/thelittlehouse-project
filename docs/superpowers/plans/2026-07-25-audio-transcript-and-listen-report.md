# Audio Transcript + Listen-Count Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give audio a transcript the teacher controls the reveal of, and give teachers a readable report of how many times each learner played a quiz question's audio.

**Architecture:** Transcript text lives on the audio **file** (`MediaAsset.transcript`) with a per-usage override (`Question.data.audioTranscript`, `Lesson.audioTranscript`); one pure resolver decides which wins and whether the current reader may see it yet, and the server withholds the text from the exam payload entirely when the reveal is `after_submit` — it arrives via the submit response, exactly like `explanation` already does. The listen report adds a `playedAt DateTime[]` timeline to the existing `QuizAudioPlay` row, surfaces a cheap aggregate in the gradebook cell, and lazy-loads the full timeline through a new course-scoped route.

**Tech Stack:** Next.js 16 App Router route handlers, Prisma 7 (Postgres, `littlehouse` schema), zod validation, MUI 9 + Emotion client components, Vitest + RTL.

**Spec:** `docs/superpowers/specs/2026-07-25-audio-transcript-and-listen-report-design.md`

## Global Constraints

- **Two phases, separable.** Phase A (Tasks 2–10) = transcript. Phase B (Tasks 11–14) = listen report. Task 1 (migration) serves both. Stopping after Task 10 leaves a coherent shipped feature.
- **Test policy (D-245 + D-234):** new **libs and routes MUST have tests**; new **UI tests are deferred** — do not write `.test.tsx` for the component tasks. Target ~80% on new non-UI code. Never lower `vitest.config.ts`'s 90% floor or `coverage-baseline.json`.
- **Role coverage is mandatory (D-213):** any route test must cover every role branch that changes behaviour — owner, **ACCEPTED co-teacher**, pending co-teacher, unrelated teacher, student, admin, guest — and assert observable payloads, never mock calls.
- **Pure libs must not import `@/lib/api-helpers`** — it pulls `auth` → `prisma` and throws at import without `DATABASE_URL` (the D-248 trap). Use `@/lib/domain-error` if an error type is needed.
- **i18n:** every user-facing string goes in **both** `src/i18n/messages/vi.ts` and `en.ts`. Never hardcode copy in a component.
- **No new `FEATURE_REGISTRY` key.** Transcript is free on every plan (spec §2, decision 5). Do not add a gate, a padlock, or a seed entry.
- **Never run `npm run format`** (reformats ~873 files). Run `npx prettier --write <files you touched>`.
- **Before any push:** `npm run build` (not just `tsc` — stale `.next/dev/types` makes `tsc --noEmit` skip semantic checks) **and** `npm run lint`, both green.
- **Migrations are hand-authored**, then `npm run db:migrate:deploy`. `prisma migrate dev` is unreliable here.
- **Column naming in hand-authored SQL:** tables are snake_case (`@@map`), **columns are camelCase and quoted** — see `prisma/migrations/20260725000000_quiz_audio_plays/migration.sql`.
- **Commits:** author `lcdkhoa <lcdkhoa@hotmail.com>`, **no `Co-Authored-By:` trailer**.
- **Never fork the quiz renderer.** `src/app/courses/components/QuizQuestionItem.tsx` renders every question type for both the full-page runner and the in-video checkpoint (D-183); a GROUP child uses the same components (D-187). Extend it; do not add a second transcript renderer.

## File Structure

| File                                                                                | Responsibility                                                                                                           |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `prisma/migrations/20260726000000_audio_transcript_and_play_timeline/migration.sql` | the four additive columns                                                                                                |
| `prisma/schema.prisma`                                                              | `MediaAsset.transcript`/`transcriptSource`, `Lesson.audioTranscript`, `QuizAudioPlay.playedAt`                           |
| `src/lib/audio-transcript.ts` **(new, pure)**                                       | `resolveTranscript` / `resolveReveal` / `readQuestionTranscript` / `canSeeTranscript` — the only place reveal is decided |
| `src/lib/audio-transcript-server.ts` **(new, server-only)**                         | `loadAssetTranscripts(urls)` — one Prisma lookup shared by four routes                                                   |
| `src/lib/validation.ts`                                                             | transcript fields on `questionDataSchema`; `audioPlaysQuerySchema`                                                       |
| `src/app/api/lessons/[id]/quiz/route.ts`, `…/quiz/start/route.ts`                   | attach transcript to the served question, or withhold it                                                                 |
| `src/app/api/lessons/[id]/quiz/submit/route.ts`                                     | attach transcript to `results[]` (the reveal moment)                                                                     |
| `src/app/api/lessons/[id]/route.ts`                                                 | lesson transcript, withheld under a module lock                                                                          |
| `src/app/api/media/assets/[id]/route.ts`                                            | accept `transcript` in PATCH                                                                                             |
| `src/app/api/lessons/[id]/quiz/audio-play/route.ts`                                 | append + cap `playedAt`                                                                                                  |
| `src/lib/gradebook.ts`                                                              | `GradebookCell.audio` cheap aggregate                                                                                    |
| `src/app/api/courses/[id]/audio-plays/route.ts` **(new)**                           | lazy per-question listen timeline, teacher-scoped                                                                        |
| `QuizEditor.tsx`, `LessonEditor.tsx`, `MediaManager.tsx`                            | authoring fields                                                                                                         |
| `QuizQuestionItem.tsx`, `LessonSideRail.tsx`, `LessonPane.tsx`                      | learner display                                                                                                          |
| `GradebookView.tsx`, `IntegrityDetailDialog.tsx`                                    | teacher report display                                                                                                   |

---

## Task 1: Migration + schema (both phases)

**Files:**

- Create: `prisma/migrations/20260726000000_audio_transcript_and_play_timeline/migration.sql`
- Modify: `prisma/schema.prisma` (`MediaAsset` ~L816-856, `Lesson` ~L754, `QuizAudioPlay` ~L1145-1160)

**Interfaces:**

- Produces: Prisma client fields `mediaAsset.transcript: string | null`, `mediaAsset.transcriptSource: string | null`, `lesson.audioTranscript: string | null`, `quizAudioPlay.playedAt: Date[]`.

- [ ] **Step 1: Write the migration SQL**

Create `prisma/migrations/20260726000000_audio_transcript_and_play_timeline/migration.sql`:

```sql
-- Audio transcripts + per-play timeline. Fully additive: 4 columns, no drops,
-- no data rewritten. Existing rows get NULL / an empty array.
--
-- transcript lives on the ASSET so reusing a clip carries its transcript along
-- (D-246/247 media reuse); lessons/questions may override it per usage.
-- playedAt records WHEN each granted play happened — QuizAudioPlay (D-250)
-- counted how many but never when. No backfill is possible for old rows.

ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "transcript" TEXT;
ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "transcriptSource" TEXT;
ALTER TABLE "littlehouse"."lessons" ADD COLUMN "audioTranscript" TEXT;
ALTER TABLE "littlehouse"."quiz_audio_plays" ADD COLUMN "playedAt" TIMESTAMP(3)[];
```

- [ ] **Step 2: Mirror the columns in `prisma/schema.prisma`**

In `model MediaAsset`, after the `name` / `description` pair:

```prisma
  // Transcript of an AUDIO asset, typed by the teacher (free on every plan).
  // Belongs to the FILE: reusing the clip in another question/lesson carries the
  // transcript with it. A usage may override it (Question.data.audioTranscript,
  // Lesson.audioTranscript) — `resolveTranscript` in src/lib/audio-transcript.ts
  // is the ONLY place that precedence is decided.
  transcript       String?
  // "manual" today. Reserved for a future ASR pass so adding it needs no migration.
  transcriptSource String?
```

In `model Lesson`, immediately after `audioUrl`:

```prisma
  // Per-lesson override of the audio asset's transcript. null = use the asset's.
  // Withheld exactly like audioUrl when the module is locked for a non-owner.
  audioTranscript     String?
```

In `model QuizAudioPlay`, after `plays`:

```prisma
  // One timestamp per GRANTED play. Capped on write (see audio-play/route.ts):
  // `plays` may run past maxPlays because the route increments before checking
  // the ceiling and never rolls back, so an uncapped array would be a write
  // amplification hole. Empty for every row written before this column existed —
  // no backfill is possible, so every reader must tolerate an empty array.
  playedAt   DateTime[]
```

- [ ] **Step 3: Apply and regenerate**

Run: `npm run db:migrate:deploy && npm run db:generate`
Expected: migration `20260726000000_audio_transcript_and_play_timeline` applied; client regenerated with no error.

- [ ] **Step 4: Verify the client sees the fields**

Run: `npx tsc --noEmit -p tsconfig.json 2>&1 | head -20`
Expected: no error mentioning `transcript`, `audioTranscript`, or `playedAt`.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260726000000_audio_transcript_and_play_timeline
git commit -m "feat(db): audio transcript columns + quiz audio play timeline"
```

---

## Task 2: The pure transcript resolver

**Files:**

- Create: `src/lib/audio-transcript.ts`
- Test: `src/lib/audio-transcript.test.ts`

**Interfaces:**

- Produces, consumed by Tasks 3–9:
  - `type TranscriptReveal = "always" | "after_submit"`
  - `TRANSCRIPT_REVEALS: readonly TranscriptReveal[]`
  - `TRANSCRIPT_MAX_LEN: 20000`
  - `resolveTranscript(usageOverride: string | null | undefined, assetTranscript: string | null | undefined): string | null`
  - `readQuestionTranscript(data: unknown): string | null`
  - `resolveReveal(data: unknown): TranscriptReveal`
  - `canSeeTranscript(opts: { reveal: TranscriptReveal; submitted: boolean; isOwnerOrAdmin: boolean }): boolean`

- [ ] **Step 1: Write the failing test**

Create `src/lib/audio-transcript.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  canSeeTranscript,
  readQuestionTranscript,
  resolveReveal,
  resolveTranscript,
  TRANSCRIPT_MAX_LEN,
} from "./audio-transcript";

describe("resolveTranscript", () => {
  it("prefers the per-usage override over the asset's", () => {
    expect(resolveTranscript("mine", "asset")).toBe("mine");
  });

  it("falls back to the asset's transcript when there is no override", () => {
    expect(resolveTranscript(null, "asset")).toBe("asset");
    expect(resolveTranscript(undefined, "asset")).toBe("asset");
  });

  it("treats a blank or whitespace-only override as absent", () => {
    expect(resolveTranscript("", "asset")).toBe("asset");
    expect(resolveTranscript("   \n ", "asset")).toBe("asset");
  });

  it("returns null when neither source has text", () => {
    expect(resolveTranscript(null, null)).toBeNull();
    expect(resolveTranscript("  ", "")).toBeNull();
  });

  it("trims the value it returns", () => {
    expect(resolveTranscript("  hello  ", null)).toBe("hello");
  });

  it("ignores non-string inputs instead of throwing", () => {
    expect(resolveTranscript(42 as never, null)).toBeNull();
  });
});

describe("readQuestionTranscript", () => {
  it("reads the override out of Question.data", () => {
    expect(readQuestionTranscript({ audioTranscript: "text" })).toBe("text");
  });

  it("returns null for absent, blank, wrong-typed, or nullish data", () => {
    expect(readQuestionTranscript({})).toBeNull();
    expect(readQuestionTranscript({ audioTranscript: "  " })).toBeNull();
    expect(readQuestionTranscript({ audioTranscript: 5 })).toBeNull();
    expect(readQuestionTranscript(null)).toBeNull();
    expect(readQuestionTranscript(undefined)).toBeNull();
  });
});

describe("resolveReveal", () => {
  it("returns 'always' only when explicitly set", () => {
    expect(resolveReveal({ audioTranscriptReveal: "always" })).toBe("always");
  });

  it("defaults to after_submit for absent, unknown, or nullish data", () => {
    expect(resolveReveal({})).toBe("after_submit");
    expect(resolveReveal({ audioTranscriptReveal: "after_submit" })).toBe("after_submit");
    expect(resolveReveal({ audioTranscriptReveal: "on_correct" })).toBe("after_submit");
    expect(resolveReveal(null)).toBe("after_submit");
    expect(resolveReveal(undefined)).toBe("after_submit");
  });
});

describe("canSeeTranscript", () => {
  it("always lets the author see it", () => {
    expect(
      canSeeTranscript({ reveal: "after_submit", submitted: false, isOwnerOrAdmin: true }),
    ).toBe(true);
  });

  it("shows an always-transcript before submitting", () => {
    expect(canSeeTranscript({ reveal: "always", submitted: false, isOwnerOrAdmin: false })).toBe(
      true,
    );
  });

  it("hides an after_submit transcript until the learner has submitted", () => {
    expect(
      canSeeTranscript({ reveal: "after_submit", submitted: false, isOwnerOrAdmin: false }),
    ).toBe(false);
    expect(
      canSeeTranscript({ reveal: "after_submit", submitted: true, isOwnerOrAdmin: false }),
    ).toBe(true);
  });
});

describe("TRANSCRIPT_MAX_LEN", () => {
  it("is the shared ceiling the validation schema reuses", () => {
    expect(TRANSCRIPT_MAX_LEN).toBe(20000);
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/audio-transcript.test.ts`
Expected: FAIL — `Failed to resolve import "./audio-transcript"`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/audio-transcript.ts`:

```ts
/**
 * Audio transcript resolution + reveal gating — pure logic.
 *
 * Transcript text belongs to the audio FILE (`MediaAsset.transcript`) so reusing a
 * clip carries it along, and a usage may override it (`Question.data.audioTranscript`
 * for a quiz prompt, `Lesson.audioTranscript` for an AUDIO lesson). Two sources of
 * truth is a deliberate trade for override-ability; what keeps it from becoming a bug
 * is that THIS module is the only place the precedence and the reveal are decided.
 * Every reader — quiz serve, quiz submit, lesson serve, the teacher editors — calls
 * these functions rather than reimplementing the rule.
 *
 * Pure by design: no Prisma, no React, no "server-only". Do NOT import
 * `@/lib/api-helpers` here — it pulls in auth → prisma and throws at import time
 * without `DATABASE_URL` (the D-248 trap; `src/lib/quiz-audio-plays.ts` carries the
 * same warning). Use `@/lib/domain-error` if this ever needs to throw.
 */

/** When a learner may read a quiz question's transcript. */
export type TranscriptReveal = "always" | "after_submit";

export const TRANSCRIPT_REVEALS = ["always", "after_submit"] as const;

/** Shared ceiling so the schema and the editors agree on one number. */
export const TRANSCRIPT_MAX_LEN = 20000;

/** Trim to a non-empty string, or null. Non-strings are treated as absent. */
function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Per-usage override wins; otherwise the asset's. A blank override means "no
 * override" rather than "deliberately empty" — a teacher who clears the field
 * expects the file's transcript back, not a blank panel.
 */
export function resolveTranscript(
  usageOverride: string | null | undefined,
  assetTranscript: string | null | undefined,
): string | null {
  return text(usageOverride) ?? text(assetTranscript);
}

/** Read a quiz question's override out of its `data` JSON. */
export function readQuestionTranscript(data: unknown): string | null {
  return text((data as { audioTranscript?: unknown } | null | undefined)?.audioTranscript);
}

/**
 * Read the reveal policy off `Question.data`. Anything unrecognised — including a
 * value from a future/rolled-back option set — falls back to `after_submit`: the
 * default must fail CLOSED, so a teacher who never touched the setting gets the
 * safe behaviour rather than a leaked exam.
 */
export function resolveReveal(data: unknown): TranscriptReveal {
  const raw = (data as { audioTranscriptReveal?: unknown } | null | undefined)
    ?.audioTranscriptReveal;
  return raw === "always" ? "always" : "after_submit";
}

/**
 * The single gate. `submitted` means "this reader already holds a graded result for
 * this question" — never "the client thinks it is done". Owners/admins always see it:
 * they wrote it, and the preview would be useless without it.
 */
export function canSeeTranscript(opts: {
  reveal: TranscriptReveal;
  submitted: boolean;
  isOwnerOrAdmin: boolean;
}): boolean {
  if (opts.isOwnerOrAdmin) return true;
  return opts.reveal === "always" || opts.submitted;
}
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `npx vitest run src/lib/audio-transcript.test.ts`
Expected: PASS, 15 tests.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/audio-transcript.ts src/lib/audio-transcript.test.ts
git add src/lib/audio-transcript.ts src/lib/audio-transcript.test.ts
git commit -m "feat(quiz): pure resolver for audio transcript text + reveal gating"
```

---

## Task 3: Server-side asset-transcript lookup

**Files:**

- Create: `src/lib/audio-transcript-server.ts`
- Test: `src/lib/audio-transcript-server.test.ts`

**Interfaces:**

- Consumes: nothing from Task 2 (independent).
- Produces: `loadAssetTranscripts(urls: (string | null | undefined)[]): Promise<Map<string, string>>` — url → transcript, used by Tasks 4, 5, 6.

- [ ] **Step 1: Write the failing test**

Create `src/lib/audio-transcript-server.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("server-only", () => ({}));

import { loadAssetTranscripts } from "./audio-transcript-server";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("loadAssetTranscripts", () => {
  it("maps each url to its asset transcript", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([
      { url: "https://r2/a.mp3", transcript: "hello" },
    ] as never);

    const map = await loadAssetTranscripts(["https://r2/a.mp3"]);

    expect(map.get("https://r2/a.mp3")).toBe("hello");
  });

  it("skips the query entirely when there is no url to look up", async () => {
    const map = await loadAssetTranscripts([null, undefined, ""]);

    expect(map.size).toBe(0);
    expect(prismaMock.mediaAsset.findMany).not.toHaveBeenCalled();
  });

  it("de-duplicates urls so a clip reused across questions is fetched once", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([] as never);

    await loadAssetTranscripts(["https://r2/a.mp3", "https://r2/a.mp3"]);

    const arg = prismaMock.mediaAsset.findMany.mock.calls[0]?.[0] as {
      where: { url: { in: string[] } };
    };
    expect(arg.where.url.in).toEqual(["https://r2/a.mp3"]);
  });

  it("omits assets with no transcript rather than mapping them to empty strings", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([
      { url: "https://r2/a.mp3", transcript: null },
      { url: "https://r2/b.mp3", transcript: "   " },
    ] as never);

    const map = await loadAssetTranscripts(["https://r2/a.mp3", "https://r2/b.mp3"]);

    expect(map.size).toBe(0);
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/audio-transcript-server.test.ts`
Expected: FAIL — cannot resolve `./audio-transcript-server`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/audio-transcript-server.ts`:

```ts
import "server-only";
import { prisma } from "./prisma";

/**
 * Fetch the file-level transcripts for a batch of audio urls in ONE query.
 *
 * `MediaAsset.url` is the canonical public url and is `@unique`, and it is the exact
 * value stored in `Question.mediaUrl` / `Lesson.audioUrl` — that identity is what
 * lets a transcript follow a reused clip. Audio pasted as an external direct-file
 * url has no asset row at all and simply yields no entry; the per-usage override is
 * how those get a transcript.
 *
 * Returns url → transcript, omitting assets whose transcript is null/blank so
 * callers can treat "present in the map" as "has text".
 */
export async function loadAssetTranscripts(
  urls: (string | null | undefined)[],
): Promise<Map<string, string>> {
  const unique = [...new Set(urls.filter((u): u is string => !!u && u.length > 0))];
  if (unique.length === 0) return new Map();

  const assets = await prisma.mediaAsset.findMany({
    where: { url: { in: unique } },
    select: { url: true, transcript: true },
  });

  const map = new Map<string, string>();
  for (const a of assets) {
    const text = a.transcript?.trim();
    if (a.url && text) map.set(a.url, text);
  }
  return map;
}
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `npx vitest run src/lib/audio-transcript-server.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/audio-transcript-server.ts src/lib/audio-transcript-server.test.ts
git add src/lib/audio-transcript-server.ts src/lib/audio-transcript-server.test.ts
git commit -m "feat(quiz): batched lookup of file-level audio transcripts"
```

---

## Task 4: Validation — transcript fields + the report query

**Files:**

- Modify: `src/lib/validation.ts` (`questionDataSchema` ~L490-503; the `leafChildSchema` `data` block ~L440-452; append `audioPlaysQuerySchema` at the end)
- Test: `src/lib/validation.test.ts` (append)

**Interfaces:**

- Consumes: `TRANSCRIPT_MAX_LEN`, `TRANSCRIPT_REVEALS` from Task 2.
- Produces: `Question.data` accepts `audioTranscript?: string` + `audioTranscriptReveal?: "always" | "after_submit"`; `audioPlaysQuerySchema` parses `{ userId, lessonId }` (used by Task 13).

- [ ] **Step 1: Write the failing test**

Append to `src/lib/validation.test.ts`:

```ts
describe("questionDataSchema — audio transcript (D-251)", () => {
  it("accepts a transcript override and an explicit reveal", () => {
    const parsed = questionDataSchema.parse({
      audioTranscript: "Woman: Good morning.",
      audioTranscriptReveal: "always",
    });
    expect(parsed?.audioTranscript).toBe("Woman: Good morning.");
    expect(parsed?.audioTranscriptReveal).toBe("always");
  });

  it("accepts data with neither field (every pre-existing question)", () => {
    expect(() => questionDataSchema.parse({ audioMaxPlays: 3 })).not.toThrow();
  });

  it("rejects an unknown reveal value", () => {
    expect(() => questionDataSchema.parse({ audioTranscriptReveal: "on_correct" })).toThrow();
  });

  it("rejects a transcript past the shared ceiling", () => {
    expect(() => questionDataSchema.parse({ audioTranscript: "x".repeat(20001) })).toThrow();
  });
});

describe("audioPlaysQuerySchema", () => {
  it("parses a well-formed query", () => {
    expect(audioPlaysQuerySchema.parse({ userId: "u1", lessonId: "l1" })).toEqual({
      userId: "u1",
      lessonId: "l1",
    });
  });

  it("rejects a missing or empty userId/lessonId", () => {
    expect(() => audioPlaysQuerySchema.parse({ lessonId: "l1" })).toThrow();
    expect(() => audioPlaysQuerySchema.parse({ userId: "", lessonId: "l1" })).toThrow();
  });
});
```

Add `questionDataSchema` and `audioPlaysQuerySchema` to the existing import from `./validation` at the top of that test file.

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/validation.test.ts -t "audio transcript"`
Expected: FAIL — `audioTranscriptReveal` stripped (so `toBe("always")` fails) and `audioPlaysQuerySchema` is not exported.

- [ ] **Step 3: Add the fields**

In `src/lib/validation.ts`, beside `audioMaxPlaysField` (~L363) add the shared field definitions:

```ts
// Transcript of a question's audio prompt (D-251). Free on every plan. The text
// normally lives on the MediaAsset; this is the per-usage override. `reveal`
// defaults to after_submit at READ time (resolveReveal) rather than here, so an
// omitted key and an old question behave identically.
const audioTranscriptField = z.string().trim().max(TRANSCRIPT_MAX_LEN);
const audioTranscriptRevealField = z.enum(TRANSCRIPT_REVEALS);
```

Add the import at the top of the file:

```ts
import { TRANSCRIPT_MAX_LEN, TRANSCRIPT_REVEALS } from "./audio-transcript";
```

Then add both keys in **two** places — `questionDataSchema` (~L497) and the `leafChildSchema` `data` object (~L448), so a GROUP child accepts them too (D-187: a child is not a new type):

```ts
        audioMaxPlays: audioMaxPlaysField.optional(),
        audioTranscript: audioTranscriptField.optional(),
        audioTranscriptReveal: audioTranscriptRevealField.optional(),
```

Append at the end of `src/lib/validation.ts`:

```ts
// Query for GET /api/courses/[id]/audio-plays (D-251): one learner × one lesson.
// Deliberately narrow — this route returns per-play timestamps, so it is never a
// bulk export.
export const audioPlaysQuerySchema = z.object({
  userId: z.string().min(1),
  lessonId: z.string().min(1),
});
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `npx vitest run src/lib/validation.test.ts`
Expected: PASS, including the 6 new tests and every pre-existing one.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/validation.ts src/lib/validation.test.ts
git add src/lib/validation.ts src/lib/validation.test.ts
git commit -m "feat(quiz): validate audio transcript override + reveal, and the listen-report query"
```

---

## Task 5: Quiz serve routes — attach or withhold the transcript

**Files:**

- Modify: `src/app/api/lessons/[id]/quiz/route.ts` (learner strip, after L139 and inside `base` ~L145-158)
- Modify: `src/app/api/lessons/[id]/quiz/start/route.ts` (~L117-140)
- Test: `src/app/api/lessons/[id]/quiz/route.test.ts` (append)

**Interfaces:**

- Consumes: `canSeeTranscript`, `readQuestionTranscript`, `resolveReveal` (Task 2); `loadAssetTranscripts` (Task 3).
- Produces: a served question may carry a **top-level** `audioTranscript: string | null`.

**Why top-level and not inside `data`:** the learner strip _replaces_ `data` wholesale per question type (`route.ts:170-211` returns a fresh `data` object or `null`), which is exactly why `audioMaxPlays` is already hoisted onto `base` (`route.ts:154`). A transcript nested in `data` would be silently dropped for most types.

**How `submitted` is derived here — do not guess:** the serve route itself rebuilds the post-submission review. `lastAttempt.results` is constructed only when `userProgress?.status === "COMPLETED"` and the quiz is not an exam (`route.ts:97-107`). So on this path `submitted === lastAttempt !== null`. A learner who submitted and **failed** therefore gets no transcript on reload — the same asymmetry the answer key already has (D-228), and deliberate: the transcript rides with the answer key, not ahead of it.

- [ ] **Step 1: Write the failing test**

Append to `src/app/api/lessons/[id]/quiz/route.test.ts` (follow the mocks already established at the top of that file; add `loadAssetTranscripts` to them):

```ts
describe("GET /api/lessons/[id]/quiz — audio transcript (D-251)", () => {
  const audioQuestion = {
    id: "q1",
    quizId: "qz1",
    prompt: "Listen",
    type: "SINGLE_CHOICE",
    points: 1,
    sortOrder: 0,
    explanation: "because",
    atSeconds: null,
    mediaUrl: "https://r2/a.mp3",
    mediaKind: "AUDIO",
    data: { audioTranscript: "Woman: Good morning." },
    options: [{ id: "o1", text: "a", isCorrect: true, sortOrder: 0 }],
  };

  it("withholds an after_submit transcript from a learner who has not submitted", async () => {
    // arrange a signed-in learner with no completed progress, then:
    const body = await callGet();
    expect(body.data.questions[0].audioTranscript).toBeNull();
    // the raw text must not appear anywhere in the payload
    expect(JSON.stringify(body)).not.toContain("Good morning");
  });

  it("serves an always transcript to a learner before submitting", async () => {
    // same, with data.audioTranscriptReveal = "always"
    const body = await callGet();
    expect(body.data.questions[0].audioTranscript).toBe("Woman: Good morning.");
  });

  it("serves an after_submit transcript once the learner has a completed attempt", async () => {
    // userProgress.status = "COMPLETED" + a scored attempt with answers
    const body = await callGet();
    expect(body.data.questions[0].audioTranscript).toBe("Woman: Good morning.");
  });

  it("falls back to the asset transcript when the question has no override", async () => {
    // question data = { audioTranscriptReveal: "always" }, asset map has the url
    const body = await callGet();
    expect(body.data.questions[0].audioTranscript).toBe("From the file");
  });

  it("serves an always transcript to a guest (no signed-in user)", async () => {
    const body = await callGet();
    expect(body.data.questions[0].audioTranscript).toBe("Woman: Good morning.");
  });

  it("gives the owner the transcript regardless of reveal (author preview)", async () => {
    // gate.isOwnerOrAdmin = true → the early return at route.ts:125
    const body = await callGet();
    expect(body.data.questions[0].data.audioTranscript).toBe("Woman: Good morning.");
  });

  it("omits the field entirely for a question with no audio", async () => {
    const body = await callGet();
    expect(body.data.questions[0].audioTranscript).toBeUndefined();
  });
});
```

Write `callGet` as a local helper that sets the mocked `getLessonGate` / `prismaMock.quiz.findUnique` / `prismaMock.lessonProgress.findUnique` / `prismaMock.quizAttempt.findMany` values per case and returns `await (await GET(makeReq(), params)).json()`, mirroring the existing tests in the file.

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run "src/app/api/lessons/[id]/quiz/route.test.ts" -t "audio transcript"`
Expected: FAIL — `audioTranscript` is `undefined` on every case (the field does not exist yet).

- [ ] **Step 3: Implement in `quiz/route.ts`**

Add imports:

```ts
import { loadAssetTranscripts } from "@/lib/audio-transcript-server";
import {
  canSeeTranscript,
  readQuestionTranscript,
  resolveReveal,
  resolveTranscript,
} from "@/lib/audio-transcript";
```

Immediately after the `playsByQuestion` map is built (after `route.ts:139`), add:

```ts
// File-level transcripts for every audio prompt in this quiz, in one query.
// Fetched for guests too: an `always` transcript is public to anyone who can
// see the question at all.
const assetTranscripts = await loadAssetTranscripts(
  quiz.questions.filter((q) => q.mediaKind === "AUDIO").map((q) => q.mediaUrl),
);
// The learner may read an `after_submit` transcript exactly when they can read
// the answer key — i.e. when this route rebuilt a reviewable attempt above.
const hasSubmitted = lastAttempt !== null;
```

Inside `base` (after the `audioMaxPlays` spread at `route.ts:151-158`), add:

```ts
          // Transcript (D-251). Hoisted to the top level on purpose: the per-type
          // strip below REPLACES `data`, so anything nested there would be dropped.
          // null (not omitted) when audio exists but is not revealed yet, so the
          // client can tell "no transcript authored" from "not yet".
          ...(q.mediaKind === "AUDIO"
            ? {
                audioTranscript: canSeeTranscript({
                  reveal: resolveReveal(q.data),
                  submitted: hasSubmitted,
                  isOwnerOrAdmin: false,
                })
                  ? resolveTranscript(
                      readQuestionTranscript(q.data),
                      assetTranscripts.get(q.mediaUrl ?? ""),
                    )
                  : null,
              }
            : {}),
```

`isOwnerOrAdmin: false` is correct here: the owner/admin path already returned at `route.ts:125` with the untouched `data` (override included).

- [ ] **Step 4: Implement the same in `start/route.ts`**

The exam path serves per-attempt. Apply the identical block there: load `assetTranscripts` next to the existing `quizAudioPlay.findMany` (`start/route.ts:117`) and attach `audioTranscript` beside `audioMaxPlays` (`start/route.ts:137`). On this path `submitted` is always `false` — a freshly started attempt has no result yet, so only an `always` transcript is served:

```ts
                audioTranscript: canSeeTranscript({
                  reveal: resolveReveal(q.data),
                  submitted: false,
                  isOwnerOrAdmin: false,
                })
                  ? resolveTranscript(
                      readQuestionTranscript(q.data),
                      assetTranscripts.get(q.mediaUrl ?? ""),
                    )
                  : null,
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run "src/app/api/lessons/[id]/quiz/route.test.ts" "src/app/api/lessons/[id]/quiz/start/route.test.ts"`
Expected: PASS, all new and pre-existing tests.

- [ ] **Step 6: Commit**

```bash
npx prettier --write "src/app/api/lessons/[id]/quiz/route.ts" "src/app/api/lessons/[id]/quiz/start/route.ts" "src/app/api/lessons/[id]/quiz/route.test.ts"
git add "src/app/api/lessons/[id]/quiz/route.ts" "src/app/api/lessons/[id]/quiz/start/route.ts" "src/app/api/lessons/[id]/quiz/route.test.ts"
git commit -m "feat(quiz): serve audio transcripts only when the reveal allows it"
```

---

## Task 6: Submit route — the reveal moment

**Files:**

- Modify: `src/app/api/lessons/[id]/quiz/submit/route.ts` (`results` map ~L90-95)
- Test: `src/app/api/lessons/[id]/quiz/submit/route.test.ts` (append)

**Interfaces:**

- Consumes: `loadAssetTranscripts`, `resolveTranscript`, `readQuestionTranscript` (Tasks 2–3).
- Produces: each entry of `results[]` may carry `audioTranscript: string | null`.

The grading lib stays pure — `gradeQuestion` is not touched. The transcript is grafted onto its output in the route, which is also where `explanation` is already revealed ("explanations are only revealed here, after submission", `submit/route.ts:25`). Both the guest/preview return (`:118`) and the learner return (`:263`) share the same `results` array, so both are covered by one change.

- [ ] **Step 1: Write the failing test**

Append to `src/app/api/lessons/[id]/quiz/submit/route.test.ts`:

```ts
describe("POST /api/lessons/[id]/quiz/submit — audio transcript (D-251)", () => {
  it("reveals an after_submit transcript in the graded results", async () => {
    const body = await submit({
      questionData: { audioTranscript: "Woman: Good morning." },
      mediaKind: "AUDIO",
      mediaUrl: "https://r2/a.mp3",
    });
    expect(body.data.results[0].audioTranscript).toBe("Woman: Good morning.");
  });

  it("reveals it to a guest submitting through a share token", async () => {
    const body = await submitAsGuest({
      questionData: { audioTranscript: "Woman: Good morning." },
      mediaKind: "AUDIO",
      mediaUrl: "https://r2/a.mp3",
    });
    expect(body.data.results[0].audioTranscript).toBe("Woman: Good morning.");
  });

  it("falls back to the file-level transcript", async () => {
    const body = await submit({
      questionData: {},
      mediaKind: "AUDIO",
      mediaUrl: "https://r2/a.mp3",
      assetTranscript: "From the file",
    });
    expect(body.data.results[0].audioTranscript).toBe("From the file");
  });

  it("returns null for an audio question with no transcript anywhere", async () => {
    const body = await submit({
      questionData: {},
      mediaKind: "AUDIO",
      mediaUrl: "https://r2/a.mp3",
    });
    expect(body.data.results[0].audioTranscript).toBeNull();
  });

  it("omits the field for a question with no audio", async () => {
    const body = await submit({ questionData: {}, mediaKind: null, mediaUrl: null });
    expect(body.data.results[0].audioTranscript).toBeUndefined();
  });
});
```

Implement `submit` / `submitAsGuest` as local helpers over the file's existing mock setup (`getLessonGate`, `verifyShareToken`, `prismaMock.quiz.findUnique`, `loadAssetTranscripts`).

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run "src/app/api/lessons/[id]/quiz/submit/route.test.ts" -t "audio transcript"`
Expected: FAIL — `audioTranscript` undefined in every case.

- [ ] **Step 3: Implement**

Add imports:

```ts
import { loadAssetTranscripts } from "@/lib/audio-transcript-server";
import { readQuestionTranscript, resolveTranscript } from "@/lib/audio-transcript";
```

Replace the `results` map (`submit/route.ts:90-95`) with:

```ts
// File-level transcripts for the audio prompts in the graded set (D-251).
const assetTranscripts = await loadAssetTranscripts(
  gradableQuestions.filter((q) => q.mediaKind === "AUDIO").map((q) => q.mediaUrl),
);

let totalPoints = 0;
let earned = 0;
const results = gradableQuestions.map((q) => {
  totalPoints += q.points;
  const grade = gradeQuestion(q, answers);
  earned += grade.earned;
  // Submitting IS the reveal moment, so no reveal check is needed here — this
  // is the same channel `explanation` uses. The transcript is grafted on in the
  // route rather than inside gradeQuestion, which stays a pure grading lib.
  if (q.mediaKind !== "AUDIO") return grade;
  return {
    ...grade,
    audioTranscript: resolveTranscript(
      readQuestionTranscript(q.data),
      assetTranscripts.get(q.mediaUrl ?? ""),
    ),
  };
});
```

If `gradableQuestions`' select does not already include `mediaKind` / `mediaUrl` / `data`, add them to the `prisma.quiz.findUnique` include so this compiles.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run "src/app/api/lessons/[id]/quiz/submit/route.test.ts"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/lessons/[id]/quiz/submit/route.ts" "src/app/api/lessons/[id]/quiz/submit/route.test.ts"
git add "src/app/api/lessons/[id]/quiz/submit/route.ts" "src/app/api/lessons/[id]/quiz/submit/route.test.ts"
git commit -m "feat(quiz): reveal the audio transcript with the graded results"
```

---

## Task 7: Lesson serve + asset PATCH

**Files:**

- Modify: `src/app/api/lessons/[id]/route.ts` (GET return, L29-33)
- Modify: `src/app/api/media/assets/[id]/route.ts` (`patchSchema` L21-24, `DETAIL_SELECT` L26-43, PATCH data L94-98)
- Test: `src/app/api/lessons/[id]/route.test.ts`, `src/app/api/media/assets/[id]/route.test.ts` (append to each)

**Interfaces:**

- Consumes: `resolveTranscript` (Task 2), `loadAssetTranscripts` (Task 3), `TRANSCRIPT_MAX_LEN` (Task 2).
- Produces: `GET /api/lessons/[id]` returns `audioTranscript: string | null`; `PATCH /api/media/assets/[id]` accepts `{ transcript?: string | null }`.

- [ ] **Step 1: Write the failing tests**

Append to `src/app/api/lessons/[id]/route.test.ts`:

```ts
describe("GET /api/lessons/[id] — audio transcript (D-251)", () => {
  it("returns the lesson override when present", async () => {
    // lesson.audioTranscript = "Mine", asset map has "From the file"
    const body = await callGet({ locked: false });
    expect(body.data.audioTranscript).toBe("Mine");
  });

  it("falls back to the asset transcript", async () => {
    const body = await callGet({ locked: false });
    expect(body.data.audioTranscript).toBe("From the file");
  });

  it("withholds the transcript when the module is locked for a non-owner", async () => {
    const body = await callGet({ locked: true, isOwnerOrAdmin: false });
    expect(body.data.audioTranscript).toBeNull();
    expect(body.data.audioUrl).toBeNull();
    expect(JSON.stringify(body)).not.toContain("Mine");
  });

  it("still serves it to the owner while the module is locked", async () => {
    const body = await callGet({ locked: true, isOwnerOrAdmin: true });
    expect(body.data.audioTranscript).toBe("Mine");
  });
});
```

Append to `src/app/api/media/assets/[id]/route.test.ts`:

```ts
describe("PATCH /api/media/assets/[id] — transcript (D-251)", () => {
  it("saves a transcript and stamps the source as manual", async () => {
    // owner teacher patching their own asset
    await callPatch({ transcript: "Woman: Good morning." });
    const arg = prismaMock.mediaAsset.update.mock.calls[0]?.[0] as {
      data: { transcript: string; transcriptSource: string };
    };
    expect(arg.data.transcript).toBe("Woman: Good morning.");
    expect(arg.data.transcriptSource).toBe("manual");
  });

  it("clears the transcript and its source on null", async () => {
    await callPatch({ transcript: null });
    const arg = prismaMock.mediaAsset.update.mock.calls[0]?.[0] as {
      data: { transcript: null; transcriptSource: null };
    };
    expect(arg.data.transcript).toBeNull();
    expect(arg.data.transcriptSource).toBeNull();
  });

  it("leaves the transcript untouched by a name-only patch", async () => {
    await callPatch({ name: "clip" });
    const arg = prismaMock.mediaAsset.update.mock.calls[0]?.[0] as {
      data: Record<string, unknown>;
    };
    expect("transcript" in arg.data).toBe(false);
  });

  it("rejects a transcript past the ceiling", async () => {
    const res = await rawPatch({ transcript: "x".repeat(20001) });
    expect(res.status).toBe(400);
  });

  it("refuses a student", async () => {
    const res = await rawPatchAs({ role: "student" }, { transcript: "x" });
    expect(res.status).toBe(403);
  });

  it("404s a teacher patching someone else's asset", async () => {
    const res = await rawPatchAsOtherTeacher({ transcript: "x" });
    expect(res.status).toBe(404);
  });
});
```

- [ ] **Step 2: Run them and watch them fail**

Run: `npx vitest run "src/app/api/lessons/[id]/route.test.ts" "src/app/api/media/assets/[id]/route.test.ts" -t "D-251"`
Expected: FAIL — `audioTranscript` undefined; `transcript` stripped by `patchSchema`.

- [ ] **Step 3: Implement the lesson GET**

In `src/app/api/lessons/[id]/route.ts`, add imports:

```ts
import { loadAssetTranscripts } from "@/lib/audio-transcript-server";
import { resolveTranscript } from "@/lib/audio-transcript";
```

Replace the return at L29-33 with:

```ts
// An AUDIO lesson's transcript follows exactly the same lock rule as the audio
// itself — otherwise it becomes a way to read a locked lesson's content.
const assetTranscripts = gate.lock.locked
  ? new Map<string, string>()
  : await loadAssetTranscripts([lesson.audioUrl]);

return jsonOk({
  ...lesson,
  videoUrl: gate.lock.locked ? null : lesson.videoUrl,
  audioUrl: gate.lock.locked ? null : lesson.audioUrl,
  audioTranscript: gate.lock.locked
    ? null
    : resolveTranscript(lesson.audioTranscript, assetTranscripts.get(lesson.audioUrl ?? "")),
});
```

Note the lock check happens for a non-owner only: `getLessonGate` reports `lock.locked` and the existing lines already treat it as authoritative — an owner viewing a locked module gets `lock.locked === false` from the gate, which is why `audioUrl` is already served to them.

- [ ] **Step 4: Implement the asset PATCH**

In `src/app/api/media/assets/[id]/route.ts`, extend `patchSchema`:

```ts
const patchSchema = z.object({
  name: z.string().min(1).max(300).optional(),
  description: z.string().max(2000).nullable().optional(),
  // Transcript of an AUDIO asset (D-251). Free on every plan; null clears it.
  transcript: z.string().max(TRANSCRIPT_MAX_LEN).nullable().optional(),
});
```

Add `transcript: true` and `transcriptSource: true` to `DETAIL_SELECT`, add the import:

```ts
import { TRANSCRIPT_MAX_LEN } from "@/lib/audio-transcript";
```

and extend the update payload (L94-98):

```ts
      data: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        // `transcriptSource` is stamped alongside the text so a future ASR pass can
        // tell machine output from a human edit without another migration.
        ...(patch.transcript !== undefined
          ? patch.transcript === null || patch.transcript.trim() === ""
            ? { transcript: null, transcriptSource: null }
            : { transcript: patch.transcript, transcriptSource: "manual" }
          : {}),
      },
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run "src/app/api/lessons/[id]/route.test.ts" "src/app/api/media/assets/[id]/route.test.ts"`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
npx prettier --write "src/app/api/lessons/[id]/route.ts" "src/app/api/media/assets/[id]/route.ts" "src/app/api/lessons/[id]/route.test.ts" "src/app/api/media/assets/[id]/route.test.ts"
git add "src/app/api/lessons/[id]/route.ts" "src/app/api/media/assets/[id]/route.ts" "src/app/api/lessons/[id]/route.test.ts" "src/app/api/media/assets/[id]/route.test.ts"
git commit -m "feat(lesson): serve audio-lesson transcripts and let teachers save them on the asset"
```

---

## Task 8: Teacher authoring UI + i18n

**Files:**

- Modify: `src/app/teach/multimedia/MediaManager.tsx` (edit state ~L165, PATCH body ~L247, row detail ~L371)
- Modify: `src/app/teach/components/QuizEditor.tsx` (draft type ~L163-177, `baseQuestionFields` ~L216-223, `WireQuestion.data` ~L269-282, `mapWireQuestion` ~L285, `withAudioBudget` ~L374-382, audio block JSX ~L741-770, dirty-check ~L2644, reset ~L2876, payload ~L3176)
- Modify: `src/app/teach/components/LessonEditor.tsx` (AUDIO branch ~L1482-1500, save body ~L600, state ~L134)
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`
- **No tests** — UI tests are deferred (D-245).

**Interfaces:**

- Consumes: `TRANSCRIPT_MAX_LEN`, `TranscriptReveal`, `TRANSCRIPT_REVEALS` (Task 2); the PATCH contract (Task 7); the `Question.data` keys (Task 4).

- [ ] **Step 1: Add the i18n keys**

In `src/i18n/messages/vi.ts` under the `teach.quiz` group:

```ts
    audioTranscript: "Transcript của audio",
    audioTranscriptHint:
      "Để trống thì dùng transcript của chính file audio (sửa trong Thư viện đa phương tiện). Nhập ở đây để ghi đè riêng cho câu hỏi này.",
    audioTranscriptReveal: "Khi nào học sinh xem được transcript",
    audioTranscriptRevealAlways: "Luôn bật",
    audioTranscriptRevealAfterSubmit: "Sau khi nộp bài",
```

under `teach.lesson`:

```ts
    audioTranscript: "Transcript của audio",
    audioTranscriptHint:
      "Để trống thì dùng transcript của chính file audio. Học sinh xem được trong tab Transcript.",
```

under the multimedia group:

```ts
    transcript: "Transcript",
    transcriptHint: "Chỉ dùng cho file audio. Mọi câu hỏi và bài học dùng file này sẽ thấy chung.",
    transcriptExternalHint: "Audio dán từ link ngoài không có trong thư viện, hãy nhập transcript ngay tại câu hỏi hoặc bài học.",
```

and the learner-facing label under `courses.quiz`:

```ts
    transcript: "Transcript",
    transcriptAfterSubmit: "Transcript sẽ hiện sau khi bạn nộp bài.",
```

Mirror **every** key in `src/i18n/messages/en.ts`:

```ts
    audioTranscript: "Audio transcript",
    audioTranscriptHint:
      "Leave empty to use the audio file's own transcript (edit it in the Media library). Type here to override it for this question only.",
    audioTranscriptReveal: "When learners may read the transcript",
    audioTranscriptRevealAlways: "Always visible",
    audioTranscriptRevealAfterSubmit: "After submitting",
    // teach.lesson
    audioTranscript: "Audio transcript",
    audioTranscriptHint:
      "Leave empty to use the audio file's own transcript. Learners read it in the Transcript tab.",
    // multimedia
    transcript: "Transcript",
    transcriptHint: "Audio files only. Every question and lesson using this file shares it.",
    transcriptExternalHint: "Audio pasted from an external link is not in the library — type its transcript on the question or lesson instead.",
    // courses.quiz
    transcript: "Transcript",
    transcriptAfterSubmit: "The transcript appears after you submit.",
```

- [ ] **Step 2: MediaManager — a transcript field for AUDIO assets**

Alongside the existing `editDescription` state add `editTranscript`, seed it where `setEditDescription(row.description ?? "")` runs (~L165) with `setEditTranscript(row.transcript ?? "")`, render a multiline `ModernTextField` (only when `row.kind === "AUDIO"`) labelled `t("…transcript")` with `ModernHelpTooltip` carrying `transcriptHint`, and include it in the PATCH body (~L247):

```ts
        body: JSON.stringify({
          name: editName,
          description: editDescription.trim() || null,
          ...(row.kind === "AUDIO" ? { transcript: editTranscript.trim() || null } : {}),
        }),
```

Add `transcript: string | null` to the row type at ~L56.

- [ ] **Step 3: QuizEditor — override + reveal beside the existing play-budget field**

Add to the `Question` draft type (~L167, next to `audioMaxPlays`):

```ts
// Transcript override + reveal for an audio prompt (D-251). Empty string = no
// override (fall back to the asset's). Free on every plan — no padlock here.
audioTranscript: string;
audioTranscriptReveal: TranscriptReveal;
```

Seed both in `baseQuestionFields()` (~L220): `audioTranscript: ""`, `audioTranscriptReveal: "after_submit"`. Add them to `WireQuestion["data"]` (~L273) and read them in `mapWireQuestion` (~L285). Extend `withAudioBudget` — rename nothing, just fold the new keys in the same way:

```ts
/**
 * Fold `audioMaxPlays` + transcript settings into a question's `data` regardless of
 * type (D-250/D-251) — an audio prompt is valid on every question type, so these
 * live outside the per-type payloads.
 */
function withAudioBudget<T extends object | undefined>(
  data: T,
  audioMaxPlays: number,
  audioTranscript: string,
  audioTranscriptReveal: TranscriptReveal,
) {
  const extra: Record<string, unknown> = {};
  if (audioMaxPlays > 0) extra.audioMaxPlays = audioMaxPlays;
  const text = audioTranscript.trim();
  if (text) extra.audioTranscript = text;
  // Only persist a non-default reveal: an omitted key already means after_submit
  // (resolveReveal), so writing it would just bloat every question's data.
  if (audioTranscriptReveal === "always") extra.audioTranscriptReveal = "always";
  if (Object.keys(extra).length === 0) return data;
  return { ...(data ?? {}), ...extra };
}
```

Update all three call sites (~L368, ~L3176, and the GROUP-child equivalent) to pass the new arguments; add both fields to the dirty check (~L2644) and to the reset object (~L2876).

Extend the audio JSX block (~L747-770) — it already renders only when `q.media?.kind === "AUDIO"`, which is exactly the right condition:

```tsx
                <ModernTextField
                  label={t("teach.quiz.audioTranscript")}
                  multiline
                  minRows={3}
                  size="small"
                  fullWidth
                  value={q.audioTranscript}
                  onChange={(e) =>
                    updateQuestion(qi, { audioTranscript: e.target.value.slice(0, TRANSCRIPT_MAX_LEN) })
                  }
                  helperText={t("teach.quiz.audioTranscriptHint")}
                  sx={{ mt: 1 }}
                />
                <ModernTextField
                  select
                  label={t("teach.quiz.audioTranscriptReveal")}
                  size="small"
                  value={q.audioTranscriptReveal}
                  onChange={(e) =>
                    updateQuestion(qi, {
                      audioTranscriptReveal: e.target.value as TranscriptReveal,
                    })
                  }
                  sx={{ mt: 1, width: 260 }}
                >
                  <MenuItem value="always">{t("teach.quiz.audioTranscriptRevealAlways")}</MenuItem>
                  <MenuItem value="after_submit">
                    {t("teach.quiz.audioTranscriptRevealAfterSubmit")}
                  </MenuItem>
                </ModernTextField>
```

- [ ] **Step 4: LessonEditor — a transcript field in the AUDIO branch**

Add `const [audioTranscript, setAudioTranscript] = useState(lesson.audioTranscript ?? "")` next to the existing `audioUrl` state (~L134), render a multiline field inside the AUDIO branch under the `<audio controls>` preview (~L1490), include `body.audioTranscript = audioTranscript.trim() || null` in the save payload beside `body.audioUrl` (~L600), and add `"audioTranscript"` to the `changes` list (~L520) so the dirty check notices it.

- [ ] **Step 5: Verify the build and lint**

Run: `npm run build && npm run lint`
Expected: both green. (`tsc --noEmit` alone is not sufficient — stale `.next/dev/types` makes it skip the repo-wide semantic check.)

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/app/teach/multimedia/MediaManager.tsx src/app/teach/components/QuizEditor.tsx src/app/teach/components/LessonEditor.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/teach/multimedia/MediaManager.tsx src/app/teach/components/QuizEditor.tsx src/app/teach/components/LessonEditor.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(teach): author audio transcripts on the file, per question, and per lesson"
```

---

## Task 9: Learner display

**Files:**

- Modify: `src/app/courses/components/QuizQuestionItem.tsx` (question type ~L80, after the prompt `QuizFieldMedia` at ~L405)
- Modify: `src/app/courses/components/LessonSideRail.tsx` (`TABS` L51-55, panel body L142-158, props L26-37)
- Modify: `src/app/courses/components/LessonPane.tsx` (`LessonSideRail` usage L702-707)
- **No tests** — deferred (D-245).

**Interfaces:**

- Consumes: the served `audioTranscript` field (Task 5), `results[].audioTranscript` (Task 6), `lesson.audioTranscript` (Task 7).

- [ ] **Step 1: Quiz — a collapsible transcript under the audio**

Add to the `Question` type (~L80): `audioTranscript?: string | null`, and to `QResult` (~L91): `audioTranscript?: string | null`.

Immediately **after** the prompt `QuizFieldMedia` block (which ends around L420), add:

```tsx
{
  /* Transcript of the audio prompt (D-251). The server decides whether we get
          the text at all — `always` arrives with the question, `after_submit`
          arrives on the graded result — so there is NO client-side gate here to
          get wrong. Rendered in this one component because QuizQuestionItem is the
          single renderer for every question type on both the full-page runner and
          the in-video checkpoint (D-183/D-187); a second transcript renderer is
          exactly the bug those decisions fixed. */
}
{
  q.mediaKind === "AUDIO" ? (
    <AudioTranscriptBlock text={r?.audioTranscript ?? q.audioTranscript ?? null} t={t} />
  ) : null;
}
```

Add the small presentational component at the bottom of the same file:

```tsx
/** Collapsed by default so a long script never pushes the question off-screen. */
function AudioTranscriptBlock({ text, t }: { text: string | null; t: (key: string) => string }) {
  const [open, setOpen] = useState(false);
  if (!text) return null;
  return (
    <Box sx={{ mt: 1 }}>
      <Button size="small" onClick={() => setOpen((v) => !v)} sx={{ textTransform: "none" }}>
        {t("courses.quiz.transcript")}
      </Button>
      <Collapse in={open}>
        <Box
          sx={{
            mt: 0.5,
            p: 1.5,
            borderRadius: 2,
            bgcolor: "action.hover",
            whiteSpace: "pre-wrap",
            fontSize: 14,
          }}
        >
          {text}
        </Box>
      </Collapse>
    </Box>
  );
}
```

`whiteSpace: "pre-wrap"` matters — a transcript's line breaks separate speakers and must survive. Plain text only: transcripts do **not** go through `MathText` (D-186 applies to answer fields, and a listening script carries no LaTeX).

- [ ] **Step 2: AUDIO lesson — activate the side-rail tab**

Add `transcript: string | null` to `LessonSideRail`'s props (L26-37), flip the tab's readiness so it depends on content:

```tsx
    { key: "transcript", label: t("courses.notes.transcript"), icon: <TextIcon size={20} />, ready: !!transcript },
```

and render it in the panel body, replacing the `tab === "transcript" ? … : …` placeholder branch (L154-156) with a real transcript panel when `tab === "transcript" && transcript`, keeping the existing "coming per lesson type" copy for `files`.

Pass it through from `LessonPane` (L702-707):

```tsx
<LessonSideRail
  notes={notes}
  onUpdate={(id, patch) => void updateNote(id, patch)}
  onDelete={(id) => void removeNote(id)}
  controls={videoControls}
  transcript={lesson.audioTranscript ?? null}
/>
```

- [ ] **Step 3: Verify build + lint**

Run: `npm run build && npm run lint`
Expected: both green.

- [ ] **Step 4: Run the full suites of the components you touched**

Run: `npx vitest run src/app/courses/components`
Expected: PASS. Some `QuizEditor` failures are **pre-existing** (video-attach dialog + one flaky save-flow test) — confirm any failure you see is in that known set by checking it also fails on `git stash`; do not chase it.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/courses/components/QuizQuestionItem.tsx src/app/courses/components/LessonSideRail.tsx src/app/courses/components/LessonPane.tsx
git add src/app/courses/components/QuizQuestionItem.tsx src/app/courses/components/LessonSideRail.tsx src/app/courses/components/LessonPane.tsx
git commit -m "feat(quiz): show the audio transcript to learners when the server reveals it"
```

---

## Task 10: Phase A close-out

- [ ] **Step 1: Full verification**

Run: `npm run build && npm run lint && npx vitest run src/lib src/app/api`
Expected: build + lint green; the API/lib suites pass.

- [ ] **Step 2: Append the Decision Log entry**

`Edit` the `];` tail of `docs/changelogs.html` — do **not** read the whole file (~100k tokens). Append one object with the next free `D-` number (check the last ~20 lines for the current highest):

```js
  { id: "D-251", date: "2026-07-25", title: "Transcript cho audio: text theo file, quyền xem theo chỗ dùng", decision: "Transcript sống trên `MediaAsset.transcript` (theo FILE, nên tái dùng clip là có sẵn) và có thể ghi đè tại từng chỗ dùng (`Question.data.audioTranscript`, `Lesson.audioTranscript`). Quyền xem của câu hỏi quiz chỉ có **hai** lựa chọn: `always` hoặc `after_submit` (mặc định `after_submit`, fail-closed). Miễn phí mọi gói — không thêm key `FEATURE_REGISTRY`. Server KHÔNG gửi transcript vào payload đề bài khi reveal là `after_submit`; nó đi kèm `results[]` của `/quiz/submit`, đúng kênh mà `explanation` đã dùng.", notes: "Bỏ hai option từng cân nhắc: mở khi HẾT LƯỢT NGHE (biến hình phạt thành phần thưởng — học sinh bấm cháy lượt để lấy script) và mở KHI TRẢ LỜI ĐÚNG (bỏ rơi đúng người cần nó; và nếu chấm ngay thì nút transcript thành máy dò đáp án). Transcript có mốc thời gian / bấm-để-tua bị hoãn vì xung đột với `LimitedAudioPlayer` không thanh tua (D-250). Chỉ transcript cho audio ở ĐỀ BÀI, không cho audio của từng đáp án. Transcript bài học bị che theo đúng nhánh lock của `audioUrl`." },
```

- [ ] **Step 3: Commit**

```bash
git add docs/changelogs.html
git commit -m "docs: record D-251 audio transcript storage + reveal policy"
```

---

## Task 11: Record the per-play timeline

**Files:**

- Modify: `src/app/api/lessons/[id]/quiz/audio-play/route.ts` (upsert L86-101)
- Modify: `src/lib/quiz-audio-plays.ts` (add the cap constant)
- Test: `src/lib/quiz-audio-plays.test.ts`, `src/app/api/lessons/[id]/quiz/audio-play/route.test.ts` (append to each)

**Interfaces:**

- Produces: `PLAY_TIMELINE_CAP = 12` from `src/lib/quiz-audio-plays.ts`; `QuizAudioPlay.playedAt` populated on every grant.

- [ ] **Step 1: Write the failing tests**

Append to `src/lib/quiz-audio-plays.test.ts`:

```ts
describe("PLAY_TIMELINE_CAP", () => {
  it("leaves headroom above the max configurable budget", () => {
    expect(PLAY_TIMELINE_CAP).toBeGreaterThan(AUDIO_MAX_PLAYS_LIMIT);
  });
});
```

Append to the audio-play route test:

```ts
describe("POST audio-play — play timeline (D-251)", () => {
  it("appends a timestamp to the row on each granted play", async () => {
    prismaMock.quizAudioPlay.upsert.mockResolvedValue({
      plays: 1,
      playedAt: [new Date()],
    } as never);

    await callPost({ maxPlays: 3 });

    const arg = prismaMock.quizAudioPlay.upsert.mock.calls[0]?.[0] as {
      create: { playedAt: Date[] };
      update: { playedAt: { push: Date } };
    };
    expect(arg.create.playedAt).toHaveLength(1);
    expect(arg.update.playedAt.push).toBeInstanceOf(Date);
  });

  it("trims the timeline back to the cap, keeping the earliest entries", async () => {
    const many = Array.from({ length: 13 }, (_, i) => new Date(2026, 0, 1, 0, 0, i));
    prismaMock.quizAudioPlay.upsert.mockResolvedValue({ plays: 13, playedAt: many } as never);

    await callPost({ maxPlays: 3 });

    const arg = prismaMock.quizAudioPlay.update.mock.calls[0]?.[0] as {
      data: { playedAt: Date[] };
    };
    expect(arg.data.playedAt).toHaveLength(12);
    expect(arg.data.playedAt[0]).toEqual(many[0]);
  });

  it("does not trim when the timeline is within the cap", async () => {
    prismaMock.quizAudioPlay.upsert.mockResolvedValue({
      plays: 2,
      playedAt: [new Date(), new Date()],
    } as never);

    await callPost({ maxPlays: 3 });

    expect(prismaMock.quizAudioPlay.update).not.toHaveBeenCalled();
  });

  it("records nothing for an unlimited question or an owner preview", async () => {
    await callPost({ maxPlays: 0 });
    expect(prismaMock.quizAudioPlay.upsert).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run them and watch them fail**

Run: `npx vitest run src/lib/quiz-audio-plays.test.ts "src/app/api/lessons/[id]/quiz/audio-play/route.test.ts"`
Expected: FAIL — `PLAY_TIMELINE_CAP` not exported; `playedAt` missing from the upsert.

- [ ] **Step 3: Add the cap constant**

In `src/lib/quiz-audio-plays.ts`, after `AUDIO_MAX_PLAYS_LIMIT`:

```ts
/**
 * Ceiling on the per-play timestamp array (D-251). Two above the max budget so a
 * teacher who allows 10 plays still sees the whole run plus the first couple of
 * over-limit attempts. It is a hard requirement, not a nicety: the grant route
 * increments `plays` BEFORE checking the ceiling and never rolls back, so a learner
 * hammering the button past exhaustion would otherwise grow this array under only a
 * 60/min rate limit. `plays` itself stays uncapped — its excess over maxPlays is
 * the "kept trying after running out" signal the report shows.
 */
export const PLAY_TIMELINE_CAP = AUDIO_MAX_PLAYS_LIMIT + 2;
```

- [ ] **Step 4: Record and cap in the route**

In `audio-play/route.ts`, import `PLAY_TIMELINE_CAP` and replace the upsert block (L86-101) with:

```ts
const now = new Date();
const row = await prisma.quizAudioPlay.upsert({
  where: {
    userId_questionId_attemptKey: { userId: user.id, questionId: question.id, attemptKey },
  },
  create: {
    userId: user.id,
    lessonId: id,
    questionId: question.id,
    attemptKey,
    plays: 1,
    playedAt: [now],
  },
  update: { plays: { increment: 1 }, playedAt: { push: now } },
  select: { plays: true, playedAt: true },
});

// Trim past the cap, keeping the EARLIEST entries — the start of the run is the
// informative part, and a learner spamming after exhaustion must not be able to
// push the array (or this row's size) without bound. Only fires once the cap is
// exceeded, which is rare and already rate-limited.
if (row.playedAt.length > PLAY_TIMELINE_CAP) {
  await prisma.quizAudioPlay.update({
    where: {
      userId_questionId_attemptKey: { userId: user.id, questionId: question.id, attemptKey },
    },
    data: { playedAt: row.playedAt.slice(0, PLAY_TIMELINE_CAP) },
  });
}

if (row.plays > maxPlays) return jsonError(403, "AUDIO_PLAYS_EXHAUSTED");
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/lib/quiz-audio-plays.test.ts "src/app/api/lessons/[id]/quiz/audio-play/route.test.ts"`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/lib/quiz-audio-plays.ts "src/app/api/lessons/[id]/quiz/audio-play/route.ts" src/lib/quiz-audio-plays.test.ts "src/app/api/lessons/[id]/quiz/audio-play/route.test.ts"
git add src/lib/quiz-audio-plays.ts "src/app/api/lessons/[id]/quiz/audio-play/route.ts" src/lib/quiz-audio-plays.test.ts "src/app/api/lessons/[id]/quiz/audio-play/route.test.ts"
git commit -m "feat(quiz): record when each granted audio play happened, capped"
```

---

## Task 12: Gradebook aggregate

**Files:**

- Modify: `src/lib/gradebook.ts` (`GradebookCell` L24-35; `buildGradebook` — add a block after the proctor lookup at L148 and use it in the cell builder at L168-175)
- Test: `src/lib/gradebook.test.ts` (append)

**Interfaces:**

- Consumes: `resolveAudioMaxPlays` from `src/lib/quiz-audio-plays.ts`.
- Produces: `GradebookCell.audio?: { limited: number; exhausted: number; exceeded: boolean } | null`, consumed by Task 14.

- [ ] **Step 1: Write the failing test**

Append to `src/lib/gradebook.test.ts`:

```ts
describe("buildGradebook — audio listen aggregate (D-251)", () => {
  it("counts the limited questions, the exhausted ones, and flags over-limit tries", async () => {
    // 2 audio questions with budgets (3 and 2 plays) + 1 non-audio question;
    // learner used 3/3 on the first and 3/2 on the second.
    const gb = await buildGradebook("c1");
    expect(gb.students[0].cells["l-quiz"].audio).toEqual({
      limited: 2,
      exhausted: 2,
      exceeded: true,
    });
  });

  it("reports zero limited questions when no audio question has a budget", async () => {
    const gb = await buildGradebook("c1");
    expect(gb.students[0].cells["l-quiz"].audio).toEqual({
      limited: 0,
      exhausted: 0,
      exceeded: false,
    });
  });

  it("counts a question the learner never played as not exhausted", async () => {
    const gb = await buildGradebook("c1");
    expect(gb.students[0].cells["l-quiz"].audio).toEqual({
      limited: 1,
      exhausted: 0,
      exceeded: false,
    });
  });

  it("leaves the audio aggregate null on an ASSIGNMENT cell", async () => {
    const gb = await buildGradebook("c1");
    expect(gb.students[0].cells["l-assign"].audio ?? null).toBeNull();
  });

  it("treats a question as exhausted when ANY attempt reached the budget", async () => {
    // two rows for the same question (two attemptKeys): 1/3 and 3/3
    const gb = await buildGradebook("c1");
    expect(gb.students[0].cells["l-quiz"].audio?.exhausted).toBe(1);
  });
});
```

Drive each case through `prismaMock.question.findMany` and `prismaMock.quizAudioPlay.findMany`, following the existing mock style in the file.

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/lib/gradebook.test.ts -t "audio listen aggregate"`
Expected: FAIL — `cells[...].audio` is `undefined`.

- [ ] **Step 3: Extend the cell type**

In `GradebookCell` (L24-35) add:

```ts
  /**
   * Audio listening summary for a QUIZ cell (D-251). Cheap aggregate only — the
   * per-play timeline is lazy-loaded by GET /api/courses/[id]/audio-plays, because
   * embedding timestamps for every student × question would bloat this payload for
   * the sake of one chip.
   *
   * `exhausted` counts a question where ANY row reached the budget, and `exceeded`
   * is true when any row ran PAST it — the grant route increments before checking
   * the ceiling, so an over-budget count means the learner kept trying.
   */
  audio?: { limited: number; exhausted: number; exceeded: boolean } | null;
```

- [ ] **Step 4: Build the aggregate**

Add the import `import { resolveAudioMaxPlays } from "./quiz-audio-plays";` and, after the proctor report map (L148), insert:

```ts
// Audio listening aggregate per (user, lesson) (D-251). Two queries for the whole
// page: the questions that HAVE a budget, and the learners' counters.
const audioQuestions = quizLessonIds.length
  ? await prisma.question.findMany({
      where: { quiz: { lessonId: { in: quizLessonIds } }, mediaKind: "AUDIO" },
      select: { id: true, data: true, quiz: { select: { lessonId: true } } },
    })
  : [];
const budgetByQuestion = new Map<string, { lessonId: string; maxPlays: number }>();
for (const q of audioQuestions) {
  const maxPlays = resolveAudioMaxPlays(q.data);
  // maxPlays 0 = unlimited: the grant route never writes a row for it, so it is
  // not part of any "3/5 exhausted" count.
  if (maxPlays > 0) budgetByQuestion.set(q.id, { lessonId: q.quiz.lessonId, maxPlays });
}

const limitedByLesson = new Map<string, number>();
for (const { lessonId } of budgetByQuestion.values()) {
  limitedByLesson.set(lessonId, (limitedByLesson.get(lessonId) ?? 0) + 1);
}

const playRows = budgetByQuestion.size
  ? await prisma.quizAudioPlay.findMany({
      where: { userId: { in: studentIds }, questionId: { in: [...budgetByQuestion.keys()] } },
      select: { userId: true, questionId: true, plays: true },
    })
  : [];
// Per (user, lesson): which budgeted questions were exhausted, and did any run past.
const audioByUserLesson = new Map<string, { exhausted: Set<string>; exceeded: boolean }>();
for (const row of playRows) {
  const budget = budgetByQuestion.get(row.questionId);
  if (!budget) continue;
  const key = `${row.userId}:${budget.lessonId}`;
  const acc = audioByUserLesson.get(key) ?? { exhausted: new Set<string>(), exceeded: false };
  if (row.plays >= budget.maxPlays) acc.exhausted.add(row.questionId);
  if (row.plays > budget.maxPlays) acc.exceeded = true;
  audioByUserLesson.set(key, acc);
}
```

In the QUIZ branch of the cell builder (L168-175) add:

```ts
const audioAcc = audioByUserLesson.get(`${u.id}:${item.lessonId}`);
const limited = limitedByLesson.get(item.lessonId) ?? 0;
cells[item.lessonId] = {
  score: score ?? null,
  integrity: report?.integrity ?? null,
  questionTimes: report?.questionTimes ?? null,
  audio: {
    limited,
    exhausted: audioAcc?.exhausted.size ?? 0,
    exceeded: audioAcc?.exceeded ?? false,
  },
};
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/lib/gradebook.test.ts`
Expected: PASS, new and pre-existing.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/lib/gradebook.ts src/lib/gradebook.test.ts
git add src/lib/gradebook.ts src/lib/gradebook.test.ts
git commit -m "feat(gradebook): per-cell audio listening aggregate"
```

---

## Task 13: The lazy timeline route

**Files:**

- Create: `src/app/api/courses/[id]/audio-plays/route.ts`
- Test: `src/app/api/courses/[id]/audio-plays/route.test.ts`

**Interfaces:**

- Consumes: `audioPlaysQuerySchema` (Task 4), `resolveAudioMaxPlays` + `PLAY_TIMELINE_CAP` (Task 11).
- Produces: `GET /api/courses/[id]/audio-plays?userId=&lessonId=` → `{ questions: [{ questionId, prompt, sortOrder, maxPlays, entries: [{ attemptKey, plays, exceeded, playedAt: string[] }] }] }`.

**RBAC note — a deliberate deviation from the spec's wording.** The spec says `requirePermission`; the correct choice is `getCourseViewAccess` + `access.isOwnerOrAdmin`, because that is what the sibling gradebook route uses (`courses/[id]/gradebook/route.ts:20`) and it already resolves an **ACCEPTED co-teacher** as `isOwnerOrAdmin` (`course-access.ts:183-193`). Using the same helper keeps the two reports from drifting apart.

- [ ] **Step 1: Write the failing test**

Create `src/app/api/courses/[id]/audio-plays/route.test.ts`:

```ts
import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(
      public status: 401 | 403,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  return { AuthError, requireAuth: vi.fn() };
});
vi.mock("@/lib/course-access", () => ({ getCourseViewAccess: vi.fn() }));

import { GET } from "./route";
import { requireAuth } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetAccess = vi.mocked(getCourseViewAccess);

function makeReq(search = "?userId=u-student&lessonId=l1"): NextRequest {
  const url = `http://test/api/courses/c1/audio-plays${search}`;
  return { headers: new Headers(), nextUrl: new URL(url), url } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

function seedLessonAndQuestions() {
  prismaMock.lesson.findFirst.mockResolvedValue({ id: "l1" } as never);
  prismaMock.question.findMany.mockResolvedValue([
    {
      id: "q1",
      prompt: "Listen",
      sortOrder: 0,
      data: { audioMaxPlays: 3 },
    },
  ] as never);
  prismaMock.quizAudioPlay.findMany.mockResolvedValue([
    {
      questionId: "q1",
      attemptKey: "",
      plays: 4,
      playedAt: [new Date("2026-07-25T01:00:00Z"), new Date("2026-07-25T01:01:00Z")],
    },
  ] as never);
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/courses/[id]/audio-plays", () => {
  it("returns the per-question timeline for an owner", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: true } as never);
    seedLessonAndQuestions();

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.questions).toEqual([
      {
        questionId: "q1",
        prompt: "Listen",
        sortOrder: 0,
        maxPlays: 3,
        entries: [
          {
            attemptKey: "",
            plays: 4,
            exceeded: true,
            playedAt: ["2026-07-25T01:00:00.000Z", "2026-07-25T01:01:00.000Z"],
          },
        ],
      },
    ]);
  });

  it("allows an ACCEPTED co-teacher (resolved as isOwnerOrAdmin)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-co", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: true } as never);
    seedLessonAndQuestions();

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(200);
  });

  it("allows an admin", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-admin", role: "admin" } as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: true } as never);
    seedLessonAndQuestions();

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(200);
  });

  it("403s an enrolled student — a learner never reads this report", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-student", role: "student" } as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(403);
  });

  it("403s a pending co-teacher (canView but not isOwnerOrAdmin)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-pending", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(403);
  });

  it("404s an unrelated teacher who cannot view the course", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-other", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ canView: false, isOwnerOrAdmin: false } as never);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(404);
  });

  it("404s when the lesson belongs to a different course", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: true } as never);
    prismaMock.lesson.findFirst.mockResolvedValue(null as never);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(404);
  });

  it("400s on a missing userId", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: true } as never);

    const res = await GET(makeReq("?lessonId=l1"), params);

    expect(res.status).toBe(400);
  });

  it("tolerates a legacy row with an empty timeline", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: true } as never);
    prismaMock.lesson.findFirst.mockResolvedValue({ id: "l1" } as never);
    prismaMock.question.findMany.mockResolvedValue([
      { id: "q1", prompt: "Listen", sortOrder: 0, data: { audioMaxPlays: 3 } },
    ] as never);
    prismaMock.quizAudioPlay.findMany.mockResolvedValue([
      { questionId: "q1", attemptKey: "", plays: 2, playedAt: [] },
    ] as never);

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.questions[0].entries[0].playedAt).toEqual([]);
  });

  it("lists a budgeted question the learner never played with no entries", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: true } as never);
    prismaMock.lesson.findFirst.mockResolvedValue({ id: "l1" } as never);
    prismaMock.question.findMany.mockResolvedValue([
      { id: "q1", prompt: "Listen", sortOrder: 0, data: { audioMaxPlays: 3 } },
    ] as never);
    prismaMock.quizAudioPlay.findMany.mockResolvedValue([] as never);

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.questions[0].entries).toEqual([]);
  });

  it("omits an unlimited question entirely", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: true } as never);
    prismaMock.lesson.findFirst.mockResolvedValue({ id: "l1" } as never);
    prismaMock.question.findMany.mockResolvedValue([
      { id: "q1", prompt: "Listen", sortOrder: 0, data: {} },
    ] as never);
    prismaMock.quizAudioPlay.findMany.mockResolvedValue([] as never);

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.questions).toEqual([]);
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run "src/app/api/courses/[id]/audio-plays/route.test.ts"`
Expected: FAIL — cannot resolve `./route`.

- [ ] **Step 3: Write the route**

Create `src/app/api/courses/[id]/audio-plays/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { resolveAudioMaxPlays } from "@/lib/quiz-audio-plays";
import { audioPlaysQuerySchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/audio-plays?userId=&lessonId= ──────────────────────
// One learner's audio listening history for one quiz lesson (D-251): per question,
// how many plays were granted and WHEN. Lazy on purpose — the gradebook payload
// carries only the cheap aggregate (GradebookCell.audio), because timestamps for
// every student × question would bloat it for the sake of one chip.
//
// Teacher-side only. `getCourseViewAccess` is the same helper the gradebook route
// uses and it already resolves an ACCEPTED co-teacher as isOwnerOrAdmin (D-139/203);
// admin bypasses ownership entirely (D-196). A learner has no access at all.
//
// Reading the numbers correctly: `attemptKey` is a QuizAttempt id for an exam quiz
// (so each retry has its own budget) or the EMPTY STRING when the quiz creates no
// attempt — in which case the counter spans the LIFETIME of the question, not one
// sitting. The client must label those two cases differently.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);
    const access = await getCourseViewAccess(courseId, user);
    if (!access?.canView) return jsonError(404, "Course not found");
    if (!access.isOwnerOrAdmin) return jsonError(403, "You do not have permission");

    const { userId, lessonId } = audioPlaysQuerySchema.parse(
      Object.fromEntries(req.nextUrl.searchParams),
    );

    // The lesson must belong to THIS course, or a teacher could read a learner's
    // history from a course they have no part in.
    const lesson = await prisma.lesson.findFirst({
      where: { id: lessonId, module: { courseId } },
      select: { id: true },
    });
    if (!lesson) return jsonError(404, "Lesson not found");

    const questions = await prisma.question.findMany({
      where: { quiz: { lessonId }, mediaKind: "AUDIO" },
      orderBy: { sortOrder: "asc" },
      select: { id: true, prompt: true, sortOrder: true, data: true },
    });
    // Only budgeted questions are reportable: an unlimited one never writes a row.
    const budgeted = questions
      .map((q) => ({ ...q, maxPlays: resolveAudioMaxPlays(q.data) }))
      .filter((q) => q.maxPlays > 0);
    if (budgeted.length === 0) return jsonOk({ questions: [] });

    const rows = await prisma.quizAudioPlay.findMany({
      where: { userId, questionId: { in: budgeted.map((q) => q.id) } },
      orderBy: { createdAt: "asc" },
      select: { questionId: true, attemptKey: true, plays: true, playedAt: true },
    });

    return jsonOk({
      questions: budgeted.map((q) => ({
        questionId: q.id,
        prompt: q.prompt,
        sortOrder: q.sortOrder,
        maxPlays: q.maxPlays,
        entries: rows
          .filter((r) => r.questionId === q.id)
          .map((r) => ({
            attemptKey: r.attemptKey,
            plays: r.plays,
            // The grant route increments before checking the ceiling and never rolls
            // back, so plays past the budget means the learner kept trying.
            exceeded: r.plays > q.maxPlays,
            playedAt: r.playedAt.map((d) => d.toISOString()),
          })),
      })),
    });
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/audio-plays");
  }
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run "src/app/api/courses/[id]/audio-plays/route.test.ts"`
Expected: PASS, 12 tests.

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/courses/[id]/audio-plays/route.ts" "src/app/api/courses/[id]/audio-plays/route.test.ts"
git add "src/app/api/courses/[id]/audio-plays/route.ts" "src/app/api/courses/[id]/audio-plays/route.test.ts"
git commit -m "feat(gradebook): teacher-scoped route for a learner's audio listening timeline"
```

---

## Task 14: Teacher report UI + i18n

**Files:**

- Modify: `src/app/teach/components/GradebookView.tsx` (cell render ~L103-111; dialog props ~L210)
- Modify: `src/app/teach/components/IntegrityDetailDialog.tsx` (guard L46; title L56; add a listen section)
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`
- **No tests** — deferred (D-245).

**Interfaces:**

- Consumes: `GradebookCell.audio` (Task 12); `GET /api/courses/[id]/audio-plays` (Task 13).

- [ ] **Step 1: Add the i18n keys**

`vi.ts`, under `teach.gradebook`:

```ts
      detailTitle: "Chi tiết bài làm",
      listen: {
        title: "Lượt nghe audio",
        chip: "{used}/{total} câu cạn lượt",
        exceeded: "Có câu đã hết lượt mà vẫn bấm nghe",
        question: "Câu {index}",
        plays: "{plays}/{max} lượt",
        lifetimeScope: "tính trọn đời câu hỏi",
        attemptScope: "trong một lần làm",
        noTimeline: "Không có mốc thời gian (dữ liệu cũ)",
        empty: "Học sinh chưa nghe câu nào",
        loadError: "Không tải được lượt nghe",
      },
```

`en.ts`, same shape:

```ts
      detailTitle: "Attempt detail",
      listen: {
        title: "Audio plays",
        chip: "{used}/{total} questions exhausted",
        exceeded: "Kept trying after running out of plays",
        question: "Question {index}",
        plays: "{plays}/{max} plays",
        lifetimeScope: "counted for the question's lifetime",
        attemptScope: "within one attempt",
        noTimeline: "No timestamps (legacy data)",
        empty: "This learner played no audio",
        loadError: "Could not load the audio plays",
      },
```

- [ ] **Step 2: GradebookView — the listen chip**

Replace the proctoring-chip block (L103-111) with both chips, and widen the dialog state to carry the ids the dialog needs to fetch:

```tsx
{
  /* Proctoring verdict for this sitting (D-182); absent = not proctored. */
}
{
  cell.integrity ? (
    <ModernChip
      tone={RISK_TONE[cell.integrity.risk]}
      label={t(`teach.gradebook.integrity.${cell.integrity.risk}`)}
      onClick={() =>
        setDetail({
          studentName: r.user.name,
          quizTitle: item.title,
          cell,
          userId: r.user.id,
          lessonId: item.lessonId,
        })
      }
      sx={{ cursor: "pointer" }}
    />
  ) : null;
}
{
  /* Audio listening summary (D-251). Independent of proctoring: a play
                budget works on every course, proctored or not. */
}
{
  item.type === "QUIZ" && (cell.audio?.limited ?? 0) > 0 ? (
    <ModernChip
      tone={cell.audio!.exceeded ? "warning" : "neutral"}
      label={t("teach.gradebook.listen.chip", {
        used: cell.audio!.exhausted,
        total: cell.audio!.limited,
      })}
      onClick={() =>
        setDetail({
          studentName: r.user.name,
          quizTitle: item.title,
          cell,
          userId: r.user.id,
          lessonId: item.lessonId,
        })
      }
      sx={{ cursor: "pointer" }}
    />
  ) : null;
}
```

Extend the `detail` state type with `userId: string; lessonId: string` and pass them plus `courseId` to the dialog (L210):

```tsx
<IntegrityDetailDialog
  open={!!detail}
  onClose={() => setDetail(null)}
  studentName={detail?.studentName ?? ""}
  quizTitle={detail?.quizTitle ?? ""}
  cell={detail?.cell ?? null}
  courseId={courseId}
  userId={detail?.userId ?? null}
  lessonId={detail?.lessonId ?? null}
/>
```

- [ ] **Step 3: IntegrityDetailDialog — open without a proctoring report, add the listen section**

Change the guard at L46. This is the behaviour change the spec accepted: the dialog must open on courses that never enabled proctoring.

```tsx
const report = cell?.integrity ?? null;
// Opens for a listening report alone (D-251) — the play budget works on every
// course, while `integrity` only exists under CourseProctorConfig (D-182).
const hasListen = (cell?.audio?.limited ?? 0) > 0;
if (!report && !hasListen) return null;
```

Change the title to the neutral key and make the proctoring pieces conditional on `report` (the risk chip, the away chips, the away timeline, and the disclaimer at L140 — the disclaimer is about proctoring signals and must not appear on a listen-only dialog):

```tsx
      title={`${t("teach.gradebook.detailTitle")} — ${studentName}`}
```

Add the lazy fetch and the listen section:

```tsx
const [listen, setListen] = useState<AudioPlayQuestion[] | null>(null);
const [listenError, setListenError] = useState(false);

useEffect(() => {
  if (!open || !hasListen || !userId || !lessonId) return;
  let cancelled = false;
  setListen(null);
  setListenError(false);
  void (async () => {
    try {
      const res = await fetch(
        `/api/courses/${courseId}/audio-plays?userId=${encodeURIComponent(userId)}&lessonId=${encodeURIComponent(lessonId)}`,
      );
      const body = await res.json();
      if (cancelled) return;
      if (!res.ok || !body.success) setListenError(true);
      else setListen(body.data.questions as AudioPlayQuestion[]);
    } catch {
      if (!cancelled) setListenError(true);
    }
  })();
  return () => {
    cancelled = true;
  };
}, [open, hasListen, courseId, userId, lessonId]);
```

with the row type declared at module scope:

```tsx
type AudioPlayEntry = {
  attemptKey: string;
  plays: number;
  exceeded: boolean;
  playedAt: string[];
};
type AudioPlayQuestion = {
  questionId: string;
  prompt: string;
  sortOrder: number;
  maxPlays: number;
  entries: AudioPlayEntry[];
};
```

Render per question: `t("teach.gradebook.listen.question", { index })`, `t("…listen.plays", { plays, max })`, the scope caption — **`attemptKey === "" ? lifetimeScope : attemptScope`**, which is the label that stops a teacher misreading a lifetime total as this-attempt behaviour — the timestamps as local times (`new Date(iso).toLocaleTimeString(locale === "vi" ? "vi-VN" : "en-US")`, matching L106), `noTimeline` when `playedAt` is empty, and the `exceeded` warning when any entry has it.

- [ ] **Step 4: Verify build + lint**

Run: `npm run build && npm run lint`
Expected: both green.

- [ ] **Step 5: Run the suites of the components you touched**

Run: `npx vitest run src/app/teach/components`
Expected: PASS except the known pre-existing `QuizEditor` failures. `GradebookView.test.tsx` and any `IntegrityDetailDialog` test that asserted "renders nothing without a report" will need updating to the new guard — update the assertion, do not weaken the behaviour.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/app/teach/components/GradebookView.tsx src/app/teach/components/IntegrityDetailDialog.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/teach/components/GradebookView.tsx src/app/teach/components/IntegrityDetailDialog.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(gradebook): show audio listening counts and per-play timeline to teachers"
```

---

## Task 15: Phase B close-out

- [ ] **Step 1: Full verification**

Run: `npm run build && npm run lint && npm run test:coverage`
Expected: build + lint green; all four coverage metrics ≥ 90%.

- [ ] **Step 2: Append the Decision Log entry**

`Edit` the `];` tail of `docs/changelogs.html`:

```js
  { id: "D-252", date: "2026-07-25", title: "Báo cáo lượt nghe audio: aggregate trong ô gradebook, timeline tải lười", decision: "`QuizAudioPlay` thêm `playedAt DateTime[]` (chặn trần `PLAY_TIMELINE_CAP = 12`, giữ mốc SỚM nhất) để trả nợ phần đọc của D-250. Ô gradebook chỉ mang aggregate rẻ (`GradebookCell.audio` = limited/exhausted/exceeded); timeline từng lượt tải lười qua `GET /api/courses/[id]/audio-plays` — không nhồi vào payload gradebook vì 40 học sinh × 20 câu là hàng nghìn mốc giờ cho một cái chip. `IntegrityDetailDialog` đổi vai thành dialog chi tiết bài làm và **mở được ở khoá không bật proctoring**, vì giới hạn lượt nghe chạy ở mọi khoá còn `integrity` chỉ có khi bật `CourseProctorConfig`.", notes: "`plays` vẫn KHÔNG chặn trần: phần vượt `maxPlays` chính là tín hiệu 'đã hết lượt mà vẫn bấm' (route tăng counter trước khi kiểm tra ceiling và không rollback). Nhãn UI phải phân biệt `attemptKey === \"\"` (đếm trọn đời câu hỏi, quiz không có attempt) với attempt thật (đếm theo một lần làm) — không đổi ngữ nghĩa scoping của D-250. RBAC dùng `getCourseViewAccess` như route gradebook, nên trợ giảng ACCEPTED được xem." },
```

- [ ] **Step 3: Update MEMORY.md**

Replace the transcript/report debt line in the `aptis-multiple-matching-decision` memory (it currently reads "NỢ: transcript audio/video, báo cáo lượt nghe cho giáo viên") with what is now actually owed: transcript for **VIDEO** and editor UI tests. Do not record anything the Decision Log or git already says.

- [ ] **Step 4: Commit**

```bash
git add docs/changelogs.html
git commit -m "docs: record D-252 quiz audio listen report"
```

---

## Self-Review

**Spec coverage:** §3.1 data model → Task 1 + 4. §3.2 resolver → Task 2. §3.3 serve-without-leaking → Tasks 5 + 6 (the reload question the spec flagged is resolved: `submitted === lastAttempt !== null`, `quiz/route.ts:97-107`). §3.1 lock rule + §3.4 authoring/display → Tasks 7, 8, 9. §3.5 external-URL limitation → the `transcriptExternalHint` string in Task 8. §4.1 schema → Task 1 + 11. §4.2 split read path → Tasks 12 + 13. §4.3 dialog repurpose → Task 14. §4.4 honest labelling → Task 14, Step 3. §6 testing → every route/lib task; UI tasks carry no tests by policy. §7 phasing → the Task 10 / Task 11 boundary.

**Known deviations from the spec, both deliberate:** (1) RBAC uses `getCourseViewAccess`, not `requirePermission`, to match the sibling gradebook route — documented in Task 13. (2) The i18n keys are **added** under a new `teach.gradebook.listen.*` namespace and only the dialog _title_ moves to a neutral key, rather than renaming the whole `integrity.*` namespace — same user-visible behaviour, far less churn.
