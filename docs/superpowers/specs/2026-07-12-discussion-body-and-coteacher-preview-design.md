# Discussion lesson body + co-teacher preview fix — design

Date: 2026-07-12

Two small, independent changes requested by the customer.

## 1. Authorable body for DISCUSSION lessons

**Problem.** A `DISCUSSION` lesson has only a title. Teachers cannot write an intro,
insert content, or drop a survey link; learners just get the bare chat thread.

**Goal.** Give a discussion lesson an optional rich body (like a reading), rendered
**above** the chat frame in the player. The chat frame (title + composer + message
thread) stays fully intact below.

**Approach — reuse the reading-body pipeline (no schema/DB change).**

- **Storage:** the discussion body is Tiptap/ProseMirror JSON in R2 at the existing
  path `courses/<courseId>/lessons/<lessonId>.json` (`src/utils/lesson-content.ts`) —
  identical to READING/ASSIGNMENT. No new table or column.
- **Authoring** (`src/app/teach/components/LessonEditor.tsx`): the DISCUSSION branch
  renders the shared `BlockEditor` (self-contained: it GETs/PUTs
  `/api/lessons/[id]/content`), with a heading + hint. Body is optional — leaving it
  empty reproduces today's behaviour. The autosave preference section now applies to
  DISCUSSION too (every lesson type now has an editor).
- **Player** (`src/app/courses/[slug]/learn/page.tsx` + `LessonPane.tsx`): the learn
  page now fetches the body for DISCUSSION (added to the READING/ASSIGNMENT branch,
  gating unchanged). `LessonPane`'s DISCUSSION branch renders `renderDoc(content)`
  above `<DiscussionThread>` when the doc is non-empty — mirroring how ASSIGNMENT
  renders instructions above the submit form.
- **Survey link:** handled by the existing block editor's link mark (a clickable
  link). No iframe embed — avoids a new block type and CSP/allowlist work.
- **Gating/tier:** ungated, consistent with reading bodies.

## 2. Co-teacher ("trợ giảng") lesson-preview 404

**Root cause.** `getCoursePlayerData` (`src/utils/get-course-player.ts`) was the one
player loader never updated for co-teachers (Phase 13). It computed `isOwnerOrAdmin`
and gated via `canViewCourse` with no co-teacher branch, so an accepted co-teacher
previewing a DRAFT course got `null` → `notFound()` (`learn/page.tsx`). There is **no
separate "teaching assistant" role** — assistant teachers are `CourseTeacher` rows
with invite `status = ACCEPTED`.

**Fix (one file).** Mirror `getCourseViewAccess`/`getLessonGate`: select accepted
`teachers` for the viewer, fold into `isOwnerOrAdmin`, and bypass `canViewCourse`
when `isOwnerOrAdmin`. Side benefit: preview mode now correctly engages for
co-teachers (`data.isOwnerOrAdmin`), so their preview visits are not tracked as real
progress.

## Verification

`npm run lint` + `npm run build` green. Manual: teacher/co-teacher authors a
discussion body (incl. a survey link) → learner sees it above an intact chat frame;
accepted co-teacher clicks "Xem trước" on a draft course → player opens (no 404).
