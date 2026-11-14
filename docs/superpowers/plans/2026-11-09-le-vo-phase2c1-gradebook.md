# Đợt 2c-1 "Lề vở": Sổ điểm của lớp — Implementation Plan

> **Implementer:** OrcaRouter (owner 2026-11-09, thay agy). OrcaRouter nhận một tin nhắn gồm spec + plan + toàn bộ file cần sửa,
> trả về unified diff. Controller (Claude Opus effort high) áp diff bằng `git apply`, chạy cổng, đột biến test, commit.

**Goal:** tab Sổ điểm theo board `Gradebook`: điểm thang 10 theo ngôn ngữ, "Chờ chấm"/"Đã trả"/"Thiếu", cột Tiến độ, nút "Chấm N bài".

**Architecture:** server tính thêm cờ `missing` trong `buildGradebook` và số bài chờ chấm của lớp (`getClassPendingGrading`); hàm
thuần định dạng điểm ở `src/utils/gradebook-score.ts`; `GradebookView` vẽ lại bảng; trang tab truyền tiến độ và đích chấm.

**Spec:** `docs/superpowers/specs/2026-11-09-le-vo-phase2c1-gradebook-design.md`.

## Global Constraints

- Nhánh `feat/le-vo-phase2-teacher-desk`. Không merge, không push, không tag.
- Không đổi schema, không migration, không lệnh ghi DB.
- Chữ vi/en đủ cặp; không hardcode màu/cỡ chữ/bo góc; `test:style-literals` không tăng.
- Không đổi file Excel/CSV (`gradebookToCsv`, route export).
- Commit `lcdkhoa <lcdkhoa@hotmail.com>`, không `Co-Authored-By`. Chỉ `npx prettier --write` trên file đã sửa.
- **Lệch nhỏ so với spec #2 (có chủ đích):** `ModernTableColumn.title` chỉ nhận `string` (`ModernTable/types.ts:15`), nên điểm tối đa
  ghi trong tên cột dạng `Bài tập 1 (/10)` — trùng định dạng đầu cột của CSV (`gradebook.ts:287`). Không sửa `ModernTable` dùng chung.

## Review Focus

1. Học sinh học hai khoá của cùng giáo viên: bài nộp ở khoá kia không được cộng vào "Chấm N bài". Task 1 có test.
2. Lớp đè hạn **muộn hơn** hạn khoá, hạn lớp chưa tới: ô là "—", không phải "Thiếu". Task 1 có test.
3. Lớp đè `dueSet = true`, `dueAt = null` (bỏ hạn cho lớp): không bao giờ "Thiếu". Task 1 có test.
4. Trung bình khi `max = 0`: bỏ ô đó, không chia cho 0. Task 1 có test.
5. Link tên học sinh và "Chấm N bài" giữ `?class=` của lớp đang xem. Task 2 có test.

---

### Task 0: [Controller] Commit spec + plan + `.gitignore` (`/public/artifacts/`) ⇒ `FIX_BASE`; ledger `.superpowers/sdd/le-vo-phase2c1/progress.md`.

### Task 1: Dữ liệu sổ điểm

**Files:** Modify `src/lib/gradebook.ts`, `src/lib/gradebook.test.ts`; Create `src/utils/gradebook-score.ts`,
`src/utils/gradebook-score.test.ts`.

**Interfaces — Produces:**

- `GradebookCell.missing?: boolean` — `true` chỉ khi: item là ASSIGNMENT, có `classId` và `now`, học sinh không có `Submission`, và hạn
  đã qua (`due < now`). Hạn = `resolveDueAt(assignment.dueAt, override)` từ `src/lib/class-schedule-core.ts`, với `override` là dòng
  `ClassScheduleOverride` của **đúng** `classId` cho lesson đó (`dueSet`, `dueAt`).
- `buildGradebook(courseId, opts: { classId?: string; userIds?: string[]; skip?: number; take?: number; now?: Date })`.
  Thiếu `classId` hoặc `now` ⇒ không ô nào có `missing`.
- `getClassPendingGrading(courseId: string, classId: string): Promise<{ count: number; firstLessonId: string | null }>` trong
  `gradebook.ts`: đếm `Submission` `status: "SUBMITTED"` của thành viên lớp (`getClassMemberIds`) mà
  `assignment.lesson.module.courseId === courseId`; `firstLessonId` = lesson của bài nộp có `submittedAt` cũ nhất. Không có ⇒
  `{ count: 0, firstLessonId: null }`. Quyền đã chốt ở trang (`requireClassroomAccess`), hàm này không nhận `user`.
- `src/utils/gradebook-score.ts` (thuần, chỉ `import type` từ `@/lib/gradebook`):
  - `averageOnTen(items: { lessonId: string; max: number }[], cells: Record<string, { score: number | null }>): number | null` —
    trung bình `score / max` trên ô có điểm và `max > 0`, nhân 10, làm tròn 1 chữ số; không có ô ⇒ `null`.
  - `formatScore(value: number, locale: Locale): string` — `Intl.NumberFormat(bcp47(locale), { maximumFractionDigits: 2 })`.
  - `formatAverage(value: number, locale: Locale): string` — đúng 1 chữ số thập phân (`9` ⇒ vi `9,0`).

- [ ] **Test đỏ** (`gradebook.test.ts`, theo khuôn mock prisma sẵn có của file):
  - `missing`: hạn khoá đã qua, không override, chưa nộp ⇒ `missing: true`; đã nộp (mọi status) ⇒ không; override lớp `dueSet` với
    hạn sau `now` ⇒ không; override `dueSet` + `dueAt: null` ⇒ không; override của **lớp khác** bị bỏ qua (dùng hạn khoá); QUIZ ⇒
    không bao giờ; không truyền `classId` ⇒ không.
  - `getClassPendingGrading`: query lọc `status: "SUBMITTED"`, `userId in` thành viên lớp và `courseId` của khoá (assert `where`
    gửi xuống prisma có điều kiện khoá — đây là chỗ test hành vi duy nhất được với prisma mock); bản ghi trả về ⇒ `count` +
    `firstLessonId` đúng; lớp rỗng ⇒ `{ 0, null }` không gọi prisma.
- [ ] **Test đỏ** (`gradebook-score.test.ts`): `averageOnTen` hai ô `8/10`, `45/50` ⇒ `8.5`; ô `max: 0` bị bỏ; không ô điểm ⇒ `null`;
      `formatAverage(8.5,"vi")` ⇒ `"8,5"`, `("en")` ⇒ `"8.5"`, `formatAverage(9,"vi")` ⇒ `"9,0"`; `formatScore(8.25,"vi")` ⇒ `"8,25"`,
      `formatScore(8,"en")` ⇒ `"8"`.
- [ ] Implement. `npx vitest run src/lib/gradebook.test.ts src/utils/gradebook-score.test.ts` xanh.
- [ ] Commit `feat(gradebook): cờ thiếu bài + đếm bài chờ chấm theo lớp (D-440)`.

### Task 2: Bảng Sổ điểm

**Files:** Modify `src/app/teach/components/GradebookView.tsx`, `GradebookView.test.tsx`,
`src/app/teach/classroom/[courseId]/gradebook/page.tsx`, `page.test.tsx`, `src/i18n/messages/vi.ts`, `en.ts`.

**Interfaces — Consumes:** Task 1. **Produces:** props mới của `GradebookView`:
`{ courseId, items, students, page, pageSize, total, basePath, paginationParams?, cellLinkBase?, studentLinkBase: string,
progress: Record<string, number>, gradeTarget: { count: number; href: string } | null }`. Bỏ `courseTitle`, `embedded` và nhánh
breadcrumb/tiêu đề.

- Trang: truyền `now: new Date()` cho `buildGradebook`; khi có lớp gọi thêm `getCourseProgress(courseId, { classId })` và
  `getClassPendingGrading`; `progress[userId]` = `round(completed / totalLessons * 100)` (0 khi `totalLessons = 0`), đúng công thức
  `students/page.tsx:132-133`; `gradeTarget` = `{ count, href: "/teach/grading/<firstLessonId>" }` khi `count > 0`, ngược lại `null`;
  `studentLinkBase` = `/teach/classroom/<courseId>/students`.
- Bảng: cột Học sinh = tên (link `<studentLinkBase>/<userId>`, thêm `?class=<paginationParams.class>` khi có); mỗi item một cột, title
  `${item.title} (/${item.max})`; ô có điểm = `formatScore`; ô không điểm: `SUBMITTED` ⇒ `t("teach.hub.student.statusSUBMITTED")`,
  `RETURNED` ⇒ `t("teach.hub.student.statusRETURNED")` (chữ `text.secondary`), `missing` ⇒ `t("teach.gradebook.missing")` màu
  `error.dark`, còn lại "—". Ô Bài tập có điểm hoặc trạng thái vẫn bọc `CellLink` như cũ. Chip liêm chính + chip lượt nghe giữ nguyên.
  Cột Trung bình = `formatAverage(averageOnTen(...))` hoặc "—". Cột Tiến độ = `LinearProgress` (MUI, `aria-label` =
  `t("teach.gradebook.progressLabel",{percent})`) + chữ `percent%`. Dưới bảng: `t("teach.gradebook.averageNote")` (thay `cellHint`
  nếu muốn giữ cả hai thì xếp hai dòng).
- Hàng nút trên bảng (chỉ khi có `paginationParams.class`): Xuất Excel (giữ nguyên logic khoá D-219) + khi `gradeTarget` ⇒
  `ModernButton buttonVariant="primary" component={Link}` href `gradeTarget.href` + `?class=`, chữ `t("teach.today.gradeAction",{count})`.
- i18n vi/en mới dưới `teach.gradebook`: `missing` ("Thiếu"/"Missing"), `progress` ("Tiến độ"/"Progress"), `progressLabel`
  ("Tiến độ {percent}%"/"Progress {percent}%"), `averageNote` ("Điểm trung bình tính trên các bài đã chấm. Bài thiếu chưa được
  tính."/"The average counts graded work only. Missing work is not counted."). Xoá khoá `teach.gradebook.eyebrow`/`title` nếu
  `test:i18n` báo không còn dùng.

- [ ] **Test đỏ** (`GradebookView.test.tsx`, assert cái người dùng thấy): ô `8.5` locale vi hiện `8,5`; tên cột `Bài tập 1 (/10)`;
      ô `SUBMITTED` hiện "Chờ chấm" và là link tới `/teach/grading/<lessonId>?student=<id>`; ô `missing` hiện "Thiếu"; Trung bình
      `8/10` + `45/50` hiện `8,5`; tiến độ `62` hiện `62%`; tên học sinh là link `/teach/classroom/c1/students/u1?class=k1`;
      `gradeTarget {3, "/teach/grading/l9"}` ⇒ link "Chấm 3 bài" `href="/teach/grading/l9?class=k1"`; `gradeTarget null` ⇒ không có;
      không có `class` ⇒ không có cả hai nút. Giữ các test cũ về khoá xuất Excel theo owner-tier (sửa props, không sửa ý).
- [ ] **Test đỏ** (`page.test.tsx`): có lớp MANAGED ⇒ view nhận `progress` và `gradeTarget` đúng từ mock; `count 0` ⇒ `gradeTarget null`;
      `buildGradebook` được gọi với `now` là `Date`. Giữ test OPEN ⇒ empty state, không gọi `getClassPendingGrading`.
- [ ] Implement. Cổng: `npx vitest run` hai file trên, `npm run typecheck`, `npm run lint`, `npm run test:i18n`,
      `npm run test:style-literals`.
- [ ] Commit `feat(gradebook): bảng Sổ điểm theo Lề vở (D-440)`.

### Task 3: Bỏ nhãn "Bảng điều khiển" trên `/teach/courses`

**Files:** Modify `src/app/teach/courses/page.tsx:93` (bỏ prop `eyebrow`), `vi.ts`, `en.ts` (xoá `teach.dashboard.eyebrow`).

- [ ] `grep -rn "dashboard.eyebrow" src` chỉ còn 0 dòng; `npm run test:i18n` + typecheck xanh. Commit
      `feat(teach): bỏ nhãn Bảng điều khiển ở danh sách khoá (D-440)`.

### Task 4: [Controller] Kiểm, trình duyệt, review, ghi nhận

- [ ] `git diff FIX_BASE` đúng phạm vi; đột biến: bỏ điều kiện `courseId` trong `getClassPendingGrading` ⇒ test đỏ; đổi `due < now`
      thành `true` ⇒ test đỏ; bỏ `?class=` ở link học sinh ⇒ test đỏ.
- [ ] Toàn bộ cổng (lint, typecheck, `test:i18n`, `test:input-labels`, `test:style-literals`, `test:new-files`, `npm test`, build).
- [ ] Mở tab Sổ điểm (giáo viên) 1440px + 390px: không tràn ngang trang; con số khớp tab Học sinh.
- [ ] Review Opus 4 vai (tối đa 3 vòng); D-440 vào Decision Log (gồm việc đổi implementer sang OrcaRouter); memory.
