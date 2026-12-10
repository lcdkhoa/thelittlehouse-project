# F-011 Notes & Highlights

Domain: Learner progress
Status: as-is (verified 2026-12-10)

## Summary

Learners (`student` and `admin`) create free-standing notes, reading/assignment text highlights (`anchor` + `color`), and video timestamped notes (`timestampSec`) on viewable, unlocked lessons via `POST /api/lessons/{id}/notes`, subject to per-user rate limits and per-lesson/per-course caps. Notes are strictly private to their author (`userId`): callers read per-lesson notes via `GET /api/lessons/{id}/notes`, per-course notes via `GET /api/courses/{id}/notes`, and edit body/color or delete via `PATCH /api/notes/{id}` and `DELETE /api/notes/{id}` (returning 404 for notes owned by anyone else). `teacher`-role accounts are blocked from creating new notes via `assertLearner`, while `PATCH`/`DELETE` remain open for cleaning up existing notes.

## Roles

| Role          | Access                                                                    |
| ------------- | ------------------------------------------------------------------------- |
| student       | see S-011-1, S-011-2, S-011-3, S-011-4, S-011-6                           |
| teacher-owner | see S-011-5, S-011-6 (denied POST; can read/edit/delete own notes)        |
| co-teacher    | see S-011-5, S-011-6 (denied POST; can read/edit/delete own notes)        |
| admin         | see S-011-1, S-011-3, S-011-4, S-011-6 (can create in locked modules too) |
| teacher       | see S-011-5, S-011-6 (denied POST; can read/edit/delete own notes)        |
| anonymous     | see S-011-7                                                               |

## Rules

- **BR-011-1:** `POST /api/lessons/{id}/notes` enforces `assertLearner` (blocking `teacher` with 403), `getLessonGate` (`canView` → 404; `lock.locked && !isOwnerOrAdmin` → 403), rate limit (`30/60s` per `userId`), and caps of `MAX_NOTES_PER_LESSON` (200) and `MAX_NOTES_PER_COURSE` (500) returning 400 `NOTE_LIMIT`; `courseId` is denormalized server-side from `gate.courseId`.
  Evidence:
  - code: src/app/api/lessons/[id]/notes/route.ts#POST
  - test: src/app/api/lessons/[id]/notes/route.test.ts › POST /api/lessons/[id]/notes › blocks a teacher via assertLearner (403)
  - test: src/app/api/lessons/[id]/notes/route.test.ts › POST /api/lessons/[id]/notes › returns 400 when the per-lesson note cap is reached
  - test: src/app/api/lessons/[id]/notes/route.test.ts › POST /api/lessons/[id]/notes › allows an owner/admin to create a note in a locked module
- **BR-011-2:** Highlight `anchor` notes are allowed only on `READING` and `ASSIGNMENT` lessons (defaulting `color` to `"yellow"` when omitted), and `timestampSec` notes are allowed only on `VIDEO` lessons; mismatched lesson types return 400.
  Evidence:
  - code: src/app/api/lessons/[id]/notes/route.ts#POST
  - test: src/app/api/lessons/[id]/notes/route.test.ts › POST /api/lessons/[id]/notes › rejects a highlight on a VIDEO lesson (400)
  - test: src/app/api/lessons/[id]/notes/route.test.ts › POST /api/lessons/[id]/notes › rejects a timestamped note on a non-VIDEO lesson (400)
  - test: src/app/api/lessons/[id]/notes/route.test.ts › POST /api/lessons/[id]/notes › defaults highlight color to yellow when omitted
- **BR-011-3:** All note read/write routes scope strictly to `userId === session.user.id`: `GET /api/courses/{id}/notes` returns only the caller's own notes in the course, `GET /api/lessons/{id}/notes` returns only the caller's own notes in a viewable unlocked lesson, and `PATCH`/`DELETE /api/notes/{id}` return 404 (never 403) for notes owned by another user; `GET /api/courses/{id}/notes` and `PATCH`/`DELETE /api/notes/{id}` have no lock or enrollment gate, so notes remain readable and editable after unenrollment or when content is later locked.
  Evidence:
  - code: src/app/api/courses/[id]/notes/route.ts#GET
  - code: src/app/api/lessons/[id]/notes/route.ts#GET
  - code: src/app/api/notes/[id]/route.ts#PATCH
  - code: src/app/api/notes/[id]/route.ts#DELETE
  - test: src/app/api/notes/[id]/route.test.ts › PATCH /api/notes/[id] › returns 404 for a note owned by someone else (no existence leak)
  - test: src/app/api/notes/[id]/route.test.ts › DELETE /api/notes/[id] › returns 404 for a note owned by someone else
- **BR-011-4:** `PATCH /api/notes/{id}` allows updating `body` and/or `color` (rejecting `color` on non-anchor notes with 400 and empty patches with 400); `anchor` and `timestampSec` are immutable.
  Evidence:
  - code: src/app/api/notes/[id]/route.ts#PATCH
  - test: src/app/api/notes/[id]/route.test.ts › PATCH /api/notes/[id] › returns 400 when setting a color on a note without a highlight
  - test: src/app/api/notes/[id]/route.test.ts › PATCH /api/notes/[id] › returns 400 when the patch is empty (zod refine)

## Scenarios

### S-011-1 Student or admin creates a note, highlight, or video timestamp note

Role: student, admin
Given an authenticated `student` (on an unlocked lesson) or `admin` (on any lesson, including learner-locked ones since `getLessonGate` sets `lock.locked` to `false` for staff)
When the user posts a valid plain note, reading/assignment `anchor` highlight, or `VIDEO` `timestampSec` note to `POST /api/lessons/{id}/notes`
Then `LessonNote` is created with server-derived `courseId` and returned with 201
Evidence:

- code: src/lib/course-access.ts#getLessonGate
- test: src/app/api/lessons/[id]/notes/route.test.ts › POST /api/lessons/[id]/notes › creates a highlight on a reading lesson and returns 201
- test: src/app/api/lessons/[id]/notes/route.test.ts › POST /api/lessons/[id]/notes › accepts a timestamped note on a VIDEO lesson
- test: src/app/api/lessons/[id]/notes/route.test.ts › POST /api/lessons/[id]/notes › creates a plain note with no anchor: anchor/color stay undefined/null
- test: src/app/api/lessons/[id]/notes/route.test.ts › POST /api/lessons/[id]/notes › allows an owner/admin to create a note in a locked module

### S-011-2 Invalid note type, empty body, or exceeded cap returns 400

Role: student
Given a `student` sending an `anchor` on a `VIDEO` lesson, `timestampSec` on a non-`VIDEO` lesson, an empty body, or exceeding 200 lesson / 500 course notes
When `POST /api/lessons/{id}/notes` runs
Then the server responds with 400 without creating a row
Evidence:

- test: src/app/api/lessons/[id]/notes/route.test.ts › POST /api/lessons/[id]/notes › rejects a highlight on a VIDEO lesson (400)
- test: src/app/api/lessons/[id]/notes/route.test.ts › POST /api/lessons/[id]/notes › rejects a timestamped note on a non-VIDEO lesson (400)
- test: src/app/api/lessons/[id]/notes/route.test.ts › POST /api/lessons/[id]/notes › returns 400 on an invalid body (zod — empty note, no anchor)
- test: src/app/api/lessons/[id]/notes/route.test.ts › POST /api/lessons/[id]/notes › returns 400 when the per-lesson note cap is reached

### S-011-3 Student or admin reads own lesson and course notes

Role: student, admin
Given an authenticated `student` or `admin`
When the user calls `GET /api/lessons/{id}/notes` (on a viewable unlocked lesson) or `GET /api/courses/{id}/notes`
Then only that user's own `LessonNote` rows are returned with 200 (or 403 if locked for `student`, 404 if unviewable)
Evidence:

- test: src/app/api/lessons/[id]/notes/route.test.ts › GET /api/lessons/[id]/notes › returns the requesting user's own notes
- test: src/app/api/lessons/[id]/notes/route.test.ts › GET /api/lessons/[id]/notes › returns 403 when the module is locked for a non-owner
- test: src/app/api/lessons/[id]/notes/route.test.ts › GET /api/lessons/[id]/notes › returns 404 when the gate reports canView false
- test: src/app/api/courses/[id]/notes/route.test.ts › returns the caller's own notes scoped to the course

### S-011-4 Student updates or deletes own note; another user's note returns 404

Role: student, admin
Given an authenticated user targeting a note ID
When the user calls `PATCH /api/notes/{id}` or `DELETE /api/notes/{id}`
Then their own note is updated or deleted with 200, whereas missing notes or notes owned by someone else return 404
Evidence:

- test: src/app/api/notes/[id]/route.test.ts › PATCH /api/notes/[id] › updates the note body and returns 200
- test: src/app/api/notes/[id]/route.test.ts › PATCH /api/notes/[id] › returns 404 for a note owned by someone else (no existence leak)
- test: src/app/api/notes/[id]/route.test.ts › DELETE /api/notes/[id] › deletes an owned note and returns deleted:true
- test: src/app/api/notes/[id]/route.test.ts › DELETE /api/notes/[id] › returns 404 for a note owned by someone else

### S-011-5 Teachers are denied note creation but can read or delete existing own notes

Role: teacher-owner, co-teacher, teacher
Given a `teacher`-role account
When the teacher calls `POST /api/lessons/{id}/notes` or reads/edits/deletes their own existing notes via `GET /api/courses/{id}/notes`, `GET /api/lessons/{id}/notes`, `PATCH /api/notes/{id}`, or `DELETE /api/notes/{id}`
Then `POST` is rejected with 403 by `assertLearner`, whereas reads and edits/deletes of own notes succeed with 200 (note that `GET /api/lessons/{id}/notes` still applies the view/lock gate, returning 404 if not viewable and 403 if locked for a non-team `teacher`)
Evidence:

- code: src/app/api/lessons/[id]/notes/route.ts#GET
- code: src/app/api/courses/[id]/notes/route.ts#GET
- code: src/app/api/notes/[id]/route.ts#PATCH
- code: src/app/api/notes/[id]/route.ts#DELETE
- test: src/app/api/lessons/[id]/notes/route.test.ts › POST /api/lessons/[id]/notes › blocks a teacher via assertLearner (403)

### S-011-6 Locked lesson rejects note creation for non-owners

Role: student, teacher-owner, co-teacher, admin, teacher
Given a lesson in a locked module/section/lesson
When a `student`, `teacher`, or `admin` calls `POST /api/lessons/{id}/notes`
Then `student` receives 403, `teacher`-role callers receive 403 from `assertLearner`, and `admin` succeeds with 201 (because `getLessonGate` sets `lock.locked` to `false` for staff)
Evidence:

- code: src/lib/course-access.ts#getLessonGate
- test: src/app/api/lessons/[id]/notes/route.test.ts › POST /api/lessons/[id]/notes › returns 403 when the module is locked for a non-owner
- test: src/app/api/lessons/[id]/notes/route.test.ts › POST /api/lessons/[id]/notes › allows an owner/admin to create a note in a locked module
- test: src/app/api/lessons/[id]/notes/route.test.ts › POST /api/lessons/[id]/notes › blocks a teacher via assertLearner (403)

### S-011-7 Anonymous callers receive 401 on all note endpoints

Role: anonymous
Given an unauthenticated visitor
When the visitor calls `GET /api/courses/{id}/notes`, `GET /api/lessons/{id}/notes`, `POST /api/lessons/{id}/notes`, `PATCH /api/notes/{id}`, or `DELETE /api/notes/{id}`
Then `requireAuth` rejects the request with 401
Evidence:

- code: src/lib/auth.ts#requireAuth
- code: src/app/api/lessons/[id]/notes/route.ts#POST
- code: src/app/api/notes/[id]/route.ts#DELETE
- test: src/app/api/courses/[id]/notes/route.test.ts › maps an AuthError (401) from requireAuth
- test: src/app/api/lessons/[id]/notes/route.test.ts › GET /api/lessons/[id]/notes › returns 401 when unauthenticated (anon)
- test: src/app/api/notes/[id]/route.test.ts › PATCH /api/notes/[id] › returns 401 when unauthenticated

## Endpoints

| Method & Path                | Purpose                                                    |
| ---------------------------- | ---------------------------------------------------------- |
| GET /api/courses/{id}/notes  | List the caller's own notes/highlights across a course     |
| GET /api/lessons/{id}/notes  | List the caller's own notes/highlights for a lesson        |
| POST /api/lessons/{id}/notes | Create a note, reading/assignment highlight, or video note |
| PATCH /api/notes/{id}        | Update `body` and/or `color` on the caller's own note      |
| DELETE /api/notes/{id}       | Delete the caller's own note                               |

## UI surfaces

- **student, admin:** In `LessonPane` (when `isAuthenticated && !preview && !lesson.lock.locked`), `ReadingAnnotator` renders inline highlights on `READING`/`ASSIGNMENT` lessons and `LessonNotesSection` (via `useLessonNotes`) manages per-lesson notes. In `CoursePlayerPage` (`?view=notes`, non-preview), `CourseNotes` fetches `GET /api/courses/{id}/notes` and edits/deletes via `/api/notes/{id}`. Under `/my-learning/notes`, `MyLearningNotesPage` and `MyNotesList` display notes across non-`DRAFT` courses for `student` and across all courses (including `DRAFT`) for `admin`.
  Evidence:
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
  - code: src/app/courses/components/notes/ReadingAnnotator.tsx#ReadingAnnotator
  - code: src/app/courses/components/notes/CourseNotes.tsx#CourseNotes
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
  - code: src/app/my-learning/notes/page.tsx#MyLearningNotesPage
  - code: src/app/my-learning/notes/MyNotesList.tsx#MyNotesList
- **teacher-owner, co-teacher, teacher:** In `LessonPane`, `notesEnabled` has no role check, so outside `?preview=1` the Save-note button and `ReadingAnnotator` highlighter still render for teachers, and saving fails with 403 (`assertLearner`) shown as a generic save error; in `?preview=1`, notes are hidden.
  Evidence:
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
  - code: src/app/api/lessons/[id]/notes/route.ts#POST

## Data

- `LessonNote`
- `Lesson`
- `Course`

## Open questions

- **OQ-011-1:** On `AUDIO` lessons, `LessonPane` sets `hasMedia = true` so Save note sends `timestampSec`, while `POST /api/lessons/{id}/notes` rejects `timestampSec` on non-`VIDEO` lessons with 400 `"Timestamped notes are only supported on video lessons"` and `useLessonNotes` shows a generic save error, preventing learners from saving notes on `AUDIO` lessons (contradicts `D-192`, which states the notes engine is reused unchanged for audio). Tracked in #TBD.
  Evidence:
  - decision: D-192
  - code: src/app/api/lessons/[id]/notes/route.ts#POST
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
