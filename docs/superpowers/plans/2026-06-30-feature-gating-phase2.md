# Feature Gating — Phase 2 (concrete gates)

> **For agentic workers:** execute task-by-task; each task ends green (lint/build/tests) and gets its own commit.

**Goal:** Wire six real tier gates onto existing surfaces using the Phase-1 typed entitlement system.

**Builds on:** `docs/superpowers/plans/2026-06-30-centralized-feature-management.md` (Phase 1, shipped).

## Locked decisions

- **Features + values** (free / premium / ultra):

  | key                       | type    | values          | enforce site                         | "whose" tier           |
  | ------------------------- | ------- | --------------- | ------------------------------------ | ---------------------- |
  | `max_courses`             | number  | 3 / 25 / 200    | `POST /api/courses`                  | the teacher creating   |
  | `max_students_per_course` | number  | 30 / 200 / 2000 | `POST /api/courses/[id]/enroll`      | the **course owner**   |
  | `quiz_retries`            | number  | 3 / 10 / 999    | `POST /api/lessons/[id]/quiz/submit` | the student submitting |
  | `autosave`                | boolean | off / on / on   | client `LessonEditor`                | the teacher            |
  | `quiz_import_docx`        | boolean | off / on / on   | `POST .../quiz/import-docx`          | the teacher            |
  | `priority_support`        | boolean | off / off / on  | display-only on `/pricing`           | —                      |

- **`quiz_retries` storage:** new `QuizAttempt` model (history per submit). Gate applies **only to `QUIZ`-type lessons** (not VIDEO checkpoint questions).
- **`max_students_per_course` is NOT an upsell to the student.** The cap is the owner's; a blocked student sees a plain "lớp đã đầy" 403, **not** `FEATURE_LOCKED`/upgrade modal. Use a direct `getLimitForTier(ownerTier, key)` + count + `jsonError(403, …)`.
- **`max_courses` IS an upsell** to the teacher → `requireWithin` (FEATURE_LOCKED) so the upgrade modal appears.

## Global constraints

Same as Phase 1: i18n (vi+en) for every string; `runtime="nodejs"`+`dynamic="force-dynamic"` on DB routes; handler bodies in try/catch → `handleApiError`; no `user.tier` reads outside the entitlement layer; verify with `npm run lint` + `npm run build` + `npx tsx scripts/test-entitlements.ts`; additive migrations via `npm run db:migrate:deploy` then `db:generate`.

---

### Task P1: Registry — add six keys

**File:** Modify `src/configs/features.ts`

- [ ] Add to `FEATURE_REGISTRY`:

```ts
  max_courses: { key: "max_courses", type: "number", default: 3, unit: "course", category: "teaching" },
  max_students_per_course: { key: "max_students_per_course", type: "number", default: 30, unit: "student", category: "teaching" },
  quiz_retries: { key: "quiz_retries", type: "number", default: 3, unit: "attempt", category: "learning" },
  autosave: { key: "autosave", type: "boolean", default: false, category: "authoring" },
  quiz_import_docx: { key: "quiz_import_docx", type: "boolean", default: false, category: "authoring" },
  priority_support: { key: "priority_support", type: "boolean", default: false, category: "support" },
```

- [ ] Verify: `npx tsc --noEmit -p tsconfig.json 2>&1 | grep -E "features.ts" || echo ok`
- [ ] Commit: `feat(subs): register six Phase-2 feature keys`

---

### Task P2: QuizAttempt model + migration

**Files:** Modify `prisma/schema.prisma`; create `prisma/migrations/<ts>_quiz_attempt/migration.sql`

- [ ] Add model + relations (on `User` add `quizAttempts QuizAttempt[]`; on `Lesson` add `quizAttempts QuizAttempt[]`):

```prisma
model QuizAttempt {
  id        String   @id @default(cuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  lessonId  String
  lesson    Lesson   @relation(fields: [lessonId], references: [id], onDelete: Cascade)
  score     Int      // 0–100
  passed    Boolean
  createdAt DateTime @default(now())
  @@index([userId, lessonId])
  @@map("quiz_attempts")
  @@schema("littlehouse")
}
```

- [ ] Migration SQL (timestamp later than `20260630010000`):

```sql
CREATE TABLE "littlehouse"."quiz_attempts" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "lessonId" TEXT NOT NULL,
  "score" INTEGER NOT NULL,
  "passed" BOOLEAN NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "quiz_attempts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "quiz_attempts_userId_lessonId_idx" ON "littlehouse"."quiz_attempts"("userId", "lessonId");
ALTER TABLE "littlehouse"."quiz_attempts" ADD CONSTRAINT "quiz_attempts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."quiz_attempts" ADD CONSTRAINT "quiz_attempts_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "littlehouse"."lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

- [ ] Apply: `npm run db:migrate:deploy && npm run db:generate`
- [ ] Commit: `feat(subs): QuizAttempt model for quiz retry tracking`

---

### Task P3: Seed six features + matrix

**File:** Modify `prisma/seed-content/plans.ts`

- [ ] Append to `SEED_FEATURES` (booleans: `enumOptions:[]`, `unit:null`; numbers carry `unit`):

```ts
  { key: "max_courses", name: "Số khóa học tối đa", category: "Giảng dạy", icon: "SchoolOutlined", order: 2, valueType: "number", enumOptions: [], unit: "khóa" },
  { key: "max_students_per_course", name: "Số học sinh tối đa mỗi khóa", category: "Giảng dạy", icon: "GroupsOutlined", order: 3, valueType: "number", enumOptions: [], unit: "học sinh" },
  { key: "quiz_retries", name: "Số lần làm lại bài kiểm tra", category: "Học tập", icon: "ReplayOutlined", order: 4, valueType: "number", enumOptions: [], unit: "lần" },
  { key: "autosave", name: "Tự động lưu khi soạn bài", category: "Soạn thảo", icon: "SaveOutlined", order: 5, valueType: "boolean", enumOptions: [], unit: null },
  { key: "quiz_import_docx", name: "Nhập đề từ file Word (.docx)", category: "Soạn thảo", icon: "UploadFileOutlined", order: 6, valueType: "boolean", enumOptions: [], unit: null },
  { key: "priority_support", name: "Hỗ trợ ưu tiên", category: "Hỗ trợ", icon: "SupportAgentOutlined", order: 7, valueType: "boolean", enumOptions: [], unit: null },
```

- [ ] Extend `SEED_MATRIX`:

```ts
  free: {
    device_limit: { enabled: true, value: "2" },
    max_courses: { enabled: true, value: "3" },
    max_students_per_course: { enabled: true, value: "30" },
    quiz_retries: { enabled: true, value: "3" },
  },
  premium: {
    rich_editor_math: { enabled: true },
    device_limit: { enabled: true, value: "5" },
    max_courses: { enabled: true, value: "25" },
    max_students_per_course: { enabled: true, value: "200" },
    quiz_retries: { enabled: true, value: "10" },
    autosave: { enabled: true },
    quiz_import_docx: { enabled: true },
  },
  ultra: {
    rich_editor_math: { enabled: true },
    device_limit: { enabled: true, value: "10" },
    max_courses: { enabled: true, value: "200" },
    max_students_per_course: { enabled: true, value: "2000" },
    quiz_retries: { enabled: true, value: "999" },
    autosave: { enabled: true },
    quiz_import_docx: { enabled: true },
    priority_support: { enabled: true },
  },
```

- [ ] Run: `npm run db:seed` (expect `8 features`)
- [ ] Commit: `feat(subs): seed Phase-2 feature catalog + matrix`

---

### Task P4: Enforce `quiz_retries` (server) + show limit (client)

**Files:** Modify `src/app/api/lessons/[id]/quiz/submit/route.ts`; `src/app/courses/components/QuizRunner.tsx`

- [ ] In `submit/route.ts`, after the `preview` early-return and before the `$transaction`, for `QUIZ`-type lessons only: count prior attempts, gate, then record the attempt inside the transaction.

```ts
import { requireWithin } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
// ... inside POST, after preview block, before persist:
const isQuiz = quiz.lesson.type === "QUIZ";
if (isQuiz) {
  const used = await prisma.quizAttempt.count({ where: { userId: user.id, lessonId: id } });
  await requireWithin(req, FEATURES.QUIZ_RETRIES, used); // 4th attempt on free → FEATURE_LOCKED
}
```

Add to the `$transaction` array (only when `isQuiz`):

```ts
...(isQuiz ? [prisma.quizAttempt.create({ data: { userId: user.id, lessonId: id, score, passed } })] : []),
```

- [ ] In `QuizRunner.tsx`: switch the submit `fetch` to `apiFetch` (so a 403 FEATURE_LOCKED opens the upgrade modal), and show the cap as info via `useLimit(FEATURES.QUIZ_RETRIES)` near the submit button (e.g. `t("courses.quiz.maxAttempts", { n })`). Import `apiFetch` from `@/lib/api-fetch`, `useLimit` from `@/contexts/EntitlementContext`.
- [ ] i18n: `courses.quiz.maxAttempts` (vi/en).
- [ ] Verify build; Commit: `feat(subs): gate quiz retries per plan`

---

### Task P5: Enforce `max_courses`

**Files:** Modify `src/app/api/courses/route.ts`; `src/app/teach/components/CreateCourseButton.tsx`

- [ ] In `POST /api/courses`, before `prisma.course.create`:

```ts
import { requireWithin } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
// after requirePermission + parse:
const owned = await prisma.course.count({ where: { ownerId: ctx.user!.id } });
await requireWithin(req, FEATURES.MAX_COURSES, owned);
```

- [ ] In `CreateCourseButton.tsx`: change the `create()` `fetch("/api/courses", …)` to `apiFetch(…)` so a blocked teacher sees the upgrade modal (instead of only an inline error). Import `apiFetch` from `@/lib/api-fetch`.
- [ ] Verify build; Commit: `feat(subs): gate max courses per teacher plan`

---

### Task P6: Enforce `max_students_per_course` (owner tier, plain 403)

**File:** Modify `src/app/api/courses/[id]/enroll/route.ts`

- [ ] Before the `enrollment.upsert`, resolve the **owner's** limit and compare to current enrollment count. Skip the check for the owner/admin enrolling themselves and for already-enrolled users (idempotent re-enroll must not be blocked).

```ts
import { getLimitForTier } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
// after access check:
const existing = await prisma.enrollment.findUnique({
  where: { userId_courseId: { userId: user.id, courseId } },
  select: { id: true },
});
if (!existing) {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { ownerId: true, owner: { select: { tier: true } } },
  });
  const isOwner = course?.ownerId === user.id;
  if (!isOwner && user.role !== "admin") {
    const limit = await getLimitForTier(course?.owner?.tier, FEATURES.MAX_STUDENTS_PER_COURSE);
    const count = await prisma.enrollment.count({ where: { courseId } });
    if (count >= limit) return jsonError(403, "Lớp học đã đủ số lượng học sinh");
  }
}
```

(`jsonError` is already imported.) Note: this is a plain capacity message, **not** an upsell — the student cannot fix the owner's plan.

- [ ] Verify build; Commit: `feat(subs): cap enrollments by course-owner plan`

---

### Task P7: Gate `quiz_import_docx`

**Files:** Modify `src/app/api/lessons/[id]/quiz/import-docx/route.ts`; `src/app/teach/components/QuizEditor.tsx`

- [ ] Server: after `requirePermission(... "update","quiz" ...)` add:

```ts
import { requireFeature } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
await requireFeature(req, FEATURES.QUIZ_IMPORT_DOCX);
```

- [ ] Client `QuizEditor.tsx`: gate the import toolbar (~line 1272+). Use `useFeature(FEATURES.QUIZ_IMPORT_DOCX)`; if not `allowed`, render the import `Button` with a lock and `onClick={() => openUpgrade(FEATURES.QUIZ_IMPORT_DOCX)}` instead of opening the file picker. The upload `fetch` → `apiFetch` as belt-and-suspenders. Import `useFeature`, `useEntitlements` from `@/contexts/EntitlementContext`.
- [ ] Verify build; Commit: `feat(subs): gate docx quiz import per plan`

---

### Task P8: Gate `autosave` (client)

**File:** Modify `src/app/teach/components/LessonEditor.tsx`

- [ ] Where the autosave preference is read/toggled (the "Thông tin bài học" drawer, via `readAutosavePref`): add `const { allowed } = useFeature(FEATURES.AUTOSAVE)`. When `!allowed`, force autosave off regardless of the stored pref (`const autosaveOn = allowed && pref.enabled`), disable the toggle control, and show a small lock + `onClick={() => openUpgrade(FEATURES.AUTOSAVE)}` hint. Import `useFeature`, `useEntitlements` from `@/contexts/EntitlementContext`, `FEATURES` from `@/configs/features`.
- [ ] i18n: `teach.autosave.lockedHint` (vi/en) e.g. "Tự động lưu là tính năng của gói trả phí".
- [ ] Verify build; Commit: `feat(subs): gate autosave behind plan`

---

### Task P9: i18n sweep + docs + final verify

- [ ] Ensure every new `t(...)` key added in P4–P8 exists in BOTH `src/i18n/messages/vi.ts` and `en.ts`.
- [ ] `CLAUDE.md` entitlements paragraph: mention the Phase-2 gated features list.
- [ ] Decision Log entry (D-100) in `docs/learning-platform-redesign.md`.
- [ ] Final gate: `npm run lint && npm run build && npx tsx scripts/test-entitlements.ts`.
- [ ] Commit: `docs(subs): document Phase-2 gates (D-100)`

---

## Self-review

- Every locked feature has a task (P4–P8) + catalog/seed (P1–P3) + docs (P9).
- `max_students` deliberately bypasses `FEATURE_LOCKED` (owner-tier cap, not a student upsell) — verified in P6.
- `quiz_retries` only counts `QUIZ` lessons, not VIDEO checkpoints — verified in P4.
- Re-enroll idempotency preserved (P6 skips the cap when an enrollment already exists).
