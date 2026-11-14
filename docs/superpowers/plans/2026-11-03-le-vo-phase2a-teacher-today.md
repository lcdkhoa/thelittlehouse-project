# Đợt 2a "Lề vở": trang Hôm nay của giáo viên và `/teach/courses` — Implementation Plan

> **For agentic workers:** implementer là agy theo D-435, đọc `docs/agent-handbook/ANTIGRAVITY.md` trước. Bước ghi
> **[Controller]** do Claude Opus effort high làm, agy không làm.

**Goal:** `/teach` cho giáo viên thấy việc hôm nay; danh sách khoá chuyển sang `/teach/courses` mà không gãy link cũ.

**Architecture:** một hàm server `getTeacherToday(user, now)` gom dữ liệu từ `teacher-hub.ts` và `LiveSession`; trang `/teach`
render 4 khối theo khuôn Lề vở; trang danh sách khoá dời nguyên vẹn sang `/teach/courses`; `/teach` có tham số lọc cũ thì
chuyển hướng.

**Spec:** `docs/superpowers/specs/2026-11-03-le-vo-phase2a-teacher-today-design.md`.

## Global Constraints

- Nhánh `feat/le-vo-phase2-teacher-desk` (chồng trên đợt 1). Không migration, không đổi schema.
- Truy vấn DB của Hôm nay chỉ qua hàm có sẵn trong `src/lib/teacher-hub.ts` cộng một truy vấn `LiveSession` mới; phạm vi khoá
  luôn là `teacherCourseScope(user)`.
- "Hôm nay" và mọi ngày giờ hiển thị theo `Asia/Ho_Chi_Minh` (máy chủ production chạy UTC).
- Chữ vi/en đủ cặp, thuật ngữ D-433; không hardcode màu/bo góc/cỡ chữ; `test:style-literals` không tăng.
- agy không đọc/in `.env*`, không ghi DB, không chạy `next dev`/`start`/`build`/`test:layout`/`test:visual`. Không `npm run format`.
  Commit `lcdkhoa <lcdkhoa@hotmail.com>`, không `Co-Authored-By`.

## Review Focus

1. Co-teacher PENDING không được thấy bài của khoá chưa nhận lời. Task 2 có test.
2. Buổi học 23:30 giờ VN là "hôm nay" dù máy chủ UTC; buổi đã kết thúc không hiện. Task 2 có test.
3. Dấu trang cũ `/teach?q=...` vẫn mở được danh sách khoá. Task 1 có test.
4. Mục rail "Hôm nay" không sáng ở `/teach/lessons/[id]` hay `/teach/transfers/[id]`. Task 4 có test.
5. Admin vào `/teach` thấy số liệu toàn nền tảng (giống `/teach/classroom`); trang phải tải được với số lớn. Task 2 dùng đếm, không tải hết dòng.

---

### Task 0: [Controller] Commit spec + plan (FIX_BASE), `agy-doctor`, đo mốc `npm test`, mở ledger `.superpowers/sdd/le-vo-phase2a/progress.md`.

### Task 1: Dời danh sách khoá sang `/teach/courses`

**Files:** Create `src/app/teach/courses/page.tsx` (nội dung trang danh sách hiện tại); chuyển `TeachCoursesToolbar.tsx`,
`build-where.ts` và test của chúng vào `src/app/teach/courses/` nếu gọn (import tương đối phải chạy). Modify `CourseEditor.tsx:650,1537`,
`LessonEditor.tsx:862` (`/teach` → `/teach/courses`). Test: test trang/thành phần đang có, cộng test chuyển hướng.

- [ ] Test đỏ: trang `/teach` nhận `searchParams` có một trong các khoá lọc của danh sách cũ (đọc đúng tên khoá từ trang hiện tại)
      ⇒ gọi `redirect("/teach/courses?<cùng query>")`; không có khoá nào ⇒ không chuyển hướng. Toolbar đẩy `/teach/courses?...`.
- [ ] Implement. Metadata của `/teach/courses` dùng khoá tiêu đề hiện có của danh sách.
- [ ] `npx vitest run src/app/teach`, typecheck. Commit `refactor(teach): danh sách khoá dời sang /teach/courses (D-433)`.

### Task 2: Dữ liệu Hôm nay

**Files:** Create `src/lib/teacher-today.ts`, `src/lib/teacher-today.test.ts`; nếu cần, thêm vào `teacher-hub.ts` một hàm đếm
`SUBMITTED` gom theo bài học (kèm test).

**Interfaces — Produces:**

```ts
export interface TodayQueueLesson {
  lessonId: string;
  lessonTitle: LocalizedString;
  courseId: string;
  courseTitle: LocalizedString;
  count: number;
  oldestSubmittedAt: Date;
}
export interface TodayLiveSession {
  id: string;
  title: string;
  url: string;
  courseTitle: LocalizedString;
  startsAt: Date;
  durationMinutes: number;
}
export interface TeacherToday {
  hasCourses: boolean;
  toGrade: {
    total: number;
    lessons: TodayQueueLesson[] /* ≤ 5, cũ nhất trước */;
    firstTarget: string | null;
  };
  returned: number;
  overdue: number;
  integrity: number;
  live: TodayLiveSession[]; // từ đầu ngày VN hôm nay tới hết ngày VN thứ 7 sau, bỏ buổi đã kết thúc
}
export async function getTeacherToday(user: HubUser, now: Date): Promise<TeacherToday>;
export function vnDayStart(now: Date): Date; // 00:00 Asia/Ho_Chi_Minh của ngày chứa `now`, trả về Date UTC
```

`firstTarget` = `/teach/classroom/<courseId>/lessons/<lessonId>` của bài nộp cũ nhất, `null` khi `total` = 0. `overdue`, `integrity`
= tổng `count` của `getAttentionItems(user)` theo `kind`. `returned` = `getGradingQueueCounts(user).returned`.

- [ ] Test đỏ, mock Prisma theo khuôn test hiện có của `teacher-hub`: chủ khoá thấy bài của khoá mình; co-teacher ACCEPTED thấy;
      co-teacher PENDING không thấy; admin thấy mọi khoá; `toGrade.lessons` tối đa 5, sắp theo `oldestSubmittedAt`; `firstTarget` đúng.
- [ ] Test đỏ `vnDayStart`: `2026-11-03T16:30:00Z` (23:30 VN ngày 3) ⇒ `2026-11-02T17:00:00Z`; `2026-11-03T17:30:00Z` (00:30 VN ngày 4)
      ⇒ `2026-11-03T17:00:00Z`. Buổi kết thúc trước `now` bị loại; buổi ngày thứ 8 bị loại.
- [ ] Implement; đột biến một ranh giới phải làm test đỏ. Commit `feat(teach): dữ liệu trang Hôm nay của giáo viên (D-433)`.

### Task 3: Trang Hôm nay

**Files:** Modify `src/app/teach/page.tsx` (thành trang Hôm nay, giữ nhánh chuyển hướng của Task 1); Create
`src/app/teach/components/today/TeacherToday.tsx` (+ test), `vi.ts`, `en.ts`.

- [ ] Test đỏ component (dữ liệu giả `TeacherToday`): N > 0 ⇒ có tiêu đề "N bài chờ chấm" và đúng một nút chính "Chấm N bài" với
      `href = firstTarget`; N = 0 ⇒ câu "chưa có bài nào", không có nút chính; khối Chờ chấm hiện ≤ 5 dòng và link "Xem tất cả" khi
      `total` > tổng các dòng; khối Buổi học có link `target="_blank" rel="noopener noreferrer"`; quá hạn/liêm chính hiện cả số 0;
      `hasCourses = false` ⇒ trạng thái rỗng với `CreateCourseButton`.
- [ ] Implement theo spec mục 5 (khuôn Lề vở, không khung thẻ cho khối). Ngày đầu trang và giờ buổi học định dạng theo locale với
      `timeZone: "Asia/Ho_Chi_Minh"` (tái dùng helper trong `src/utils/format.ts` nếu đủ).
- [ ] `test:i18n`, `test:input-labels`, `test:style-literals`. Commit `feat(teach): trang Hôm nay của giáo viên (D-433)`.

### Task 4: Rail

**Files:** Modify `src/components/AppShell/teach-nav-items.ts`, `TeachShell.tsx` (luật sáng), `TeachShell.test.tsx`,
`e2e/layout/teach-shell.spec.ts` (danh sách mục kỳ vọng).

- [ ] Test đỏ: mục đầu "Hôm nay" `/teach`; "Khoá học" `/teach/courses`; ở `/teach` chỉ "Hôm nay" có `aria-current`; ở
      `/teach/courses/abc` chỉ "Khoá học"; ở `/teach/lessons/x` và `/teach/transfers/x` không mục nào sáng.
- [ ] Implement (mục gốc `/teach` so khớp chính xác). Danh sách kỳ vọng trong e2e thêm `/teach/courses` đúng thứ tự.
- [ ] Commit `feat(teach): rail có Hôm nay và Khoá học (D-433)`.

### Task 5: Bộ so ảnh

- [ ] `e2e/visual/no-visual-change.spec.ts`: thêm `/teach/courses` vào nhóm giáo viên (`teach-courses.png`). `--list` ra 22 test.
      Commit `test(visual): thêm /teach/courses`.

### Task 6: [Controller] Kiểm tra cuối, review

- [ ] `agy-trace --audit`; cổng (lint, typecheck, `test:i18n`, `test:input-labels`, `test:new-files`, `test:style-literals`, `npm test`, build).
- [ ] Build + `next start` (cổng 3000 trống); `npm run test:layout` hai lượt; đo số; mở ảnh `/teach`, `/teach/courses` desktop + mobile;
      chụp mốc mới; kiểm ổn định.
- [ ] Review Opus 4 vai (subagent `opus`, `high`), tối đa 3 vòng. Decision Log D-438 + memory. Không merge.
