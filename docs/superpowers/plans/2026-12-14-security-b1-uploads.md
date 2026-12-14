# Security B1 — discussion image upload, Cloudinary clean-up, course settings view check — implementation plan

Owner decision 2026-12-14 (security triage, option b, after `prod-v1.26.0-2026`): B1 → B2 → B3, one
PR each; #4 becomes its own epic later. Decision Log: **D-498**. Skills: `rbac`, `legal-compliance`
(Cloudinary deletion, owner plan data) — agents: `.agents/skills/`.

Issues: #72 (upload-image: rate limit, lesson access, `public_id`), #73 (message delete leaves the
Cloudinary image public), #64 (course settings without a view check; owner quota shown to students).

> ⚖️ **Cảnh báo pháp lý — B1**
>
> - Xoá tin thảo luận nay xoá luôn ảnh Cloudinary → Luật 91/2025 Đ.14 (quyền xoá) [TT] — thay đổi
>   này **thu hẹp** R-07, không đóng R-07: xoá bài học, xoá khoá học, xoá tài khoản vẫn để lại ảnh
>   thảo luận (ghi nợ, không làm ở đây).
> - Ảnh thảo luận là nội dung người dùng tạo → R-15 (báo cáo/ẩn nội dung) vẫn mở, không đổi.
> - Quota của chủ khoá lộ ra gói của chủ khoá → Luật 91 nguyên tắc tối thiểu hoá [TT] — chỉ đội dạy
>   (owner / co-teacher ACCEPTED / admin) được thấy.
> - Sổ pháp lý §2.2 và §2.3 ghi Cloudinary chỉ cho "ảnh editor, avatar" — phải thêm "ảnh thảo luận".
> - Không có câu hỏi nào cần owner hoặc luật sư quyết: không mở hay nới khoảng trống P0 nào.

## Why (measured on `master` `084d964b`)

- **#72** `src/app/api/discussion/upload-image/route.ts` calls only `requireAuth`: no
  `enforceRateLimit`, no lesson or course check (any signed-in user uploads to our Cloudinary), and
  `public_id` is `${Date.now()}-${file.name…}` with only whitespace replaced, so `/` in a file name
  becomes a sub-folder. The client (`useDiscussionImageAttachment` in
  `src/app/courses/components/DiscussionThread.tsx:47`) sends only `file`.
- **#72 sibling** `src/app/api/media/upload-image/route.ts:53` builds `public_id` from `file.name`
  the same way (F-062 BR-062-1 calls it a sibling of #72). Teacher-only, `overwrite: false`; same
  one-line fix, included.
- **#73** `src/app/api/discussion/[id]/route.ts` deletes the row (replies cascade) and never touches
  Cloudinary. `discussionMessageSchema.imageUrl` (`src/lib/validation.ts:1439`) accepts **any**
  `http(s)` URL, so a naive "destroy the public_id of `imageUrl`" would let a user post a message
  pointing at someone else's image (a lesson image under `courses/`, another learner's discussion
  image) and then delete their own message to destroy it. The fix therefore has two halves: new
  messages may only carry an image the author uploaded, and delete destroys only discussion images
  that no remaining message references.
- **#64** `src/app/api/courses/[id]/settings/route.ts` GET and PUT call only `requireAuth`. PUT
  creates a `CourseSetting` row on any existing course id (DRAFT/PRIVATE included) seeded from the
  owner's row (`courseDefaultsFromOwner`), so it leaks the owner's reading prefs; GET returns defaults
  for an unknown id. `GET /api/courses/[id]/attachments?withStorage=1`
  (`src/app/api/courses/[id]/attachments/route.ts:191`) returns the owner's `usedMb`/`limitMb` to
  anyone with `canViewContent`, students included; the only caller is the teacher's
  `CourseFileHub` (`src/app/teach/components/CourseFileHub.tsx:102`).

## Scope

- **In:** the three issues and the media `public_id` sibling, exactly as the tasks say.
- **Out (record as debt in D-498, do not touch):** orphan uploads that are never posted; images left
  behind when a lesson, course or account is deleted (R-07, #111); R-15 report/hide; the
  `errors.field.imageTooLarge` text that says 4 MB while the code allows 15 MB; the attachments route
  answering 403 instead of 404 for a course the viewer cannot see.

## Tasks

### Task 1 — discussion image helper (#72 #73)

New file `src/lib/discussion-image.ts` (first line `import "server-only";`), with a sibling
`discussion-image.test.ts`:

- `export function discussionImageFolder(userId: string): string` ⇒ `` `discussion/${userId}` ``.
- `export function discussionImagePublicId(url: string | null | undefined): string | null` ⇒ the
  Cloudinary public_id of `url` **only** when all hold: `new URL(url)` parses; protocol `https:`;
  host `res.cloudinary.com`; first path segment equals `process.env.CLOUDINARY_CLOUD_NAME` (unset ⇒
  always `null`); path continues `/image/upload/`; `mediaUsageKey(url)` (`src/lib/media-usage-key.ts`
  — reuse it, do not write a second parser) starts with `discussion/`. Otherwise `null`.
- `export function isOwnDiscussionImage(url: string, userId: string): boolean` ⇒
  `discussionImagePublicId(url)?.startsWith(`${discussionImageFolder(userId)}/`) === true`.
- `export async function destroyUnreferencedDiscussionImages(urls: (string | null)[]): Promise<void>`
  — dedupe, drop `null`; for each URL with a non-null `discussionImagePublicId`: skip when
  `prisma.discussionMessage.count({ where: { imageUrl: url } }) > 0` (another message still shows
  it); else `cloudinary.uploader.destroy(publicId, { resource_type: "image" })`. Best-effort: never
  throws; a failure goes to `reportError` (`src/lib/observability`) with the public_id only (no URL
  query, no user data). Configure `cloudinary` the way `src/lib/media-trash.ts:8-12` does.
- Tests: valid own URL with a version segment and a transformation segment ⇒ public_id; other cloud
  name ⇒ `null`; `http:` ⇒ `null`; `courses/…` public_id ⇒ `null`; non-Cloudinary host ⇒ `null`;
  garbage string ⇒ `null`; env unset ⇒ `null`; `isOwnDiscussionImage` true for
  `discussion/<self>/x`, false for `discussion/<other>/x` and for legacy `discussion/123-name`
  (no user segment); destroy: referenced URL skipped, unreferenced destroyed once even when listed
  twice, foreign/legacy-unparseable URL never destroyed, Cloudinary throwing ⇒ resolves and
  `reportError` called. RED first.

### Task 2 — upload-image: rate limit, lesson gate, server-built key (#72)

`src/app/api/discussion/upload-image/route.ts`, order inside `try`:

1. `const user = await requireAuth(req);`
2. `await enforceRateLimit(user.id, { name: "discussion-image", limit: 30, windowSec: 3600 });`
3. `formData`; `lessonId = formData.get("lessonId")` must be a non-empty string `≤ 64` chars ⇒ else
   `jsonError(400, "lessonId is required")`.
4. `const gate = await getLessonGate(lessonId, user)` — the same three lines as
   `POST /api/lessons/[id]/discussion` (`!gate || !gate.canView` ⇒ 404 "Lesson not found";
   `gate.lock.locked && !gate.isOwnerOrAdmin` ⇒ 403 "This module is locked").
5. Existing file checks (type, 2 MB), unchanged.
6. Upload with `folder: discussionImageFolder(user.id)`, `public_id:` `` `${Date.now()}-${randomUUID().slice(0, 8)}` ``
   (`node:crypto`) — the file name is no longer used — `overwrite: false`, `resource_type: "image"`.

Update the route header comment (any authenticated user who can view the lesson).

Client: `useDiscussionImageAttachment(lessonId: string)` appends `fd.append("lessonId", lessonId)`.
`Composer` and `StructuredComposer` take a `lessonId: string` prop and pass it; every
`<Composer …>` / `<StructuredComposer …>` in `DiscussionThread.tsx` passes the thread's `lessonId`.

Tests (`route.test.ts` beside the route; D-213): signed out ⇒ 401, limiter not called; limiter throws
`RateLimitError` ⇒ 429 and **no** `formData` work / **no** Cloudinary upload; limiter keyed on
`user.id` with name `discussion-image`; missing `lessonId` ⇒ 400; gate `null` ⇒ 404; `canView:false`
⇒ 404 (same body as `null`); locked student ⇒ 403; locked but `isOwnerOrAdmin` ⇒ 200; student with
access ⇒ 200 and upload called with `folder: "discussion/<user.id>"` and a `public_id` that contains
neither the file name nor `/` (send file name `"../../courses/evil x.png"`); co-teacher, owner and
admin ⇒ 200. Client test (extend `DiscussionThread.test.tsx`): picking an image posts a `FormData`
holding `lessonId`. RED first.

### Task 3 — post only your own image (#73, half 1)

`src/app/api/lessons/[id]/discussion/route.ts` POST: right after `discussionMessageSchema.parse`, if
`imageUrl` is set and `!isOwnDiscussionImage(imageUrl, user.id)` ⇒
`throw new DomainError("errors.field.discussionImageInvalid", 400, "imageUrl")` — before the parent
lookup and before any `create`. Applies to both the structured and the free-text branch and to every
role (admin included: admins also upload through Task 2).

i18n, both locales, under `errors.field` next to `imageTooLarge`: en `discussionImageInvalid:
"This image was not uploaded here. Attach it again."`, vi `discussionImageInvalid: "Ảnh này không
được tải lên ở đây. Hãy đính kèm lại."`.

Tests: foreign Cloudinary URL, another user's `discussion/<other>/…`, legacy `discussion/123-x`, a
non-Cloudinary URL ⇒ 400 with `field: "imageUrl"` and **no** `discussionMessage.create`; own URL ⇒
201 (free text and structured); no image ⇒ unchanged. RED first.

### Task 4 — delete removes the images (#73, half 2)

`src/app/api/discussion/[id]/route.ts` DELETE: after the permission checks and **before** the delete,
read the image URLs that will disappear:
`prisma.discussionMessage.findMany({ where: { OR: [{ id }, { parentId: id }] }, select: { imageUrl: true } })`.
Delete the row as today, then `await destroyUnreferencedDiscussionImages(urls)`. The response is
unchanged; a Cloudinary failure never turns the delete into an error.

Tests (D-213): author deleting a reply with an own image ⇒ 200 and destroy called with that URL;
moderator (owner, co-teacher ACCEPTED, admin) deleting a top-level message with two image replies ⇒
all three URLs passed; refused delete (other student) ⇒ 403 and **no** `findMany` of images and
**no** destroy; structured post by author ⇒ 403, no destroy; missing ⇒ 404. Mock the helper here;
its own skip/destroy rules are proven in Task 1. RED first.

### Task 5 — media upload `public_id` (#72 sibling)

`src/app/api/media/upload-image/route.ts`: `public_id:` `` `${Date.now()}-${randomUUID().slice(0, 8)}` ``.
`name: file.name` in `createMediaAsset` stays (the library shows it). Test: file name
`"../x/evil name.png"` ⇒ the `public_id` passed to Cloudinary has no `/`, no `..`, no file-name text;
`createMediaAsset` still receives `name: "../x/evil name.png"`. RED first.

### Task 6 — course settings need view access (#64)

`src/app/api/courses/[id]/settings/route.ts`, both handlers, right after `requireAuth` and before any
`courseSetting` query:

```ts
const access = await getCourseViewAccess(courseId, user);
if (!access || !access.canView) return jsonError(404, "Course not found");
if (!access.canViewContent) return jsonError(403, "You do not have access to this course");
```

PUT drops its own `prisma.course.findUnique` and uses `access.ownerId` for the seed. Intended
difference: a non-team teacher on a share link (L2, `src/app/courses/[slug]/learn/page.tsx:87`) has no
`canViewContent`, so their PUT now gets 403 — the call is fire-and-forget and the local state keeps
the change for the session. Pin it with a test.

Tests (D-213, both GET and PUT): signed out ⇒ 401; unknown course ⇒ 404; DRAFT course, outsider
student ⇒ 404 and **no** `courseSetting.upsert`; PRIVATE course, invited but not enrolled
(`canView` true, `canViewContent` false) ⇒ 403; enrolled student ⇒ 200 and the seed comes from the
owner's row; owner ⇒ 200 seeded from system defaults; co-teacher ACCEPTED ⇒ 200; admin ⇒ 200. RED
first.

### Task 7 — storage quota for the teaching team only (#64)

`src/app/api/courses/[id]/attachments/route.ts`: the storage block runs only when
`url.searchParams.get("withStorage") === "1" && access.isOwnerOrAdmin` (owner, ACCEPTED co-teacher
with role teacher, admin). Otherwise the response has **no** `storage` key (as without the param).

Tests: student with `canViewContent` and `withStorage=1` ⇒ 200, attachments present, **no**
`storage` key, `usedBytesForOwner` not called; owner, co-teacher, admin ⇒ `storage` present and
computed on the owner. RED first.

## Docs (implementer, second commit)

- `docs/product/features/F-031-lesson-discussions.md`: BR-031-4 and BR-031-5 describe the new
  behaviour; remove OQ-031-1 and OQ-031-2.
- `F-021-course-lifecycle-and-settings.md`: remove OQ-021-1, add the view check to the settings rule.
- `F-023-lesson-content-and-attachments.md`: remove OQ-023-1, state the team-only quota.
- `F-062-image-and-audio-uploads.md`: BR-062-1 `public_id` is server-built.
- `docs/legal-compliance.md` §2.2 file row and §2.3 Cloudinary row gain "ảnh thảo luận (xoá cùng tin
  nhắn, D-498)"; R-07 row notes the narrowed scope (stays open); §9 history line. Then
  `node .claude/skills/legal-compliance/build-html.mjs`.
- `npm run docs:api` when `openapi.json` moves.

## Gates (implementer runs, controller re-runs)

`npx vitest run <changed test files>`, `npx tsc --noEmit`, `npm run lint`, `npm run test:i18n`,
`npm run test:new-files`, `npx prettier --write <changed files>` only. Controller: mutation per new
test, full vitest, `npm run build`, `npm run docs:check`. No file in this plan is in
`scripts/check-layout-guard.ts`.

## Release notes

- No migration, no env change.
- Existing messages keep their images; legacy `discussion/<timestamp>-name` images are destroyed on
  delete only when no other message shows them.
- An image picked in a tab opened before deploy posts without `lessonId` ⇒ 400 until reload.
