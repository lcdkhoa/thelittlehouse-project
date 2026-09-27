# Design Spec: Classroom Multi-Sheet Excel Export & Toolbar Separation

**Date:** 2026-09-27  
**Status:** Approved direction, ready for planning  
**Context:** Littlehouse Learning Platform (Moodle-parity, Coursera learner skin, SaaS commercial tiers)  
**Branch:** `feat/classroom-multi-sheet-export`  

---

## 1. Problem & Context

1. **Course vs Classroom Conceptual Separation (Moodle parity):**
   - In Littlehouse, a **Course** (`/teach/courses/[id]`) is the curriculum blueprint (authoring modules, lessons, questions, assignments). There are no enrolled learners directly in a Course.
   - A **Classroom** (`/teach/classroom/[courseId]`) is the cohort execution runtime, managing active classes (`MANAGED` vs auto-generated `OPEN`), student rosters, lesson progress, submission grading, and the gradebook.
   - However, the toolbar in `CourseEditor` (`src/app/teach/components/CourseEditor.tsx`) currently renders a *"Sổ điểm học sinh"* button linking to `/teach/classroom/${course.id}/gradebook`. This confuses teachers by mixing course authoring with cohort grade management.

2. **Customer Reporting Demand (Multi-Sheet Workbook):**
   - Teachers need to export gradebook and class activity data for school reports. Currently, `/api/courses/[id]/gradebook/export` produces only a single-sheet CSV containing best quiz scores and assignment grades.
   - Teachers need 3 cohesive datasets:
     1. **Bảng điểm tổng hợp (Gradebook matrix):** Điểm số từng bài kiểm tra và bài tập, kèm điểm trung bình.
     2. **Danh sách học sinh & Tiến độ (Roster & Progress):** Học sinh, email, ngày tham gia lớp (`joinedAt`), bài học gần nhất, số bài hoàn thành và phần trăm tiến độ khóa học.
     3. **Lịch sử làm bài kiểm tra (Quiz Attempts):** Chi tiết từng lần làm bài (lần 1, 2, 3...), thời điểm bắt đầu, thời điểm nộp, thời lượng làm bài (phút/giây), điểm số và trạng thái Đạt/Chưa đạt.
   - CSV cannot support multiple worksheets. A native `.xlsx` workbook generated via `exceljs` fulfills this need with professional styling, proper Vietnamese typography, and clean column layout.

---

## 2. Architecture & Design Decisions

### 2.1 UI Cleanup: Decouple Course Authoring from Classroom
- In `src/app/teach/components/CourseEditor.tsx`, remove the *"Sổ điểm học sinh"* toolbar button (lines ~817-825).
- Keep the legacy redirect page `src/app/teach/courses/[id]/gradebook/page.tsx` intact for URL compatibility.
- In `src/app/teach/components/GradebookView.tsx`, update the export button label to *"Xuất báo cáo Excel"* (or *"Export Excel"*).
- Gating and permissions: Keep the Ultra tier gate (`gradebook_export`).

### 2.2 Class Scoping & Rule §13.8 Enforcement
- Gradebook is scoped to a specific `MANAGED` class (`?class=<classId>`).
- If `classId` is missing or resolves to an `OPEN` class:
  - Spec 2026-07-29 §13.8 rule 3 establishes: *Lớp OPEN không có sổ điểm*.
  - When exporting, if `classId` is not provided or points to an `OPEN` class, return `400 Bad Request` with message: *"Chỉ lớp học được quản lý (MANAGED) mới có sổ điểm để xuất dữ liệu"*.
  - Verify that `classId` belongs to `courseId` using `resolveClassForCourse(classId, courseId)` to prevent IDOR attacks.

### 2.3 Access Control & Co-teacher Permissions
- Currently `export/route.ts` only allows `access?.isOwnerOrAdmin`.
- Under Moodle parity (D-135, D-139, D-219): An `ACCEPTED` co-teacher (`CourseTeacher`) who teaches the class should be allowed to export the gradebook if the Course Owner's tier has `FEATURES.GRADEBOOK_EXPORT` (Ultra).
- Check `access.canGrade` or `access.isOwnerOrAdmin`, resolving the Ultra tier gate against the **Course Owner's** tier.

### 2.4 Excel Workbook Specification (`exceljs`)
Generated via a dedicated server-only helper `src/lib/classroom-excel.ts`:

1. **Workbook Metadata:**
   - Creator: Course Owner name / App Brand.
   - Safe Sheet Names (max 31 characters, no special chars):
     - Sheet 1: `Bang-diem` (Sổ điểm tổng hợp)
     - Sheet 2: `Tien-do-hoc-tap` (Danh sách học sinh & Tiến độ)
     - Sheet 3: `Lich-su-kiem-tra` (Chi tiết các lần làm bài thi)

2. **Sheet 1: Bảng điểm (Gradebook)**
   - Headers: `STT`, `Họ và tên`, `Email`, `[Tên bài kiểm tra / bài tập] (/Điểm tối đa)`, ..., `Điểm trung bình (%)`
   - Data source: Reuses `buildGradebook(courseId, { classId })`.
   - Cell formatting: Center aligned for scores, bold for average percentage.

3. **Sheet 2: Danh sách học sinh & Tiến độ (Roster & Progress)**
   - Headers: `STT`, `Họ và tên`, `Email`, `Ngày tham gia lớp`, `Bài học gần nhất`, `Số bài hoàn thành`, `Tổng số bài`, `Tiến độ (%)`, `Trạng thái hoàn thành`
   - Data source:
     - Member roster: `getClassMemberIds(classId)` -> `prisma.user.findMany(...)`.
     - Member joined time: `ClassMembership.joinedAt` (formatted as `DD/MM/YYYY HH:mm`).
     - Progress: `getCourseProgress(courseId, { classId })`.
     - Last lesson title: `Enrollment.lastLessonId` mapped to `Lesson.title`.
     - Status: `completed === totalLessons && totalLessons > 0 ? "Đã hoàn thành" : "Đang học"`.

4. **Sheet 3: Lịch sử kiểm tra (Quiz Attempts)**
   - Headers: `STT`, `Họ và tên`, `Email`, `Tên bài kiểm tra`, `Lần thi`, `Bắt đầu lúc`, `Nộp bài lúc`, `Thời lượng`, `Điểm số (%)`, `Kết quả`
   - Data source:
     - `prisma.quizAttempt.findMany`:
       ```ts
       where: {
         userId: { in: memberIds },
         lessonId: { in: quizLessonIds },
         score: { not: null }, // Only finalized attempts
       },
       select: {
         id: true,
         userId: true,
         lessonId: true,
         score: true,
         passed: true,
         startedAt: true,
         createdAt: true,
         durationSeconds: true,
       },
       orderBy: [{ userId: "asc" }, { lessonId: "asc" }, { startedAt: "asc" }],
       ```
     - Memory optimization: Exclude `answers` and `integrity` JSON columns to prevent heap bloat.
     - Sequential attempt numbering: Group by `(userId, lessonId)` and assign `Lần 1`, `Lần 2`, ...
     - Duration format: e.g. `12m 45s` or `12 phút 45 giây`.
     - Result: `passed ? "Đạt" : "Chưa đạt"`.

5. **Security (CWE-1236 Formula Injection Sanitization):**
   - Ensure cell values are treated explicitly as text. If any string starts with `=`, `+`, `-`, or `@`, prepend a single quote `'` or set cell type to string so Excel doesn't execute formula macros.

6. **File Naming & Response Headers:**
   - Filename: `so-diem-[slug]-[className]-[YYYYMMDD].xlsx` (slugified, UTF-8 RFC 5987 header support).
   - Content-Type: `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`.
   - Content-Disposition: `attachment; filename="..."; filename*=UTF-8''...`.

---

## 3. Implementation Steps

1. **Step 1:** Clean up `CourseEditor.tsx` toolbar (remove "Sổ điểm học sinh" button).
2. **Step 2:** Install `exceljs` (`npm i exceljs && npm i -D @types/exceljs`).
3. **Step 3:** Implement `src/lib/classroom-excel.ts` with unit tests `src/lib/classroom-excel.test.ts`.
4. **Step 4:** Update `src/app/api/courses/[id]/gradebook/export/route.ts` to generate and serve the `.xlsx` workbook, with test updates in `export/route.test.ts`.
5. **Step 5:** Update UI labels in `src/app/teach/components/GradebookView.tsx` and i18n message catalogs (`vi.ts`, `en.ts`).
6. **Step 6:** Run linter, typecheck, and test suite to ensure green builds and required ~70% coverage on new code.
