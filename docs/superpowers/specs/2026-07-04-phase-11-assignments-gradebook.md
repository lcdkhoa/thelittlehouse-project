# Phase 11 — Assignments & Gradebook — design spec

**Date:** 2026-07-04 · **Decision Log:** D-135 · **Status:** approved direction, not yet implemented
**Sell-to:** teachers (all new gates resolve on the **course-owner's** tier, like `max_students_per_course`).

## Problem

The platform grades only auto-checkable quizzes. Real teaching needs free-form work: essays,
uploaded files, teacher-graded scores with feedback. There is also no consolidated score view —
quiz results live per-attempt with no per-course "sổ điểm" for either side. This is the single
biggest gap vs Google Classroom / Coursera and the flagship of the teacher-tier upsell.

## Scope (v1)

1. New lesson type **ASSIGNMENT**: student submits rich text (block editor) and/or file
   attachments; teacher grades with points + written feedback; optional rubric.
2. **Gradebook** per course: teacher matrix (students × graded items), student "my grades" view.
3. Three new plan gates (below). Out of scope v1: peer review, group submissions, plagiarism
   check, resubmission workflows beyond a simple "return for revision".

## Data model (Prisma — schema `littlehouse`)

- `enum LessonType` += `ASSIGNMENT` (prisma/schema.prisma:249).
- **`Assignment`** — 1:1 with `Lesson` (same pattern as `Quiz`, schema.prisma:599):
  `id, lessonId @unique, maxPoints Int @default(100), dueAt DateTime?, allowLate Boolean @default(true), submissionTypes String[] @default(["TEXT"]) // TEXT | FILE, maxFileSizeMB Int @default(10), maxFiles Int @default(3), rubric Json?`.
  Rubric JSON shape: `{ criteria: [{ title, description?, maxPoints }] }` — no separate table v1.
- **`Submission`**:
  `id, assignmentId (FK cascade), userId (FK cascade), status SubmissionStatus @default(SUBMITTED), attachments Json? // [{key,name,size,mime}], grade Int?, rubricScores Json?, feedback String?, gradedById String?, gradedAt DateTime?, submittedAt DateTime @default(now()), updatedAt` +
  `@@unique([assignmentId, userId])` (one live submission per student; "return for revision" flips
  status back instead of creating rows).
- `enum SubmissionStatus { SUBMITTED, GRADED, RETURNED }` (RETURNED = teacher asked for revision;
  student may edit + resubmit → back to SUBMITTED).
- Migration note: adding an enum value + 2 tables is non-destructive → `npm run db:migrate` should
  work; if not, hand-author per CLAUDE.md Migrations note.

## Storage split (follow the platform rule: Postgres = metadata, R2 = bodies)

- **Assignment instructions** = the lesson body itself, reusing the existing R2 path
  `courses/<courseId>/lessons/<lessonId>.json` (`src/utils/lesson-content.ts`) and the shared
  `renderDoc` renderer. The teacher authors instructions exactly like a READING lesson.
- **Submission text body** = Tiptap JSON in R2 at `courses/<courseId>/submissions/<assignmentId>/<userId>.json`
  (new helper next to `lesson-content.ts`). DB `Submission` row = source of truth for existence/status.
- **File attachments** → R2 via the existing authenticated direct-upload path used for video
  lessons (do NOT resurrect the deleted open `/api/files/*` routes — see audit SEC fixes, D-116).
  Enforce `maxFileSizeMB`/`maxFiles`/mime allowlist server-side.

## API (all through `requirePermission` + `jsonOk`/`handleApiError` + zod in `src/lib/validation.ts`)

- Extend `Resource` union in `src/lib/auth.ts` with `assignment` + `submission`.
- `PUT /api/lessons/[id]/assignment` — teacher creates/updates config (owner/co-teacher of the course).
- `GET/POST /api/lessons/[id]/submissions` — POST = student submit/resubmit (must be enrolled,
  module not locked — reuse the same server-side gating the quiz submit route applies; reject when
  `dueAt` passed and `allowLate=false`); GET = teacher lists all, student sees only their own.
- `PATCH /api/submissions/[id]` — teacher grades (`grade ≤ maxPoints`, optional `rubricScores`
  whose sum must equal `grade` when rubric present, `feedback`, status GRADED/RETURNED). Writes
  a USER notification to the student ("Bài của bạn đã được chấm", ctaUrl → lesson).
- `GET /api/courses/[id]/gradebook` — teacher: `{students×items}` matrix (quiz best score from
  `QuizAttempt` + assignment grades); student: own row only. Paginate students server-side (D-120 pattern).
- `GET /api/courses/[id]/gradebook/export` — CSV; Ultra gate.

## Completion

New `completionRule` value **`SUBMIT_ASSIGNMENT`** (default + only rule for ASSIGNMENT lessons,
doc-comment at schema.prisma:555): the lesson is complete when a submission exists with status
SUBMITTED/GRADED. Grading does not gate completion in v1 (keep quizzes as the pass/fail mechanic).

## Plan gates (add to `FEATURE_REGISTRY` in `src/configs/features.ts`, seed per-plan values, sync `scripts/check-feature-sync.ts`)

| key                          | type                       | default (=free) | premium | ultra | category | enforcement                                                                                         |
| ---------------------------- | -------------------------- | --------------- | ------- | ----- | -------- | --------------------------------------------------------------------------------------------------- |
| `max_assignments_per_course` | number (unit "assignment") | 2               | 20      | 1000  | Teaching | `requireWithin` on assignment **create** (count ASSIGNMENT lessons in course), owner tier           |
| `grading_rubric`             | boolean                    | false           | true    | true  | Teaching | `requireFeature` when saving a non-null `rubric`; clearing never gated (module_access_lock pattern) |
| `gradebook_export`           | boolean                    | false           | false   | true  | Teaching | `withFeature` HOF on the export route                                                               |

i18n: `features.names.*` (vi+en) for all three; every new UI string via i18n (hard rule).

## UI

- **Teach:** assignment config panel in the lesson editor (due date, points, types, rubric builder
  behind `useFeature("grading_rubric")` + `ModernPremiumFeature` lock badge); submissions list per
  assignment (`ModernTable`, D-113) with a grading drawer (rendered submission + rubric + feedback).
- **Player:** ASSIGNMENT lesson = instructions (renderDoc) + submit form (BlockEditor for TEXT,
  upload dropzone for FILE) + status/grade/feedback card after submission.
- **Gradebook:** `/teach/[courseId]/gradebook` (ModernTable matrix, export button Ultra-locked);
  student view as a tab/section inside the course player ("Điểm của tôi").
- Design System v2 ("Nhà Nhỏ") tokens only; no hardcoded colors.

## Suggested build order (vertical slices)

1. Schema + migration + `db:generate`; registry keys + seed + check-feature-sync.
2. Assignment config API + teach UI (gate: max_assignments_per_course, grading_rubric).
3. Submit flow (R2 body + attachments) + player UI + completion rule.
4. Grading API + drawer + student notification.
5. Gradebook (teacher + student) + CSV export (gate) .
6. Docs: Decision Log entry, blueprint NOT updated unless owner asks (update policy: this IS a
   structural addition — one blueprint pass at the END of the phase covering the new model, both md+html).
