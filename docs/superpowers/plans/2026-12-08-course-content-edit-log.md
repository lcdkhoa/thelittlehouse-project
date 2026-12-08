# Ngày "sửa lần cuối" + nhật ký chỉnh sửa khoá học — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> Implementer của repo này đọc `docs/agent-handbook/ANTIGRAVITY.md` + `PROJECT_MEMORY.md` trước Task 1 (D-420).

**Goal:** Thẻ khoá ở `/teach/courses` hiện đúng lần sửa nội dung cuối và người sửa. Chủ khoá + admin xem được nhật ký ai sửa gì.

**Architecture:** Ba cột mới (`Course.contentUpdated*`, `Lesson.lastEdited*`) và một bảng `CourseEditLog`, cùng ghi bởi một helper best-effort `recordCourseEdit`. ~19 route ghi nội dung gọi helper này sau khi ghi xong. Helper gộp các lần lưu cùng khoá trong 10 phút. Có một route đọc phân trang cho drawer, và một cron dọn dòng cũ hơn 365 ngày.

**Tech Stack:** Next.js 16 App Router, Prisma 7 (Postgres, schema `littlehouse`), MUI 9, vitest + `test/prisma-mock.ts`.

**Spec:** `docs/superpowers/specs/2026-12-08-course-content-edit-log-design.md` — đọc §3–§9 trước khi làm. Mỗi task dưới đây trỏ về mục của spec.

## Global Constraints

- Skill phải nạp: `database` (Task 1–6), `rbac` (Task 3–6), `auth` (Task 2), `component-reuse` (Task 7–8). Bản cho agent khác ở `.agents/skills/`.
- **CẤM**: đọc/in `.env*`; `db:migrate:deploy`, `db:push`, seed, mọi script ghi DB; merge/push/tag; đụng `deploy/*` branch; `npm run format`; `next dev`. Migration chỉ **viết**, controller áp.
- Hằng số (đặt trong `src/lib/course-edit-log.ts`, export):
  `EDIT_LOG_COALESCE_MS = 10 * 60 * 1000`, `EDIT_LOG_MAX_FIELDS = 30`, `EDIT_LOG_FIELD_MAX_LEN = 64`,
  `EDIT_LOG_LABEL_MAX = 200`, `EDIT_LOG_RETENTION_DAYS = 365`, `EDIT_LOG_PAGE_SIZE = 20`, `EDIT_LOG_PURGE_BATCH = 5000`.
- Nhật ký **không** lưu giá trị trường, nội dung bài, email, IP.
- Mọi chữ người dùng thấy: i18n vi + en (`src/i18n/messages/{vi,en}.ts`). Ngày hiển thị: `formatDate` (`src/utils/format.ts`), không dùng date-fns `format`.
- Nút/hành động có chữ ⇒ kèm icon từ `@/components/icons`.
- Prettier chỉ trên file đã sửa: `npx prettier --write <files>`.
- Commit: author `lcdkhoa <lcdkhoa@hotmail.com>`, không trailer `Co-Authored-By`. Dùng `git commit -F <file>`.

## Review Focus

1. **Lưu không đổi gì** (`saveMeta` gửi lại mọi trường) ⇒ không sinh dòng, không đẩy ngày. Test ở Task 3.
2. **Kéo thả N mục** (N PATCH `{ sortOrder }`) ⇒ một dòng `REORDER` với `count = N`. Không có dòng `UPDATE` nào cho từng mục, và không đẩy `lastEditedAt` của bài học. Test ở Task 2 + Task 4.
3. **DB lỗi lúc ghi nhật ký** ⇒ request lưu vẫn trả 200. Test ở Task 2 (helper không ném) + Task 5 (route content vẫn 200 khi helper mock reject).
4. **Trợ giảng gọi API nhật ký** ⇒ 403. Người ngoài khoá ⇒ 404, không phải 403. Test ở Task 6.
5. **Người sửa đã bị xoá tài khoản** (`actor = null`) ⇒ thẻ chỉ hiện ngày, drawer hiện "Tài khoản đã xoá". Không crash. Test ở Task 7 + Task 8.

---

### Task 1: Schema, migration, backfill, backup không mang cột mới

Spec §3.1–§3.4.

**Files:**

- Modify: `prisma/schema.prisma` (Course ~516, Lesson ~822, User back-relations, enum + model mới)
- Create: `prisma/migrations/20261208120000_course_content_edit_log/migration.sql`
- Test: `src/lib/course-backup-export.test.ts` (thêm case)

**Interfaces:**

- Produces: Prisma `CourseEditTarget`, `CourseEditAction`, `prisma.courseEditLog`, `Course.contentUpdatedAt/contentUpdatedById/contentUpdatedBy`, `Lesson.lastEditedAt/lastEditedById/lastEditedBy`. Tên relation đúng như spec §3.1–3.2.

- [ ] **Step 1:** Sửa `schema.prisma` đúng như spec §3.1–3.2, gồm 4 back-relation trên `User` (`coursesContentUpdated`, `lessonsLastEdited`, `courseEditsActed`, `courseEditsImpersonated`). Thêm comment `onDelete` như spec.
- [ ] **Step 2:** Viết `migration.sql` theo khuôn migration mới nhất trong `prisma/migrations/`: CreateEnum ×2, AlterTable courses/lessons, CreateTable `course_edit_logs`, CreateIndex (mọi `@@index`), AddForeignKey (Course→User SetNull, Lesson→User SetNull, log→Course Cascade, log→User ×2 SetNull). Cuối file là hai lệnh backfill:

```sql
-- Backfill: lần sửa nội dung cuối = mốc muộn nhất trong cây khoá (GREATEST bỏ qua NULL).
UPDATE "littlehouse"."courses" c SET "contentUpdatedAt" = GREATEST(
  c."updatedAt",
  (SELECT MAX(m."updatedAt") FROM "littlehouse"."modules" m WHERE m."courseId" = c.id),
  (SELECT MAX(s."updatedAt") FROM "littlehouse"."sections" s JOIN "littlehouse"."modules" m ON m.id = s."moduleId" WHERE m."courseId" = c.id),
  (SELECT MAX(l."updatedAt") FROM "littlehouse"."lessons" l JOIN "littlehouse"."modules" m ON m.id = l."moduleId" WHERE m."courseId" = c.id),
  (SELECT MAX(q."updatedAt") FROM "littlehouse"."quizzes" q JOIN "littlehouse"."lessons" l ON l.id = q."lessonId" JOIN "littlehouse"."modules" m ON m.id = l."moduleId" WHERE m."courseId" = c.id),
  (SELECT MAX(a."updatedAt") FROM "littlehouse"."assignments" a JOIN "littlehouse"."lessons" l ON l.id = a."lessonId" JOIN "littlehouse"."modules" m ON m.id = l."moduleId" WHERE m."courseId" = c.id),
  (SELECT MAX(f."updatedAt") FROM "littlehouse"."lesson_attachments" f WHERE f."courseId" = c.id)
);
UPDATE "littlehouse"."lessons" l SET "lastEditedAt" = GREATEST(
  l."updatedAt",
  (SELECT q."updatedAt" FROM "littlehouse"."quizzes" q WHERE q."lessonId" = l.id),
  (SELECT a."updatedAt" FROM "littlehouse"."assignments" a WHERE a."lessonId" = l.id)
);
```

- [ ] **Step 3:** `npm run db:generate` ⇒ không lỗi. `npm run test:fk-indexes` ⇒ PASS.
- [ ] **Step 4:** Thêm test vào `course-backup-export.test.ts`: `it("does not export edit-tracking metadata")`. Dựng export từ fixture sẵn có của file. Fixture course có `contentUpdatedAt`, lesson có `lastEditedAt`. Assert `JSON.stringify(result)` không chứa `"contentUpdatedAt"`, `"contentUpdatedById"`, `"lastEditedAt"`, `"lastEditedById"`. Chạy `npx vitest run src/lib/course-backup-export.test.ts` ⇒ PASS. (Export liệt kê cột tường minh, nên test này chốt hiện trạng. Đột biến: thêm `contentUpdatedAt` vào select của export ⇒ test phải đỏ.)
- [ ] **Step 5:** `npx tsc --noEmit` ⇒ sạch. Commit `feat(db): cột sửa lần cuối + bảng course_edit_logs (D-476)`.

---

### Task 2: `AuthUser.impersonatedBy` + helper `recordCourseEdit`

Spec §4.1–§4.3.

**Files:**

- Modify: `src/lib/auth.ts:21-40` (interface), `:132-145`, `:307-320` (gán `impersonatedBy: impBy ?? null`)
- Create: `src/lib/course-edit-log.ts`, `src/lib/course-edit-log.test.ts`

**Interfaces:**

- Consumes: Task 1 Prisma types.
- Produces (export từ `src/lib/course-edit-log.ts`, file bắt đầu bằng `import "server-only"`):

```ts
export type CourseEditInput = {
  courseId: string;
  actor: { id: string; impersonatedBy?: string | null };
  targetType: CourseEditTarget;
  targetId: string | null;
  targetLabel: string | LocalizedString;
  action: CourseEditAction;
  fields?: string[];
  lessonId?: string;
};
export async function recordCourseEdit(input: CourseEditInput): Promise<void>;
/** Khoá có giá trị khác nhau giữa `existing` và `next`, chỉ xét khoá có trong `next`.
 *  So sánh: Date → toISOString, mảng/object → JSON.stringify, null ≡ undefined. */
export function changedFields(
  existing: Record<string, unknown>,
  next: Record<string, unknown>,
): string[];
/** true khi khoá duy nhất của body là "sortOrder". */
export function isReorderOnly(data: Record<string, unknown>): boolean;
```

- `AuthUser` thêm `impersonatedBy: string | null`.

- [ ] **Step 1: Viết test đỏ** trong `course-edit-log.test.ts` (prismaMock, `vi.useFakeTimers()` + `vi.setSystemTime`, mock `@/lib/observability` `reportError`):
  - `creates a row and bumps course content timestamp` — không có dòng gộp ⇒ `courseEditLog.create` với `{ courseId, actorId, impersonatorId: null, targetType, targetId, action, fields, targetLabel }`; `course.update` data `{ contentUpdatedAt: now, contentUpdatedById: actor.id }`.
  - `bumps lesson lastEdited only when lessonId given` — có `lessonId` ⇒ `lesson.update` với `{ lastEditedAt: now, lastEditedById }`; không có ⇒ `lesson.update` không được gọi.
  - `coalesces into a row whose lastAt is within 10 minutes` — `findFirst` trả dòng `{ id: "e1", fields: ["title"] }` ⇒ `update` với `count: { increment: 1 }`, `lastAt: now`, `fields: ["title", "slug"]` (union, giữ thứ tự); `create` không được gọi. Assert `findFirst` where có `lastAt: { gte: new Date(now - 600_000) }` và đủ 6 khoá gộp (`impersonatorId: null` khi không mạo danh).
  - `different impersonator does not coalesce` — actor `{ id: "u1", impersonatedBy: "adm" }` ⇒ where có `impersonatorId: "adm"`.
  - `caps fields at 30 names of ≤64 chars and label at 200` — 40 trường + một tên 100 ký tự; label 300 ký tự.
  - `resolves LocalizedString label to vi` — `{ en: "Intro", vi: "Mở đầu" }` ⇒ `"Mở đầu"`.
  - `never throws when the database fails` — `$transaction` reject ⇒ `await expect(recordCourseEdit(...)).resolves.toBeUndefined()` và `reportError` được gọi 1 lần.
  - `changedFields`: `{title:"a",tags:["x"],at:new Date(0)}` vs `{title:"a",tags:["x"],at:new Date(0).toISOString()}` ⇒ `[]`; `{description:null}` vs `{description:undefined}` ⇒ `[]`; `{title:"a"}` vs `{title:"b",slug:"s"}` ⇒ `["title","slug"]` (existing thiếu `slug` ⇒ khác).
  - `isReorderOnly`: `{sortOrder:1}` ⇒ true; `{sortOrder:1,title:"x"}` ⇒ false; `{}` ⇒ false.
- [ ] **Step 2:** `npx vitest run src/lib/course-edit-log.test.ts` ⇒ FAIL (module chưa có).
- [ ] **Step 3:** Cài đặt. Dùng interactive `prisma.$transaction(async (tx) => …)`: course.update → lesson.update (nếu có) → findFirst `orderBy: { lastAt: "desc" }`, `select: { id, fields }` → update/create. `resolveLocale(label, "vi")` rồi cắt. Bọc toàn bộ trong `try/catch` → `reportError(err, { source: "api", route: "recordCourseEdit" })` (`ErrorContext` ở `src/lib/observability/types.ts:24`).
- [ ] **Step 4:** Gán `impersonatedBy` trong `auth.ts`. Chạy `npx vitest run src/lib/course-edit-log.test.ts src/lib/auth.test.ts` ⇒ PASS.
- [ ] **Step 5: Đột biến** — đổi `EDIT_LOG_COALESCE_MS` thành `0` ⇒ test gộp phải đỏ. Bỏ `try/catch` ⇒ test "never throws" phải đỏ. Hoàn tác.
- [ ] **Step 6:** Commit `feat(audit): helper recordCourseEdit gộp 10 phút (D-476)`.

---

### Task 3: Nối route cấp khoá

Spec §5 (6 dòng đầu).

**Files (Modify + test sibling sẵn có):** `src/app/api/courses/route.ts` (POST), `src/app/api/courses/[id]/route.ts` (PATCH), `src/app/api/courses/[id]/share/route.ts` (POST, DELETE), `src/app/api/courses/[id]/certificate/route.ts` (PUT), `src/app/api/courses/[id]/proctor/route.ts` (PUT), `src/app/api/courses/[id]/backup/restore/route.ts` (POST).

**Interfaces:** Consumes `recordCourseEdit`, `changedFields` (Task 2). Actor = `user` trả về từ guard sẵn có của route (`requirePermission` ctx.user, `requireCertOwner`/`requireProctorOwner`/`requireCourseBackupAccess` `.user`).

Quy ước test cho Task 3–5: trong test của route, `vi.mock("@/lib/course-edit-log", async (orig) => ({ ...(await orig()), recordCourseEdit: vi.fn() }))`, giữ `changedFields`/`isReorderOnly` thật. Lời gọi `recordCourseEdit` **là** hợp đồng của route với nhật ký, nên assert đối số của nó.

- [ ] **Step 1: Test đỏ:**
  - PATCH courses/[id]: `logs only the fields that changed` — `existing` `{title:"A",slug:"a",…}`, body `{title:"B",slug:"a"}` ⇒ `recordCourseEdit` một lần với `{ targetType:"COURSE", action:"UPDATE", targetId:"c1", fields:["title"], lessonId: undefined }`.
  - PATCH courses/[id]: `identical save logs nothing` — body bằng đúng `existing` ⇒ không gọi.
  - PATCH courses/[id]: `still 200 when recordCourseEdit rejects` — mock reject ⇒ status 200. Route phải `await` helper. Helper vốn không ném, nhưng test này chốt rằng route không phụ thuộc vào điều đó.
  - POST courses: `CREATE` với `targetId = course.id`, `targetLabel = title`.
  - share POST ⇒ `fields:["shareToken"]`; DELETE khi đang có token ⇒ như trên; DELETE khi token đã null ⇒ không gọi.
  - certificate PUT ⇒ `fields:["certificate"]`; proctor PUT ⇒ `fields:["proctor"]`; restore ⇒ `action:"RESTORE"`, label = `course.title`.
- [ ] **Step 2:** `npx vitest run src/app/api/courses` ⇒ các test mới FAIL.
- [ ] **Step 3:** Cài đặt: gọi `await recordCourseEdit(...)` sau lệnh ghi thành công, trước `return jsonOk`. PATCH courses/[id]: tính `changedFields(existing, data)`. Mở rộng `select` của `existing` cho đủ các khoá trong `courseUpdateSchema`. Mảng rỗng ⇒ bỏ qua.
- [ ] **Step 4:** Test PASS; `npx vitest run src/app/api/courses` toàn thư mục xanh. Đột biến: bỏ điều kiện "mảng rỗng ⇒ bỏ qua" ⇒ test "identical save" đỏ.
- [ ] **Step 5:** Commit `feat(audit): ghi nhật ký route cấp khoá (D-476)`.

---

### Task 4: Nối route cấu trúc (chương, nhóm, bài học)

Spec §5 dòng `modules` → `lessons/[id]` (DELETE). Tải `courseId` theo cách route đang làm (`getLessonContext`, v.v.).

**Files:** `src/app/api/courses/[id]/modules/route.ts` (POST), `src/app/api/modules/[id]/route.ts` (PATCH, DELETE), `src/app/api/modules/[id]/sections/route.ts` (POST), `src/app/api/sections/[id]/route.ts` (PATCH, DELETE), `src/app/api/modules/[id]/lessons/route.ts` (POST), `src/app/api/lessons/[id]/route.ts` (PATCH, DELETE) + test sibling.

**Quy tắc:**

- PATCH có `isReorderOnly(data)` ⇒ `{ targetType:"COURSE", targetId: courseId, targetLabel: <course title>, action:"REORDER", fields: [] }`, **không** `lessonId`.
- PATCH khác ⇒ `UPDATE` với `changedFields(existing, data)`; rỗng ⇒ bỏ qua. Trường bí mật (`password` của module/lesson) chỉ được ghi **tên** (`"password"`), không ghi giá trị. Bảng `modules` không có cột `password` (chỉ có `passwordHash`), nên `changedFields` luôn coi `password` là đã đổi khi khoá này có trong body, kể cả `null` (xoá mật khẩu). Như vậy là đúng.
- Lesson POST/PATCH ⇒ `lessonId` = id bài. Lesson DELETE ⇒ không `lessonId`, label = title đọc trước khi xoá.
- DELETE module/section ⇒ label đọc trước khi xoá (select `title`).

- [ ] **Step 1: Test đỏ** (mỗi route một test cho mỗi method). Bắt buộc có thêm: `lessons/[id] PATCH { sortOrder: 3 } logs REORDER on the course, not the lesson` (assert `targetType:"COURSE"`, `lessonId` undefined) và `module PATCH with password logs field name only` (assert `fields` chứa `"password"`, và không có giá trị mật khẩu ở bất kỳ đối số nào: `JSON.stringify(call)` không chứa chuỗi mật khẩu của test).
- [ ] **Step 2:** FAIL. **Step 3:** Cài đặt. **Step 4:** PASS + `npx vitest run src/app/api/modules src/app/api/sections src/app/api/lessons/\[id\]/route.test.ts` xanh. Đột biến: bỏ nhánh `isReorderOnly` ⇒ test REORDER đỏ.
- [ ] **Step 5:** Commit `feat(audit): ghi nhật ký chương/nhóm/bài học + REORDER (D-476)`.

---

### Task 5: Nối route nội dung bài (thân, quiz, bài tập, tệp)

Spec §5 dòng `content` → `attachments`.

**Files:** `src/app/api/lessons/[id]/content/route.ts` (PUT), `.../quiz/route.ts` (PUT, DELETE), `.../quiz/import-docx/route.ts`, `.../quiz/import-json/route.ts`, `.../assignment/route.ts` (PUT, DELETE), `src/app/api/courses/[id]/attachments/route.ts` (POST), `src/app/api/attachments/[id]/route.ts` (PATCH, DELETE) + test sibling. **Không** sửa `attachments/upload-url`.

**Quy tắc:** label = title bài học (attachment: tên tệp). `lessonId` = id bài (attachment chỉ khi có `lessonId`). Quiz/assignment PUT ⇒ `UPDATE`, `fields: []`. Content PUT không diff thân bài.

- [ ] **Step 1: Test đỏ:** content PUT ⇒ `{ targetType:"LESSON_BODY", action:"UPDATE", lessonId }`; `content PUT returns 200 when recordCourseEdit rejects`; quiz PUT/DELETE; import-docx/json ⇒ `IMPORT`; assignment PUT/DELETE; attachment POST với và không có `lessonId`; PATCH/DELETE.
- [ ] **Step 2:** FAIL. **Step 3:** Cài đặt. **Step 4:** PASS + `npx vitest run src/app/api/lessons src/app/api/attachments src/app/api/courses/\[id\]/attachments` xanh.
- [ ] **Step 5:** Rà: `grep -rn "requirePermission(req, \"\(create\|update\|delete\)\", \"\(lesson\|module\|section\|quiz\|assignment\)\"" src/app/api`. Mọi route trả về phải có `recordCourseEdit`, trừ `attachments/upload-url`. Nếu có route ngoài danh sách này ⇒ dừng, báo controller.
- [ ] **Step 6:** Commit `feat(audit): ghi nhật ký thân bài, quiz, bài tập, tệp (D-476)`.

---

### Task 6: API đọc nhật ký + cron dọn 12 tháng

Spec §6.4, §7.

**Files:**

- Modify: `src/lib/course-edit-log.ts` (+ test)
- Create: `src/app/api/courses/[id]/edit-log/route.ts` + `route.test.ts`
- Create: `src/app/api/cron/course-edit-log-purge/route.ts` + `route.test.ts`
- Modify: `deploy/crontab.oracle` (thêm sau dòng `media-purge`)

**Interfaces (Produces):**

```ts
export type CourseEditLogItem = {
  id: string;
  at: string;
  firstAt: string;
  count: number;
  action: CourseEditAction;
  targetType: CourseEditTarget;
  targetLabel: string;
  fields: string[];
  actor: { id: string; name: string } | null;
  impersonated: boolean;
  impersonator: { id: string; name: string } | null; // chỉ admin mới khác null
};
export async function listCourseEditLog(
  courseId: string,
  page: number,
  opts: { viewerIsAdmin: boolean },
): Promise<{ items: CourseEditLogItem[]; total: number; page: number; pageSize: number }>;
export async function purgeCourseEditLog(now: Date): Promise<number>; // số dòng đã xoá
```

- [ ] **Step 1: Test đỏ (lib):**
  - `listCourseEditLog` gọi `findMany` với `where {courseId}`, `orderBy [{lastAt:"desc"},{id:"asc"}]`, `take 20`, `skip (page-1)*20`, `select` không chứa `email`.
  - Không phải admin ⇒ `impersonator: null` nhưng `impersonated: true`.
  - `purgeCourseEditLog`: lặp theo lô 5000 (findMany id → deleteMany `id in`) cho tới khi lô < 5000. Cutoff = `now − 365 ngày`. Test với 2 lô (5000 + 3) ⇒ trả 5003.
- [ ] **Step 2: Test đỏ (route edit-log)**, đủ 6 vai theo spec §6.4: không session ⇒ 401; học sinh ⇒ 404; giáo viên ngoài khoá ⇒ 404; trợ giảng ACCEPTED ⇒ 403; chủ khoá ⇒ 200 + `impersonator` null; admin ⇒ 200 + có tên quản trị viên. Khoá không tồn tại ⇒ 404. `?page=abc` ⇒ page 1; `?page=2&page=3` ⇒ 3.
      Guard: `requireAuth(req)`; `prisma.course.findUnique({ select: { ownerId } })`; admin hoặc owner ⇒ tiếp; `isCourseTeacher(user.id, courseId)` ⇒ 403; còn lại ⇒ 404. `runtime`/`dynamic` như mọi route DB.
- [ ] **Step 3: Test đỏ (cron):** không `CRON_SECRET` / sai bearer ⇒ 401; đúng ⇒ `{ deleted }` từ `purgeCourseEditLog` (mock). Theo khuôn `src/app/api/cron/notifications-cleanup/route.ts` + test của nó.
- [ ] **Step 4:** Cài đặt. Crontab: `15 5 * * * /home/ubuntu/littlehouse/deploy/run-cron.sh course-edit-log-purge >> /home/ubuntu/cron.log 2>&1`, có comment `# Dọn nhật ký chỉnh sửa khoá > 12 tháng (D-476).`. Kiểm `deploy/run-cron.sh` không cần sửa (nó nhận tên route).
- [ ] **Step 5:** PASS. Đột biến: đổi 365 thành 0 ⇒ test cutoff đỏ; bỏ nhánh `isCourseTeacher` ⇒ test trợ giảng đỏ.
- [ ] **Step 6:** Commit `feat(audit): API đọc nhật ký + cron dọn 12 tháng (D-476)`.

---

### Task 7: "Sửa lần cuối" trên thẻ khoá + trình soạn bài

Spec §6.1, §6.2.

**Files:**

- Create: `src/app/teach/components/LastEditedText.tsx` + `.test.tsx`
- Modify: `src/app/teach/courses/page.tsx:56-71,140-155`, `src/app/teach/components/TeachCourseCard.tsx` (+ test sẵn có)
- Modify: `src/app/teach/lessons/[id]/page.tsx` (select + prop), `src/app/teach/components/LessonEditor.tsx` (hiển thị + cập nhật sau khi lưu)
- Modify: `src/i18n/messages/vi.ts`, `en.ts`

**Interfaces (Produces):**

```ts
export type LastEdited = { at: string; by: { id: string; name: string } | null };
export default function LastEditedText(props: {
  lastEdited: LastEdited;
  viewerId: string;
  withTime?: boolean;
}): JSX.Element;
```

i18n (vi / en):

- `teach.lastEdited.byYou`: `Sửa lần cuối {date} · bởi bạn` / `Last edited {date} · by you`
- `teach.lastEdited.byName`: `Sửa lần cuối {date} · bởi {name}` / `Last edited {date} · by {name}`
- `teach.lastEdited.noActor`: `Sửa lần cuối {date}` / `Last edited {date}`

- [ ] **Step 1: Test đỏ** `LastEditedText.test.tsx`: `by.id === viewerId` ⇒ "bởi bạn"; người khác ⇒ "bởi Lan"; `by: null` ⇒ chỉ ngày; `at = "2026-12-07T17:30:00Z"` ⇒ hiện `08/12/2026` (giờ VN, chứng minh dùng `formatDate`); `withTime` ⇒ có `00:30`. Dùng translator thật (không mock `t: k => k`, memory `test-green-traps-i18n-key-and-sx-style`).
- [ ] **Step 2:** FAIL → cài đặt → PASS.
- [ ] **Step 3:** `/teach/courses`: select `contentUpdatedAt`, `updatedAt`, `contentUpdatedBy: { select: { id: true, name: true } }`; `orderBy: [{ contentUpdatedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }]`. Map sang `lastEdited = { at: (contentUpdatedAt ?? updatedAt).toISOString(), by }`. Thêm prop `viewerId={user.id}`. `TeachCourseCard` thay `updatedAt` bằng `lastEdited` + `viewerId`, render `<LastEditedText>`. Xoá key `teach.course.updatedOn` ở vi + en nếu `grep -rn "teach.course.updatedOn" src` không còn chỗ dùng. Cập nhật `TeachCourseCard.test.tsx`.
- [ ] **Step 4:** Trang bài học: select `lastEditedAt`, `updatedAt`, `lastEditedBy {id,name}`. Truyền `lastEdited` + `viewerId` vào `LessonEditor`. Render `<LastEditedText withTime>` ở header. Sau **mỗi** lần lưu thành công trong `LessonEditor` (lưu thông tin bài, autosave thân bài, lưu quiz/bài tập nếu callback nằm trong file này), set state `lastEdited = { at: new Date().toISOString(), by: { id: viewerId, name: <tên của viewer> } }`. Tên lấy từ `useAuth().user?.name`. Test: `LessonEditor` (hoặc khối header tách riêng nếu file test hiện có quá nặng) hiện "bởi bạn" sau khi lưu thành công. Lưu thất bại ⇒ giữ nguyên.
- [ ] **Step 5:** `npx vitest run src/app/teach` xanh; `npm run lint`; `npx tsc --noEmit`. Commit `feat(teach): hiện sửa lần cuối + người sửa (D-476)`.

---

### Task 8: Drawer "Lịch sử chỉnh sửa" (chủ khoá + admin)

Spec §6.3.

**Files:**

- Create: `src/app/teach/components/CourseEditLogDrawer.tsx` + `.test.tsx`
- Modify: `src/app/teach/components/CourseActionMenu.tsx` (+ test), `src/app/teach/components/CourseEditor.tsx` (state + prop `onOpenEditLog`)
- Modify: `src/i18n/messages/vi.ts`, `en.ts`

**Interfaces:** Consumes `GET /api/courses/[id]/edit-log?page=N` → `{ items: CourseEditLogItem[], total, page, pageSize }` (Task 6). Produces `CourseEditLogDrawer({ courseId, open, onClose })`.

i18n `teach.editLog.*` (vi / en):

- `title`: Lịch sử chỉnh sửa / Edit history (dùng cả cho mục menu)
- `col.time` Thời gian / Time · `col.actor` Người sửa / Edited by · `col.action` Thao tác / Action · `col.target` Mục / Item · `col.fields` Trường đã đổi / Changed fields
- `timesRange`: `{n} lần · {from}–{to}` / `{n} times · {from}–{to}`
- `deletedAccount`: Tài khoản đã xoá / Deleted account
- `impersonated`: (quản trị viên thao tác thay) / (done by an admin on their behalf)
- `empty`: Chưa có lịch sử. Nhật ký bắt đầu từ khi tính năng này được bật. / No history yet. Logging starts from when this feature was turned on.
- `action.{CREATE,UPDATE,DELETE,REORDER,IMPORT,RESTORE}`: Tạo, Sửa, Xoá, Sắp xếp, Nhập, Khôi phục / Created, Edited, Deleted, Reordered, Imported, Restored
- `target.{COURSE,MODULE,SECTION,LESSON,LESSON_BODY,QUIZ,ASSIGNMENT,ATTACHMENT}`: Khoá học, Chương, Nhóm, Bài học, Nội dung bài, Bài kiểm tra, Bài tập, Tệp đính kèm / Course, Module, Section, Lesson, Lesson content, Quiz, Assignment, Attachment
- `fields.<name>`: ít nhất `title, slug, excerpt, description, coverImage, visibility, tags, categoryId, level, password, availableFrom, availableUntil, shareToken, certificate, proctor`. Tên thiếu key ⇒ hiện tên thô (kiểm key tồn tại trước khi `t()`, vì `translate()` trả lại chính key khi thiếu).

- [ ] **Step 1: Test đỏ** `CourseEditLogDrawer.test.tsx` (mock `fetch`):
  - mở ⇒ gọi `?page=1`, render dòng có tên mục + "Sửa · Bài kiểm tra";
  - `count: 3` ⇒ "3 lần · …";
  - `actor: null` ⇒ "Tài khoản đã xoá";
  - `impersonated: true, impersonator: null` ⇒ có "(quản trị viên thao tác thay)", không có tên;
  - `fields: ["title","weirdField"]` ⇒ "Tiêu đề…" + "weirdField";
  - `items: []` ⇒ empty text;
  - bấm trang 2 ⇒ gọi `?page=2`;
  - fetch lỗi ⇒ `ModernAlert` lỗi (tầng form, D-317), không crash.
- [ ] **Step 2:** Cài đặt bằng `ModernFormDrawer` + `ModernTable` + `ModernPagination`. Trước đó tìm trong `src/components/` theo skill `component-reuse`. Ngày giờ dùng `formatDate(.., { withTime: true })`.
- [ ] **Step 3:** `CourseActionMenu`: thêm mục icon + chữ `teach.editLog.title` **trong khối `isOwner`** (cạnh cert/proctor/backup). Prop mới `onOpenEditLog: () => void`. Test: owner thấy mục; `isOwner=false` không thấy. `CourseEditor`: state `editLogOpen`, render drawer.
- [ ] **Step 4:** `npx vitest run src/app/teach/components` xanh; `npm run lint`; `npx tsc --noEmit`; `npm run build`. Đột biến: bỏ điều kiện `isOwner` của mục menu ⇒ test đỏ.
- [ ] **Step 5:** Commit `feat(teach): drawer lịch sử chỉnh sửa khoá (D-476)`.

---

## Sau Task 8 — việc của controller (không giao implementer)

1. Cổng toàn nhánh: `npm run lint`, `npx tsc --noEmit`, `npx vitest run`, `npm run build`, `npm run test:coverage:ratchet`.
2. Owner cho phép ⇒ `npm run db:migrate:deploy`; query đọc lại `contentUpdatedAt` của APTIS Reading ⇒ phải là 2026-12-07.
3. Chạy thử bằng skill `verify`: chủ khoá sửa một bài ⇒ thẻ lên đầu "bởi bạn"; trợ giảng sửa ⇒ chủ khoá thấy dòng trong drawer; trợ giảng không thấy mục menu.
4. Review Opus 4 vai (CONTROLLER §5), tối đa 3 vòng.
5. Decision Log D-476; register pháp lý §2.2/§5/§7/§9 + `node .claude/skills/legal-compliance/build-html.mjs`; dòng trong `docs/learning-platform-redesign.md`; memory.
6. Deploy xong ⇒ nhắc owner `crontab deploy/crontab.oracle` trên server.
