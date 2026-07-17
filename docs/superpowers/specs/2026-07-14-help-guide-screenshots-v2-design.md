# /help guide: locale-aware, spotlight-annotated screenshots

Status: approved by owner 2026-07-14, ready for implementation planning.

## Problem

The current screenshot pipeline (`scripts/capture-help-screenshots.ts`, shipped in
the 2026-07-13 MDX redesign) has three gaps:

1. **English only.** It hardcodes `cookie locale=en` for every capture, even though
   `DEFAULT_LOCALE` is `"vi"` and most readers of this guide are Vietnamese teachers.
2. **Empty demo course.** The demo course it creates has zero enrolled students, zero
   quiz attempts, zero submissions, zero certificates — so screens like the gradebook,
   the co-teacher list, or the certificate settings drawer are captured looking bare,
   not like a real course in use.
3. **No coverage, no pointer.** Only 18 of 81 documented `<Step>`s have a screenshot
   (`grep -c` across `src/app/help/content/*.mdx`), and the ones that exist are
   full-page 1280×800 captures with no indication of _where_ on the page the relevant
   control is — the reader has to hunt.

The owner has an Ultra-tier admin test account (`lcdkhoa@lcdkhoa.com`) but admin
bypasses every tier gate and its UI differs from a teacher's, so it cannot substitute
for a teacher demo account when capturing tier-gated screens.

## Goals

- Capture screenshots against a **Vietnamese-locale UI** (English capture is future
  work, deliberately deferred — see Non-goals).
- Seed a **content-rich demo course** so gated/data-driven screens (gradebook,
  co-teachers, question bank, certificates, proctoring) render populated, not empty.
- Cover **every `<Step>` that names a concrete screen** (dialog, drawer, panel) with a
  screenshot — steps that are pure instruction ("click Save") stay text-only.
- Point at the relevant control with a **spotlight** derived from real element
  coordinates captured at screenshot time — never a hand-typed pixel offset.
- Never leave demo data in the shared Supabase database the pipeline runs against.

## Non-goals

- English screenshots. `imageSpots` and the on-disk layout are locale-aware from day
  one so a future `en` capture run is additive (new files, zero code changes), but no
  English images are captured in this pass.
- A local/branch-isolated database for the pipeline. The owner explicitly chose
  "demo account + self-cleanup" over standing up a separate Postgres — see Decision
  Log below.
- Real payment screenshots (VietQR completed payment, MoMo/VNPay) — same known gap as
  the original pipeline; still requires infra this pipeline can't fake.
- Redesigning the `/help` shell, nav, search, or MDX content structure — this is a
  screenshot-and-rendering change only.

## Decision log (from brainstorming)

| Decision     | Choice                                                                     | Why                                                                                                             |
| ------------ | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Data source  | Demo teacher account + demo course, deleted after capture                  | Keeps the shared Supabase DB clean; gives an accurate teacher-tier view (unlike the admin account)              |
| Locale scope | Vietnamese only this pass                                                  | Owner has no time for both right now; mechanism must not need rework later                                      |
| Coverage     | Every step naming a concrete screen (~55–60 of 81)                         | Matches reader need without capturing near-duplicate screens of the same drawer                                 |
| Framing      | Full-page 1280×800 (not cropped)                                           | Owner wants page context preserved — shows _where_ a control sits on the page                                   |
| Pointing     | Spotlight mask, coordinates captured from `boundingBox()` at shot time     | No hand-typed coordinates to go stale; annotation always matches the current UI                                 |
| Motion       | Real screenshot + CSS spotlight/scroll animation, not a rebuilt "video" UI | A CSS reconstruction of the product is a second copy that silently drifts from the real UI on the next redesign |

## Design

### 1. Demo data (`scripts/help-demo-seed.ts`, new)

A Prisma seeding module, imported by the capture script, that builds one realistic
Vietnamese-language course for the demo teacher:

- **Course**: "Nhập môn Lập trình Web" (or similar), 3 modules, ~8 lessons spanning
  reading (real prose body in R2), video, quiz, assignment, discussion.
- **Quiz**: one quiz exercising several question types (single choice, multiple
  choice, matching, chart) so `quiz-lesson-editor` / `question-type-picker` shots
  aren't a blank canvas.
- **Question bank**: ~20 `BankQuestion` rows so the bank list isn't empty.
- **Enrollments**: 4 demo student accounts enrolled with varied `LessonProgress`, so
  the gradebook and course roster have real rows.
- **Quiz attempts + submissions**: a few `QuizAttempt`s and 3 `Submission`s (2 graded
  with feedback, 1 pending) so grading screens show real state.
- **Certificates**: `CourseCertConfig` configured + 1 issued `Certificate`.
- **Co-teacher**: a second demo account invited and `status: "ACCEPTED"` as
  `CourseTeacher`, so the co-teachers tab shows a real row.
- **Live session**: one scheduled `LiveSession`.
- **Proctoring**: `CourseProctorConfig` enabled on one quiz.
- **Order**: one `PAID` `Order` for the teacher's own Ultra tier upgrade, so
  `/account/payment` order history isn't empty (nice-to-have if time allows; not
  blocking).

All demo user emails use a single reserved domain, `@help-demo.invalid`, tagged with
the run's timestamp (matching the existing `TEACHER_EMAIL` pattern), so cleanup can
target them by domain with no risk of touching real accounts.

Copy inside the demo course (titles, lesson bodies, student names) is written in
Vietnamese for this pass. `help-demo-seed.ts` takes the demo copy as a small
locale-keyed data table (`{ vi: {...}, en: {...} }`) so adding English strings later
doesn't require touching the seeding logic — only the data table grows.

### 2. Capture pipeline changes (`scripts/capture-help-screenshots.ts`)

- Locale becomes a parameter (`HELP_SCREENSHOT_LOCALE`, default `"vi"`), setting the
  `locale` cookie instead of hardcoding `"en"`.
- Output path gains a locale segment: `public/images/help/<locale>/<group>/<id>.png`
  (was `public/images/help/<group>/<id>.png`).
- After signup + Ultra upgrade, the script calls into `help-demo-seed.ts` to build the
  course described above (replacing the current bare `createDemoCourse`, which only
  fills in title/slug/excerpt).
- `shot()` gains a `spots` parameter: an array of `{ selector }` or a pre-resolved
  `Locator`, resolved via `boundingBox()` immediately before the screenshot, written
  as normalized (0–1) fractions of the viewport into an in-memory manifest map keyed
  by `<locale>/<group>/<id>`.
- New capture calls are added for every `<Step>` currently missing an `image` (see
  Coverage below), each passing the locator(s) for the element(s) the step is about
  (e.g. a specific button, tab, or form field) so the spotlight can ring it.
- After all sections run, the manifest is serialized to
  `src/components/HelpGuide/imageSpots.ts` as a plain exported `const` object (not
  read at runtime from disk) — a build-time-checked TS file, consistent with how
  `constants.ts` already works in this directory.
- `finally` block (already present) is extended: after `context.storageState(...)`,
  it deletes every `User` (and cascades: `Course`, `Enrollment`, etc., via existing FK
  cascade rules already relied upon by `db:reset`) whose email ends in
  `@help-demo.invalid`. A `--keep-demo-data` CLI flag skips this for local debugging.
  A separate `--cleanup-only` mode (no browser launch) runs just the deletion, for
  recovering from a run that died mid-script.

### 3. Manifest shape (`src/components/HelpGuide/imageSpots.ts`, generated)

```ts
// Auto-generated by scripts/capture-help-screenshots.ts — do not hand-edit.
export interface ImageSpot {
  /** Normalized [0,1] rect relative to the screenshot's own dimensions. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export const IMAGE_SPOTS: Record<string, ImageSpot[]> = {
  "vi/quiz/question-type-picker": [{ x: 0.42, y: 0.18, w: 0.22, h: 0.09 }],
  // ...
};
```

Keyed by the same `<locale>/<group>/<id>` string `HelpImage` already builds for its
`src`. An image with no entry renders with no spotlight (plain screenshot) — this
keeps the manifest additive and never a hard requirement.

### 4. `HelpImage` rendering changes

- `src` prop changes meaning slightly: still `<group>/<id>`, but the component now
  prefixes it with the active locale from `useTranslation()` (`LocaleContext`):
  `/images/help/${locale}/${src}.png`. If a locale-specific file is missing this
  pass (i.e. always, for `en`, until that work happens), fall back to `vi` — checked
  via a small statically-generated `IMAGE_EXISTS` set (same generation step as
  `imageSpots.ts`) rather than a runtime 404 probe, so there's no client-side network
  round-trip or flash of a broken image.
- Aspect ratio bug fix: the frame is currently hardcoded to `16/9` with
  `objectFit: cover`, which crops real 1280×800 (16:10) captures. Change the frame to
  size itself from the actual image dimensions (Next `Image` with `width`/`height`
  instead of `fill` + forced aspect-ratio), or hardcode `16/10` to match the capture
  viewport exactly — whichever the implementer finds cleaner; visually verify both the
  inline card and the zoomed modal render uncropped.
- Spotlight overlay: an absolutely-positioned `<svg>` sibling to the `NextImage`,
  sized to match it, containing:
  - a full-cover `<rect>` filled with a semi-transparent scrim
    (`rgba(0,0,0,0.55)` light-mode-appropriate value pulled from theme, not hardcoded)
  - a `<mask>` referenced by that rect, containing a white full-cover rect (masks
    everything opaque) minus one rounded-rect cutout per spot (black knocks it
    transparent), so the spot area shows the unobscured image beneath
  - a rounded-rect `<rect>` stroked in `primary.main` outlining each spot, on top of
    the mask
  - if more than one spot exists for an image, a small numbered pin (reusing the
    existing numbered-circle visual language from `HelpSteps.tsx`'s step markers) at
    each spot's top-left corner
- No text label is drawn on the image — the adjacent `<Step>` title/body already
  names what the control does; duplicating that as an image label was considered and
  cut (see Decision Log) to avoid a second, image-only string to translate.
- Scroll-triggered motion: `IntersectionObserver` (or existing scroll-hook pattern in
  this codebase — check `useActiveHeading.ts` for the established idiom) toggles a
  class when the image enters the viewport; that class fades in the scrim/mask
  (opacity 0→1) and applies a `transform: scale(1.06)` on the image layer with
  `transform-origin` set to the first spot's center, transitioning over ~700ms. Wrapped
  in `@media (prefers-reduced-motion: reduce)` to disable the transform (scrim fade
  can stay, or also be disabled — implementer's call, err toward disabling both).
  Runs once per mount (doesn't re-trigger on scroll-away-and-back) to avoid being
  distracting on a long guide page.
- Images with zero spots render exactly as today (frame + image + zoom-on-click),
  just with the aspect-ratio fix applied.

### 5. Coverage: which steps gain screenshots

Per-file breakdown of currently-missing screens worth capturing (steps that are pure
narration, e.g. "How many retries a student gets depends on your plan", stay
text-only):

| File             | Has image now | Target                             |
| ---------------- | ------------- | ---------------------------------- |
| getStarted.mdx   | 4/14          | ~8                                 |
| authoring.mdx    | 10/18         | ~14                                |
| quiz.mdx         | 4/18          | ~10                                |
| grading.mdx      | 2/12          | ~8                                 |
| classroom.mdx    | 6/28          | ~14                                |
| certificates.mdx | 1/21          | ~8                                 |
| backup.mdx       | 0/12          | ~4                                 |
| billing.mdx      | 4/24          | ~6                                 |
| appearance.mdx   | 4/16          | already good, minor additions only |

Exact step-by-step selection happens during implementation (each new `<Step image=...>`
requires both the MDX edit and a matching capture call) — this table is a target
count, not a locked list, since some steps describe UI states not worth a distinct
screenshot (e.g. two steps that both point at the same drawer).

### 6. Testing

- `HelpImage.test.tsx` (existing, RTL): extend with cases for — spotlight renders
  when `IMAGE_SPOTS` has an entry for the resolved key; no spotlight when absent;
  locale-prefixed `src` resolves correctly; falls back to `vi` when the current
  locale's file isn't in `IMAGE_EXISTS`; `prefers-reduced-motion` suppresses the
  transform (mock `matchMedia`).
- `scripts/capture-help-screenshots.ts` and `scripts/help-demo-seed.ts` stay outside
  CI/Vitest, same as today — manual `npx tsx` runs against a local dev/prod server,
  per the existing header comment's convention. Update that header comment to
  document the new locale env var and `--keep-demo-data` / `--cleanup-only` flags.

## Risks / open questions carried into planning

- Confirm cascade deletes actually remove every demo row (course, enrollments, quiz
  attempts, submissions, certificates, co-teacher invite, live session, order) when
  the demo `User` rows are deleted — verify against `prisma/schema.prisma`'s
  `onDelete` rules rather than assuming; add explicit deletes for anything that isn't
  `Cascade`.
- `IMAGE_EXISTS`/`imageSpots.ts` are both generated by the capture script; if the
  script is interrupted before the manifest-write step, existing images stay but the
  manifest write is skipped — decide during implementation whether manifest writes
  happen incrementally (after each `shot()`) or once at the end, favoring incremental
  so a partial run doesn't lose earlier spots.
