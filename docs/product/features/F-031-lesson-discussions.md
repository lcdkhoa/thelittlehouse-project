# F-031 Lesson Discussions

Domain: Communication
Status: as-is (verified 2026-12-12)

## Summary

Every lesson supports a course-wide, one-level threaded discussion (`DiscussionMessage` with optional `parentId`, not class-scoped) via `GET` / `POST /api/lessons/{id}/discussion`, `DELETE /api/discussion/{id}`, and `POST /api/discussion/upload-image`. Reading and posting require authentication (`requireAuth`) and pass `getLessonGate` (`canView` and unlocked, or `isOwnerOrAdmin`); on a `PUBLIC` course any signed-in user (enrolled or not) can read and post, and no edit endpoint, edit window, or rate limit exists. Lessons with `Lesson.discussionFields` require non-staff callers (`!gate.isOwnerOrAdmin && user.role !== "admin"`) to submit structured field values on top-level posts (saved as `fields` JSON plus a formatted `body`), while teaching staff (`isOwnerOrAdmin`), `admin`s, and all replies post free text; non-staff authors cannot delete their own top-level structured posts (`DELETE` is restricted to `admin` or `isCourseTeacher`). Optional single images (`image/jpeg`, `image/png`, `image/webp`, `image/gif`, max 2 MB) upload to Cloudinary (`folder: "discussion"`) and are not deleted from Cloudinary when a message is deleted.

## Roles

| Role          | Access                                                                          |
| ------------- | ------------------------------------------------------------------------------- |
| student       | see S-031-1, S-031-2, S-031-3, S-031-4, S-031-5, S-031-6, S-031-8, S-031-9      |
| teacher-owner | see S-031-1, S-031-4, S-031-7, S-031-8, S-031-9, S-031-11, S-031-12             |
| co-teacher    | see S-031-1, S-031-4, S-031-7, S-031-8, S-031-9, S-031-11, S-031-12             |
| admin         | see S-031-1, S-031-4, S-031-7, S-031-8, S-031-9, S-031-11, S-031-12             |
| teacher       | see S-031-1, S-031-2, S-031-4, S-031-6, S-031-9 (non-team `teacher` access)     |
| anonymous     | see S-031-10 (401 on all discussion APIs; player redirects signed-out visitors) |

## Rules

- **BR-031-1:** `GET` and `POST /api/lessons/{id}/discussion` call `requireAuth(req)` (401 if unauthenticated, even for an unknown lesson id) before `getLessonGate(id, user)` — returning 404 if the lesson is missing or `!gate.canView` (so `PRIVATE`/`DRAFT` courses return 404 to non-enrolled/non-invited viewers, and a non-team `teacher` on a `?share=` link also gets 404 because `getLessonGate` ignores `?share=` per F-030 `S-030-5` / `OQ-030-2`), and 403 if `gate.lock.locked && !gate.isOwnerOrAdmin`.
  Evidence:
  - decision: D-17
  - decision: D-41
  - code: src/app/api/lessons/[id]/discussion/route.ts#GET
  - code: src/app/api/lessons/[id]/discussion/route.ts#POST
  - code: src/lib/course-access.ts#getLessonGate
  - test: src/app/api/lessons/[id]/discussion/route.test.ts › GET /api/lessons/[id]/discussion › không phiên + ?share=<token hợp lệ> ⇒ 401, body không có dữ liệu bài
  - test: src/app/api/lessons/[id]/discussion/route.test.ts › GET /api/lessons/[id]/discussion › returns 403 when locked for a non-owner
  - test: src/app/api/lessons/[id]/discussion/route.test.ts › GET /api/lessons/[id]/discussion › returns 404 when the viewer cannot view the lesson
- **BR-031-2:** Threads are strictly one level deep (`parentId` points to a top-level message in the same lesson); `POST /api/lessons/{id}/discussion` validates `discussionMessageSchema` (400; `body` max 5000 chars, optional `http:`/`https:` `imageUrl` from any host max 2048 chars per `D-89` single-image attachment, optional `parentId`, optional `fields`) and when `parentId` is given, rejects with 400 `"Invalid parent message"` if the parent does not exist, belongs to another lesson, or itself has a `parentId`.
  Evidence:
  - decision: D-89
  - code: src/app/api/lessons/[id]/discussion/route.ts#POST
  - code: src/lib/validation.ts#discussionMessageSchema
  - test: src/app/api/lessons/[id]/discussion/route.test.ts › POST /api/lessons/[id]/discussion › rejects a reply whose parent is in another lesson (400)
  - test: src/app/api/lessons/[id]/discussion/route.test.ts › POST /api/lessons/[id]/discussion › rejects a reply-to-a-reply (nested thread stays one level deep, 400)
- **BR-031-3:** When `Lesson.discussionFields` has declared fields, top-level posts by non-staff callers (`student` and non-team `teacher` on `PUBLIC` courses, or invited on `PRIVATE` courses via `invited && !canEnrollByRole` in `canViewContent` — `!parentId && !gate.isOwnerOrAdmin && user.role !== "admin"`) are validated against `validateFieldValues` (throwing `DomainError` 400 with `field = fieldId` on missing/invalid `TEXT` or `NUMBER` values), storing `fields` JSON and `body = buildBodyFromFields(declared, values)`; replies, free-text lessons, and top-level posts by `isOwnerOrAdmin` or `admin` ignore `fields` and require non-empty `body` or `imageUrl` (400 otherwise).
  Evidence:
  - decision: D-467
  - code: src/app/api/lessons/[id]/discussion/route.ts#POST
  - code: src/lib/discussion-fields.ts#validateFieldValues
  - code: src/lib/discussion-fields.ts#buildBodyFromFields
  - test: src/app/api/lessons/[id]/discussion/route.test.ts › POST /api/lessons/[id]/discussion — bài có ô (§7) › học sinh đủ ô ⇒ 201, body ghép nhãn + giá trị, NUMBER là số
  - test: src/app/api/lessons/[id]/discussion/route.test.ts › POST /api/lessons/[id]/discussion — bài có ô (§7) › chủ khoá / co-teacher (isOwnerOrAdmin) đăng gốc chữ tự do ⇒ 201, fields bỏ qua
- **BR-031-4:** `DELETE /api/discussion/{id}` calls `requireAuth(req)` (401), looks up the message's `userId`, `parentId`, `fields`, and `course.id` (404 if missing), and allows deletion only when `isAuthor` (`message.userId === user.id`) or `canModerate` (`user.role === "admin" || await isCourseTeacher(user.id, courseId)`, which includes `teacher-owner` and `ACCEPTED` `co-teacher`); however, if `!canModerate && isAuthor && message.parentId === null && message.fields !== null`, deletion is rejected with 403 (`"Structured posts cannot be deleted by their author"`). Replies cascade via the `MessageReplies` relation; no edit endpoint or edit window exists, and `imageUrl` is not deleted from Cloudinary (`OQ-031-2`).
  Evidence:
  - decision: D-139
  - code: src/app/api/discussion/[id]/route.ts#DELETE
  - code: src/lib/auth.ts#isCourseTeacher
  - test: src/app/api/discussion/[id]/route.test.ts › DELETE /api/discussion/[id] › lets the course teaching team moderate someone else's message
  - test: src/app/api/discussion/[id]/route.test.ts › DELETE /api/discussion/[id] › học sinh xoá tin gốc có ô của mình ⇒ 403, không gọi delete
- **BR-031-5:** `POST /api/discussion/upload-image` calls `requireAuth(req)` (401 if signed out, no course/lesson check and no rate limit — see `OQ-031-1`), accepts a `multipart/form-data` `"file"` field restricted to `image/jpeg`, `image/png`, `image/webp`, or `image/gif` up to `2 * 1024 * 1024` bytes (400 otherwise), and uploads to Cloudinary (`folder: "discussion"`, `public_id` derived from `file.name`, returning 200 `{ url }`).
  Evidence:
  - decision: D-89
  - code: src/app/api/discussion/upload-image/route.ts#POST
  - test: src/app/api/discussion/upload-image/route.test.ts › POST /api/discussion/upload-image › uploads a valid image and returns its secure URL
  - test: src/app/api/discussion/upload-image/route.test.ts › POST /api/discussion/upload-image › rejects an image over 2MB (400)
- **BR-031-6:** User-typed text (`body` and `fields` values) is rendered as plain React text nodes inside `<Typography sx={{ whiteSpace: "pre-wrap" }}>` in `DiscussionThread` (no `dangerouslySetInnerHTML` or HTML parsing); `imageUrl` is validated as `http:`/`https:` (any host, permitting external hotlinks) by `discussionMessageSchema` before storage.
  Evidence:
  - code: src/app/courses/components/DiscussionThread.tsx#DiscussionThread
  - code: src/lib/validation.ts#discussionMessageSchema
- **BR-031-7:** Threads are course-wide (`lessonId`-scoped), not class-scoped; `student` and non-team `teacher` (on `PUBLIC` courses, or invited on `PRIVATE` courses — `invited && !canEnrollByRole` in `canViewContent`) pass `getLessonGate` (`canView = true`), can read and post, and receive `author: { name, image, role }` and raw `userId` for every message (`shape` in `route.ts`).
  Evidence:
  - code: src/app/api/lessons/[id]/discussion/route.ts#GET
  - code: src/app/api/lessons/[id]/discussion/route.ts#POST
  - code: src/lib/course-access.ts#getLessonGate

## Scenarios

### S-031-1 Authorized viewer reads lesson discussion thread

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated user who passes `getLessonGate` (enrolled or `PUBLIC` course for `student` / invited non-team `teacher`, or `isOwnerOrAdmin`) on an unlocked lesson (or `isOwnerOrAdmin` bypassing lock)
When they call `GET /api/lessons/{id}/discussion`
Then the server returns 200 with `{ messages, fields }` ordered by `createdAt` ascending, exposing `{ name, image, role }` and raw `userId` (with `author: null` when `userId` is null after user deletion)
Evidence:

- code: src/app/api/lessons/[id]/discussion/route.ts#GET
- test: src/app/api/lessons/[id]/discussion/route.test.ts › GET /api/lessons/[id]/discussion › returns the shaped thread
- test: src/app/api/lessons/[id]/discussion/route.test.ts › GET /api/lessons/[id]/discussion › shapes a message from a deleted/anonymous author with author: null
- test: src/app/api/lessons/[id]/discussion/route.test.ts › GET /api/lessons/[id]/discussion — bài có ô (§7) › GET trả { messages, fields } và mỗi tin có fields

### S-031-2 Authenticated viewer posts a free-text message or one-level reply

Role: student, teacher
Given an authenticated viewer with `canView` on an unlocked lesson without required `discussionFields` (or posting a reply with `parentId` pointing to a top-level message in the same lesson)
When they call `POST /api/lessons/{id}/discussion` with non-empty `body` and/or `imageUrl`
Then the server creates the `DiscussionMessage` and returns 201 (or 400 if both `body` and `imageUrl` are empty, or if `parentId` is missing, in another lesson, or already a reply)
Evidence:

- code: src/app/api/lessons/[id]/discussion/route.ts#POST
- test: src/app/api/lessons/[id]/discussion/route.test.ts › POST /api/lessons/[id]/discussion › creates a top-level message and returns 201
- test: src/app/api/lessons/[id]/discussion/route.test.ts › POST /api/lessons/[id]/discussion › creates a valid one-level reply and includes an imageUrl when provided
- test: src/app/api/lessons/[id]/discussion/route.test.ts › POST /api/lessons/[id]/discussion › rejects a reply whose parentId does not exist (400)
- test: src/app/api/lessons/[id]/discussion/route.test.ts › POST /api/lessons/[id]/discussion › rejects a reply-to-a-reply (nested thread stays one level deep, 400)
- test: src/app/api/lessons/[id]/discussion/route.test.ts › POST /api/lessons/[id]/discussion › returns 400 on an empty message with no image (zod)

### S-031-3 Learner submits a structured-field top-level post

Role: student
Given a lesson with declared `discussionFields` (`TEXT` / `NUMBER`)
When a `student` submits a top-level `POST /api/lessons/{id}/discussion` with `fields`
Then valid inputs save `fields` JSON and formatted `body` (201), while missing or invalid field values return 400 with `field = fieldId`
Evidence:

- code: src/app/api/lessons/[id]/discussion/route.ts#POST
- code: src/lib/discussion-fields.ts#validateFieldValues
- test: src/app/api/lessons/[id]/discussion/route.test.ts › POST /api/lessons/[id]/discussion — bài có ô (§7) › học sinh thiếu ô ⇒ 400, field = id ô
- test: src/app/api/lessons/[id]/discussion/route.test.ts › POST /api/lessons/[id]/discussion — bài có ô (§7) › học sinh đủ ô ⇒ 201, body ghép nhãn + giá trị, NUMBER là số

### S-031-4 Authenticated user uploads a discussion image attachment

Role: student, teacher-owner, co-teacher, admin, teacher
Given any authenticated user
When they call `POST /api/discussion/upload-image` with a `multipart/form-data` `"file"`
Then valid `JPG`/`PNG`/`WebP`/`GIF` images ≤ 2 MB upload to Cloudinary (`folder: "discussion"`) and return 200 `{ url }`, while missing files, disallowed MIME types, or files > 2 MB return 400
Evidence:

- code: src/app/api/discussion/upload-image/route.ts#POST
- test: src/app/api/discussion/upload-image/route.test.ts › POST /api/discussion/upload-image › uploads a valid image and returns its secure URL
- test: src/app/api/discussion/upload-image/route.test.ts › POST /api/discussion/upload-image › returns 400 when no file is provided
- test: src/app/api/discussion/upload-image/route.test.ts › POST /api/discussion/upload-image › rejects a disallowed mime type (400)
- test: src/app/api/discussion/upload-image/route.test.ts › POST /api/discussion/upload-image › rejects an image over 2MB (400)

### S-031-5 Author deletes own free-text message or reply, but cannot delete own structured top-level post

Role: student
Given an authenticated `student` who authored a message
When they call `DELETE /api/discussion/{id}`
Then their own free-text post or reply is deleted (200), whereas their own structured top-level post (`parentId === null && fields !== null`) is rejected with 403
Evidence:

- code: src/app/api/discussion/[id]/route.ts#DELETE
- test: src/app/api/discussion/[id]/route.test.ts › DELETE /api/discussion/[id] › học sinh xoá tin thường của mình ⇒ 200
- test: src/app/api/discussion/[id]/route.test.ts › DELETE /api/discussion/[id] › học sinh xoá reply của mình ⇒ 200
- test: src/app/api/discussion/[id]/route.test.ts › DELETE /api/discussion/[id] › học sinh xoá tin gốc có ô của mình ⇒ 403, không gọi delete

### S-031-6 Non-author, non-moderator is denied deletion

Role: student, teacher
Given an authenticated user who is neither the author nor `admin` nor `isCourseTeacher` for the message's course
When they call `DELETE /api/discussion/{id}` (or any caller targets an unknown message id)
Then the server returns 403 `"You cannot delete this message"` (or 404 if the message id does not exist)
Evidence:

- code: src/app/api/discussion/[id]/route.ts#DELETE
- test: src/app/api/discussion/[id]/route.test.ts › DELETE /api/discussion/[id] › forbids a non-author, non-teacher (403)
- test: src/app/api/discussion/[id]/route.test.ts › DELETE /api/discussion/[id] › returns 404 when the message does not exist

### S-031-7 Teaching staff and admins post free text on structured lessons and moderate any message

Role: teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher` (`isOwnerOrAdmin`), or `admin`
When they post a top-level message on a structured-field lesson or call `DELETE /api/discussion/{id}` on any message (including structured posts by students)
Then `POST` ignores `fields` and accepts free text (201), and `DELETE` removes the message and cascades its replies (200)
Evidence:

- code: src/app/api/lessons/[id]/discussion/route.ts#POST
- code: src/app/api/discussion/[id]/route.ts#DELETE
- code: src/lib/auth.ts#isCourseTeacher
- test: src/app/api/lessons/[id]/discussion/route.test.ts › POST /api/lessons/[id]/discussion — bài có ô (§7) › chủ khoá / co-teacher (isOwnerOrAdmin) đăng gốc chữ tự do ⇒ 201, fields bỏ qua
- test: src/app/api/lessons/[id]/discussion/route.test.ts › POST /api/lessons/[id]/discussion — bài có ô (§7) › admin đăng gốc chữ tự do ⇒ 201
- test: src/app/api/discussion/[id]/route.test.ts › DELETE /api/discussion/[id] › chủ khoá (isCourseTeacher) xoá tin có ô ⇒ 200
- test: src/app/api/discussion/[id]/route.test.ts › DELETE /api/discussion/[id] › admin xoá tin có ô ⇒ 200

### S-031-8 Staff bypasses module locks while learners receive 403 on locked lessons

Role: student, teacher-owner, co-teacher, admin
Given a lesson whose module, section, or lesson access lock is locked for the viewer
When a `student` calls `GET` or `POST /api/lessons/{id}/discussion`, or when `isOwnerOrAdmin` (`teacher-owner`, `ACCEPTED` `co-teacher`, `admin`) calls it
Then the `student` receives 403 `"This module is locked"` while `isOwnerOrAdmin` bypasses the lock
Evidence:

- code: src/app/api/lessons/[id]/discussion/route.ts#GET
- code: src/app/api/lessons/[id]/discussion/route.ts#POST
- test: src/app/api/lessons/[id]/discussion/route.test.ts › GET /api/lessons/[id]/discussion › returns 403 when locked for a non-owner
- test: src/app/api/lessons/[id]/discussion/route.test.ts › POST /api/lessons/[id]/discussion › returns 403 when the module is locked for a non-owner

### S-031-9 Hidden or missing lessons return 404 to unauthorized viewers

Role: student, teacher, teacher-owner, co-teacher, admin
Given an unknown `lessonId`, or a `PRIVATE`/`DRAFT` course where the caller lacks `canView` (including a non-team `teacher` with `?share=`)
When an authenticated caller sends `GET` or `POST /api/lessons/{id}/discussion`
Then the server returns 404 `"Lesson not found"`
Evidence:

- code: src/app/api/lessons/[id]/discussion/route.ts#GET
- code: src/app/api/lessons/[id]/discussion/route.ts#POST
- test: src/app/api/lessons/[id]/discussion/route.test.ts › GET /api/lessons/[id]/discussion › returns 404 when the lesson gate is missing
- test: src/app/api/lessons/[id]/discussion/route.test.ts › GET /api/lessons/[id]/discussion › returns 404 when the viewer cannot view the lesson
- test: src/app/api/lessons/[id]/discussion/route.test.ts › POST /api/lessons/[id]/discussion › returns 404 when the poster cannot view the lesson

### S-031-10 Unauthenticated callers are rejected with 401 across all discussion endpoints

Role: anonymous
Given an unauthenticated request (even with a valid `?share=` token or nonexistent lesson/message id)
When the caller sends `GET`/`POST /api/lessons/{id}/discussion`, `DELETE /api/discussion/{id}`, or `POST /api/discussion/upload-image`
Then `requireAuth` rejects the request with 401 before any data lookup or upload
Evidence:

- code: src/app/api/lessons/[id]/discussion/route.ts#GET
- code: src/app/api/discussion/[id]/route.ts#DELETE
- code: src/app/api/discussion/upload-image/route.ts#POST
- test: src/app/api/lessons/[id]/discussion/route.test.ts › GET /api/lessons/[id]/discussion › không phiên + ?share=<token hợp lệ> ⇒ 401, body không có dữ liệu bài
- test: src/app/api/discussion/[id]/route.test.ts › DELETE /api/discussion/[id] › maps a 401 from requireAuth
- test: src/app/api/discussion/upload-image/route.test.ts › POST /api/discussion/upload-image › maps a 401 from requireAuth

### S-031-11 DiscussionThread UI renders composers, role chips, lightbox, and moderation controls

Role: teacher-owner, co-teacher, admin
Given `DiscussionThread` mounted in `LessonPane` for a `DISCUSSION` lesson with `canModerate={data.isOwnerOrAdmin}` and `preview={false}`
When the thread loads
Then teaching staff see the free-text `Composer` (even on structured-field lessons), `teacher`/`admin` `ModernChip` badges shown to every viewer whenever the author's global `User.role` is `"teacher"` or `"admin"` (regardless of course team membership), image lightbox on image click, and the delete button + confirmation dialog on every message
Evidence:

- code: src/app/courses/components/DiscussionThread.tsx#DiscussionThread
- code: src/app/courses/components/LessonPane.tsx#LessonBody
- test: src/app/courses/components/DiscussionThread.fields.test.tsx › DiscussionThread — structured fields (Task 9) › teacher/moderator sees free-text composer
- test: src/app/courses/components/DiscussionThread.branches.test.tsx › DiscussionThread — role chips, lightbox & moderation › labels teacher and admin authors with a role chip
- test: src/app/courses/components/DiscussionThread.branches.test.tsx › DiscussionThread — role chips, lightbox & moderation › shows a delete control for a moderator on another user's comment

### S-031-12 Preview mode suppresses discussion POST and DELETE network writes

Role: teacher-owner, co-teacher, admin
Given `DiscussionThread` rendered with `preview={true}` (`?preview=1` when `data.isOwnerOrAdmin` in `CoursePlayerPage`)
When the user posts a free-text or structured message or deletes a message
Then `DiscussionThread` updates local React state only without calling `POST /api/lessons/{id}/discussion` or `DELETE /api/discussion/{id}`, and renders `StructuredComposer` when `discussionFields` exist
Evidence:

- code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
- code: src/app/courses/components/DiscussionThread.tsx#DiscussionThread
- test: src/app/courses/components/DiscussionThread.test.tsx › DiscussionThread › preview mode appends the comment locally without calling the POST endpoint
- test: src/app/courses/components/DiscussionThread.branches.test.tsx › DiscussionThread — preview delete › drops the message locally without calling the DELETE endpoint
- test: src/app/courses/components/DiscussionThread.fields.test.tsx › DiscussionThread — structured fields (Task 9) › moderator in preview mode sees structured fields composer; outside preview sees free text composer

## Endpoints

| Method & Path                     | Purpose                                                                    |
| --------------------------------- | -------------------------------------------------------------------------- |
| GET /api/lessons/{id}/discussion  | Fetch flat discussion messages and `discussionFields` for a lesson         |
| POST /api/lessons/{id}/discussion | Post a top-level message (free-text or structured fields) or 1-level reply |
| DELETE /api/discussion/{id}       | Delete a message (and cascade replies) by author, staff, or admin          |
| POST /api/discussion/upload-image | Upload a ≤2 MB JPG/PNG/WebP/GIF attachment to Cloudinary (`discussion`)    |

## UI surfaces

- **student, teacher-owner, co-teacher, admin, teacher:** `DiscussionThread` is mounted inside `LessonBody` (`LessonPane.tsx`) only when `lesson.type === "DISCUSSION"`, which is rendered by `CoursePlayerPage` at `/courses/[slug]/learn` with `currentUserId={user?.id ?? null}`, `canModerate={data.isOwnerOrAdmin}`, `isAuthenticated={Boolean(user)}`, and `preview={preview}` (note: `LessonPane` only renders `LessonBody` when the lesson is unlocked or `isOwnerOrAdmin` bypasses the lock).
  Evidence:
  - code: src/app/courses/components/DiscussionThread.tsx#DiscussionThread
  - code: src/app/courses/components/LessonPane.tsx#LessonBody
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
- **anonymous:** `CoursePlayerPage` redirects signed-out visitors to `/login?next=...`, so `DiscussionThread` never mounts for `anonymous` (its `signInToJoin` branch is unreachable via the player).
  Evidence:
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage

## Data

- `DiscussionMessage`
- `Lesson`

## Open questions

- **OQ-031-1:** `POST /api/discussion/upload-image` has no rate limit (`enforceRateLimit`), no course or lesson access check (any authenticated user may upload), and sets `public_id` to `${Date.now()}-${file.name...}` where `file.name` is sanitized only for whitespace so `/` passes into `public_id`, contradicting `.agents/skills/rbac/SKILL.md` rule 8 (rate limit on abusable endpoints; `D-89` only decides one chat-light image per message). Tracked in #72.
  Evidence:
  - decision: D-89
  - code: src/app/api/discussion/upload-image/route.ts#POST
- **OQ-031-2:** `DELETE /api/discussion/{id}` deletes only the `DiscussionMessage` row and leaves the uploaded image public in Cloudinary (`folder: "discussion"`), whereas `docs/legal-compliance.md` lists Cloudinary only for editor images and avatars and tracks missing Cloudinary/R2/Bunny clean-up on account deletion (not message deletion) under `R-07`. Tracked in #73.
  Evidence:
  - code: src/app/api/discussion/[id]/route.ts#DELETE
