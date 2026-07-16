# QA Media-Authoring Bugfix Plan (D-199)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the 10 behaviour bugs the QA regression hunt found in the D-192→D-197 media-authoring epic (2 High, 3 Medium, 5 Low), without changing the schema.

**Architecture:** All fixes are local to the surfaces the epic touched — `LessonEditor` (dirty/baseline/duration state), `MediaSourceDialog` (upload polling + link validation), the three media API routes, and `ProfileSection`. Three themes run through them: (1) a lesson's media columns are only ever written by the flow that owns them, so a type switch can never destroy an upload; (2) a value's dirty baseline must be rebased by whoever saves it, and auto-computed values must not masquerade as user edits; (3) an uploaded video's duration comes from Bunny's encoded length, never from another lesson's teacher-typed estimate.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9, Prisma 7/Postgres, Vitest + React Testing Library, Bunny Stream.

## Global Constraints

- **Never run `npm run format`** — it reformats the whole repo. Run Prettier only on files you changed: `npx prettier --write <file>`.
- **Read-only on data:** no schema change, no migration, no seed edit in this plan.
- **i18n is a hard rule:** every user-facing string goes through `t(...)` with **both** `vi` and `en` entries. `Messages = typeof vi`, so **add the key to `src/i18n/messages/vi.ts` first**, then `src/i18n/messages/en.ts` (TypeScript fails the build if `en` is missing a key `vi` has).
- **Known pre-existing noise — do not chase:** `QuizEditor.test.tsx` has one flaky test; `npm run format:check` flags ~873 files repo-wide (CRLF checkout).
- **Run only the affected test files**, not the full suite: `npx vitest run <path>`.
- Writes route through `requirePermission`/`requireAuth`; responses use `jsonOk`/`jsonError` + `handleApiError`. **Admin bypasses ownership scoping** (project rule, D-196).
- Every task ends with a commit. Do not bundle "while I'm here" changes.
- The Decision Log entry is **D-199** (the log runs through D-198 — the multimedia asset library).

## Owner decisions locked in (2026-07-17)

- **H1:** switching a lesson's type away from VIDEO must **never delete the upload**. The video is simply "unused" — it stays on Bunny and stays attached to the row, so switching back restores it and it remains listable in the reuse library.
- **H2:** the passing score is owned by the **quiz editor's own Save**. The drawer stops claiming it (it currently tracks a duplicate baseline it never rebases) and gains a hint saying where it's saved.
- **M1:** an auto-computed duration keeps **Save enabled** but must **not** raise the "unsaved changes" nag. No silent background writes.

## Out of scope — follow-up epic (do not build here)

The owner wants a `/teach/multimedia` asset manager: every uploaded video/audio/image with a used/unused flag, visible and manageable by teachers **and** admins, plus the same reuse-library treatment for the image-insert dialog. That needs an upload registry (a `MediaAsset` model) because today's library lists assets **by lesson reference** — an asset no lesson points at is invisible and un-deletable. That is a separate spec + plan. **This plan deliberately keeps the current "delete on explicit replace/remove" behaviour**, which is what prevents orphans until the registry exists.

## File Structure

| File                                                | Responsibility                                                                                                  | Tasks         |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------- |
| `src/app/teach/components/LessonEditor.tsx`         | Lesson metadata state, dirty tracking, duration resolution, PATCH payload shaping                               | 1, 2, 3, 4, 8 |
| `src/app/teach/components/LessonEditor.test.tsx`    | Regression tests for the above                                                                                  | 1, 2, 3, 4, 8 |
| `src/app/api/lessons/[id]/route.ts`                 | Server guard: no Bunny cleanup on a type switch                                                                 | 1             |
| `src/app/api/lessons/[id]/route.test.ts`            | Route regression test                                                                                           | 1             |
| `src/components/Media/MediaSourceDialog.tsx`        | Upload polling bounds, link validation, library pick payload                                                    | 4, 5, 7       |
| `src/utils/probe-video-height.ts`                   | **New** — the upload flow's one real-media dependency, extracted so it's mockable (jsdom fires no media events) | 5             |
| `src/components/Media/MediaSourceDialog.test.tsx`   | **New** — dialog tests (the old `VideoSourceDialog.test.tsx` was deleted with its component)                    | 5, 7          |
| `src/components/Media/VideoLibraryPicker.tsx`       | Reuse grid — drops the bogus duration                                                                           | 4             |
| `src/app/api/media/video/library/route.ts`          | Reuse list — drops the bogus duration, dedupes in the DB                                                        | 4, 10         |
| `src/app/api/media/video/library/route.test.ts`     | Route tests                                                                                                     | 4, 10         |
| `src/app/api/media/video/[id]/status/route.ts`      | Encoding status — ownership scoping                                                                             | 6             |
| `src/app/api/media/video/[id]/status/route.test.ts` | Route tests                                                                                                     | 6             |
| `src/components/Auth/ProfileSection.tsx`            | Server-side field-error → localized message mapping                                                             | 9             |
| `src/components/Auth/ProfileSection.test.tsx`       | Regression test                                                                                                 | 9             |
| `src/i18n/messages/vi.ts` + `en.ts`                 | New strings                                                                                                     | 2, 5, 7, 8    |
| `docs/learning-platform-redesign.md`                | Decision Log D-199                                                                                              | 11            |

---

## Task 1: A type switch must never destroy the uploaded video (H1)

**Bug:** `saveMeta` sends `bunnyVideoId: type === "VIDEO" ? bunnyVideoId : null`. Switching VIDEO→READING and saving therefore PATCHes `bunnyVideoId: null`, and the server reads that as "the video was replaced" and **permanently deletes it from Bunny**. The parallel audio path (`handleAudioChange`) never clears video fields at all, so the same transition has two different outcomes depending on which button was pressed.

**Fix:** the payload only carries a media column when the lesson type owns it; omitted ⇒ untouched. Plus a server guard so no caller can trigger cleanup while switching away from VIDEO.

**Files:**

- Modify: `src/app/teach/components/LessonEditor.tsx:512-544` (`saveMeta`)
- Modify: `src/app/api/lessons/[id]/route.ts:61-85`
- Test: `src/app/teach/components/LessonEditor.test.tsx`, `src/app/api/lessons/[id]/route.test.ts`

**Interfaces:**

- Consumes: nothing from other tasks.
- Produces: `saveMeta` PATCH body no longer always contains `videoUrl`/`bunnyVideoId`/`audioUrl` — Task 3 adds `setUserTouchedMeta(false)` to this same function's success path.

- [ ] **Step 1: Write the failing route test**

Add to `src/app/api/lessons/[id]/route.test.ts` inside `describe("PATCH /api/lessons/[id]")`, directly after the existing `"does not delete the Bunny video on a PATCH that omits bunnyVideoId"` test:

```ts
it("does not delete the Bunny video when the lesson type switches away from VIDEO", async () => {
  mockedGetLessonContext.mockResolvedValue({ courseId: "c1" } as never);
  mockedRequirePermission.mockResolvedValue({} as never);
  prismaMock.lesson.findUnique.mockResolvedValue({ bunnyVideoId: "old" });
  prismaMock.lesson.count.mockResolvedValue(0);
  prismaMock.lesson.update.mockResolvedValue({ id: "l1", type: "READING" });

  // Switching type is not "the teacher replaced the video" — the upload stays
  // on Bunny so switching back restores it (D-199).
  const res = await PATCH(makeReq({ type: "READING", bunnyVideoId: null }), params);

  expect(res.status).toBe(200);
  expect(mockedDeleteBunnyVideo).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run "src/app/api/lessons/[id]/route.test.ts" -t "switches away from VIDEO"`
Expected: FAIL — `expected "deleteBunnyVideo" not to be called, but it was called with "old"`.

- [ ] **Step 3: Add the server guard**

In `src/app/api/lessons/[id]/route.ts`, replace the `existing` lookup block (currently lines 61-67):

```ts
// Read the current Bunny video id so we can clean it up if this PATCH
// replaces it with a new upload. Only touched when the body actually carries
// `bunnyVideoId` — a title-only PATCH must never delete the video (D-193).
//
// A PATCH that switches the lesson *away* from VIDEO is never a replace
// either: the upload stays on Bunny (and attached to the row) so switching
// back restores it, and it stays listable in the reuse library (D-199).
const leavingVideo = data.type !== undefined && data.type !== "VIDEO";
const existing =
  data.bunnyVideoId !== undefined && !leavingVideo
    ? await prisma.lesson.findUnique({ where: { id }, select: { bunnyVideoId: true } })
    : null;
```

- [ ] **Step 4: Run the route tests**

Run: `npx vitest run "src/app/api/lessons/[id]/route.test.ts"`
Expected: PASS — all tests green, including the three pre-existing Bunny-cleanup tests.

- [ ] **Step 5: Write the failing client test**

Add to `src/app/teach/components/LessonEditor.test.tsx` a new describe block after `describe("LessonEditor video duration (D-197)")`:

```ts
describe("LessonEditor type switch keeps the upload (D-199)", () => {
  const HLS = "https://vz-x.b-cdn.net/g/playlist.m3u8";

  afterEach(() => vi.unstubAllGlobals());

  it("omits the video fields when switching type away from VIDEO", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () =>
        String(url).includes("/status")
          ? { success: true, data: { status: 4, finished: true, failed: false, durationSec: 250 } }
          : { success: true, data: {} },
    }));
    vi.stubGlobal("fetch", fetchMock);

    renderEditor(
      lessonFixture({ type: "VIDEO", videoUrl: HLS, bunnyVideoId: "g", estimatedMinutes: 4 }),
    );
    await user.click(screen.getByRole("button", { name: /lesson details/i }));

    // Switch the lesson type VIDEO → Reading (the type select is the first one).
    await user.click(screen.getAllByRole("combobox")[0]);
    await user.click(await screen.findByRole("option", { name: "Reading" }));
    await user.click(screen.getByRole("button", { name: /save lesson details/i }));

    const patch = fetchMock.mock.calls.find(
      (c) => (c[1] as RequestInit | undefined)?.method === "PATCH",
    );
    expect(patch).toBeTruthy();
    const body = JSON.parse((patch![1] as RequestInit).body as string);
    expect(body.type).toBe("READING");
    // Nulling either of these makes the server delete the Bunny upload.
    expect(body).not.toHaveProperty("bunnyVideoId");
    expect(body).not.toHaveProperty("videoUrl");
  });
});
```

- [ ] **Step 6: Run it to verify it fails**

Run: `npx vitest run src/app/teach/components/LessonEditor.test.tsx -t "omits the video fields"`
Expected: FAIL — `expected { … bunnyVideoId: null … } not to have property "bunnyVideoId"`.

- [ ] **Step 7: Shape the PATCH payload**

In `src/app/teach/components/LessonEditor.tsx`, replace the body of `saveMeta`'s `try` block up to the `fetch` call:

```ts
const saveMeta = async () => {
  setBusy(true);
  setError(null);
  try {
    // Media columns are only sent by the type that owns them. A type switch
    // must OMIT them rather than null them: nulling `bunnyVideoId` reads to
    // the server as "the video was replaced" and deletes the upload from
    // Bunny for good. Omitted = untouched, so switching back restores it,
    // and it stays listable in the reuse library (D-199).
    const body: Record<string, unknown> = {
      title,
      type,
      optional,
      estimatedMinutes: minutes ? Number(minutes) : null,
      sectionId: sectionId || null,
      completionRule: rule,
      completionThreshold:
        ruleHasThreshold(rule) && completionThreshold ? Number(completionThreshold) : null,
      completionEnforced,
    };
    if (type === "VIDEO") {
      body.videoUrl = videoUrl || null;
      body.bunnyVideoId = bunnyVideoId;
    }
    if (type === "AUDIO") {
      body.audioUrl = audioUrl || null;
    }

    const res = await fetch(`/api/lessons/${lesson.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok || !json.success) throw new Error(json.error ?? t("teach.lesson.saveError"));
    snackbar.success(t("teach.lesson.saved"));
    setInfoOpen(false);
    router.refresh();
  } catch (e) {
    setError(e instanceof Error ? e.message : t("teach.common.genericError"));
  } finally {
    setBusy(false);
  }
};
```

- [ ] **Step 8: Run the tests**

Run: `npx vitest run src/app/teach/components/LessonEditor.test.tsx "src/app/api/lessons/[id]/route.test.ts"`
Expected: PASS — both files fully green.

- [ ] **Step 9: Commit**

```bash
npx prettier --write src/app/teach/components/LessonEditor.tsx src/app/teach/components/LessonEditor.test.tsx "src/app/api/lessons/[id]/route.ts" "src/app/api/lessons/[id]/route.test.ts"
git add src/app/teach/components/LessonEditor.tsx src/app/teach/components/LessonEditor.test.tsx "src/app/api/lessons/[id]/route.ts" "src/app/api/lessons/[id]/route.test.ts"
git commit -m "fix(lesson): never delete the Bunny upload when a lesson changes type"
```

---

## Task 2: The passing score stops being double-tracked (H2)

**Bug:** `LessonEditor` keeps its own `initialPassingScore` baseline, seeded once from the first `onStats` call and **never rebased**. `QuizEditor` already tracks the same value against its own baseline and rebases it on save (`QuizEditor.tsx:2366-2367`, `:2809`). So after any passing-score edit the drawer's Save button stays enabled forever — and clicking it doesn't help, because `saveMeta` PATCHes `/api/lessons/[id]`, which has no `passingScore` field at all.

**Fix (owner's choice):** the quiz editor's Save owns the value. Remove the duplicate baseline from `LessonEditor`, and tell the teacher where it's saved. The unsaved-changes guard still covers it via `contentDirty` (QuizEditor reports dirty through `onDirtyChange`).

**Files:**

- Modify: `src/app/teach/components/LessonEditor.tsx:173, 251-260, 473-486, 1030-1050`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`
- Test: `src/app/teach/components/LessonEditor.test.tsx`

**Interfaces:**

- Consumes: nothing.
- Produces: `initialPassingScore` no longer exists; `handleQuizStats` becomes a stable `useCallback` with an empty dep array, seeding `passingScore` once via `seededScoreRef`.

- [ ] **Step 1: Make the QuizEditor stub report stats (required for a real red)**

The file-level stub at `src/app/teach/components/LessonEditor.test.tsx:32` never calls `onStats`, so `initialPassingScore` stays `null` and the buggy branch (`initialPassingScore !== null && …`) is **inert** — a test written against the current stub would pass without the fix. Mirror the real component, which reports its loaded score through `onStats`. Replace line 32:

```tsx
// QuizEditor reports its loaded stats through `onStats` — that's the only channel
// the editor has for learning the quiz's passing score. Mirror it so the drawer's
// score field holds a realistic value.
vi.mock("./QuizEditor", () => ({
  default: ({
    onStats,
  }: {
    onStats?: (s: {
      questions: number;
      passingScore: number;
      byType: Record<string, number>;
    }) => void;
  }) => {
    useEffect(() => {
      onStats?.({ questions: 0, passingScore: 70, byType: {} });
    }, [onStats]);
    return <div data-testid="quiz-editor" />;
  },
}));
```

Add `useEffect` to the file's React import (the file currently imports only types from `react`):

```ts
import { useEffect, type ComponentProps, type ReactNode } from "react";
```

Run `npx vitest run src/app/teach/components/LessonEditor.test.tsx` now: the file must stay green (only the two `quiz-editor` testid assertions touch this stub).

- [ ] **Step 2: Write the failing test**

Add this describe block at the end of `src/app/teach/components/LessonEditor.test.tsx`:

```ts
describe("LessonEditor passing score ownership (D-199)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("does not claim the passing score in the lesson-details Save", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: {} }) })),
    );
    renderEditor(lessonFixture({ type: "QUIZ" }));
    await user.click(screen.getByRole("button", { name: /lesson details/i }));
    const save = screen.getByRole("button", { name: /save lesson details/i });
    expect(save).toBeDisabled();

    // The score field mirrors the quiz's value, but editing it is the quiz
    // editor's business (its own Save persists it and rebases its baseline) —
    // the drawer must not claim a value its PATCH doesn't even carry.
    const scoreField = screen.getByDisplayValue("70");
    await user.clear(scoreField);
    await user.type(scoreField, "80");

    expect(save).toBeDisabled();
    expect(screen.getByText("Saved with the quiz below.")).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run it to verify it fails**

Run: `npx vitest run src/app/teach/components/LessonEditor.test.tsx -t "does not claim the passing score"`
Expected: FAIL — the Save button is enabled after typing `80` (and the hint text is not found).

- [ ] **Step 4: Add the i18n hint**

In `src/i18n/messages/vi.ts`, inside `teach.lesson.completion`, after `quizScoreHint`:

```ts
      quizScoreSavedWithQuiz: "Được lưu cùng bài trắc nghiệm bên dưới.",
```

In `src/i18n/messages/en.ts`, same place:

```ts
      quizScoreSavedWithQuiz: "Saved with the quiz below.",
```

- [ ] **Step 5: Drop the duplicate baseline**

In `src/app/teach/components/LessonEditor.tsx`:

(a) Delete the `initialPassingScore` state (line 173) and replace it with a seed guard next to the other refs:

```ts
const [hasAttemptedLeave, setHasAttemptedLeave] = useState(false);
// The quiz editor reports its loaded passing score through `onStats`; seed the
// local mirror from the first report only, so the teacher's later edits aren't
// clobbered by the next stats tick. The *baseline* for dirtiness lives in
// QuizEditor (it saves the value and rebases on save) — LessonEditor must not
// keep a second copy it never rebases (D-199).
const seededScoreRef = useRef(false);
```

(b) Replace `handleQuizStats` (lines 251-260):

```ts
const handleQuizStats = useCallback(
  (s: { questions: number; passingScore: number; byType: Record<string, number> }) => {
    setQuizStats(s);
    if (!seededScoreRef.current) {
      seededScoreRef.current = true;
      setPassingScore(s.passingScore);
    }
  },
  [],
);
```

(c) In `getChangedFields`, replace the `!optional` block (lines 473-486):

```ts
if (!optional) {
  // NOTE: a QUIZ lesson's passing score is deliberately absent here — it is
  // saved by QuizEditor's own Save (which rebases its baseline), and it is
  // not a field of PATCH /api/lessons/[id]. Tracking it here produced a Save
  // button that could never go clean (D-199).
  if (type !== "QUIZ") {
    if (rule !== lesson.completionRule) changes.push("completionRule");
    if (ruleHasThreshold(rule)) {
      const savedThreshold = completionThreshold ? Number(completionThreshold) : null;
      if (savedThreshold !== lesson.completionThreshold) changes.push("completionThreshold");
    }
    if (completionEnforced !== lesson.completionEnforced) changes.push("completionEnforced");
  }
}
```

(d) In the drawer's QUIZ branch (lines 1030-1050), drop the stale dirty highlight and add the hint:

```ts
          {type === "QUIZ" ? (
            <Box>
              <FieldLabel
                label={t("teach.quiz.passingScore")}
                hint={t("teach.lesson.completion.quizScoreHint")}
              />
              <ModernTextField
                type="number"
                value={passingScore}
                onChange={(e) =>
                  setPassingScore(Math.max(0, Math.min(100, Number(e.target.value))))
                }
                disabled={optional}
                sx={{ width: 160 }}
              />
              <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: "block" }}>
                {t("teach.lesson.completion.quizScoreSavedWithQuiz")}
              </Typography>
            </Box>
          ) : (
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/app/teach/components/LessonEditor.test.tsx`
Expected: PASS — whole file green.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/app/teach/components/LessonEditor.tsx src/app/teach/components/LessonEditor.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/teach/components/LessonEditor.tsx src/app/teach/components/LessonEditor.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "fix(lesson): let the quiz editor own the passing score's save + baseline"
```

---

## Task 3: An auto-computed duration must not fake an unsaved edit (M1)

**Bug:** open a VIDEO lesson that never stored a duration (`estimatedMinutes == null`) → `autoDuration` starts ON → the Bunny status fetch lands → the sync effect writes `minutes` → `getChangedFields` reports `estimatedMinutes` changed → Save lights up, the "changed" badge appears, and `beforeunload` + the leave-confirm dialog fire on a teacher who only opened the page and touched nothing.

**Fix (owner's choice):** separate "the teacher typed something" from "the machine computed something". Save stays enabled (the computed value is genuinely worth persisting); the nag does not fire.

**Files:**

- Modify: `src/app/teach/components/LessonEditor.tsx`
- Test: `src/app/teach/components/LessonEditor.test.tsx`

**Interfaces:**

- Consumes: `saveMeta` from Task 1 (adds `setUserTouchedMeta(false)` to its success path).
- Produces: `userTouchedMeta` state + the `dirty` (guard) vs `metaDirty` (Save) split. Task 8 adds `metaValid` to the same Save-button condition.

- [ ] **Step 1: Write the failing test**

Add to `src/app/teach/components/LessonEditor.test.tsx`, inside the existing `describe("LessonEditor video duration (D-197)")` block (it already has the `stubStatus` helper and the `HLS` constant):

```ts
it("does not nag about unsaved changes when only auto-duration filled the value", async () => {
  const user = userEvent.setup();
  stubStatus(250); // 4:10 → 4 min, and the lesson has never stored a duration
  renderEditor(
    lessonFixture({ type: "VIDEO", videoUrl: HLS, bunnyVideoId: "g", estimatedMinutes: null }),
  );
  await screen.findByText("4:10"); // the Bunny length has landed

  // The computed value is worth saving, so Save is live…
  await user.click(screen.getByRole("button", { name: /lesson details/i }));
  expect(screen.getByRole("button", { name: /save lesson details/i })).toBeEnabled();
  await user.click(screen.getByRole("button", { name: /^close$/i }));

  // …but the teacher changed nothing, so leaving must not be blocked.
  await user.click(screen.getByRole("button", { name: "Module 1" }));
  expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
});

it("still nags when the teacher actually edits the duration", async () => {
  const user = userEvent.setup();
  stubStatus(250);
  renderEditor(
    lessonFixture({ type: "VIDEO", videoUrl: HLS, bunnyVideoId: "g", estimatedMinutes: 4 }),
  );
  await user.click(screen.getByRole("button", { name: /lesson details/i }));
  await user.click(screen.getByRole("switch", { name: /auto from video length/i })); // → manual
  const minutesField = screen.getByDisplayValue("4");
  await user.clear(minutesField);
  await user.type(minutesField, "12");
  await user.click(screen.getByRole("button", { name: /^close$/i }));

  await user.click(screen.getByRole("button", { name: "Module 1" }));
  expect(await screen.findByText("Unsaved changes")).toBeInTheDocument();
});
```

- [ ] **Step 2: Run to verify the first fails**

Run: `npx vitest run src/app/teach/components/LessonEditor.test.tsx -t "does not nag about unsaved changes"`
Expected: FAIL — "Unsaved changes" **is** in the document (the leave dialog opened).

- [ ] **Step 3: Add the user-touched flag**

In `src/app/teach/components/LessonEditor.tsx`, add the state next to `hasAttemptedLeave`:

```ts
const [hasAttemptedLeave, setHasAttemptedLeave] = useState(false);
// True once the teacher edits a metadata field themselves. The auto-duration
// effect writes `minutes` on its own the moment a Bunny length arrives, which
// is a real pending change (Save stays enabled for it) but is NOT a reason to
// block navigation or flash a "changed" badge at someone who only opened the
// page (D-199).
const [userTouchedMeta, setUserTouchedMeta] = useState(false);
```

- [ ] **Step 4: Split guard-dirty from save-dirty**

Replace the dirty block (currently lines 491-498):

```ts
const changedFields = getChangedFields();
const changedCount = changedFields.length;
// Unsaved metadata, whatever produced it → drives the Save button.
const metaDirty = changedCount > 0;

// Either the content editor, the assignment config, or *teacher-made* metadata
// edits have unsaved changes → drives the unload/leave guard and the badge.
const dirty = contentDirty || configDirty || (metaDirty && userTouchedMeta);
dirtyRef.current = dirty;
```

- [ ] **Step 5: Mark every teacher-driven metadata edit**

In the same file, add `setUserTouchedMeta(true)` to each drawer field handler. The exact call sites, in file order:

```ts
              <ModernTextField
                value={title}
                onChange={(e) => {
                  setUserTouchedMeta(true);
                  setTitle(e.target.value);
                }}
```

```ts
              <ModernTextField
                select
                value={type}
                onChange={(e) => {
                  setUserTouchedMeta(true);
                  setType(e.target.value);
                }}
```

```ts
              <ModernTextField
                type="number"
                value={minutes}
                onChange={(e) => {
                  setUserTouchedMeta(true);
                  setMinutes(e.target.value);
                }}
```

```ts
                    <Switch
                      size="small"
                      checked={autoDuration}
                      onChange={(e) => {
                        setUserTouchedMeta(true);
                        setAutoDuration(e.target.checked);
                      }}
                    />
```

```ts
              <ModernTextField
                select
                value={sectionId}
                onChange={(e) => {
                  setUserTouchedMeta(true);
                  setSectionId(e.target.value);
                }}
```

```ts
              control={
                <Switch
                  checked={optional}
                  onChange={(e) => {
                    setUserTouchedMeta(true);
                    setOptional(e.target.checked);
                  }}
                />
              }
```

```ts
                <ModernTextField
                  select
                  value={rule}
                  onChange={(e) => {
                    setUserTouchedMeta(true);
                    setCompletionRule(e.target.value);
                  }}
```

```ts
                  <ModernTextField
                    type="number"
                    value={completionThreshold}
                    onChange={(e) => {
                      setUserTouchedMeta(true);
                      setCompletionThreshold(e.target.value);
                    }}
```

```ts
                    <Switch
                      checked={completionEnforced}
                      onChange={(e) => {
                        setUserTouchedMeta(true);
                        setCompletionEnforced(e.target.checked);
                      }}
                    />
```

The passing-score field is deliberately **not** in this list — after Task 2 it is not part of `metaDirty` at all.

- [ ] **Step 6: Reset the flag after a successful save**

In `saveMeta`'s success path (from Task 1), add the reset next to the snackbar:

```ts
snackbar.success(t("teach.lesson.saved"));
setUserTouchedMeta(false);
setInfoOpen(false);
router.refresh();
```

- [ ] **Step 7: Run the tests**

Run: `npx vitest run src/app/teach/components/LessonEditor.test.tsx`
Expected: PASS — whole file green, including both new tests.

- [ ] **Step 8: Commit**

```bash
npx prettier --write src/app/teach/components/LessonEditor.tsx src/app/teach/components/LessonEditor.test.tsx
git add src/app/teach/components/LessonEditor.tsx src/app/teach/components/LessonEditor.test.tsx
git commit -m "fix(lesson): don't warn about unsaved changes the teacher never made"
```

---

## Task 4: Reusing a video carries its real length, not a teacher's guess (M2)

> **Shrunk by D-198 (multimedia library).** The reuse picker already reads the real `durationSec` from the `MediaAsset` registry (`GET /api/media/assets`) and `VideoLibraryPicker`'s bogus `durationMinutes` is gone. What remains here is only to confirm/finish resolving the real Bunny length in `handleVideoChange` for the _fresh-upload_ and _re-edit_ paths in `LessonEditor` (the reuse path is done).

**Bug:** `GET /api/media/video/library` returns `durationMinutes: r.estimatedMinutes` — a **teacher-typed estimate**, not the video's length. Picking that video PATCHes the wrong duration immediately, and ~1s later the D-197 status fetch returns the true length and overwrites it → the lesson goes dirty again right after "Saved". `VideoLibraryPicker` never even displays the value; it only forwards it.

**Fix:** delete the bogus number end-to-end and resolve the real Bunny length in `handleVideoChange` (a fresh upload already carries it; a reused video reads it from the status route).

**Files:**

- Modify: `src/app/api/media/video/library/route.ts:25-53`
- Modify: `src/app/api/media/video/library/route.test.ts`
- Modify: `src/components/Media/VideoLibraryPicker.tsx:11-19, 26-30, 87-98`
- Modify: `src/components/Media/MediaSourceDialog.tsx:276-287`
- Modify: `src/app/teach/components/LessonEditor.tsx:546-587` (`handleVideoChange`)
- Test: `src/app/teach/components/LessonEditor.test.tsx`

**Interfaces:**

- Consumes: nothing.
- Produces: `LibraryVideo` loses `durationMinutes`; `VideoLibraryPicker`'s `onPick` becomes `(v: { bunnyVideoId: string; url: string }) => void`; new `resolveVideoSeconds(result: MediaSourceResult): Promise<number | null>` inside `LessonEditor`. `MediaSourceResult` keeps its optional `durationSec` (a fresh upload still provides it).

- [ ] **Step 1: Write the failing test**

Add to `src/app/teach/components/LessonEditor.test.tsx`, inside `describe("LessonEditor video duration (D-197)")`:

```ts
it("saves the real Bunny length when a video is reused, not a stale estimate", async () => {
  const fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    json: async () =>
      String(url).includes("/status")
        ? { success: true, data: { status: 4, finished: true, failed: false, durationSec: 1800 } }
        : { success: true, data: {} },
  }));
  vi.stubGlobal("fetch", fetchMock);

  // A brand-new VIDEO lesson (auto-duration ON, nothing saved yet); the reuse
  // picker hands over a video with NO duration — it must come from Bunny.
  renderEditor(lessonFixture({ type: "VIDEO", estimatedMinutes: null }));

  const dialog = mediaDialogProps();
  await act(async () => {
    dialog.onSelect({ url: HLS, bunnyVideoId: "g" });
  });

  const patch = fetchMock.mock.calls.find(
    (c) => (c[1] as RequestInit | undefined)?.method === "PATCH",
  );
  const body = JSON.parse((patch![1] as RequestInit).body as string);
  expect(body.estimatedMinutes).toBe(30); // 1800s, not a hand-typed guess
});
```

This needs a way to reach the dialog's `onSelect`. Add these imports and the file-level mock **at the top of the test file**, replacing the existing `vi.mock("@/components/Media/VideoUrlDialog", …)` line (that component is no longer used by `LessonEditor`):

```ts
import { act } from "react";

// Capture MediaSourceDialog's props so a test can drive `onSelect` the way the
// upload / reuse flows do, without rendering the real upload machinery.
const mediaDialogProps = vi.hoisted(() => {
  const captured: { current: { onSelect: (r: unknown) => void } | null } = { current: null };
  return Object.assign(() => captured.current!, { captured });
});
vi.mock("@/components/Media/MediaSourceDialog", () => ({
  default: (props: { onSelect: (r: unknown) => void }) => {
    mediaDialogProps.captured.current = props;
    return <div data-testid="media-source-dialog" />;
  },
}));
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/app/teach/components/LessonEditor.test.tsx -t "saves the real Bunny length when a video is reused"`
Expected: FAIL — `expected null to be 30`. The pick carries no `durationSec`, so `autoMin` is null and the PATCH falls back to the (empty) `minutes` field.

- [ ] **Step 3: Resolve the real length in the editor**

In `src/app/teach/components/LessonEditor.tsx`, add the helper directly above `handleVideoChange` and rewrite that function's head:

```ts
  /**
   * The uploaded video's real length in seconds. A fresh upload already carries
   * it (the dialog polls Bunny until the encode finishes); a video picked from
   * the reuse library does not, so read Bunny's encoded length from the status
   * route. Never derive it from another lesson's `estimatedMinutes` — that's a
   * teacher-editable guess, not the video's length (D-199).
   */
  const resolveVideoSeconds = async (result: MediaSourceResult): Promise<number | null> => {
    if (typeof result.durationSec === "number" && result.durationSec > 0) return result.durationSec;
    if (!result.bunnyVideoId) return null;
    try {
      const res = await fetch(`/api/media/video/${result.bunnyVideoId}/status`);
      const json = await res.json();
      const secs = json?.data?.durationSec;
      return typeof secs === "number" && secs > 0 ? secs : null;
    } catch {
      return null;
    }
  };

  const handleVideoChange = async (result: MediaSourceResult) => {
    const newUrl = result.url;
    const newBunnyId = result.bunnyVideoId;
    setVideoUrl(newUrl);
    setBunnyVideoId(newBunnyId);
    setBusy(true);
    setError(null);
    try {
      const durationSec = await resolveVideoSeconds(result);
      if (durationSec != null) setVideoSeconds(durationSec);
      // If auto-duration is on, persist the freshly computed minutes with this same PATCH.
      const autoMin =
        autoDuration && durationSec != null ? Math.max(1, Math.round(durationSec / 60)) : null;
      if (autoMin != null) setMinutes(String(autoMin));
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
```

(The rest of `handleVideoChange` — the response check, snackbar, `router.refresh()`, catch/finally — is unchanged.)

- [ ] **Step 4: Drop the bogus duration from the picker**

In `src/components/Media/VideoLibraryPicker.tsx`:

Remove `durationMinutes` from the interface:

```ts
interface LibraryVideo {
  bunnyVideoId: string;
  url: string;
  title: string;
  courseTitle: string;
  thumbnailUrl: string;
  updatedAt: string;
}
```

Narrow the prop:

```ts
export default function VideoLibraryPicker({
  onPick,
}: {
  onPick: (v: { bunnyVideoId: string; url: string }) => void;
}) {
```

And both call sites:

```ts
              onClick={() => onPick({ bunnyVideoId: v.bunnyVideoId, url: v.url })}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ")
                  onPick({ bunnyVideoId: v.bunnyVideoId, url: v.url });
              }}
```

- [ ] **Step 5: Drop it from the dialog**

In `src/components/Media/MediaSourceDialog.tsx`, replace the library tab block:

```tsx
{
  tab === "library" && isVideo ? (
    <VideoLibraryPicker
      onPick={(v) => {
        // No duration here on purpose: the reuse list has no idea how long
        // the video is (the lesson estimate it used to send was a
        // teacher's guess). LessonEditor reads the real encoded length
        // from Bunny's status route (D-199).
        onSelect({ url: v.url, bunnyVideoId: v.bunnyVideoId });
        onClose();
      }}
    />
  ) : null;
}
```

- [ ] **Step 6: Drop it from the route**

In `src/app/api/media/video/library/route.ts`, remove `estimatedMinutes: true` from the `select` and the `durationMinutes` line from the pushed object:

```ts
      select: {
        bunnyVideoId: true,
        videoUrl: true,
        title: true,
        updatedAt: true,
        module: { select: { course: { select: { title: true } } } },
      },
```

```ts
videos.push({
  bunnyVideoId: r.bunnyVideoId,
  url: r.videoUrl ?? "",
  title: r.title,
  courseTitle: r.module?.course?.title ?? "",
  thumbnailUrl: bunnySignedThumbUrl(r.bunnyVideoId),
  updatedAt: r.updatedAt.toISOString(),
});
```

- [ ] **Step 7: Update the route test**

In `src/app/api/media/video/library/route.test.ts`, drop the duration assertions from the first test (leave the rest of the file untouched):

```ts
it("returns distinct videos with signed thumbnails", async () => {
  const res = await GET(makeReq());
  const json = await res.json();
  expect(json.data.videos).toHaveLength(2);
  expect(json.data.videos[0]).toMatchObject({ bunnyVideoId: "v1", thumbnailUrl: "thumb:v1" });
  // A lesson's estimate is a teacher's guess, never the video's length (D-199).
  expect(json.data.videos[0]).not.toHaveProperty("durationMinutes");
});
```

- [ ] **Step 8: Run the tests**

Run: `npx vitest run src/app/teach/components/LessonEditor.test.tsx src/app/api/media/video/library/route.test.ts`
Expected: PASS — both files green.

- [ ] **Step 9: Commit**

```bash
npx prettier --write src/app/teach/components/LessonEditor.tsx src/app/teach/components/LessonEditor.test.tsx src/components/Media/VideoLibraryPicker.tsx src/components/Media/MediaSourceDialog.tsx src/app/api/media/video/library/route.ts src/app/api/media/video/library/route.test.ts
git add src/app/teach/components/LessonEditor.tsx src/app/teach/components/LessonEditor.test.tsx src/components/Media/VideoLibraryPicker.tsx src/components/Media/MediaSourceDialog.tsx src/app/api/media/video/library/route.ts src/app/api/media/video/library/route.test.ts
git commit -m "fix(media): take a reused video's duration from Bunny, not a lesson estimate"
```

---

## Task 5: The upload's encoding poll must be bounded (M3)

**Bug:** `MediaSourceDialog`'s `for (;;)` poll only breaks on `finished`/`failed`. A status call that 401s (expired session), 500s, or a video stuck mid-encode falls through both branches and loops every 3s **forever**, behind a dialog whose Cancel is disabled while busy — the teacher must reload the page and lose unsaved work.

**Fix:** bound the loop by a deadline and a short run of consecutive status-call failures. A failed _encode_ stays terminal and keeps its existing message.

**Testability note (verified, not assumed):** `uploadVideo` first awaits the module-private `probeHeight(file)`, which resolves from a `<video>`'s `loadedmetadata`/`error`. In jsdom a `<video>` fires **neither** event (probed on 2026-07-17: `URL.createObjectURL` exists, but assigning `src` produces no event at all), so the real probe never settles and no test could ever reach the poll. Step 2 therefore extracts it into `src/utils/probe-video-height.ts` — a mockable seam, mirroring the existing `src/utils/attach-hls.ts` precedent for DOM-media helpers.

**Files:**

- Create: `src/utils/probe-video-height.ts`
- Modify: `src/components/Media/MediaSourceDialog.tsx:24-39, 91-145`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`
- Test: `src/components/Media/MediaSourceDialog.test.tsx` (**new file**)

**Interfaces:**

- Consumes: nothing.
- Produces: `probeVideoHeight(file: File): Promise<number>` (exported from `src/utils/probe-video-height.ts`); `pollUntilEncoded(videoId: string): Promise<number | null>` and `class EncodeFailedError extends Error` (both module-private to `MediaSourceDialog.tsx`). Task 7 adds `isHttpUrl` to the same component and reuses this task's test file.

- [ ] **Step 1: Add the i18n strings**

In `src/i18n/messages/vi.ts`, inside `editor.video`, after `processFailed`:

```ts
      processTimeout: "Video xử lý quá lâu. Vui lòng kiểm tra lại sau hoặc thử tải lên lần nữa.",
      processStatusError: "Không kiểm tra được trạng thái xử lý. Vui lòng thử lại.",
```

In `src/i18n/messages/en.ts`, same place:

```ts
      processTimeout: "The video is taking too long to process. Check back later or try uploading again.",
      processStatusError: "Couldn't check the processing status. Please try again.",
```

- [ ] **Step 2: Extract the height probe into a mockable util**

Create `src/utils/probe-video-height.ts`:

```ts
/**
 * Read a video file's pixel height in the browser, by loading its metadata into
 * a detached `<video>`. Resolves 0 when the file can't be read — the caller
 * treats "unknown" as "not 4K" (the resolution gate is enforced server-side).
 *
 * Its own module (like `attach-hls.ts`) because it is the one piece of the
 * upload flow that needs real media decoding: jsdom fires neither
 * `loadedmetadata` nor `error` for a `<video>`, so every test of the upload flow
 * has to stub this seam or hang forever.
 */
export function probeVideoHeight(file: File): Promise<number> {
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
```

In `src/components/Media/MediaSourceDialog.tsx`, delete the local `probeHeight` function (lines 28-39) and import the util instead, next to the other `@/` imports:

```ts
import { probeVideoHeight } from "@/utils/probe-video-height";
```

Then update its one call site inside `uploadVideo`:

```ts
const sourceHeight = await probeVideoHeight(file);
```

- [ ] **Step 3: Write the failing test**

Create `src/components/Media/MediaSourceDialog.test.tsx`:

```tsx
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../test/render";
import MediaSourceDialog from "./MediaSourceDialog";

// tus-js-client drives a real resumable XHR upload — stub it to succeed at once
// so these tests reach the encoding-poll phase, which is what's under test.
vi.mock("tus-js-client", () => ({
  Upload: class {
    constructor(
      _file: File,
      private opts: { onSuccess: () => void },
    ) {}
    start() {
      this.opts.onSuccess();
    }
  },
}));

// jsdom loads no media: a <video> fires neither `loadedmetadata` nor `error`, so
// the real probe would hang the upload forever here. It lives in its own module
// precisely so it can be stubbed (D-199).
vi.mock("@/utils/probe-video-height", () => ({ probeVideoHeight: vi.fn(async () => 1080) }));

const CREATE_OK = {
  success: true,
  data: {
    videoId: "g",
    libraryId: 1,
    signature: "s",
    expiration: 1,
    hlsUrl: "https://vz-x.b-cdn.net/g/playlist.m3u8",
  },
};

/** Stub fetch: POST /create always succeeds; /status answers with `status`. */
function stubFetch(status: () => unknown) {
  const fetchMock = vi.fn(async (url: string) =>
    String(url).includes("/status") ? status() : { ok: true, json: async () => CREATE_OK },
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderDialog(props: Partial<ComponentProps<typeof MediaSourceDialog>> = {}) {
  return renderWithProviders(
    <MediaSourceDialog
      mediaType="video"
      open
      onClose={vi.fn()}
      onSelect={vi.fn()}
      courseId="c1"
      {...props}
    />,
    { locale: "en" },
  );
}

function uploadAFile() {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, {
    target: { files: [new File(["x"], "clip.mp4", { type: "video/mp4" })] },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("MediaSourceDialog encoding poll (D-199)", () => {
  it("gives up with an error when the status route keeps failing", async () => {
    vi.useFakeTimers();
    stubFetch(() => ({
      ok: false,
      status: 500,
      json: async () => ({ success: false, error: "boom" }),
    }));
    renderDialog();
    uploadAFile();

    // Three 3s poll ticks: the run of failures must end the loop, not spin on.
    await vi.advanceTimersByTimeAsync(9500);

    expect(
      screen.getByText("Couldn't check the processing status. Please try again."),
    ).toBeInTheDocument();
    // The dialog is usable again rather than locked behind a spinner forever.
    expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
  });

  it("resolves the encoded duration once Bunny finishes", async () => {
    vi.useFakeTimers();
    const onSelect = vi.fn();
    const onClose = vi.fn();
    stubFetch(() => ({
      ok: true,
      json: async () => ({
        success: true,
        data: { status: 4, finished: true, failed: false, durationSec: 250 },
      }),
    }));
    renderDialog({ onSelect, onClose });
    uploadAFile();

    await vi.advanceTimersByTimeAsync(3500);

    expect(onSelect).toHaveBeenCalledWith({
      url: "https://vz-x.b-cdn.net/g/playlist.m3u8",
      bunnyVideoId: "g",
      durationSec: 250,
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("stops immediately when Bunny reports a failed encode", async () => {
    vi.useFakeTimers();
    stubFetch(() => ({
      ok: true,
      json: async () => ({
        success: true,
        data: { status: 5, finished: false, failed: true, durationSec: 0 },
      }),
    }));
    renderDialog();
    uploadAFile();

    await vi.advanceTimersByTimeAsync(3500);

    // A failed encode is terminal — no retries, no waiting out the deadline.
    expect(
      screen.getByText("Video processing failed. Please try another file."),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 4: Run it to verify it fails**

Run: `npx vitest run src/components/Media/MediaSourceDialog.test.tsx`
Expected: FAIL on the first test — the "Couldn't check the processing status" text is never rendered, because the current loop swallows the 500 and keeps polling. (The other two tests pass already; they pin the behaviour the fix must preserve.)

- [ ] **Step 5: Bound the poll**

In `src/components/Media/MediaSourceDialog.tsx`, add the constants next to `AUDIO_EXT`:

```ts
// Encoding poll bounds. Bunny reports progress through our status route; a route
// that keeps failing (expired session, 500) or a video stuck mid-encode used to
// spin this loop forever behind a dialog with no way out (D-199).
const POLL_INTERVAL_MS = 3000;
const POLL_DEADLINE_MS = 10 * 60 * 1000;
const POLL_MAX_CONSECUTIVE_ERRORS = 3;

/** Bunny reported the encode itself failed — terminal, never retried. */
class EncodeFailedError extends Error {}
```

Add the poll helper inside the component, directly above `uploadVideo`:

```ts
/**
 * Poll Bunny's encoding status until the video is ready, resolving its encoded
 * length. Throws on a failed encode, a short run of failed status calls, or the
 * deadline — it must always terminate, since the dialog is locked while it runs.
 */
const pollUntilEncoded = async (videoId: string): Promise<number | null> => {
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
};
```

Replace the inline loop in `uploadVideo` (the `setPhase("processing")` block) with:

```ts
setPhase("processing");
const durationSec = await pollUntilEncoded(videoId);
onSelect({ url: hlsUrl, bunnyVideoId: videoId, durationSec });
onClose();
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/components/Media/MediaSourceDialog.test.tsx`
Expected: PASS — all 3 tests green. The failing-status poll now gives up after 3 ticks of virtual time instead of spinning.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/utils/probe-video-height.ts src/components/Media/MediaSourceDialog.tsx src/components/Media/MediaSourceDialog.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/utils/probe-video-height.ts src/components/Media/MediaSourceDialog.tsx src/components/Media/MediaSourceDialog.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "fix(media): bound the video encoding poll instead of spinning forever"
```

---

## Task 6: Scope the encoding-status route to the video's owners (L1)

**Bug:** `GET /api/media/video/[id]/status` only blocks students, so any teacher can read the encoding status + duration of any video whose GUID they know.

**Fix:** a video already attached to a lesson is readable only by that course's team (owner or accepted co-teacher — the same team rule the lesson editor page uses); admins bypass (D-196). A video no lesson references is an upload in flight (the dialog polls before the lesson row is PATCHed), so any teacher may poll it.

**Files:**

- Modify: `src/app/api/media/video/[id]/status/route.ts`
- Test: `src/app/api/media/video/[id]/status/route.test.ts`

**Interfaces:**

- Consumes: `isCourseTeacher(userId: string, courseId: string): Promise<boolean>` from `@/lib/auth`.
- Produces: nothing for later tasks.

- [ ] **Step 1: Write the failing tests**

Replace `src/app/api/media/video/[id]/status/route.test.ts` entirely:

```ts
import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
  isCourseTeacher: vi.fn(),
}));
vi.mock("@/utils/bunny-stream", () => ({
  getBunnyVideoStatus: vi.fn().mockResolvedValue({ status: 4, length: 123 }),
}));

import { GET } from "./route";
import { isCourseTeacher, requireAuth } from "@/lib/auth";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedIsCourseTeacher = vi.mocked(isCourseTeacher);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "g" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue({ id: "u1", role: "teacher" } as never);
  mockedIsCourseTeacher.mockResolvedValue(true);
});

describe("GET /api/media/video/[id]/status", () => {
  it("returns finished + durationSec from Bunny length for the course's teacher", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([{ module: { courseId: "c1" } }]);

    const res = await GET(makeReq(), params);
    const json = await res.json();

    expect(json.data).toMatchObject({ status: 4, finished: true, failed: false, durationSec: 123 });
  });

  it("allows an upload in flight, which no lesson references yet", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([]);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(200);
    expect(mockedIsCourseTeacher).not.toHaveBeenCalled();
  });

  it("refuses a teacher who is not on the video's course team", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([{ module: { courseId: "c1" } }]);
    mockedIsCourseTeacher.mockResolvedValue(false);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(403);
  });

  it("lets an admin bypass the ownership scope", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "admin1", role: "admin" } as never);
    prismaMock.lesson.findMany.mockResolvedValue([{ module: { courseId: "c1" } }]);
    mockedIsCourseTeacher.mockResolvedValue(false);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(200);
  });

  it("refuses a student", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "s1", role: "student" } as never);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(403);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run "src/app/api/media/video/[id]/status/route.test.ts"`
Expected: FAIL — `"refuses a teacher who is not on the video's course team"` returns 200.

- [ ] **Step 3: Add the scope**

Replace `src/app/api/media/video/[id]/status/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { isCourseTeacher, requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getBunnyVideoStatus } from "@/utils/bunny-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/media/video/[id]/status — proxies Bunny encoding status so the editor
// can poll until the upload finishes (status 4) or fails (status 5), and so the
// lesson editor can read the encoded length when re-editing (D-197).
//
// Scope: a video already attached to a lesson is readable only by that course's
// team; admin bypasses (D-196). A video no lesson references is an upload still
// in flight — the dialog polls it before the lesson row is PATCHed — so any
// teacher may read it (D-199).
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;

    if (user.role !== "admin") {
      const rows = await prisma.lesson.findMany({
        where: { bunnyVideoId: id },
        select: { module: { select: { courseId: true } } },
      });
      if (rows.length > 0) {
        const courseIds = [...new Set(rows.map((r) => r.module.courseId))];
        const allowed = await Promise.all(courseIds.map((cid) => isCourseTeacher(user.id, cid)));
        if (!allowed.some(Boolean)) return jsonError(403, "You do not have permission");
      }
    }

    const { status, length } = await getBunnyVideoStatus(id);
    return jsonOk({ status, finished: status === 4, failed: status === 5, durationSec: length });
  } catch (error) {
    return handleApiError(error, "GET /api/media/video/[id]/status");
  }
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run "src/app/api/media/video/[id]/status/route.test.ts"`
Expected: PASS — all 5 tests green.

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/media/video/[id]/status/route.ts" "src/app/api/media/video/[id]/status/route.test.ts"
git add "src/app/api/media/video/[id]/status/route.ts" "src/app/api/media/video/[id]/status/route.test.ts"
git commit -m "fix(media): scope video encoding status to the course team (admin bypass)"
```

---

## Task 7: Validate a pasted video link before sending it (L2)

**Bug:** the video Link tab accepts any non-empty string (`linkValid = !!url.trim()`), so `hello` reaches the API and comes back as a generic zod 400. Audio validates its extension; video validates nothing.

**Fix:** require an http(s) URL for both, and show the same inline warning the audio tab already has.

**Files:**

- Modify: `src/components/Media/MediaSourceDialog.tsx:26-27, 88-89, 258-274`
- Test: `src/components/Media/MediaSourceDialog.test.tsx`

**No new i18n keys:** `editor.video.invalidUrl` already exists in both catalogs (en `"URL is not valid."` / vi `"Đường dẫn bạn cung cấp không hợp lệ."`) — it is what `VideoUrlDialog` uses. Reuse it; do **not** re-declare it (a duplicate key in `vi.ts` silently overwrites and breaks the `Messages` shape).

**Interfaces:**

- Consumes: the test file + `renderDialog` helper created in Task 5.
- Produces: `isHttpUrl(value: string): boolean` (module-private).

- [ ] **Step 1: Write the failing test**

Add to `src/components/Media/MediaSourceDialog.test.tsx` (it already has `renderDialog`; add `userEvent` to the existing `../../../test/render` import). These tests use real timers — the `afterEach` in the file already restores them:

```tsx
describe("MediaSourceDialog link validation (D-199)", () => {
  it("refuses a video link that isn't a URL", async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.click(screen.getByRole("tab", { name: "Insert link" }));
    await user.type(screen.getByRole("textbox"), "hello");

    expect(screen.getByRole("button", { name: "Insert" })).toBeDisabled();
    expect(screen.getByText("URL is not valid.")).toBeInTheDocument();
  });

  it("accepts a real video URL", async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.click(screen.getByRole("tab", { name: "Insert link" }));
    await user.type(screen.getByRole("textbox"), "https://youtube.com/watch?v=abc");

    expect(screen.getByRole("button", { name: "Insert" })).toBeEnabled();
  });
});
```

(The exact strings, verified against `src/i18n/messages/en.ts`: tab `editor.media.tabLink` = `"Insert link"`, button `editor.video.insert` = `"Insert"`, warning `editor.video.invalidUrl` = `"URL is not valid."`.)

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/components/Media/MediaSourceDialog.test.tsx -t "refuses a video link"`
Expected: FAIL — the Insert button is enabled for `hello`.

- [ ] **Step 3: Implement**

In `src/components/Media/MediaSourceDialog.tsx`, add next to `AUDIO_EXT`:

```ts
/**
 * A pasted link must at least be an http(s) URL — the API's zod `.url()` would
 * otherwise bounce it back as a generic 400 toast, with nothing marked (D-199).
 */
function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}
```

Replace the `linkValid` line:

```ts
const linkValid = isVideo ? isHttpUrl(url) : isHttpUrl(url) && AUDIO_EXT.test(url.trim());
```

Replace the audio-only warning with one that covers both:

```tsx
{
  url.trim() && !linkValid ? (
    <ModernAlert severity="warning">
      {isVideo ? t("editor.video.invalidUrl") : t("editor.audio.invalidUrl")}
    </ModernAlert>
  ) : null;
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/components/Media/MediaSourceDialog.test.tsx`
Expected: PASS — whole file green (Task 5's three poll tests plus these two).

- [ ] **Step 5: Commit**

No i18n files here — this task reuses the existing `editor.video.invalidUrl`.

```bash
npx prettier --write src/components/Media/MediaSourceDialog.tsx src/components/Media/MediaSourceDialog.test.tsx
git add src/components/Media/MediaSourceDialog.tsx src/components/Media/MediaSourceDialog.test.tsx
git commit -m "fix(media): validate a pasted video link inline instead of on the server"
```

---

## Task 8: Inline validation for duration + threshold (L5)

**Bug:** the API requires a **positive integer** (`validation.ts:172,182`), so `0`, `-3`, or `2.5` in the duration / completion-threshold fields produce a generic 400 error banner with nothing marked.

**Fix:** validate inline and keep Save disabled while a number is invalid.

**Files:**

- Modify: `src/app/teach/components/LessonEditor.tsx`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`
- Test: `src/app/teach/components/LessonEditor.test.tsx`

**Interfaces:**

- Consumes: `metaDirty` + `setUserTouchedMeta` from Task 3.
- Produces: `isPositiveInt(value: string): boolean` (module-private) and `metaValid`.

- [ ] **Step 1: Add the i18n string**

In `src/i18n/messages/vi.ts`, inside `teach.lesson`, add a `validation` group (place it right after the `tips` group):

```ts
      validation: {
        positiveInt: "Nhập một số nguyên lớn hơn 0.",
      },
```

In `src/i18n/messages/en.ts`, same place:

```ts
      validation: {
        positiveInt: "Enter a whole number greater than 0.",
      },
```

- [ ] **Step 2: Write the failing test**

Add to `src/app/teach/components/LessonEditor.test.tsx`:

```ts
describe("LessonEditor numeric validation (D-199)", () => {
  it("blocks Save and marks the field when the duration isn't a positive integer", async () => {
    const user = userEvent.setup();
    renderEditor(lessonFixture({ type: "READING", estimatedMinutes: 10 }));
    await user.click(screen.getByRole("button", { name: /lesson details/i }));

    const minutesField = screen.getByDisplayValue("10");
    await user.clear(minutesField);
    await user.type(minutesField, "0");

    expect(screen.getByText("Enter a whole number greater than 0.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save lesson details/i })).toBeDisabled();
  });
});
```

- [ ] **Step 3: Run to verify it fails**

Run: `npx vitest run src/app/teach/components/LessonEditor.test.tsx -t "blocks Save and marks the field"`
Expected: FAIL — the helper text isn't rendered and Save is enabled.

- [ ] **Step 4: Implement**

In `src/app/teach/components/LessonEditor.tsx`, add the helper next to `isAutoDurationType` at the top of the file:

```ts
/** True for a string that parses as a positive integer — the API's zod rule. */
const isPositiveInt = (value: string) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0;
};
```

Add the derived errors right after `const metaDirty = changedCount > 0;`:

```ts
// The API takes a positive int for both numbers; a 0 / negative / decimal used
// to bounce back as a generic 400 banner with nothing marked (D-199).
const minutesError =
  minutes.trim() !== "" && !isPositiveInt(minutes)
    ? t("teach.lesson.validation.positiveInt")
    : null;
const thresholdError =
  completionThreshold.trim() !== "" && !isPositiveInt(completionThreshold)
    ? t("teach.lesson.validation.positiveInt")
    : null;
const metaValid = !minutesError && !thresholdError;
```

Wire the minutes field (it already has the `setUserTouchedMeta` from Task 3):

```ts
              <ModernTextField
                type="number"
                value={minutes}
                onChange={(e) => {
                  setUserTouchedMeta(true);
                  setMinutes(e.target.value);
                }}
                fullWidth
                disabled={autoDuration && canAutoDuration}
                error={!!minutesError}
                helperText={minutesError ?? undefined}
                sx={
                  (minutes ? Number(minutes) : null) !== lesson.estimatedMinutes
                    ? dirtyFieldSx
                    : undefined
                }
              />
```

Wire the threshold field:

```ts
                  <ModernTextField
                    type="number"
                    value={completionThreshold}
                    onChange={(e) => {
                      setUserTouchedMeta(true);
                      setCompletionThreshold(e.target.value);
                    }}
                    placeholder={String(effectiveThreshold(rule, null))}
                    fullWidth
                    disabled={optional}
                    error={!!thresholdError}
                    helperText={thresholdError ?? undefined}
                    sx={
                      (completionThreshold ? Number(completionThreshold) : null) !==
                      lesson.completionThreshold
                        ? dirtyFieldSx
                        : undefined
                    }
                  />
```

And the Save button:

```ts
              <ModernButton
                buttonVariant="primary"
                onClick={saveMeta}
                disabled={busy || !metaDirty || !metaValid}
              >
                {t("teach.lesson.saveMeta")}
              </ModernButton>
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/app/teach/components/LessonEditor.test.tsx`
Expected: PASS — whole file green.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/app/teach/components/LessonEditor.tsx src/app/teach/components/LessonEditor.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/teach/components/LessonEditor.tsx src/app/teach/components/LessonEditor.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "fix(lesson): validate duration + threshold inline instead of via a 400"
```

---

## Task 9: Map server field errors to the right message (L3)

**Bug:** `applyServerFieldErrors` maps **every** server-side `username` issue to `usernameShort`, so a bad-characters 400 tells the user "must be at least 3 characters".

**Fix:** re-run the client's own field rules to produce an accurate localized message; fall back to the generic localized validation string when the client can't reproduce the server's complaint.

**Files:**

- Modify: `src/components/Auth/ProfileSection.tsx:138-170`
- Test: `src/components/Auth/ProfileSection.test.tsx`

**Interfaces:**

- Consumes: nothing.
- Produces: `fieldError(field: keyof typeof form): string | undefined`, used by both `validate` and `applyServerFieldErrors`.

- [ ] **Step 1: Write the failing test**

Add to `src/components/Auth/ProfileSection.test.tsx`, inside the existing top-level `describe("ProfileSection")` (it already has `renderProfile`, and `beforeEach` stubs a successful `fetch`).

The username **must pass every client rule** — otherwise `validate()` blocks the request and the client path renders the right message on its own, which would green the test without the fix:

```tsx
it("does not claim a valid username is too short when the server rejects it", async () => {
  const u = userEvent.setup();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: false,
      status: 400,
      json: async () => ({
        success: false,
        error: "Validation failed",
        details: { properties: { username: { errors: ["Invalid input"] } } },
      }),
    })),
  );
  renderProfile();

  // 8 characters, all legal — the client is happy, so this reaches the server.
  await u.type(screen.getByLabelText(/username/i), "goodname");
  await u.click(screen.getByRole("button", { name: /^save$/i }));

  // The old map answered every server username issue with "at least 3
  // characters" — nonsense for an 8-character name (D-199).
  expect(await screen.findByText("Invalid data.")).toBeInTheDocument();
  expect(screen.queryByText("Username must be at least 3 characters.")).not.toBeInTheDocument();
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/components/Auth/ProfileSection.test.tsx -t "does not claim a valid username"`
Expected: FAIL — `Username must be at least 3 characters.` is rendered instead of `Invalid data.`

- [ ] **Step 3: Implement**

In `src/components/Auth/ProfileSection.tsx`, replace `validate` and `applyServerFieldErrors`:

```ts
/**
 * The one place a field's rule lives, so the client check and the server-error
 * mapping can never disagree. Returns a localized message, or undefined when
 * the field is fine.
 */
const fieldError = (field: keyof typeof form): string | undefined => {
  if (field === "name" && form.name.trim().length === 0) {
    return t("account.profile.nameRequired");
  }
  if (field === "username" && form.username) {
    if (form.username.trim().length < 3) return t("account.profile.usernameShort");
    if (!/^[a-zA-Z0-9_]+$/.test(form.username.trim())) return t("account.profile.usernameChars");
  }
  return undefined;
};

const validate = () => {
  const errs: Partial<typeof form> = {};
  for (const key of Object.keys(form) as (keyof typeof form)[]) {
    const msg = fieldError(key);
    if (msg) errs[key] = msg;
  }
  setErrors(errs);
  return Object.keys(errs).length === 0;
};

// Map a server validation payload (zod treeified via handleApiError) onto the
// matching form fields so 400s show inline/red on the offending field instead
// of a generic toast. The message comes from our own rules — the server's zod
// text is English-only, and its `username` issues are not all "too short"
// (the old map claimed they were). Returns true when a field error was applied.
const applyServerFieldErrors = (details: unknown): boolean => {
  const props = (details as { properties?: Record<string, { errors?: string[] }> } | undefined)
    ?.properties;
  if (!props) return false;
  const errs: Partial<typeof form> = {};
  for (const key of Object.keys(form) as (keyof typeof form)[]) {
    if (props[key]?.errors?.length) errs[key] = fieldError(key) ?? t("errors.validation");
  }
  if (Object.keys(errs).length === 0) return false;
  setErrors(errs);
  return true;
};
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/components/Auth/ProfileSection.test.tsx`
Expected: PASS — whole file green.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/components/Auth/ProfileSection.tsx src/components/Auth/ProfileSection.test.tsx
git add src/components/Auth/ProfileSection.tsx src/components/Auth/ProfileSection.test.tsx
git commit -m "fix(account): show the rule the server actually rejected, localized"
```

---

## Task 10: Dedupe the reuse library in the DB (L4)

> **DROPPED by D-198 (multimedia library).** `GET /api/media/video/library` no longer exists — the reuse picker reads the `MediaAsset` registry, which already stores one row per asset, so there is nothing to dedupe and no `take: 300` lesson scan. Skip this task.

**Bug:** the route fetches `take: 300` **lessons** and dedupes to ≤100 videos in memory. A video reused by 5 lessons eats 5 slots of the fetch window, so a teacher (or an admin, who sees the whole platform) can silently lose older uploads from the list.

**Fix:** group by `bunnyVideoId` in the DB so the cap counts videos, then hydrate the newest lesson per video.

**Files:**

- Modify: `src/app/api/media/video/library/route.ts`
- Test: `src/app/api/media/video/library/route.test.ts`

**Interfaces:**

- Consumes: the payload shape from Task 4 (no `durationMinutes`).
- Produces: nothing for later tasks.

- [ ] **Step 1: Rewrite the test's Prisma mock and add a test**

Replace the `vi.mock("@/lib/prisma", …)` block at the top of `src/app/api/media/video/library/route.test.ts` with the shared mock, and update the imports:

```ts
import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";
import { requireAuth } from "@/lib/auth";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn().mockResolvedValue({ id: "u1", role: "teacher" }),
}));
vi.mock("@/utils/bunny-stream", () => ({ bunnySignedThumbUrl: (id: string) => `thumb:${id}` }));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { GET } from "./route";

const requireAuthMock = vi.mocked(requireAuth);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  requireAuthMock.mockResolvedValue({ id: "u1", role: "teacher" } as never);
  prismaMock.lesson.groupBy.mockResolvedValue([
    { bunnyVideoId: "v1", _max: { updatedAt: new Date("2026-07-16") } },
    { bunnyVideoId: "v2", _max: { updatedAt: new Date("2026-07-14") } },
  ]);
  prismaMock.lesson.findMany.mockResolvedValue([
    {
      bunnyVideoId: "v1",
      videoUrl: "u1",
      title: "L1",
      updatedAt: new Date("2026-07-16"),
      module: { course: { title: "C" } },
    },
    {
      bunnyVideoId: "v1",
      videoUrl: "u1",
      title: "L1 dup",
      updatedAt: new Date("2026-07-15"),
      module: { course: { title: "C" } },
    },
    {
      bunnyVideoId: "v2",
      videoUrl: "u2",
      title: "L2",
      updatedAt: new Date("2026-07-14"),
      module: { course: { title: "C" } },
    },
  ]);
});

describe("GET /api/media/video/library", () => {
  it("returns distinct videos with signed thumbnails, newest first", async () => {
    const res = await GET(makeReq());
    const json = await res.json();

    expect(json.data.videos).toHaveLength(2);
    expect(json.data.videos[0]).toMatchObject({
      bunnyVideoId: "v1",
      thumbnailUrl: "thumb:v1",
      title: "L1",
      courseTitle: "C",
    });
    // A lesson's estimate is a teacher's guess, never the video's length (D-199).
    expect(json.data.videos[0]).not.toHaveProperty("durationMinutes");
  });

  it("caps the list by video, not by lesson — the dedupe happens in the DB", async () => {
    await GET(makeReq());

    expect(prismaMock.lesson.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ by: ["bunnyVideoId"], take: 100 }),
    );
    // The old build fetched 300 *lessons* and deduped in memory, so a reused
    // video could push older uploads out of the window entirely (D-199).
    expect(prismaMock.lesson.findMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ take: 300 }),
    );
  });

  it("scopes a teacher to videos in courses they own", async () => {
    await GET(makeReq());

    expect(prismaMock.lesson.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { bunnyVideoId: { not: null }, module: { course: { ownerId: "u1" } } },
      }),
    );
  });

  it("lets an admin bypass ownership and see every uploaded video", async () => {
    requireAuthMock.mockResolvedValue({ id: "admin1", role: "admin" } as never);

    await GET(makeReq());

    expect(prismaMock.lesson.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { bunnyVideoId: { not: null } } }),
    );
  });

  it("returns an empty list when the teacher has no uploads", async () => {
    prismaMock.lesson.groupBy.mockResolvedValue([]);

    const res = await GET(makeReq());
    const json = await res.json();

    expect(json.data.videos).toEqual([]);
    expect(prismaMock.lesson.findMany).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/app/api/media/video/library/route.test.ts`
Expected: FAIL — `prismaMock.lesson.groupBy` was never called (the route still uses `findMany` + `take: 300`).

- [ ] **Step 3: Implement**

Replace the body of `GET` in `src/app/api/media/video/library/route.ts`:

```ts
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");

    const where = {
      bunnyVideoId: { not: null },
      // Admin bypasses ownership (project rule); teachers see only their own.
      ...(user.role === "admin" ? {} : { module: { course: { ownerId: user.id } } }),
    };

    // Dedupe in the DB so the cap counts *videos*, not lessons: a video reused
    // across 5 lessons used to eat 5 slots of the fetch window and could push a
    // teacher's older uploads out of the list entirely (D-199).
    const groups = await prisma.lesson.groupBy({
      by: ["bunnyVideoId"],
      where,
      _max: { updatedAt: true },
      orderBy: { _max: { updatedAt: "desc" } },
      take: 100,
    });
    const ids = groups
      .map((g) => g.bunnyVideoId)
      .filter((v): v is string => typeof v === "string" && v.length > 0);
    if (ids.length === 0) return jsonOk({ videos: [] });

    // Hydrate each video from its most recently edited lesson (title/course).
    const rows = await prisma.lesson.findMany({
      where: { ...where, bunnyVideoId: { in: ids } },
      select: {
        bunnyVideoId: true,
        videoUrl: true,
        title: true,
        updatedAt: true,
        module: { select: { course: { select: { title: true } } } },
      },
      orderBy: { updatedAt: "desc" },
    });
    const newestByVideo = new Map<string, (typeof rows)[number]>();
    for (const r of rows) {
      if (r.bunnyVideoId && !newestByVideo.has(r.bunnyVideoId)) {
        newestByVideo.set(r.bunnyVideoId, r);
      }
    }

    const videos = ids.flatMap((id) => {
      const r = newestByVideo.get(id);
      if (!r) return [];
      return [
        {
          bunnyVideoId: id,
          url: r.videoUrl ?? "",
          title: r.title,
          courseTitle: r.module?.course?.title ?? "",
          thumbnailUrl: bunnySignedThumbUrl(id),
          updatedAt: r.updatedAt.toISOString(),
        },
      ];
    });
    return jsonOk({ videos });
  } catch (error) {
    return handleApiError(error, "GET /api/media/video/library");
  }
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/app/api/media/video/library/route.test.ts`
Expected: PASS — all 5 tests green.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/api/media/video/library/route.ts src/app/api/media/video/library/route.test.ts
git add src/app/api/media/video/library/route.ts src/app/api/media/video/library/route.test.ts
git commit -m "fix(media): dedupe the reuse library in the DB so the cap counts videos"
```

---

## Task 11: Verify the whole change + log the decision

**Files:**

- Modify: `docs/learning-platform-redesign.md` (Decision Log §9 — append **D-199** at the bottom, never edit history)

- [ ] **Step 1: Run every affected test file**

```bash
npx vitest run src/app/teach/components/LessonEditor.test.tsx src/components/Media/MediaSourceDialog.test.tsx src/components/Auth/ProfileSection.test.tsx src/app/api/media/video/library/route.test.ts "src/app/api/media/video/[id]/status/route.test.ts" "src/app/api/lessons/[id]/route.test.ts"
```

Expected: all 6 files green. Do **not** run the full suite (the `QuizEditor.test.tsx` flake is known and unrelated).

- [ ] **Step 2: Lint + typecheck + build**

```bash
npx eslint src/app/teach/components/LessonEditor.tsx src/components/Media/MediaSourceDialog.tsx src/components/Media/VideoLibraryPicker.tsx src/components/Auth/ProfileSection.tsx "src/app/api/lessons/[id]/route.ts" "src/app/api/media/video/[id]/status/route.ts" src/app/api/media/video/library/route.ts
npx tsc --noEmit
npm run build
```

Expected: no errors. (If the build trips on stale routes, delete `.next` and rebuild — see CLAUDE.md.)

- [ ] **Step 3: Append the Decision Log entry**

Add one row at the bottom of the Decision Log table in `docs/learning-platform-redesign.md`:

```markdown
| D-199 | 2026-07-17 | **QA regression sweep on the media-authoring epic: 10 behaviour bugs fixed, no schema change.** A behaviour-QA pass over D-192→D-197 (lifecycle matrix: save → reload → re-open → re-edit → toggle back → change type → delete) found bugs no happy-path test covered. **(1) A type switch destroyed the upload (High).** `LessonEditor.saveMeta` sent `bunnyVideoId: type === "VIDEO" ? bunnyVideoId : null`, and `PATCH /api/lessons/[id]` reads a _changed_ `bunnyVideoId` as "the video was replaced" → switching a lesson VIDEO→READING and saving **permanently deleted the Bunny video** (the parallel `handleAudioChange` path never cleared it, so the same transition had two outcomes). Media columns are now only sent by the type that owns them — omitted, never nulled — plus a server guard that skips Bunny cleanup on any PATCH that switches the lesson away from VIDEO. Per the owner's call, a switched-away video is simply **unused**: it stays on Bunny and stays attached, so switching back restores it and it stays listable in the reuse library. **(2) The passing score could never go clean (High).** `LessonEditor` kept a second baseline (`initialPassingScore`) seeded once from the first `onStats` and never rebased, while `QuizEditor` already tracked and rebased the same value — and `saveMeta` PATCHes a route that has no `passingScore` field, so the drawer's Save both lit up forever and couldn't have saved it. The duplicate is gone; the quiz editor's Save owns the value and the drawer says so. **(3) Auto-duration faked an unsaved edit (Medium).** Opening a VIDEO lesson with no stored duration let the D-197 status fetch write `minutes`, which read as dirty → Save + badge + leave-guard on a teacher who touched nothing. Guard-dirty is now split from save-dirty (`userTouchedMeta`): Save stays live for the computed value, the nag doesn't fire. **(4) Reuse carried a fake duration (Medium).** `GET /api/media/video/library` returned `durationMinutes: estimatedMinutes` — a teacher-typed guess — which was PATCHed on pick and then overwritten a second later by the real Bunny length, re-dirtying a just-saved lesson. The field is gone end-to-end; `handleVideoChange` resolves the real encoded length from the status route (a fresh upload already carries it). **(5) The encoding poll never terminated (Medium).** `for(;;)` only broke on finished/failed, so a 401/500 status call spun every 3s forever behind a dialog with Cancel disabled. Now bounded by a 10-minute deadline + 3 consecutive status-call failures, with a terminal `EncodeFailedError` for a genuinely failed encode. **(6–10) Lows:** the status route now scopes to the video's course team (admin bypass; an unattached video = an upload in flight, so any teacher may poll it); a pasted video link is validated as an http(s) URL inline instead of bouncing off the API's zod; duration/threshold reject 0/negative/decimal inline instead of via a generic 400; `ProfileSection` maps a server field error through the client's own rules (it used to claim every username issue was "too short"); the reuse library dedupes with `groupBy` in the DB so its 100 cap counts videos rather than lessons. Plan: `docs/superpowers/plans/2026-07-17-qa-media-authoring-fixes.md`. | Owner (2026-07-17, via `/qa-hunt` → `/writing-plans`): asked for a full regression sweep, then chose — a type switch marks the video **unused** rather than deleting it (and asked for a future `/teach/multimedia` manager, see below); the quiz's own Save owns the passing score; an auto-computed duration must not nag. **Follow-up epic requested (not built here):** `/teach/multimedia` — a manager for every uploaded video/audio/image with a used/unused flag for teachers **and** admins, plus reuse-library treatment for the image-insert dialog. It needs an upload registry (`MediaAsset`), since today's library lists assets only by lesson reference. |
```

- [ ] **Step 4: Commit**

```bash
git add docs/learning-platform-redesign.md docs/superpowers/plans/2026-07-17-qa-media-authoring-fixes.md
git commit -m "docs: log the media-authoring QA regression sweep (D-199)"
```

---

## Self-review notes

- **Blueprint docs (`docs/html/` + `docs/md/`) are deliberately NOT updated** — per CLAUDE.md's update policy these are bugfixes, not a large/structural technical shift to a covered area.
- **No schema change, no migration** — every fix is code-local.
- **The QA report's "no bug found" transitions stay covered:** the title-only PATCH guard, the reuse-count guard on replace/delete, D-194's token-signing separation, the shared `attach-hls` (never fork the renderer), the 720p default, AUDIO readiness, and the new routes' RBAC are all untouched and their existing tests must stay green (verified in Task 11 Step 1).
