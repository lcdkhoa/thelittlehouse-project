# Trả nợ logic "Lề vở" (D-436 → D-440) — Implementation Plan

> **Implementer:** OrcaRouter (D-440); không gọi được thì agy. Controller (Claude Opus effort high) áp diff, chạy cổng, đột biến, commit.
> Chạy **trước** đợt 2c-2 để các đợt sau không xây trên lỗi logic.

**Goal:** sửa mọi nợ logic còn mở của epic: phạm vi hàng đợi chấm chéo khoá, lớp ENDED trong "quá hạn", cảnh báo liêm chính có trạng
thái "đã xem", kiểm điểm rubric ở server, hồ sơ học sinh đã rời khoá, đếm "thiếu" ở tab Học sinh, màn Chấm lọc theo lớp, và các chỗ
đua/ mất dữ liệu ở màn Chấm.

**Nguồn nợ:** notes của D-438, D-439, D-440 trong `docs/changelogs.html`.

## Quyết định của owner (2026-11-09)

| Nợ | Quyết định |
| --- | --- |
| Rubric (D-439) | Server **từ chối 400** khi điểm tiêu chí < 0, > `maxPoints` của tiêu chí, hoặc tên tiêu chí không có trong rubric. |
| Liêm chính (D-438) | Thêm trạng thái **"đã xem"** (cột mới + migration). Số đếm ở Hôm nay / `/teach/classroom` chỉ tính lượt chưa xem. |
| Màn Chấm (D-440) | `/teach/grading/[lessonId]?class=<id>` chỉ hiện bài của học sinh lớp đó; không tham số thì như cũ. |
| Lớp ENDED kiểu `remove` (D-440) | **Giữ làm hồ sơ:** vẫn liệt kê, tiến độ tính từ dữ liệu học thật, trang chi tiết mở được và ghi "Đã rời khoá". |

Quyết định của người viết plan (theo luật đã chốt, không cần hỏi): hàng đợi chấm lọc theo **cặp (khoá, học sinh)** (D-438 nợ 1);
"quá hạn" của Hôm nay chỉ tính lớp `ACTIVE` như danh sách nhắc (D-439); tab Học sinh đếm "thiếu" bằng cờ `missing` của `buildGradebook`
(một nguồn, theo hạn lớp — D-440); chống đua bằng advisory lock của Postgres trong transaction.

**Ngoài phạm vi (không phải nợ logic, để đợt giao diện sau):** D-436 (portal đọc bo góc host, `shape.text`, khe hở cổng style, icon
huy hiệu lệch 4px), D-437 (`pr` khớp tay nhãn gói, `--lh-gap`/`--lh-gutter` chưa dùng), D-438 nợ 3 (buổi học không hiện tên lớp),
hiệu năng D-440 m5. Nhãn callout tiếng Anh và thiếu `<main>` ở hai trang soạn: làm trong plan 2c-2 vì cùng file.

## Global Constraints

- Nhánh `feat/le-vo-phase2-teacher-desk`. Không merge/push/tag. Không lệnh ghi DB — migration viết tay, **owner chạy**
  `npm run db:migrate:deploy`. `npm run db:generate` được phép.
- Mọi ghi qua `requirePermission`; lỗi qua `handleApiError`; lỗi nghiệp vụ dùng `DomainError(code, status, field?)` với `code` là khoá
  i18n (vi + en); route DB có `runtime = "nodejs"`, `dynamic = "force-dynamic"`.
- Test theo hành vi, đủ vai (student / teacher-owner / co-teacher ACCEPTED / co-teacher PENDING / admin) cho mọi route mới hoặc đổi quyền.
- Commit `lcdkhoa <lcdkhoa@hotmail.com>`, không `Co-Authored-By`. Prettier chỉ trên file đã sửa.

## Review Focus

1. Học sinh MANAGED ở khoá A, tự học (OPEN) ở khoá B của cùng giáo viên: bài nộp ở B **không** vào hàng đợi / số chờ chấm. Task 2.
2. Đánh dấu "đã xem" một học sinh không làm biến mất cảnh báo của học sinh khác cùng bài. Task 1, Task 2.
3. Hai request tạo lời phê mẫu song song khi đang có 49 mẫu: chỉ một cái thành công. Task 7.
4. `?class=` của lớp thuộc khoá khác ⇒ 404, không lộ bài nộp. Task 6.
5. Học sinh đã rời khoá mở được trang chi tiết (có dòng "đã rời khoá"); người chưa từng thuộc lớp nào của khoá vẫn 404. Task 5.

---

### Task 0: [Controller] Commit plan ⇒ `FIX_BASE`; ledger `.superpowers/sdd/le-vo-debt/progress.md`; gọi thử OrcaRouter.

### Task 1: Trạng thái "đã xem" cho cảnh báo liêm chính — schema + API

**Files:** Modify `prisma/schema.prisma` (`QuizAttempt`: `integrityReviewedAt DateTime?`, `integrityReviewedById String?`);
Create `prisma/migrations/20261109120000_integrity_reviewed/migration.sql` (chỉ `ALTER TABLE ... ADD COLUMN`, schema `littlehouse`,
theo khuôn migration gần nhất); Create `src/app/api/lessons/[id]/integrity-review/route.ts` + `route.test.ts`; Modify
`src/lib/validation.ts` (`integrityReviewSchema = z.object({ userId: z.string().min(1).max(64).optional() })`).

**Produces:** `POST /api/lessons/[id]/integrity-review` body `{ userId? }` → đặt `integrityReviewedAt = now`, `integrityReviewedById =
actor` cho mọi `QuizAttempt` của bài đó có `integrity` khác null và `integrityReviewedAt` null (lọc thêm `userId` nếu có) →
`{ success: true, data: { reviewed: number } }`. Quyền: `requirePermission(req, "update", "submission", { courseId })` (cùng khuôn route
nhắc nộp). Bài không phải QUIZ hoặc không tồn tại ⇒ 404.

- [ ] Test đỏ: chủ khoá, co-teacher ACCEPTED, admin ⇒ 200 và `updateMany` chỉ chạm bài đó (+ `userId`); co-teacher PENDING, student ⇒
  403; khách ⇒ 401; bài không tồn tại ⇒ 404; gọi lần hai ⇒ `reviewed: 0`.
- [ ] Implement; `npm run db:generate`; typecheck. Commit `feat(integrity): trạng thái đã xem cho cảnh báo liêm chính (D-441)`.

### Task 2: Phạm vi hàng đợi + Hôm nay (`src/lib/teacher-hub.ts`)

**Files:** Modify `src/lib/teacher-hub.ts`, `src/lib/teacher-hub.test.ts`.

**Produces:** `managedSubmissionScope(user: HubUser, courseId?: string): Promise<Prisma.SubmissionWhereInput | null>` — `null` khi không
có thành viên; ngược lại `{ OR: [{ userId: { in: membersOfCourse }, assignment: { lesson: { module: { courseId } } } }, ...] }`, mỗi khoá
trong `teacherCourseScope(user)` (hoặc chỉ `courseId`) một nhánh, thành viên lấy từ `getManagedMemberIds(courseId)`.

- `getGradingQueue`, `getGradingQueueCounts` (khi không truyền `memberIds`), `getPendingCountByCourse`, `getSubmittedLessonsQueue`
  (khi không truyền `memberIds`) dùng `managedSubmissionScope` thay cho `userId: { in: managedUserIdsForHub(...) }`. Giữ nguyên chữ
  ký công khai và nhánh `memberIds` truyền vào.
- `getAttentionItems`: (e) quá hạn chỉ lấy lớp `kind: "MANAGED", status: "ACTIVE"` (bỏ dòng sắp ACTIVE-trước); (d) liêm chính thêm
  `integrityReviewedAt: null` vào `where`.

- [ ] Test đỏ: học sinh u1 là thành viên MANAGED khoá A, có bài SUBMITTED ở khoá B (u1 không phải thành viên MANAGED của B) ⇒ không
  có trong `getGradingQueue(user)` / `getGradingQueueCounts(user)` / `getSubmittedLessonsQueue(user)` (assert `where` gửi xuống có
  `OR` cặp khoá-học sinh **và** kết quả lọc đúng khi mock trả theo `where`); lớp ENDED quá hạn không vào OVERDUE; lượt thi đã xem
  không vào INTEGRITY (assert `where.integrityReviewedAt === null`).
- [ ] Implement. Commit `fix(hub): lọc hàng đợi theo cặp khoá-học sinh, quá hạn chỉ lớp ACTIVE, bỏ liêm chính đã xem (D-441)`.

### Task 3: Nút "Đã xem" trên giao diện

**Files:** Modify `src/lib/gradebook.ts` (ô QUIZ thêm `integrityReviewedAt: Date | null` lấy từ cùng lượt thi mới nhất),
`src/app/teach/components/IntegrityDetailDialog.tsx` (+ test), `src/app/teach/classroom/components/AttentionItemRow.tsx` (+ test),
`vi.ts`, `en.ts`.

- Dialog: khi có `integrity` và chưa xem ⇒ nút "Đánh dấu đã xem" gọi API Task 1 với `userId`; thành công ⇒ hiện "Đã xem lúc <giờ>"
  (`formatDate`), `router.refresh()`; lỗi ⇒ toast (500/mạng) hoặc banner trong dialog (403). Đã xem ⇒ chỉ hiện dòng "Đã xem lúc …".
- Dòng INTEGRITY trong hộp việc: nút "Đã xem hết" gọi API không có `userId`; thành công ⇒ `router.refresh()`.
- i18n `teach.gradebook.integrity.markReviewed` / `reviewedAt` / `teach.hub.attention.markAllReviewed` (vi + en).

- [ ] Test đỏ: dialog chưa xem có nút, bấm ⇒ gọi đúng URL + body `{ userId }`, sau đó hiện "Đã xem lúc"; đã xem ⇒ không có nút; lỗi 403
  ⇒ banner; dòng INTEGRITY có nút, bấm ⇒ POST không có `userId`. Commit `feat(integrity): nút đã xem ở sổ điểm và hộp việc (D-441)`.

### Task 4: Kiểm điểm rubric ở server

**Files:** Modify `src/app/api/submissions/[id]/route.ts` (+ `route.test.ts`), `vi.ts`, `en.ts`.

- Khi `hasRubric && data.rubricScores`: mỗi `r` phải khớp đúng một tiêu chí theo `title` (trim) — không khớp ⇒
  `DomainError("errors.rubric.unknownCriterion", 400, \`rubricScores.${i}\`)`; `r.score > criterion.maxPoints` ⇒
  `DomainError("errors.rubric.scoreTooHigh", 400, \`rubricScores.${i}\`)`. Điểm âm đã bị zod chặn. Kiểm **trước** phép so tổng.
- Thông điệp vi: "Tiêu chí không có trong rubric." / "Điểm vượt quá điểm tối đa của tiêu chí."; en tương ứng.

- [ ] Test đỏ: rubric `[{title:"Ý",maxPoints:5}]`, gửi `{title:"Ý",score:9}` grade 9 ⇒ 400 `field: "rubricScores.0"`, không gọi
  `submission.update`; tiêu chí lạ ⇒ 400; hợp lệ ⇒ 200 như cũ; co-teacher PENDING ⇒ 403 (giữ). Commit
  `fix(grading): server kiểm điểm từng tiêu chí rubric (D-441)`.

### Task 5: Hồ sơ học sinh đã rời khoá + đếm "thiếu" một nguồn

**Files:** Modify `src/lib/course-progress.ts` (+ test), `src/lib/teacher-hub.ts` (`getStudentDetail`) (+ test),
`src/app/teach/classroom/[courseId]/students/[userId]/page.tsx` (+ test), `src/app/teach/classroom/[courseId]/students/page.tsx`
(+ test), `vi.ts`, `en.ts`.

- `getCourseProgress` với `classId`: `byUser` có **mọi** thành viên lớp (kể cả không còn Enrollment); `completed` đếm từ
  `LessonProgress`; `lastLessonId` = Enrollment nếu có, không thì `null`. Không `classId` ⇒ giữ nguyên hành vi cũ.
- `getStudentDetail(courseId, userId)`: không có Enrollment ⇒ tìm `ClassMembership` của khoá đó (mới nhất theo `joinedAt`); có ⇒ trả
  detail với `enrolledAt = joinedAt`, overrides của lớp đó nếu MANAGED, `leftCourse: true`; không có ⇒ `null` như cũ. Thêm
  `leftCourse: boolean` vào `StudentDetail` (false khi còn Enrollment).
- Trang chi tiết: `leftCourse` ⇒ `ModernAlert severity="info"` "Học sinh này đã rời khoá. Dữ liệu dưới đây là hồ sơ." Các link
  chấm bài vẫn giữ (chấm bài cũ là hợp lệ).
- Tab Học sinh: truyền `now` vào `buildGradebook(courseId, { ...classOpts, now })` và `missing` = số ô có `missing === true`; xoá phép
  tính cũ theo `stats.dueAt`.

- [ ] Test đỏ: lớp có u1 (còn ghi danh) và u2 (đã rời, có 2 `LessonProgress` COMPLETED) ⇒ `byUser.get("u2").completed === 2`;
  `getStudentDetail` u2 ⇒ `leftCourse: true`, không null; người không thuộc lớp nào ⇒ null; trang chi tiết hiện dòng "đã rời khoá";
  tab Học sinh: lớp đè hạn muộn hơn ⇒ `missing` 0 dù hạn khoá đã qua. Commit
  `fix(classroom): giữ hồ sơ học sinh đã rời khoá, đếm thiếu theo hạn lớp (D-441)`.

### Task 6: Màn Chấm lọc theo lớp

**Files:** Modify `src/app/teach/grading/[lessonId]/page.tsx` (+ test), `src/app/api/lessons/[id]/submissions/route.ts` (+ test),
`src/app/teach/components/grading/GradingDesk.tsx` (+ test), `src/app/teach/components/GradebookView.tsx` (+ test), `vi.ts`, `en.ts`.

- Trang: đọc `?class=`; gọi `requireClassroomAccess(courseId, classId)` (404 nếu lớp không thuộc khoá); lọc `overdueStudents` theo thành
  viên lớp; truyền `classFilter: { id, title } | null` cho `GradingDesk`.
- API GET `?class=<id>`: chỉ cho giáo viên (`gate.isOwnerOrAdmin`); lớp phải thuộc `gate.courseId` (không ⇒ 404); `memberIds` giao với
  thành viên lớp.
- Desk: tải `/api/lessons/${lessonId}/submissions` + `?class=` khi có; trên danh sách có dòng "Đang xem lớp {title}" + link "Xem tất cả"
  tới `/teach/grading/<lessonId>` (giữ `submission`/`student` nếu có). J/K và "em kế tiếp" chỉ đi trong danh sách đã lọc.
- Sổ điểm: nút "Chấm N bài" lại thêm `?class=<lớp>` (2c-1 đã bỏ vì màn Chấm chưa đọc).

- [ ] Test đỏ: API `?class=` của lớp khoá khác ⇒ 404; `?class=` hợp lệ ⇒ chỉ bài của thành viên; học sinh gọi `?class=` ⇒ không lộ danh
  sách (giữ nhánh học sinh); desk có `classFilter` ⇒ gọi URL có `class=`, hiện dòng "Đang xem lớp"; link "Xem tất cả" đúng; Sổ điểm link
  có `?class=`. Commit `feat(grading): màn Chấm lọc theo lớp (D-441)`.

### Task 7: Chống đua và mất chữ ở màn Chấm

**Files:** Create `src/lib/advisory-lock.ts` (+ test); Modify `src/app/api/comment-templates/route.ts` (+ test),
`src/app/api/lessons/[id]/reminders/route.ts` (+ test), `src/app/teach/components/grading/GradingDesk.tsx` (+ test).

**Produces:** `withAdvisoryLock<T>(key: string, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T>` — mở
`prisma.$transaction`, chạy `SELECT pg_advisory_xact_lock(hashtext(${key}))` qua `tx.$executeRaw` (tham số hoá), rồi `fn(tx)`.

- Lời phê mẫu POST: trong `withAdvisoryLock("comment_template:" + ownerId)`: nếu đã có mẫu cùng `text` (sau trim) của người đó ⇒ trả mẫu
  cũ 200 (không tạo mới); không thì đếm + tạo như cũ.
- Nhắc nộp POST: phần lọc 24h + tạo thông báo chạy trong `withAdvisoryLock("reminder:" + lessonId)`.
- Desk: khi `isDirty` ⇒ `beforeunload` chặn rời trang (khuôn của `LessonEditor`); chèn mẫu: bỏ khoảng trắng/tab cuối của ô rồi nối
  bằng **một** dấu cách; ô rỗng ⇒ chỉ mẫu; ô kết thúc bằng `\n` ⇒ nối thẳng không thêm dấu cách.

- [ ] Test đỏ: `withAdvisoryLock` gọi `$executeRaw` trước `fn` và trả kết quả của `fn`; POST mẫu trùng chữ ⇒ 200 và `create` không được
  gọi; reminders chạy qua lock (assert `$transaction` được dùng); desk dirty ⇒ sự kiện `beforeunload` bị `preventDefault`, không dirty ⇒
  không; chèn vào `"Tốt "` ⇒ `"Tốt <mẫu>"`, vào `"Tốt\n"` ⇒ `"Tốt\n<mẫu>"`. Commit
  `fix(grading): khoá đua mẫu và nhắc nộp, chặn mất lời phê, chèn mẫu đúng dấu cách (D-441)`.

### Task 8: [Controller] Kiểm, migrate, trình duyệt, review, ghi nhận

- [ ] Đột biến mỗi task (bỏ nhánh `OR` cặp khoá; bỏ `integrityReviewedAt: null`; bỏ kiểm `maxPoints` tiêu chí; bỏ lọc lớp ở API;
      bỏ `$executeRaw`) ⇒ đỏ. Toàn bộ cổng + build.
- [ ] **[Owner]** `npm run db:migrate:deploy` (migration Task 1). Sau đó controller mở trang Hôm nay, hộp việc, Sổ điểm (dialog liêm
      chính), màn Chấm `?class=` trên trình duyệt thật.
- [ ] Review Opus 4 vai (≤ 3 vòng); D-441 vào Decision Log; memory.
