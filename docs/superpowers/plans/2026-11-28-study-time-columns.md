# Cột thời gian hoàn thành khoá học (D-473) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans để làm từng task. Bước
> dùng checkbox (`- [ ]`). Repo này: implementer đọc `docs/agent-handbook/ANTIGRAVITY.md` +
> `PROJECT_MEMORY.md` trước Task 0 (D-420).

**Goal:** Sheet "Tiến độ học tập" của file xuất sổ điểm có thêm 5 cột thời gian; giáo viên chọn module
"kiểm tra tổng kết" trong hộp thoại xuất để thời gian module đó được tính riêng.

**Spec:** `docs/superpowers/specs/2026-11-28-study-time-columns-design.md` — nguồn chuẩn cho **cái gì**;
đọc hết trước Task 0. Số dòng trong plan là tham chiếu ngày 2026-11-28, đối chiếu lại trước khi sửa.

**Tech Stack:** Next.js 16, Prisma 7, MUI 9, ExcelJS, Vitest + Testing Library.

## Global Constraints

- Skill nạp trước khi sửa vùng tương ứng (`.agents/skills/<name>/SKILL.md`): `database` (truy vấn
  Prisma), `rbac` (route + page loader), `component-reuse` (hộp thoại).
- Nhánh `feat/study-time-columns` (đã tạo từ `master`). `git branch --show-current` trước mỗi commit.
  FIX_BASE = commit spec+plan.
- **Không migration, không đổi `prisma/schema.prisma`.**
- Mọi chữ mới vào **cả** `src/i18n/messages/vi.ts` và `en.ts`; tiếng Việt dùng "học sinh", không "học
  viên" (D-433).
- Test mới: thấy **đỏ** trước rồi mới xanh; ghi lệnh + số test đỏ vào báo cáo. Test theo **hành vi**
  (giá trị ô Excel, payload, chữ người dùng thấy, URL gửi đi), không chỉ assert mock được gọi. Không hạ
  `coverage-baseline.json`; coverage nhánh code mới ≥ 70%.
- Không đọc/in `.env*`. Không lệnh ghi DB (`db:migrate:deploy`, `db:push`, seed, script ghi DB). Không
  merge/push/tag, không đụng `deploy/*`, không `npm run format` (chỉ `npx prettier --write <file đã
sửa>`), không `next dev`. **Không** sửa `docs/changelogs.html` (controller ghi D-473).
- Commit: author `lcdkhoa <lcdkhoa@hotmail.com>`, **không** trailer `Co-Authored-By`; message tiếng Việt,
  tiền tố `feat(export)` / `test`, đuôi `(D-473)`. Commit nhiều dòng bằng `git commit -F <file>`, luôn
  `git add` đúng file.
- Cổng mỗi task: `npx tsc --noEmit -p .`, `npm run lint`, `npx vitest run <các file test đã đụng>`.

## Review Focus (controller sẽ soi)

- Cộng **giây** rồi mới làm tròn (spec §3 cột 11/15).
- Ô trống là `""`, không phải `0`, `"—"` hay `null` hiển thị thành chữ.
- Cột 13 chỉ có giá trị khi **mọi** bài bắt buộc ngoài T đã `COMPLETED` và có `completedAt`.
- `finalModule` của khoá khác ⇒ 400, kiểm sau các cổng cũ.
- `progress` không được chọn ⇒ không có query `lessonActivity`/`lessonProgress` mới.
- Hộp thoại: ô chọn chỉ hiện khi tích `progress`; nhớ theo **courseId**.

---

## Task 0 — Đọc

- [ ] Đọc `ANTIGRAVITY.md`, `PROJECT_MEMORY.md`, spec, skill `database`, `rbac`, `component-reuse`.
- [ ] Đọc `src/lib/classroom-excel.ts` (đặc biệt 139-347), `src/lib/research-export-progress.ts`
      (`isOptional`), route `src/app/api/courses/[id]/gradebook/export/route.ts`,
      `src/app/teach/components/ExportSheetsDialog.tsx`, `GradebookView.tsx` (147-180, 438),
      `src/app/teach/classroom/[courseId]/gradebook/page.tsx`, và test sẵn có của từng file.

## Task 1 — `src/lib/study-time.ts` (thuần) + test

**Files:** tạo `src/lib/study-time.ts`, `src/lib/study-time.test.ts`.

- [ ] Viết test trước theo chữ ký spec §3.1, mỗi case một `it`:
  1. T rỗng (`finalTestModuleId: null`): `studyMinutes` = tổng mọi bài; `finalTestMinutes` = `null`.
  2. Có T: bài thuộc T không vào `studyMinutes`; `finalTestMinutes` = tổng T.
  3. Làm tròn sau khi cộng: hai bài 89 giây + 89 giây ⇒ `studyMinutes` = 3 (không phải 1+1=2).
  4. Không có activity trên H ⇒ `studyMinutes` = `null` (khác 0); có activity 0 giây ⇒ 0.
  5. `studyStartedAt` = min của `firstOpenedAt` và `progress.createdAt` trên H; bài thuộc T không tính.
  6. `studyFinishedAt` = max `completedAt` trên H\* khi đủ; thiếu một bài bắt buộc ⇒ `null`;
     bài tuỳ chọn chưa làm không chặn; dòng `COMPLETED` với `completedAt: null` ⇒ `null`; H\* rỗng ⇒ `null`.
  7. `studySpanHours` = hiệu giờ làm tròn 1 chữ số (ví dụ 90 phút ⇒ 1.5); một đầu `null` ⇒ `null`; hiệu
     âm ⇒ `null`.
  8. Dòng activity/progress có `lessonId` lạ ⇒ bỏ qua.
- [ ] Chạy, thấy đỏ (file chưa có). Viết hàm. Chạy, thấy xanh.
- [ ] Đột biến: đổi làm tròn sang từng bài ⇒ case 3 phải đỏ; bỏ điều kiện "mọi bài" ⇒ case 6 phải đỏ.
      Hoàn tác.
- [ ] Commit `feat(export): hàm thuần tính thời gian học và kiểm tra tổng kết (D-473)`.

## Task 2 — Sheet "Tiến độ học tập" + i18n

**Files:** `src/lib/classroom-excel.ts`, `src/lib/classroom-excel.test.ts`, `src/i18n/messages/vi.ts`,
`src/i18n/messages/en.ts`.

- [ ] `ClassroomWorkbookOptions` thêm `finalTestModuleId?: string | null`.
- [ ] Mở rộng `select` lesson (khoảng dòng 170) thêm `moduleId`, `optional`, `quiz.required`.
- [ ] Chỉ khi `selected.includes("progress")` và `memberIds.length > 0`: nạp `lessonActivity` và
      `lessonProgress` theo spec §4; gom theo `userId`; gọi `computeStudyTime` mỗi em. `required` của bài =
      `!(lesson.optional || lesson.quiz?.required === false)`.
- [ ] Thêm 5 tiêu đề sau `colStatus` (cột 11 chọn key theo `finalTestModuleId`), 5 ô theo spec §3; ô
      giờ dùng `formatDateTime` nhưng giá trị `null` ⇒ `""`; căn giữa cột 11, 14, 15.
- [ ] i18n vi + en: 6 key `excel.col*` ở spec §5. Tiếng Việt đúng chữ trong bảng spec §3.
- [ ] Test (trong `classroom-excel.test.ts`, theo cách mock prisma sẵn có của file):
  - tiêu đề sheet có đủ 5 cột mới đúng thứ tự; "Không tách" ⇒ tiêu đề cột 11 là `colStudyMinutesAll`;
  - có `finalTestModuleId` ⇒ giá trị cột 11 & 15 đúng với dữ liệu giả;
  - em không có dữ liệu ⇒ 5 ô là `""`;
  - không chọn `progress` ⇒ `lessonActivity.findMany` **không** được gọi.
- [ ] Đỏ trước, xanh sau; đột biến bỏ lọc T ⇒ test cột 11 phải đỏ.
- [ ] Commit `feat(export): thêm 5 cột thời gian vào sheet Tiến độ học tập (D-473)`.

## Task 3 — Route nhận `finalModule`

**Files:** `src/app/api/courses/[id]/gradebook/export/route.ts` + `route.test.ts`, `vi.ts`, `en.ts`.

- [ ] Trong nhánh `xlsx`, sau `parseSheetSelection`: đọc `finalModule`; rỗng/vắng ⇒ `null`; có ⇒
      `prisma.module.findFirst({ where: { id, courseId }, select: { id: true } })`; không thấy ⇒
      `jsonError(400, "errors.gradebookExport.finalModuleNotFound")`. Truyền `finalTestModuleId` vào
      `buildClassroomWorkbook`.
- [ ] i18n vi + en `errors.gradebookExport.finalModuleNotFound` (vi: "Không tìm thấy module kiểm tra này
      trong khoá.").
- [ ] Test: module của khoá ⇒ builder nhận đúng id; module khoá khác (findFirst trả null) ⇒ 400 đúng key;
      vắng tham số ⇒ builder nhận `null`; học sinh vẫn 403 trước khi tới bước này (không query module).
- [ ] Đỏ trước, xanh sau. Commit `feat(export): route xuất nhận module kiểm tra tổng kết (D-473)`.

## Task 4 — Hộp thoại + GradebookView + page loader

**Files:** `ExportSheetsDialog.tsx` + `.test.tsx`, `GradebookView.tsx` + `.test.tsx`,
`src/app/teach/classroom/[courseId]/gradebook/page.tsx` + `page.test.tsx`, `vi.ts`, `en.ts`.

- [ ] Hộp thoại theo spec §5. Dùng `ModernTextField` với `select` (xem skill `component-reuse` về
      `labelPlacement` + `slotProps.select.labelId`); **không** import `Select` của MUI trực tiếp. Option
      dùng `MenuItem` như các chỗ `ModernTextField select` sẵn có (grep để theo đúng mẫu).
- [ ] i18n vi + en `teach.gradebook.exportDialog.finalModule.{label,helper,none}`.
- [ ] `GradebookView`: prop `modules` mặc định `[]`, truyền `courseId` + `modules`; `handleExport(sheets,
    finalModuleId)` nối `&finalModule=` khi có id.
- [ ] `page.tsx`: thêm `prisma.module.findMany` vào `Promise.all`, truyền `modules`.
- [ ] Test hộp thoại: ô chọn ẩn khi bỏ tích `progress`, hiện khi tích; chọn module rồi Xuất ⇒ `onExport`
      nhận id; bỏ tích `progress` ⇒ `onExport` nhận `null`; lưu/đọc localStorage theo `courseId` (khoá khác
      không thấy); id lưu không còn trong `modules` ⇒ "Không tách"; `modules` rỗng ⇒ không có ô chọn.
- [ ] Test `GradebookView`: URL fetch có `finalModule=<id>` khi chọn, không có khi "Không tách".
- [ ] Test `page.tsx`: `modules` được truyền xuống theo thứ tự.
- [ ] Đỏ trước, xanh sau. Commit `feat(export): chọn module kiểm tra tổng kết trong hộp thoại xuất (D-473)`.

## Task 5 — Cổng cuối

- [ ] `npx tsc --noEmit -p .` · `npm run lint` · `npx vitest run src/lib/study-time.test.ts
    src/lib/classroom-excel.test.ts "src/app/api/courses/[id]/gradebook/export/route.test.ts"
    src/app/teach/components/ExportSheetsDialog.test.tsx src/app/teach/components/GradebookView.test.tsx
    "src/app/teach/classroom/[courseId]/gradebook/page.test.tsx"` · `npm run test:new-files` ·
      script kiểm i18n của `package.json`.
- [ ] Báo cáo: danh sách commit, lệnh + kết quả từng cổng, số test đỏ thấy trước khi xanh, đột biến đã chạy.
