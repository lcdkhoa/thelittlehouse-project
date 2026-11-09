# Đợt 2c-2 "Lề vở": Soạn khoá — Implementation Plan

> **Implementer:** OrcaRouter (D-440); không gọi được thì agy. Controller (Claude Opus effort high) áp diff, chạy cổng, đột biến, commit.
> Brief gửi file đầy đủ; file > ~60 KB (CourseEditor, LessonEditor) gửi kèm đoạn trích có số dòng thật (trần độ dài gói free, D-441).

**Goal:** thanh trên dùng chung cho trang khoá và trang bài, rail "Chương trình" trên trang bài, link thêm bài/chương, callout "Lời nhắc",
cộng hai nợ nhỏ cùng vùng (nhãn callout cũ chưa i18n, thiếu `<main>`) và nợ owner vừa chốt (ẩn dữ liệu liêm chính khỏi học sinh).

**Spec:** `docs/superpowers/specs/2026-11-09-le-vo-phase2c2-course-authoring-design.md` (owner duyệt 2026-11-09).

## Global Constraints

- Nhánh `feat/le-vo-phase2-teacher-desk`. Không merge/push/tag. Không schema, không migration.
- Không đụng file chịu lực (`scripts/check-layout-guard.ts`: `TeachShell`, `PlayerShell`, `LessonPane`, …). Rail **không** dùng `sticky`.
- Chữ vi/en đủ cặp; không hardcode màu/cỡ chữ/bo góc (`test:style-literals` không tăng); mọi input có `id` + nhãn.
- **Lệch spec có chủ đích:** spec §6 ghi "admin không phải chủ khoá không thấy Công khai". Code hiện tại (`CourseEditor.tsx:415`)
  coi admin là chủ (`admin || !ownerId || ownerId === user.id`) và admin bỏ qua mọi giới hạn (memory admin-bypass). Plan giữ luật code:
  `canPublish = isOwner && visibility === "DRAFT"`. Co-teacher ACCEPTED không có nút.
- Commit `lcdkhoa <lcdkhoa@hotmail.com>`, không `Co-Authored-By`. Prettier chỉ file đã sửa.

## Review Focus

1. Đang có thay đổi chưa lưu trong trình soạn bài, bấm một bài trên rail / "Khoá học" / "Cài đặt khoá" ⇒ hộp thoại rời trang, không điều hướng ngay. Task 4.
2. `?add=lesson&module=<id lạ>` không mở gì, không lỗi; tham số bị xoá khỏi URL sau khi đọc (F5 không mở lại hộp thoại). Task 5.
3. Co-teacher ACCEPTED trên khoá DRAFT: không có "Công khai khoá" ở cả hai trang. Task 3.
4. 390px: rail thu gọn mặc định, trang không tràn ngang. Task 4 (test CSS) + controller đo trình duyệt.
5. Học sinh gọi `GET /api/courses/[id]/gradebook` không còn thấy trường liêm chính. Task 1.

---

### Task 0: [Controller] Commit plan ⇒ `FIX_BASE`; ledger `.superpowers/sdd/le-vo-phase2c2/progress.md`; gọi thử OrcaRouter.

### Task 1: Ẩn dữ liệu liêm chính khỏi học sinh (nợ owner chốt 2026-11-09)

**Files:** `src/app/api/courses/[id]/gradebook/route.ts` (+ test).
- Nhánh học sinh: mỗi ô bỏ `integrity`, `questionTimes`, `integrityReviewedAt`, `integrityAttemptIds` trước khi trả (giữ `score`,
  `status`, `missing`, `audio`). Nhánh giáo viên giữ nguyên.
- [ ] Test: học sinh ⇒ ô không có 4 khoá đó, vẫn có `score`; giáo viên ⇒ còn `integrity`. Commit `fix(gradebook): không trả dữ liệu liêm chính cho học sinh (D-442)`.

### Task 2: Callout "Lời nhắc" + nhãn callout i18n

**Files:** `src/components/content/Callout.tsx` (+ test), `src/components/BlockEditor/extensions/CalloutNode.tsx` (+ test), `vi.ts`, `en.ts`.
- `CalloutType` thêm `"reminder"`: viền + nền theo bảng màu `error` (cùng cách tính `mainChannel` như loại khác), phần nội dung dùng
  `fontFamily: "var(--lh-font-hand)"` và gắn `data-hand="reminder"` (để test được, khuôn D-439).
- Nhãn mặc định của **cả 5 loại** lấy từ i18n `content.callout.{tip,info,warning,note,reminder}` (vi: Mẹo / Ghi chú / Lưu ý / Ghi chú /
  Lời nhắc; en: Tip / Note / Warning / Note / Reminder); prop `label` vẫn đè được; loại lạ vẫn rơi về `info`.
- `CalloutNode`: `TYPES` thêm `reminder`; `MenuItem` hiện nhãn i18n thay vì giá trị thô; `Select` có `inputProps={{ "aria-label": t("content.callout.typeLabel") }}`
  (vi "Loại khối", en "Block type").
- [ ] Test: mỗi loại hiện đúng nhãn i18n; `reminder` có phần tử `data-hand="reminder"`; `renderDoc` với callout `reminder` hiện nhãn
  "Reminder"; ô chọn có 5 lựa chọn mang nhãn. Commit `feat(editor): khối Lời nhắc trong lề + nhãn callout i18n (D-442)`.

### Task 3: Thanh trên + rail (component, chưa gắn vào trang)

**Files:** Create `src/app/teach/components/author/outline.ts` (+ test), `CourseAuthorBar.tsx` (+ test), `CourseOutlineRail.tsx` (+ test)
trong cùng thư mục; `vi.ts`, `en.ts`.

**Interfaces — Produces:**
```ts
// outline.ts (thuần, không server-only)
export interface OutlineLesson { id: string; title: string; type: string; number: number; hasContent: boolean }
export interface OutlineGroup { id: string | null; title: string | null; lessons: OutlineLesson[] }
export interface OutlineChapter { id: string; title: string; number: number; lessonCount: number; groups: OutlineGroup[] }
export function buildCourseOutline(
  modules: { id: string; title: string; lessons: { id: string; title: string; type: string; sectionId: string | null }[];
             sections: { id: string; title: string }[] }[],
  readiness: Record<string, boolean> | null,
): OutlineChapter[];
// CourseAuthorBar.tsx
export interface CourseAuthorBarProps {
  courseTitle: string; visibility: string; activeClassCount: number;
  canPublish: boolean; publishing?: boolean; onPublish?: () => void;
  onNavigate: (href: string) => void;            // mọi lối rời trang đi qua đây (trang bài truyền requestLeave)
  settings: { href: string } | { onClick: () => void };
  previewHref: string;
}
// CourseOutlineRail.tsx
export interface CourseOutlineRailProps {
  courseId: string; chapters: OutlineChapter[]; currentLessonId: string; onNavigate: (href: string) => void;
}
```
- `buildCourseOutline`: giữ thứ tự `modules`/`lessons`/`sections` như đã sắp; nhóm đầu `id: null` là bài không thuộc nhóm (bỏ nếu rỗng),
  sau đó từng nhóm theo thứ tự sections; `number` của bài chạy liên tục trong chương theo thứ tự hiển thị; `number` của chương từ 1;
  `hasContent = readiness ? readiness[id] !== false : true`.
- Thanh trên: nút "Khoá học" (`onNavigate("/teach/courses")`); tên khoá (`h1`); dòng phụ = nhãn hiển thị của khoá (dùng lại khoá i18n mà
  `visibilityChip` ở `CourseEditor.tsx:620` đang dùng) + `, N lớp đang học` khi N > 0; "Cài đặt khoá" (href ⇒ `onNavigate`, onClick ⇒
  gọi); "Xem như học sinh" (`<a target="_blank">` tới `previewHref`); "Công khai khoá" chỉ khi `canPublish` (nút chính, `loading={publishing}`).
  Các link điều hướng là `<a href>` thật, `onClick` gọi `preventDefault()` rồi `onNavigate(href)` (giữ được mở tab mới bằng chuột giữa).
- Rail (theo board): tiêu đề "Chương trình" + link "Thêm chương" (`/teach/courses/<id>?add=module`); mỗi chương: lề "Chương N", tên, "M bài";
  tiêu đề nhóm (nếu có); mỗi bài: số ở lề, tên, nhãn loại bài (`teach.lessonType.<type>.label`), nhãn "Chưa có nội dung" khi
  `!hasContent`; bài đang mở in đậm + `aria-current="page"`; cuối chương link "Thêm bài" (`?add=lesson&module=<chapterId>`).
  Thu gọn trên điện thoại bằng CSS: nút "Chương trình" (`aria-expanded`, `aria-controls`) `display: { xs: "flex", md: "none" }`; danh sách
  `display: { xs: open ? "block" : "none", md: "block" }`; mặc định đóng. Rail bọc trong `<nav aria-label=…>`.
- i18n mới dưới `teach.author`: `backToCourses`, `courseSettings`, `viewAsStudent`, `publishCourse`, `activeClasses` ("{count} lớp đang học" /
  "{count} active classes"), `outline` ("Chương trình"/"Curriculum"), `addChapter`, `addLesson`, `chapterN` ("Chương {n}"/"Chapter {n}"),
  `lessonCount` ("{count} bài"/"{count} lessons"), `noContent` ("Chưa có nội dung"/"No content yet"), `outlineToggle`.
- [ ] Test outline: thứ tự, đánh số liên tục qua nhóm, nhóm rỗng bị bỏ, `hasContent`. Test bar: `canPublish` true/false (chủ khoá DRAFT /
  co-teacher / đã công khai), dòng phụ 0 lớp vs 2 lớp, bấm "Khoá học" ⇒ `onNavigate("/teach/courses")` và không điều hướng mặc định.
  Test rail: bài hiện tại `aria-current`, bấm bài khác ⇒ `onNavigate("/teach/lessons/<id>")`, link thêm bài đúng href, nhãn "Chưa có nội
  dung", nút thu gọn đổi `aria-expanded`. Commit `feat(author): thanh trên và rail chương trình (D-442)`.

### Task 4: Gắn vào trang bài

**Files:** `src/app/teach/lessons/[id]/page.tsx` (+ test nếu chưa có thì tạo), `src/app/teach/components/LessonEditor.tsx` (+ test).
- Trang: nạp thêm `getCourseDetailById(courseId, user)`, `getCourseReadiness(course)`, `listClasses(courseId)` (đếm `MANAGED` +
  `ACTIVE`); `isOwner` theo luật Global Constraints; truyền cho `LessonEditor` prop mới
  `author: { courseTitle, visibility, activeClassCount, isOwner, outline: OutlineChapter[] }`.
- `LessonEditor`: thay breadcrumb + khối tiêu đề cũ bằng `CourseAuthorBar` (onNavigate = `requestLeave`; settings = `{ href: "/teach/courses/<id>" }`;
  previewHref = link xem trước hiện có; onPublish ⇒ `PATCH /api/courses/<id> { visibility: "PUBLIC" }`, lỗi 3 tầng, thành công
  `router.refresh()`); dưới thanh là lưới 2 cột từ `md` (`gridTemplateColumns: { md: "300px minmax(0, 1fr)" }`): trái `CourseOutlineRail`
  (onNavigate = `requestLeave`), phải phần soạn cũ (tiêu đề bài + chip loại + "Chi tiết bài" giữ nguyên, bỏ nút "Xem trước" vì đã lên
  thanh). Phần tử gốc của trang là `component="main"`.
- [ ] Test: có thay đổi chưa lưu, bấm bài khác trên rail ⇒ hộp thoại rời trang hiện, `router.push` chưa gọi; không thay đổi ⇒ điều hướng;
  co-teacher không có "Công khai"; có `<main>`. Commit `feat(author): rail chương trình trên trang soạn bài (D-442)`.

### Task 5: Gắn vào trang khoá

**Files:** `src/app/teach/components/CourseEditor.tsx` (+ test hiện có), `src/app/teach/courses/[id]/page.tsx`.
- Thay `ModernBreadcrumb` + nhãn `teach.builder.eyebrow` + khối tiêu đề/chip/nút Công khai (`:640-737`) bằng `CourseAuthorBar`
  (onNavigate = khuôn rời trang hiện có của trang khoá — `metaDirty` ⇒ hộp thoại, không thì `router.push`; settings = `{ onClick: () => setInfoOpen(true) }`;
  canPublish = `isOwner && isDraft`; onPublish = `publish`). Dòng `/courses/<slug>` giữ ngay dưới thanh. Bỏ nút "Xem trước" khỏi thanh
  quản lí D-330. Trang truyền thêm `activeClassCount` (đã có `listClasses`). Phần tử gốc `component="main"`.
- `?add=`: đọc một lần khi mount (`useSearchParams`): `add=module` ⇒ `setModuleDialog({ mode: "create", data: { sortOrder: course.modules.length } })`;
  `add=lesson&module=<id>` và id có trong `course.modules` ⇒ `setLessonDialog({ moduleId: id, sectionId: null })`; sau đó
  `router.replace(<đường dẫn không query>)`. Id lạ ⇒ chỉ xoá query.
- [ ] Test: `?add=module` mở hộp thoại thêm chương; `?add=lesson&module=m1` mở hộp thoại thêm bài của m1; `module=lạ` không mở, có
  `router.replace`; nút Công khai chỉ chủ khoá DRAFT; không còn breadcrumb cũ. Commit `feat(author): thanh trên dùng chung ở trang khoá + ?add= (D-442)`.

### Task 6: [Controller] Kiểm, trình duyệt, review, ghi nhận

- [ ] Đột biến mỗi task. Toàn bộ cổng + build.
- [ ] Trình duyệt (giáo viên, chỉ đọc): trang khoá + trang bài ở 1440px/390px — không tràn ngang, rail điều hướng được, thu gọn trên
      điện thoại, hộp thoại rời trang khi đang sửa (gõ rồi bấm rail, không lưu).
- [ ] Review Opus 4 vai (≤ 3 vòng); D-442 vào Decision Log; memory.
