# Khung làm việc v2 — Đợt 2: Hôm nay giáo viên + tiêu đề soạn khoá — Implementation Plan

> **Implementer:** OrcaRouter cho file nhỏ (D-440), agy (`Gemini 4 Hydrogen (Low)`) cho file lớn (D-435). Controller kiểm diff, `tsc`, cổng,
> đột biến, build, trình duyệt, so mockup, review, ledger. Steps dùng `- [ ]`.

**Goal:** trang `/teach` (Hôm nay) và phần đầu trang soạn khoá `/teach/courses/[id]` theo spec §9–§10 và mockup.

**Architecture:** cả hai màn đứng trong `AppPage` (đợt 1). `PageHeader`/`AppPage` nhận thêm chỗ cho chip cạnh tiêu đề và một dòng meta. Hôm
nay giáo viên tự dựng `AppPage` bên trong `TeacherToday` (client, vì ngày tính theo locale); dữ liệu chỉ từ `getTeacherToday` hiện có. Soạn khoá:
`CourseEditor` bỏ `CourseAuthorBar` + dòng slug + thanh `Paper` + `StatStrip`; `CourseActionMenu` mở rộng thành menu "Cài đặt" giữ nguyên các ô
trạng thái và thêm 2 ô; đường dẫn "Khoá học / tên khoá" lên thanh trên qua `@crumbs`.

**Tech Stack:** Next.js 16.4, React 19, MUI 9, Vitest, Playwright (controller chạy).

**Spec:** `docs/superpowers/specs/2026-11-14-workspace-v2-design.md` §3, §9, §10, §12. **Mockup:** `docs/superpowers/specs/assets/2026-11-14-workspace-v2/khung-lam-viec.html`
(prototype → "Hôm nay", "Soạn khoá"; ghi chú dưới prototype). **Đợt 1** (nền): `docs/superpowers/plans/2026-11-14-workspace-v2-phase1-shell.md`, D-450.

## Global Constraints

- Nhánh `feat/workspace-v2` (chồng trên đợt 1). Không merge, push, tag. Không schema, migration, lệnh ghi DB, API mới, truy vấn mới cho Hôm nay.
- Quyền giữ nguyên. "Công khai khoá" giữ điều kiện `isOwner && isDraft` (`isOwner` gồm admin — `CourseEditor.tsx:427`). Ô chỉ dành chủ khoá
  trong `CourseActionMenu` giữ cách ẩn hiện tại. Gate theo gói dùng `useOwnerFeature` (D-219).
- Không đổi builder chương trình, rail phải 296px, các hộp thoại (thông tin, tệp, lớp học, chứng chỉ, giám sát, sao lưu) — chỉ đổi lối mở.
- `CourseAuthorBar` KHÔNG xoá (LessonEditor còn dùng tới đợt 3); chỉ bỏ khỏi `CourseEditor`.
- Chữ hành động kèm icon từ `src/components/icons/` (`aria-hidden`). Không màu / cỡ chữ / bo góc viết thẳng (`test:style-literals`).
  Tên khoá in hoa là dữ liệu — không `text-transform`.
- i18n vi + en cho mọi chữ mới; xoá khoá không còn dùng (ví dụ `teach.today.gradeAction` nếu hết chỗ dùng).
- agy/OrcaRouter: không `.env*`, không lệnh ghi DB, không `git checkout/restore/stash/reset` toàn repo, không `git add -A`, không
  `npm run format`, không `next dev/start/build`, không Playwright, không `deploy/*`. **Trước khi commit chạy `npx tsc --noEmit -p . | grep "^src/"`
  — phải rỗng** (đợt 1 agy từng bịa export, test mock che mất). Không mock chính module đang test. Commit tác giả
  `lcdkhoa <lcdkhoa@hotmail.com>`, không `Co-Authored-By`.

## Review Focus

1. Giáo viên có 0 bài chờ ⇒ Hôm nay không có nút chính, ô "Chờ chấm" hiện 0 nhạt + "Không có"; hàng chờ hiện chữ trống hiện có. Task 2.
2. `oldestSubmittedAt` cách `now` 47 giờ ⇒ "Chờ 1 ngày" (không phải 2), không tô cảnh báo; 49 giờ ⇒ "Chờ 2 ngày" tô cảnh báo; 30 phút ⇒ "Chờ dưới 1 giờ".
   Kiểm dưới `TZ=UTC` (container chạy UTC). Task 2.
3. Đồng giáo viên ACCEPTED mở soạn khoá ⇒ không thấy "Công khai khoá", menu "Cài đặt" vẫn mở được Thông tin chung + Tệp + Lớp học, KHÔNG thấy 3 ô chủ
   khoá; admin không phải chủ ⇒ thấy "Công khai khoá" khi nháp (giữ hành vi cũ). Task 3 (chốt) + Task 4.
4. Có thay đổi chưa lưu ở Thông tin chung rồi bấm rời trang ⇒ số đếm thay đổi (trước nằm trên nút "Cài đặt chung") vẫn hiện — giờ trên nút "Cài đặt"
   và ô "Thông tin chung". Task 3 + Task 4.
5. Người được mời (PENDING) mở `/teach/courses/[id]` ⇒ vẫn thấy màn nhận lời mời; đường dẫn trên thanh trên không lộ gì hơn tên khoá mà màn đó đã
   hiện; người lạ ⇒ không lộ tên khoá. Task 4.

---

### Task 0: [Controller] commit plan ⇒ `FIX_BASE`; ledger `.superpowers/sdd/workspace-v2-phase2/progress.md`.

### Task 1: `PageHeader`/`AppPage` nhận chip, dòng meta, giới hạn dòng tiêu đề (OrcaRouter)

**Files:** Modify `src/components/PageHeader/index.tsx` (+ test), `src/components/AppPage/index.tsx` (+ test).

**Produces:**

```ts
// PageHeader thêm (tuỳ chọn, mặc định ⇒ DOM y như cũ):
titleAdornment?: ReactNode; // vẽ ngay sau chữ tiêu đề, cùng dòng, trong h1, canh giữa theo dòng chữ
meta?: ReactNode;           // một hàng dưới tiêu đề (thay chỗ subtitle khi có; có cả hai ⇒ subtitle rồi meta)
titleMaxLines?: number;     // cắt tiêu đề sau N dòng bằng "…" (-webkit-line-clamp), `title` attr = chữ đầy đủ
// AppPage chuyển tiếp đúng ba prop này cho PageHeader.
```

- [ ] Test đỏ: `titleAdornment` nằm trong `h1`; `meta` hiện dưới tiêu đề, trong `header`; `titleMaxLines={2}` ⇒ computed `-webkit-line-clamp: 2` và
      `title` attr = chữ đầy đủ; không truyền ⇒ không có các phần tử đó. AppPage: ba prop tới PageHeader.
- [ ] Code → xanh; đột biến (bỏ chuyển tiếp `meta` ở AppPage ⇒ đỏ).
- [ ] Commit `feat(shell): PageHeader/AppPage nhận chip tiêu đề, dòng meta, giới hạn dòng`.

### Task 2: Hôm nay giáo viên (agy)

**Files:** Modify `src/app/teach/components/today/TeacherToday.tsx` (+ test), `src/app/teach/page.tsx` (+ test), i18n vi/en.
Create `src/app/teach/components/today/waiting.ts` (+ `waiting.test.ts`).

**Produces:**

```ts
// waiting.ts — thuần, không phụ thuộc React
export type Waiting =
  | { key: "teach.today.waiting.underHour"; count: 0; stale: false }
  | { key: "teach.today.waiting.hours"; count: number; stale: false }
  | { key: "teach.today.waiting.days"; count: number; stale: boolean }; // stale = count >= 2
export function waitingSince(oldest: Date, now: Date): Waiting;
// < 60 phút ⇒ underHour; < 24 giờ ⇒ hours = floor(giờ); còn lại ⇒ days = floor(giờ/24). Âm (giờ máy lệch) ⇒ underHour.
```

Bố cục theo spec §9 và màn "Hôm nay" của mockup:

- `TeacherToday` tự render `AppPage` (bỏ `AppPage` ở `src/app/teach/page.tsx`, page chỉ trả `<TeacherToday …/>`).
  `title` = `t("teach.nav.today")`; `description` = `t("teach.today.description", { date, count })` khi `toGrade.total > 0`, ngược lại
  `t("teach.today.descriptionNone", { date })` (`date` = chuỗi ngày đang tính ở `TeacherToday.tsx:37-43`, giữ nguyên cách tính);
  `actions` = nút primary `t("teach.today.gradeOldest")` + icon bút, `href = toGrade.firstTarget`, chỉ khi `toGrade.total > 0 && firstTarget`.
- Nhánh `!data.hasCourses`: `AppPage title={t("teach.today.emptyHeadline")}` + `StarterChecklist` (bỏ căn giữa cũ).
- Thân: `StarterChecklist` (như cũ) → **dải 4 ô** (một khối viền `divider`, bo `--lh-radius-md`, 4 cột ngăn bằng đường kẻ dọc; dưới 600px 2×2): mỗi ô là
  link `/teach/classroom?inbox=toGrade|returned|overdue|integrity` gồm icon + nhãn (`teach.today.sections.toGrade` / `.returned` / `.overdue` /
  `.integrity`), số (Bricolage 600, `h4`), dòng phụ `t("teach.today.tallyNone")` khi số = 0. Màu số: 0 ⇒ `text.disabled`; Chờ chấm > 0 ⇒
  `primary.dark`; Đã trả > 0 ⇒ `warning.dark`; còn lại ⇒ `text.primary`.
- **Hai cột** `minmax(0,1.75fr) minmax(0,1fr)`, gap 20px, dưới 900px một cột:
  - Thẻ "Hàng chờ chấm" (`teach.today.sections.queue`), đầu thẻ có link "Xem tất cả" (`teach.today.sections.viewAll`, icon danh sách) tới
    `?inbox=toGrade`. Mỗi dòng dùng **`MarginRow`** (`src/components/MarginRow`): lề = số bài (Bricolage 600) + chữ `t("teach.today.unitSubmissions")`;
    giữa = tên bài (`resolveLocale`, đậm 600, một dòng "…") + dòng phụ `t(waiting.key, { count })` + ", " + tên khoá; `waiting.stale` ⇒ phần chờ màu
    `warning.dark`; action = nút nhỏ `t("teach.today.gradeOne")` + icon bút tới `/teach/grading/<lessonId>`. Rỗng ⇒ chữ `sections.noSubmissions` như cũ.
  - Thẻ "Buổi học trực tiếp" (`sections.live`): danh sách `live` giữ nguyên markup ngày/giờ/nút tham gia hiện có (`TeacherToday.tsx:199-292`); rỗng ⇒
    chữ `sections.noLive` + `t("teach.today.sections.noLiveHint")` + nút `t("teach.today.sections.openClassroom")` (icon người) tới `/teach/classroom`.
  - Thẻ "Cần xem lại" (`teach.today.sections.reviewAgain`): 3 dòng link (returned/overdue/integrity) với số ở phải; 0 ⇒ `text.disabled`.
- Thẻ: nền `background.paper`, viền `divider`, bo `--lh-radius-md`; đầu thẻ cao ~52px có đường kẻ dưới.
- i18n mới (vi / en): `teach.today.description` "{date}. Có {count} bài chờ chấm." / "{date}. {count} submissions waiting to be graded.";
  `descriptionNone` "{date}. Chưa có bài nào chờ chấm." / "{date}. Nothing to grade yet."; `gradeOldest` "Chấm bài chờ lâu nhất" / "Grade the oldest";
  `gradeOne` "Chấm" / "Grade"; `tallyNone` "Không có" / "None"; `unitSubmissions` "bài" / "subs"; `waiting.underHour` "Chờ dưới 1 giờ" /
  "Waiting under 1 hour"; `waiting.hours` "Chờ {count} giờ" / "Waiting {count}h"; `waiting.days` "Chờ {count} ngày" / "Waiting {count}d";
  `sections.queue` "Hàng chờ chấm" / "Grading queue"; `sections.noLiveHint` "Lên lịch trong trang lớp học." / "Schedule one from a class page.";
  `sections.openClassroom` "Mở Lớp học" / "Open Classes"; `sections.reviewAgain` "Cần xem lại" / "Needs a look". Xoá khoá cũ hết chỗ dùng.

- [ ] Test đỏ trước: `waiting.test.ts` (0, 30 phút, 59 phút, 1 giờ, 23 giờ 59, 24 giờ, 47 giờ, 49 giờ, âm) — chạy cả dưới `TZ=UTC`.
      `TeacherToday.test.tsx` (theo hành vi, i18n thật hoặc key nhất quán với file hiện tại): có 1 `main[data-app-page="list"]`, `h1` = "Hôm nay";
      có bài chờ ⇒ nút "Chấm bài chờ lâu nhất" href = `firstTarget`; 0 bài ⇒ không có nút, ô Chờ chấm có "Không có"; 4 ô có href đúng; dòng hàng chờ có
      "Chờ 2 ngày" + tên khoá, nút Chấm href đúng; live rỗng ⇒ nút "Mở Lớp học" href `/teach/classroom`; `!hasCourses` ⇒ `h1` = emptyHeadline +
      StarterChecklist. `page.test.tsx` cập nhật theo cấu trúc mới (page không còn bọc AppPage).
- [ ] Code → xanh; đột biến: `stale` luôn false ⇒ đỏ; bỏ điều kiện `total > 0` của nút ⇒ đỏ.
- [ ] Cổng: `tsc` rỗng, eslint 0, `test:i18n`, `test:style-literals`, prettier. Commit `feat(teach): Hôm nay giáo viên theo khung mới`.

### Task 3: Chốt hành vi soạn khoá TRƯỚC khi đổi (agy)

Memory `pin-unchanged-values-before-delegating`: giá trị "giữ nguyên" phải có test trước. Viết test mới (file mới
`src/app/teach/components/CourseEditor.header-pin.test.tsx`, dùng mock/setup giống `CourseEditor.author.test.tsx`) trên code HIỆN TẠI, phải xanh ngay:

- `isOwner && isDraft` ⇒ có nút "Công khai khoá" (`teach.author.publishCourse`); bấm gọi đúng API publish hiện có. Đồng giáo viên ACCEPTED ⇒ không có.
  Admin không phải chủ + nháp ⇒ có. Khoá đã công khai ⇒ không có.
- "Xem như học sinh" href = `/courses/<slug>/learn?preview=1`, `target="_blank"`.
- Mở được đủ 6 hộp thoại: thông tin chung, tệp, lớp học, chứng chỉ, giám sát, sao lưu — chủ khoá; đồng giáo viên chỉ mở được thông tin chung, tệp,
  lớp học (3 ô chủ khoá vắng mặt, có dòng giải thích hiện có của `CourseActionMenu`).
- Có thay đổi meta + đã thử rời trang (`hasAttemptedLeave`) ⇒ số `changedCount` hiện; `ops.attachments > 0` ⇒ số tệp hiện.
- Slug `/courses/<slug>` hiện trên trang; số chương / số bài / số bài khoá (khi > 0) / tổng thời lượng (khi > 0) / độ hoàn thiện (khi có readiness và
  có bài) hiện đúng số.
  Selector viết theo vai trò/nhãn (`getByRole`, chữ i18n), KHÔNG theo cấu trúc DOM cũ, để Task 4 giữ được test mà không sửa (chỉ được đổi bước "mở
  menu" nếu lối mở đổi — ghi rõ trong test bằng một helper `openSettings()` duy nhất để Task 4 chỉ sửa helper đó).

- [ ] Viết test → chạy xanh trên code hiện tại. Đột biến: tạm đổi `canPublish` thành `isDraft` ⇒ test đồng giáo viên đỏ; hoàn tác.
- [ ] Commit `test(teach): chốt hành vi phần đầu soạn khoá trước khi đổi giao diện`.

### Task 4: Phần đầu soạn khoá + menu "Cài đặt" + `@crumbs` (agy)

**Files:** Modify `src/app/teach/components/CourseEditor.tsx` (vùng `:654-850`), `src/app/teach/components/CourseActionMenu.tsx` (+ test),
`CourseEditor.header-pin.test.tsx` (chỉ helper `openSettings`), i18n. Create `src/app/teach/components/author/CourseMetaRow.tsx` (+ test),
`src/app/teach/@crumbs/courses/[id]/page.tsx` (+ test).

**Interfaces — Produces:**

```ts
// CourseActionMenu: thêm props
onOpenInfo: () => void;            // ô "Thông tin chung" (teach.course.settings)
onOpenFiles: () => void;           // ô "Tệp của khoá học" (teach.courseMenu.filesCount)
pendingChanges: number;            // > 0 ⇒ ô Thông tin chung hiện trạng thái "N thay đổi chưa lưu" + chấm trên nút
// Nút mở đổi nhãn thành t("teach.courseMenu.settings") "Cài đặt" / "Settings", icon GearIcon; giữ Popover + lưới ô + ghi chú ẩn ô chủ khoá.
// CourseMetaRow.tsx
export default function CourseMetaRow(props: {
  slug: string; modules: number; lessons: number; locked: number; minutes: number;
  readiness: { ready: number; total: number } | null; // CourseEditor tính: ready = readyCount (`CourseEditor.tsx:615`), total = lessonCount; readiness gốc là map lessonId→boolean
  activeClassCount: number;
}): JSX.Element;
```

- `CourseEditor`: thay `<Box component="main" …>` (`:654-662`) bằng `<AppPage title={course.title} titleMaxLines={2}
titleAdornment={<chip trạng thái>} meta={<CourseMetaRow …/>} actions={…}>`. Giữ `LoadingOverlay`, `ModernAlert` lỗi, builder, mọi hộp thoại.
  Chip trạng thái: nhãn `t(\`teach.visibility.${visibility.toLowerCase()}\`)`qua`ModernChip`sẵn có với prop`tone`: DRAFT `"warning"`, PUBLIC `"success"`,
còn lại `"neutral"`.
- `actions` theo thứ tự: `CourseActionMenu` (giờ là "Cài đặt"), "Xem như học sinh" (secondary, `EyeIcon`, href/target như cũ), "Công khai khoá"
  (primary, `GlobeIcon`, chỉ khi `isOwner && isDraft`, `loading={busy}`, `onClick={publish}`).
- Bỏ khỏi `CourseEditor`: `CourseAuthorBar`, `Typography` slug (`:679-685`), `Stack`/`Paper` thanh hành động (`:687-768`), khối `StatStrip`
  (`:776-~850`). Số liệu của StatStrip chuyển vào `CourseMetaRow` (cùng nguồn biến `course.modules.length`, `lessonCount`, `gatedCount`,
  `totalMinutes`, `readiness`).
- `CourseMetaRow`: một hàng `flexWrap`, gap 6px 16px, chữ `--lh-text-sm` `text.secondary`: slug dạng mã (`--font-mono`, nền `background.body`,
  cắt "…", tối đa 340px) + `ModernCopyButton` (`src/components/Buttons/ModernCopyButton.tsx`, đọc props); `{n} chương`, `{n} bài học`, `{n} bài khoá` (khi > 0), thời lượng (khi > 0,
  `teach.builder.minutes`), thanh 72px + `{ready}/{total}` dùng khoá hoàn thiện hiện có (khi readiness và lessons > 0), số lớp đang mở
  (`teach.author.activeClasses`, khi > 0). Số in đậm `text.primary`. i18n mới: `teach.course.metaModules` "{count} chương" / "{count} chapters",
  `metaLessons` "{count} bài học" / "{count} lessons", `metaLocked` "{count} bài khoá" / "{count} locked".
- `@crumbs/courses/[id]/page.tsx`: `getCurrentUser()`; được xem nếu `role === "admin"` hoặc `isCourseTeacher(user.id, id)` hoặc có `courseTeacher`
  PENDING của chính user (đúng luật `teach/courses/[id]/page.tsx:46-66`); được ⇒ `ShellCrumbs [{ teach.nav.courses → /teach/courses }, { course.title }]`;
  không ⇒ `RailCrumb`. Đọc `course.title` bằng `prisma.course.findUnique({ select: { title: true } })` chỉ SAU khi kiểm quyền. Không optional catch-all.
- Cập nhật helper `openSettings()` trong `CourseEditor.header-pin.test.tsx` (bấm nút "Cài đặt"); mọi assert khác của Task 3 phải xanh không sửa.

- [ ] Test đỏ: `CourseMetaRow` (đủ ẩn/hiện theo số; slug và nút sao chép); `CourseActionMenu` (nhãn "Cài đặt"; ô Thông tin chung + Tệp gọi đúng callback;
      `pendingChanges=2` ⇒ chữ trạng thái + chấm; đồng giáo viên vẫn thấy 2 ô mới); route crumbs (giáo viên khoá ⇒ tên; người lạ ⇒ không tên, không gọi
      prisma; PENDING ⇒ tên; admin ⇒ tên); `CourseEditor` có 1 `main[data-app-page="list"]`, `h1` = tên khoá, không còn nút ghost "Khoá học"
      (`teach.author.backToCourses`), không còn "Cài đặt khoá" (`teach.author.courseSettings`).
- [ ] Code → xanh; `CourseEditor.header-pin.test.tsx` xanh. Đột biến: bỏ `pendingChanges` ⇒ đỏ; bỏ kiểm quyền route crumbs ⇒ đỏ.
- [ ] Cổng như Task 2. Commit `feat(teach): phần đầu soạn khoá gọn 2 tầng, menu Cài đặt, đường dẫn trên thanh trên`.

### Task 5: Playwright đo (agy viết, controller chạy)

Sửa `e2e/layout/workspace-frame.spec.ts`: thêm `/teach` và trang soạn khoá đầu tiên của giáo viên (lấy href `main a[href^="/teach/courses/"]` ở
`/teach/courses`) vào phép đo h1 thẳng hàng ±1px với `/teach/courses` (1440) và vào phép đo 390px không cuộn ngang. Selector lấy từ code thật.
Kiểm `tsc` e2e rỗng, `--list`. Commit `test(layout): đo Hôm nay và soạn khoá`.

### Task 6: [Controller] cổng, build, `test:layout`, trình duyệt (1440 + 390, so mockup màn Hôm nay + Soạn khoá; đủ 4 vai cho phần đầu soạn khoá),

reviewer 4 vai (tối đa 3 vòng), Decision Log D-451, memory.
