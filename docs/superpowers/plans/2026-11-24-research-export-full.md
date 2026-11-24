# Xuất đủ mẫu luận văn + ghi nhận dữ liệu còn thiếu — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> Repo này: implementer = OrcaRouter / agy theo `docs/agent-handbook/CONTROLLER.md` (D-435, D-440); agy đọc
> `docs/agent-handbook/ANTIGRAVITY.md` + `PROJECT_MEMORY.md` trước Task 1.

**Goal:** Ghi nhận thời gian/số lần vào bài, mỗi lần nộp bài tập thành một bản, hai ô phản tư tuỳ chọn và
kết quả từng câu; rồi xuất các sheet còn thiếu của mẫu luận văn qua hộp thoại tích chọn sheet.

**Architecture:** Đợt 1 (Task 1–7) thêm 2 bảng (`LessonActivity`, `SubmissionVersion`) + 4 cột và các luồng
ghi; `Submission` vẫn là bản hiện hành nên mọi đường đọc cũ không đổi. Đợt 2 (Task 8–15) thêm tham số
`sheets` cho `buildClassroomWorkbook`, mỗi nhóm sheet một module `src/lib/research-export-*.ts` dùng chung
một context, một route tải tệp theo bản, và hộp thoại chọn sheet. Merge + tag **một lần** khi xong cả epic.

**Tech Stack:** Next.js 16 App Router, Prisma 7 (PostgreSQL, schema `littlehouse`), ExcelJS, Cloudflare R2,
React 19 + MUI 9, vitest.

**Spec:** `docs/superpowers/specs/2026-11-24-research-export-full-design.md` (commit `7bebddb8`).

## Global Constraints

- Skill phải nạp: `database` (Task 1, 2, 4, 5, 7, 11–13), `rbac` (Task 2, 5, 14), `component-reuse` (Task 3, 6,
  7, 15), `entitlements` (Task 8, 14), `legal-compliance` (Task 16). OrcaRouter: dán nội dung skill vào tin nhắn.
- Brief cho implementer: không đọc `.env*`; không chạy lệnh ghi DB (`db:migrate:deploy`, seed…); không
  merge/push/tag; không đụng `deploy/*`; không `npm run format` (chỉ `npx prettier --write <file đã sửa>`);
  không `next dev`.
- Ghi nhận luôn best-effort, im lặng: lỗi không bao giờ chặn/giật trình phát hay form.
- Chỉ **học sinh** của khoá được ghi (giống `video-watch/route.ts`): admin, chủ khoá, co-teacher, preview,
  mô phỏng (`simulate`) không ghi.
- Nhịp: client 30 000 ms khi `document.visibilityState === "visible"`; server cộng `delta` khi `delta ≤ 45 s`,
  ngược lại 0; `open` cách `lastOpenedAt` ≥ 10 phút mới `visitCount + 1`.
- Ô chữ `revisionReason`, `retakeReflection`: trim, ≤ 2000 ký tự, rỗng ⇒ `null`, tuỳ chọn.
- Một bản nộp = một POST nộp thành công. Nội dung của một bản không bao giờ bị ghi đè.
- Sheet mẫu mới: cột A–E = Mã HS · Họ tên · Lớp · Loại tài khoản (`HS`) · Bài; **không cột Email**; giờ
  `dd/mm/yyyy hh:mm` giờ VN (`formatDateTime`); chuỗi qua `sanitizeExcelText`; ô > 32 000 ký tự cắt + "…(đã cắt)";
  hậu tố ước tính = i18n `teach.gradebook.excel.estimatedSuffix`.
- Không có `sheets` trong request ⇒ đúng 5 sheet hiện nay, đúng tên + thứ tự.
- Đọc R2 song song ≤ 8; mỗi `contentKey` đọc một lần cho mỗi lần xuất.
- Mọi chữ người dùng thấy: i18n vi + en. Route tiếng Anh, lowercase, gạch nối.
- Lỗi form 3 tầng (field / `ModernAlert` / `ModernSnackbar`); input có `id` + `error` + `helperText`; công
  tắc = `ModernToggle`.
- Commit: author `lcdkhoa <lcdkhoa@hotmail.com>`, không trailer `Co-Authored-By`.
- Bug fix ⇒ test đỏ trước. Test mới phải đỏ được (controller đột biến).

## Review Focus

1. **Hai tab cùng mở một bài** — hai luồng nhịp lệch pha không được cộng quá thời gian thực (Task 2: test
   hai `beat` cách 15 s ⇒ cộng 15 s mỗi lần, không 30 s).
2. **Nộp lại chỉ có tệp, không chữ** — bản mới có `contentKey = null`, không chép/ghi R2 rỗng, bản cũ còn
   nguyên (Task 5).
3. **Tên mục tiếng Việt dài, trùng, có ký tự cấm** — tên sheet ≤ 31 ký tự, không trùng, không ký tự
   `[]:*?/\` (Task 13).
4. **Lớp 0 học sinh / khoá không có bài kiểm tra hay bài tập** — xuất vẫn thành công, sheet chỉ có dòng tiêu
   đề (Task 10–13).
5. **Giáo viên đổi thứ tự / số câu sau khi em làm** — lượt cũ ghép theo vị trí kèm "(ước tính)", số câu lệch
   ⇒ để trống, không ném lỗi (Task 12).

---

## ĐỢT 1 — Ghi nhận (Task 1–7)

### Task 1: Schema + migration điền bù

**Files:**
- Modify: `prisma/schema.prisma` (models `Quiz`, `QuizAttempt`, `Assignment`, `Submission`, `Lesson`, `User`;
  thêm `LessonActivity`, `SubmissionVersion`)
- Create: `prisma/migrations/20261124120000_research_capture/migration.sql`

**Interfaces:**
- Produces: Prisma models đúng spec §5 — `LessonActivity { userId, lessonId, firstOpenedAt, lastOpenedAt,
  lastBeatAt, visitCount, activeSeconds }` `@@unique([userId, lessonId])` `@@index([lessonId])`
  `@@map("lesson_activities")`; `SubmissionVersion { submissionId, versionNo, submittedAt, contentKey?,
  attachments?, revisionReason?, grade?, rubricScores?, feedback?, gradedAt?, gradedById? }`
  `@@unique([submissionId, versionNo])` `@@map("submission_versions")`; cột `Quiz.askRetakeReflection`,
  `QuizAttempt.retakeReflection`, `QuizAttempt.questionResults`, `Assignment.askRevisionReason`. FK
  `onDelete: Cascade` (User, Lesson, Submission). Mọi model `@@schema("littlehouse")`.

- [ ] **Step 1:** Sửa schema; `npm run db:generate` ⇒ không lỗi.
- [ ] **Step 2:** Viết `migration.sql` theo khuôn `_init` (CREATE TABLE, index, FK, `ALTER TABLE … ADD COLUMN`
  với default `false`). Cuối file điền bù:

```sql
INSERT INTO "littlehouse"."submission_versions"
  ("id","submissionId","versionNo","submittedAt","contentKey","attachments","grade","rubricScores","feedback","gradedAt","gradedById")
SELECT gen_random_uuid()::text, s."id", 1, s."submittedAt",
       'courses/' || m."courseId" || '/submissions/' || s."assignmentId" || '/' || s."userId" || '.json',
       s."attachments", s."grade", s."rubricScores", s."feedback", s."gradedAt", s."gradedById"
FROM "littlehouse"."submissions" s
JOIN "littlehouse"."assignments" a ON a."id" = s."assignmentId"
JOIN "littlehouse"."lessons" l ON l."id" = a."lessonId"
JOIN "littlehouse"."modules" m ON m."id" = l."moduleId";
```
  (Kiểm tên bảng thật trong `@@map` trước khi viết — implementer KHÔNG chạy migration.)
- [ ] **Step 3:** `npx tsc --noEmit` + `npm run build` xanh.
- [ ] **Step 4:** Commit `feat(db): LessonActivity + SubmissionVersion + cột phản tư (spec research-export-full)`.
- [ ] **Step 5 (controller):** `npm run db:migrate:deploy`; đếm `submission_versions` = đếm `submissions`.

### Task 2: Ghi nhịp — service + route

**Files:**
- Create: `src/lib/lesson-activity.ts`, `src/lib/lesson-activity.test.ts`
- Create: `src/app/api/lessons/[id]/activity/route.ts`, `route.test.ts`
- Modify: `src/lib/validation.ts` (thêm `lessonActivitySchema = z.object({ kind: z.enum(["open","beat"]) })`)

**Interfaces:**
- Produces: `recordLessonActivity(userId: string, lessonId: string, kind: "open" | "beat", now?: Date): Promise<{ activeSeconds: number; visitCount: number }>`;
  hằng `ACTIVITY_MAX_GAP_SEC = 45`, `ACTIVITY_REVISIT_GAP_SEC = 600`.
- Route `POST /api/lessons/[id]/activity` — chép khung chặn của `video-watch/route.ts:18-44` (rate limit
  `{ name: "lesson-activity", limit: 12, windowSec: 60 }`, `assertLearner`, admin 403, `gate.isOwnerOrAdmin`
  403, lock 403, enrollment bắt buộc) nhưng **mọi loại bài**.

- [ ] **Step 1: Test service (đỏ)** — `lesson-activity.test.ts`, mock prisma theo khuôn `video-watch-service.test.ts`:
  - `open lần đầu tạo dòng visitCount 1, activeSeconds 0`
  - `beat sau 30s cộng 30`
  - `beat sau 46s cộng 0 nhưng vẫn dời lastBeatAt`
  - `hai beat cách 15s (hai tab) mỗi lần cộng 15` (Review Focus 1)
  - `open sau 9 phút không tăng visitCount; sau 10 phút tăng`
  - `beat khi chưa có dòng ⇒ tạo như open` 
- [ ] **Step 2:** `npx vitest run src/lib/lesson-activity.test.ts` ⇒ FAIL (chưa có module).
- [ ] **Step 3: Implement** — một câu `INSERT … ON CONFLICT ("userId","lessonId") DO UPDATE` (`prisma.$executeRaw`
  / `$queryRaw … RETURNING`) tính `delta = EXTRACT(EPOCH FROM now - "lastBeatAt")` ngay trong SQL để hai request
  đồng thời không cộng đôi; `now` truyền vào làm tham số (test được).
- [ ] **Step 4:** Test route (đỏ rồi xanh) — `học sinh ghi được`, `chủ khoá 403 không gọi service`,
  `co-teacher 403`, `admin 403`, `chưa enroll 403`, `module khoá 403`, `kind lạ 400`, `rate limit 429`.
- [ ] **Step 5:** `npx vitest run src/lib/lesson-activity.test.ts "src/app/api/lessons/[id]/activity"` ⇒ PASS.
- [ ] **Step 6:** Commit.

### Task 3: Hook nhịp ở trình phát

**Files:**
- Create: `src/app/courses/components/useLessonActivity.ts`, `useLessonActivity.test.ts`
- Modify: `src/app/courses/components/LessonPane.tsx` (file chịu lực — chỉ gọi hook, không đổi JSX/style)

**Interfaces:**
- Consumes: route Task 2.
- Produces: `useLessonActivity({ lessonId, enabled }: { lessonId: string | null; enabled: boolean }): void`;
  hằng `ACTIVITY_BEAT_MS = 30_000`.

- [ ] **Step 1: Test (đỏ)** với fake timers + `document.visibilityState` giả:
  - `gửi open khi mount và khi lessonId đổi`
  - `gửi beat mỗi 30s khi visible`
  - `không gửi beat khi hidden; hiện lại thì gửi beat ngay`
  - `enabled=false không gửi gì`
  - `fetch reject không ném lỗi ra ngoài`
  - `unmount dọn interval + listener`
- [ ] **Step 2:** Implement: `fetch(..., { method: "POST", keepalive: true })`, nuốt lỗi; không thử lại.
- [ ] **Step 3:** Gắn trong `LessonPane`: `enabled = isAuthenticated && enrolled && !isTeacher && !preview && !simulate && useAuth().user?.role === "student"`
  (đối chiếu `VideoLessonPlayer.tsx:231-232`).
- [ ] **Step 4:** `npx vitest run src/app/courses/components/useLessonActivity.test.ts src/app/courses/components/LessonPane` ⇒ PASS.
- [ ] **Step 5:** Commit.
- [ ] **Step 6 (controller):** `npm run test:layout` (nạp `.env.local`), lưu số đo cho Decision Log.

### Task 4: Đặt lại tiến độ xoá `LessonActivity`

**Files:** Modify `src/lib/class-lifecycle.ts:456-490` (`resetLearnerProgress`), test sibling hiện có.

- [ ] **Step 1: Test (đỏ):** `reset xoá LessonActivity của em trong khoá, không đụng khoá khác / em khác`;
  kết quả trả thêm `activities: number`.
- [ ] **Step 2:** Thêm `tx.lessonActivity.deleteMany({ where: { userId, lesson: { module: { courseId } } } })`
  trong cùng transaction (đúng khuôn `videoWatch.deleteMany` dòng 473).
- [ ] **Step 3:** Cập nhật dòng "Sẽ xoá" trong hộp thoại đặt lại (nơi đang liệt kê lượt xem video, D-468) +
  i18n vi/en. Test UI hiện có cập nhật có chủ đích.
- [ ] **Step 4:** Chạy test liên quan ⇒ PASS. Commit.

### Task 5: Mỗi lần nộp = một bản

**Files:**
- Modify: `src/utils/submission-content.ts` (thêm `submissionVersionKey`, `copySubmissionContent`)
- Create: `src/lib/submission-versions.ts`, `submission-versions.test.ts`
- Modify: `src/app/api/lessons/[id]/submissions/route.ts:134-260` (POST), `route.test.ts`
- Modify: `src/app/api/submissions/[id]/route.ts:87+` (PATCH chấm / trả lại), `route.test.ts`
- Modify: `src/lib/validation.ts` (`submissionCreateSchema` thêm `revisionReason: z.string().max(2000).optional()`)

**Interfaces:**
- Produces:
  - `submissionVersionKey(courseId, assignmentId, userId, versionNo: number): string` ⇒
    `courses/<c>/submissions/<a>/<u>/v<n>.json`.
  - `nextVersionNo(tx, submissionId): Promise<number>`.
  - `recordSubmissionVersion(tx, { submissionId, versionNo, submittedAt, contentKey, attachments, revisionReason }): Promise<void>`.
  - `mirrorGradeToLatestVersion(tx, submissionId, { grade, rubricScores, feedback, gradedAt, gradedById }): Promise<void>`.

- [ ] **Step 1: Test (đỏ)** — trong route test:
  - `nộp lần 1 tạo bản 1, ghi R2 v1.json và khoá cũ`
  - `nộp lần 2 (bản 1 trỏ khoá cũ do điền bù) chép khoá cũ sang v1.json trước khi ghi đè, cập nhật contentKey bản 1`
  - `nộp lại khi còn SUBMITTED cũng tạo bản mới`
  - `nộp lại sau RETURN: Submission mất điểm như cũ, bản trước GIỮ grade/feedback/gradedAt`
  - `nộp chỉ tệp: contentKey null, không ghi R2` (Review Focus 2)
  - `revisionReason bị bỏ khi askRevisionReason=false hoặc bản 1; trim; rỗng ⇒ null; 2001 ký tự ⇒ 400 field revisionReason`
  - `hai POST đồng thời không trùng versionNo` (giả lập P2002 lần đầu ⇒ thử lại một lần)
  - `GRADED vẫn 409, không tạo bản`
- [ ] **Step 2:** Chạy ⇒ FAIL.
- [ ] **Step 3: Implement** — thứ tự: kiểm luật cũ → trong `$transaction`: upsert `Submission`, `nextVersionNo`,
  nếu `versionNo ≥ 2` và bản trước có `contentKey` = khoá cũ ⇒ `copySubmissionContent(oldKey → v<prev>.json)` +
  cập nhật bản trước; tạo bản mới; sau commit ghi R2 `v<n>.json` + khoá cũ. Lỗi ghi R2 sau commit ⇒ trả 500 như
  hiện nay (bản DB còn, nội dung khoá cũ vẫn là bản trước — test cùng).
- [ ] **Step 4:** PATCH chấm/trả lại: gọi `mirrorGradeToLatestVersion` trong cùng transaction. Test:
  `chấm ghi lên bản mới nhất`, `chấm lại ghi đè điểm của bản mới nhất, không đụng bản cũ`.
- [ ] **Step 5:** Chạy 2 file route test + `submission-versions.test.ts` ⇒ PASS. Commit.

### Task 6: Công tắc "Hỏi lý do sửa" + ô ở form nộp

**Files:**
- Modify: `src/lib/validation.ts:1329` (`assignmentSchema.askRevisionReason: z.boolean().optional()`),
  `src/app/api/lessons/[id]/assignment/route.ts` (GET/PUT), `src/app/teach/components/AssignmentConfigPanel.tsx`
- Modify: `src/app/api/lessons/[id]/submissions/route.ts` GET (trả thêm `askRevisionReason`, `versionCount`),
  `src/app/courses/components/AssignmentSubmit.tsx`
- Modify: `src/lib/course-backup-schema.ts`, `course-backup-export.ts`, `course-backup-restore.ts` (mang cờ)
- i18n vi/en

- [ ] **Step 1: Test (đỏ):** `AssignmentConfigPanel: bật ModernToggle gửi askRevisionReason true`;
  `AssignmentSubmit: ô Lý do sửa chỉ hiện khi cờ bật và đã có ≥1 bản; bỏ trống vẫn nộp được; gửi revisionReason`;
  `backup round-trip giữ askRevisionReason`; `backup cũ không có trường ⇒ false`.
- [ ] **Step 2:** Implement (ô = TextField multiline có `id`, `helperText` đếm ký tự, lỗi tầng 1 từ envelope
  `field: "revisionReason"`).
- [ ] **Step 3:** Chạy test liên quan ⇒ PASS. Commit.

### Task 7: Kết quả từng câu + ô "Trước khi em làm lại"

**Files:**
- Create: `src/lib/quiz-question-results.ts`, `quiz-question-results.test.ts`
- Modify: `src/app/api/lessons/[id]/quiz/submit/route.ts` (ghi `questionResults`, `retakeReflection`),
  `src/lib/validation.ts` (`quizSubmitSchema.retakeReflection: z.string().max(2000).optional()`,
  `quizSchema.askRetakeReflection: z.boolean().optional()`), `src/app/api/lessons/[id]/quiz/route.ts` (GET/PUT cờ)
- Modify: `src/app/teach/components/QuizEditor.tsx` (công tắc), `src/app/courses/components/QuizRunner.tsx` (ô
  trên màn hình bắt đầu lượt mới; giữ trong state, gửi kèm `/quiz/submit` cho cả bài thi lẫn bài thường —
  `/quiz/start` không đổi body)
- Modify: `course-backup-*` (mang `askRetakeReflection`); i18n vi/en

**Interfaces:**
- Produces: `type QuestionResult = { questionId: string; order: string; type: string; chosen: string; correct: string; isCorrect: boolean }`;
  `buildQuestionResults(questions: GradableQuestion[] /* đã xếp theo sortOrder */, answers: Record<string, string[]>): QuestionResult[]`
  (dùng `gradeQuestion` từ `src/lib/quiz-grade.ts:73`; `order` = `"1"`, `"2"`…, con của GROUP `"3.1"`).
  Phương án → chữ cái theo `sortOrder` trong trình soạn (A, B, C…); TRUE_FALSE ⇒ "Đúng"/"Sai" (i18n không
  cần — chuỗi dữ liệu, ghi bằng tiếng Việt như mẫu); nhiều lựa chọn nối ", ".
- Consumed by Task 12.

- [ ] **Step 1: Test lib (đỏ):** `SINGLE_CHOICE chữ cái theo sortOrder dù phương án đã xáo khi hiển thị`,
  `MULTIPLE_CHOICE nối "A, C"`, `TRUE_FALSE`, `FILL_BLANK ghi chữ em gõ`, `GROUP sinh 3.1, 3.2`,
  `câu không trả lời ⇒ chosen "" isCorrect false`, `pool: chỉ câu được phát`.
- [ ] **Step 2: Test route (đỏ):** `submit lưu questionResults`, `retakeReflection lưu khi cờ bật và đã có lượt
  chấm trước; bỏ khi lượt đầu hoặc cờ tắt`, `response trả cho học sinh KHÔNG chứa questionResults`, `preview
  không lưu`.
- [ ] **Step 3:** Implement lib + route.
- [ ] **Step 4: Test UI (đỏ rồi xanh):** `QuizEditor gửi askRetakeReflection`, `QuizRunner hiện ô từ lượt 2 khi
  cờ bật, bỏ trống vẫn bắt đầu/nộp được, gửi retakeReflection`, backup round-trip.
- [ ] **Step 5:** Chạy test liên quan ⇒ PASS. Commit.
- [ ] **Step 6 (controller):** full vitest + build + lint; kiểm tay đợt 1 trên `qa-layout` bằng STUDENT_* (mở bài
  2 phút ⇒ `activeSeconds` 120 ± 45; nộp bài 2 lần ⇒ 2 bản; làm quiz 2 lần với ô phản tư).

## ĐỢT 2 — Xuất (Task 8–15)

### Task 8: Chọn sheet — registry + route

**Files:**
- Create: `src/lib/export-sheets.ts`, `export-sheets.test.ts`
- Modify: `src/lib/classroom-excel.ts:131` (`buildClassroomWorkbook` nhận `sheets`), `classroom-excel.test.ts`
- Modify: `src/app/api/courses/[id]/gradebook/export/route.ts`, `route.test.ts`

**Interfaces:**
- Produces: `EXPORT_SHEET_IDS = ["gradebook","progress","attempts","video","discussion","catalog","itemProgress","quizAttempts","quizQuestions","submissions","perItem"] as const`;
  `type ExportSheetId`; `DEFAULT_EXPORT_SHEETS: ExportSheetId[] = ["gradebook","progress","attempts","video","discussion"]`;
  `parseSheetSelection(raw: string | null): ExportSheetId[] | null` (null param ⇒ `DEFAULT_EXPORT_SHEETS`;
  lọc id lạ; giữ thứ tự `EXPORT_SHEET_IDS`; rỗng sau lọc ⇒ `null`).
  `ClassroomWorkbookOptions` thêm `sheets: ExportSheetId[]`; thứ tự sheet trong file = thứ tự `EXPORT_SHEET_IDS`.
- Produces: `ResearchSheetContext` (mở rộng type hiện có ở `classroom-excel-research.ts:14`) thêm
  `classTitle: string`, `courseTitle: string`, `lessons: ResearchLesson[]` (đã xếp `sortResearchLessons`,
  kèm `unit`, `code`, `name`, `type`, `optional`, quiz/assignment config, override lịch lớp) — dựng một lần
  trong `buildClassroomWorkbook`.

- [ ] **Step 1: Test (đỏ):** `không có sheets ⇒ đúng 5 sheet, tên + thứ tự như trước` (chốt tên bằng i18n
  thật, không mock `t:k=>k`), `sheets=video ⇒ chỉ Xem video`, `id lạ bị bỏ`, `sheets=xyz ⇒ 400
  errors.gradebookExport.noSheets`, `chỉ truy vấn dữ liệu của sheet được chọn` (spy prisma).
- [ ] **Step 2:** Implement; i18n key lỗi vi/en. Chạy ⇒ PASS. Commit.

### Task 9: Tiện ích chung cho sheet mẫu

**Files:** Create `src/lib/research-export-common.ts`, `research-export-common.test.ts`.

**Interfaces:**
- Produces: `splitItemCode(title: string): { code: string; name: string }` (regex `/^\s*(\d+(?:\.\d+)+)\s*[.:\-–]?\s*/`);
  `commonCells(ctx, userId, unit: number): [string, string, string, "HS", number]`;
  `clampCell(text: string): string` (32 000 + "…(đã cắt)"); `addResearchSheet(wb, ctx, nameKey, headers): ExcelJS.Worksheet`
  (header + `applySheetStyling`, frozen ySplit 1 xSplit 2);
  `mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]>`.

- [ ] **Step 1: Test (đỏ):** `"1.4 Kế hoạch tự học" ⇒ {1.4, Kế hoạch tự học}`, `"KIỂM TRA NGẮN" ⇒ {"", cả tiêu đề}`,
  `"6.2. Chỉnh sửa" ⇒ 6.2`, `"Bài 7" không phải mã mục`, `clampCell`, `mapLimit không chạy quá 8 cùng lúc`.
- [ ] **Step 2:** Implement ⇒ PASS. Commit.

### Task 10: Sheet "Danh mục mục" (`catalog`)

**Files:** Create `src/lib/research-export-catalog.ts`, `.test.ts`.
**Interfaces:** `addCatalogSheet(wb: ExcelJS.Workbook, ctx: ResearchSheetContext): void`.

- [ ] **Step 1: Test (đỏ):** cột đúng spec §7.3; `Lesson.optional ⇒ Tự chọn`; `QUIZ required=false ⇒ Tự chọn`;
  `maxAttempts null ⇒ "không giới hạn"`; `Mở lúc lấy override lớp trước Lesson → Section → Module`;
  `Hạn nộp = resolveDueAt theo lớp`; `Số câu = poolSize ?? số câu`; `khoá rỗng ⇒ chỉ dòng tiêu đề`.
- [ ] **Step 2:** Implement ⇒ PASS. Commit.

### Task 11: Sheet "Tiến độ theo mục" (`itemProgress`)

**Files:** Create `src/lib/research-export-progress.ts`, `.test.ts`.
**Interfaces:** `addItemProgressSheet(wb, ctx): Promise<void>` — đọc `LessonProgress`, `LessonActivity`,
`QuizAttempt` (score ≠ null), `SubmissionVersion` của `ctx.memberIds`.

- [ ] **Step 1: Test (đỏ):** `em chưa làm có đúng 1 dòng "chưa làm"`, `quiz 3 lượt ⇒ 3 dòng Lượt 1..3`,
  `bài tập 2 bản ⇒ 2 dòng`, `Số phút + Số lần vào chỉ ở dòng lượt 1`, `round(activeSeconds/60)`,
  `không LessonActivity ⇒ trống`, trạng thái `đang làm / đã nộp / đã chấm / hoàn thành`, `lớp 0 em ⇒ chỉ tiêu đề`.
- [ ] **Step 2:** Implement ⇒ PASS. Commit.

### Task 12: Sheet "Kiểm tra từng lần" + "Từng câu"

**Files:** Create `src/lib/research-export-quiz.ts`, `.test.ts`.
**Interfaces:** `addQuizAttemptsSheet(wb, ctx, data)`, `addQuizQuestionsSheet(wb, ctx, data)`;
`loadQuizExportData(ctx): Promise<QuizExportData>` (dùng chung khi tích cả hai);
`resultsForAttempt(attempt, currentQuestions): { results: QuestionResult[]; estimated: boolean } | null` —
`questionResults` có ⇒ dùng; không ⇒ `buildQuestionResults` theo id; id không khớp hết ⇒ ghép theo vị trí
(cùng số câu) ⇒ `estimated: true`; lệch số câu ⇒ `null`.

- [ ] **Step 1: Test (đỏ):** `Bắt đầu lúc bài thi = startedAt`, `bài thường = createdAt − durationSeconds + "(ước tính)"`,
  `Số câu đúng/Tổng từ questionResults`, `lượt cũ id đổi ⇒ ghép vị trí + "(ước tính)"` và `lệch số câu ⇒ trống
  / bỏ dòng ở Từng câu` (Review Focus 5), `Trước khi em làm lại = retakeReflection`, `Đúng/Sai 1/0`.
- [ ] **Step 2:** Implement ⇒ PASS. Commit.

### Task 13: Sheet "Bài nộp" + "Trang theo mục"

**Files:** Create `src/lib/research-export-submissions.ts`, `.test.ts`.
**Interfaces:** `loadSubmissionExportData(ctx): Promise<SubmissionExportData>` (đọc `SubmissionVersion` +
R2 qua `mapLimit(…, 8, …)`, cache theo `contentKey`); `addSubmissionsSheet(wb, ctx, data)`;
`addPerItemSheets(wb, ctx, data, discussionPosts)`; `safeSheetName(raw: string, taken: Set<string>): string`;
`attachmentFileName(code, unit, itemCode, versionNo, index, ext): string` ⇒ `12B4-07_B6_6.1_ban1.jpg`
(`_k` khi > 1 tệp). Đường dẫn tải = `${origin}/api/submissions/<id>/versions/<n>/files/<k>` (Task 14).

- [ ] **Step 1: Test (đỏ):** `mỗi bản một dòng`, `bài nhiều câu ⇒ "Câu 1: …\nCâu 2: …"`, `bài một ô ⇒ chữ
  thuần của doc`, `điểm/góp ý/góp ý lúc/lý do sửa theo BẢN`, `tên tệp theo mẫu`, `safeSheetName ≤ 31, bỏ []:*?/\, trùng ⇒ (2)`
  (Review Focus 3), `mỗi bài thảo luận có ô và mỗi bài tập có câu hỏi một sheet`, `CHOICE ⇒ chữ phương án nối "; " + "Khác: …"`,
  `NUMBER là ô số`, `câu đã xoá có trả lời ⇒ cột cuối "(câu đã xoá) …"`, `mỗi contentKey đọc R2 đúng 1 lần dù tích
  cả 2 sheet`, `không có cột Email`.
- [ ] **Step 2:** Implement ⇒ PASS. Commit.

### Task 14: Route tải tệp theo bản

**Files:** Create `src/app/api/submissions/[id]/versions/[n]/files/[k]/route.ts`, `route.test.ts`.

- [ ] **Step 1: Test (đỏ):** `chủ khoá ⇒ 302 tới URL ký ngắn hạn`, `co-teacher ACCEPTED ⇒ 302`, `admin ⇒ 302
  (bỏ gate)`, `học sinh khác ⇒ 403/404`, `chính học sinh đó ⇒ 403` (route chỉ cho đội dạy), `khách ⇒ 401`,
  `owner tier không có gradebook_export ⇒ 403 FEATURE_LOCKED`, `k ngoài attachments của bản ⇒ 404`,
  `n không tồn tại ⇒ 404`.
- [ ] **Step 2:** Implement (dùng helper URL ký có sẵn mà `GET /api/submissions/[id]` đang dùng, TTL ≤ 300 s;
  quyền theo `getCourseViewAccess` + `requireFeatureForTier(ownerTier, GRADEBOOK_EXPORT)`) ⇒ PASS. Commit.

### Task 15: Hộp thoại chọn sheet

**Files:** Create `src/app/teach/components/ExportSheetsDialog.tsx`, `.test.tsx`; Modify
`src/app/teach/components/GradebookView.tsx:140-170, 352-370`, `GradebookView.test.tsx`; i18n vi/en
(`teach.gradebook.exportDialog.*`).

**Interfaces:** `ExportSheetsDialog({ open, onClose, onExport }: { open: boolean; onClose(): void; onExport(sheets: ExportSheetId[]): void; loading: boolean })`;
nhớ lựa chọn ở `localStorage["lh.gradebookExportSheets"]`.

- [ ] **Step 1: Test (đỏ):** `lần đầu tích đúng DEFAULT_EXPORT_SHEETS`, `nhớ lựa chọn lần trước`, `id lạ trong
  localStorage bị bỏ`, `Chọn tất cả / Bỏ chọn`, `bấm Xuất khi rỗng ⇒ ModernAlert, không gọi onExport`, `tích
  submissions/perItem ⇒ hiện câu "có thể mất vài chục giây"`, `GradebookView gửi &sheets=… đúng thứ tự`.
- [ ] **Step 2:** Implement (dialog + checkbox dùng chung — tìm trong `src/components/` trước, load
  `component-reuse`) ⇒ PASS. Commit.

### Task 16: Controller — chốt epic

- [ ] Full vitest + `npm run lint` + `npm run build` + `npm run test:layout` (dán số đo).
- [ ] Review Opus 4 vai (CONTROLLER.md §5), tối đa 3 vòng.
- [ ] Sổ pháp lý: §2.2 (`LessonActivity`, `SubmissionVersion`, 2 ô chữ, 6 sheet mới không Email), §9 (R-05 rộng
  thêm theo owner, R-07 giữ mở); `node .claude/skills/legal-compliance/build-html.mjs`.
- [ ] Decision Log D-469 (+ `eval` mảng), memory.
- [ ] Hỏi owner merge master + `deploy/oracle` + tag (nhớ push tag) — **trước 30/11**. Sau deploy: áp migration
  trên prod nếu deploy không tự áp; xuất thật 12B4 đủ sheet, đo thời gian < 30 s.
