# Khung làm việc v2 — Đợt 3: Bàn soạn bài + bàn chấm — Implementation Plan

> **Implementer:** agy (`Gemini 4 Hydrogen (Low)`) cho file lớn, OrcaRouter cho file nhỏ (D-435/D-440). Controller kiểm diff, `tsc`, chạy lại
> TOÀN BỘ `src/app/teach` + `src/components` (đợt 2: agy báo xanh sai 3 lần), đột biến, build, `test:layout`, trình duyệt, so mockup, review.

**Goal:** `/teach/lessons/[id]` thành bàn làm việc theo spec §11 và mockup `ban-soan-bai.html`; `/teach/grading/[lessonId]` vào biến thể `workbench`.

**Architecture:** `LessonEditor` đứng trong `AppPage variant="workbench"`, lưới `mục lục 280 | cột soạn`. Mục lục mới đọc `outline` (thêm cờ khoá từ dữ liệu
trang đã tải). Cột soạn: đầu bài (trạng thái lưu gộp + Lưu + Xem như học sinh + Cấu hình) → khe chứa thanh định dạng (portal từ `BlockEditor`) → vùng cuộn có
giấy 960px → thanh trạng thái. Cấu hình bài học thành hộp thoại có cột trái (feature-local, dựng trên `ModernDialog` mở rộng). `BlockEditor` nhận thêm prop để
giấu thanh lưu riêng, báo trạng thái ra ngoài, lưu theo lệnh, và đặt toolbar vào khe ngoài.

**Tech Stack:** Next.js 16.4, React 19, MUI 9, Tiptap, Vitest, Playwright (controller chạy).

**Spec:** `docs/superpowers/specs/2026-11-14-workspace-v2-design.md` §3, §11, §12, §13, §17. **Mockup:** `docs/superpowers/specs/assets/2026-11-14-workspace-v2/ban-soan-bai.html`
(bỏ qua trục thời gian câu hỏi video — §17). Nền: D-450, D-451.

## Global Constraints

- Nhánh `feat/workspace-v2`. Không merge, push, tag. Không schema, migration, lệnh ghi DB, API mới, truy vấn mới (dữ liệu khoá đã có trong `course.modules`
  do `getCourseDetailById` tải — `src/utils/get-course.ts:100-222`).
- **Không đổi** `QuizEditor`, `AssignmentConfigPanel`, `AttachmentManager`, `MediaSourceDialog`, các API lưu. Chúng giữ nút lưu riêng như hiện nay.
- Quyền: trang soạn bài giữ kiểm `admin || isCourseTeacher` (`teach/lessons/[id]/page.tsx:60-62`). Gate theo gói của **chủ khoá** (`useOwnerFeature`, D-219):
  `EXTERNAL_EMBED` (toolbar), `QUIZ_RANDOM_POOL` (chế độ thi), `AUTOSAVE` (lưu ý: hiện dùng `useFeature` ở `LessonEditor.tsx:322` — GIỮ NGUYÊN nguồn gate hiện có,
  không tự đổi).
- **Bỏ khỏi trang soạn bài:** `CourseAuthorBar`, `ModernBreadcrumb` dự phòng, nút "Công khai khoá" + `handlePublish`, tiêu đề h5 "Nội dung bài học", `StatStrip`,
  `ModernAlert` bài dài, `maxWidth: 640` ở video/audio. Sau đợt này `CourseAuthorBar.tsx` không còn ai dùng ⇒ xoá file + test + khoá i18n `teach.author.*` hết chỗ dùng.
- Chữ hành động kèm icon (`src/components/icons/`). Không màu/cỡ chữ/bo góc viết thẳng (`test:style-literals`). i18n vi + en; xoá khoá hết chỗ dùng.
- agy/OrcaRouter: không `.env*`, không DB, không `git checkout/restore/stash/reset` toàn repo, không `git add -A`, không `npm run format`, không `next dev/start/build`,
  không Playwright, không `deploy/*`. Trước commit: `npx tsc --noEmit -p . | grep "^src/"` RỖNG và chạy `npx vitest run src/app/teach src/components` rồi DÁN dòng
  tổng. Không mock chính module đang test. Tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, không `Co-Authored-By`.
- File chịu lực: `AppPage/index.tsx` (nếu đụng), `styles/theme.ts` (nếu đụng) ⇒ `test:layout` bắt buộc (controller).

## Quyết định của controller (ghi vào Decision Log)

1. **Nút Lưu ở đầu bài gộp đúng phần `LessonEditor` tự quản:** mọi `BlockEditor` trên trang (nội dung bài đọc/thảo luận/bài tập, ô "Hướng dẫn" của video/audio) +
   các trường trên giấy mà `saveMeta` lưu (lời thoại audio). `QuizEditor` và `AssignmentConfigPanel` GIỮ nút lưu + `SaveStatus` riêng (spec §3 cấm đổi). Trạng thái ở đầu bài
   vẫn tính cả `contentDirty`/`configDirty` của chúng (biến `dirty` hiện có, `LessonEditor.tsx:646`) để báo "Có thay đổi chưa lưu", nhưng nút Lưu ở đầu bài chỉ gọi lưu phần
   tự quản; phần nào lỗi thì phần khác vẫn lưu (lưu từng phần độc lập, gom kết quả).
2. **Thanh định dạng trải cột** bằng portal: `BlockEditor` nhận `toolbarContainer` (phần tử DOM) và render `Toolbar` vào đó; không có ⇒ toolbar trong khung như cũ.
   Chỉ bài đọc và thảo luận dùng khe ở đầu cột; ô "Hướng dẫn" và nội dung bài tập giữ toolbar trong khung.
3. **"Bị khoá" trong mục lục** = có cấu hình khoá: `hasPassword || availableFrom != null || availableUntil != null` (đọc từ `serializeLockable` đã có), đặt ở đúng cấp
   module / section / lesson.
4. **GradingDesk** vào `workbench`: bỏ `maxWidth: 1400` và padding riêng, bọc nội dung trong vùng cuộn có padding trang; giữ nguyên bố cục trong; đường dẫn
   "Hôm nay / <tên bài>" qua `@crumbs/grading/[lessonId]` (nút "Về Hôm nay" hiện có giữ nguyên).

## Review Focus

1. Bài AUDIO: sửa lời thoại trên giấy ⇒ đầu bài "Có thay đổi chưa lưu"; bấm Lưu ⇒ PATCH `/api/lessons/{id}` có `audioTranscript` mới; hộp thoại cấu hình "Bỏ thay đổi" KHÔNG
   khôi phục lời thoại. Task 6.
2. Bài QUIZ: sửa giới hạn thời gian trong hộp thoại ⇒ hộp thoại KHÔNG tính là "có thay đổi" và đóng được; giá trị vẫn tới `QuizEditor` để lưu cùng bài kiểm tra
   (hành vi cũ). Task 5/6.
3. Bấm "Bài sau" khi có thay đổi chưa lưu ⇒ hộp thoại rời trang hiện có; "Rời trang" ⇒ tới đúng bài sau. Bài cuối khoá ⇒ thẻ phải là "Về trang khoá học". Task 4/6.
4. Lưu tay nội dung bài đọc khi mạng lỗi ⇒ đầu bài "Không lưu được… Thử lại", ô soạn KHÔNG bị lớp phủ che, gõ tiếp được; bấm Thử lại ⇒ lưu. Task 2/6.
5. Đồng giáo viên ACCEPTED mở soạn bài ⇒ thấy và dùng được mọi thứ như hôm nay (không còn nút Công khai cho bất kỳ ai); Nhúng nội dung ngoài khoá/mở theo gói CHỦ khoá.
   Task 2/6.

---

### Task 0: [Controller] commit plan ⇒ `FIX_BASE`; ledger `.superpowers/sdd/workspace-v2-phase3/progress.md`.

### Task 1: Chốt hành vi soạn bài TRƯỚC khi đổi (agy)

Tạo `src/app/teach/components/LessonEditor.pin.test.tsx` và `src/components/BlockEditor/BlockEditor.pin.test.tsx`, chạy XANH trên code hiện tại. Selector theo
vai trò/nhãn; gom mọi bước "mở cấu hình", "bấm Lưu nội dung", "đọc trạng thái lưu" vào helper đầu file (`openConfig()`, `saveContent()`, `saveStatusText()`) để
Task 6 chỉ sửa helper.

LessonEditor (mock giống `LessonEditor.test.tsx`, nhưng BlockEditor stub phải gọi được `onDirtyChange`):

- `saveMeta` gửi PATCH `/api/lessons/{id}` với title/type/optional/estimatedMinutes/sectionId/completion* + trường khoá; bài AUDIO thêm `audioTranscript`; bài VIDEO
  thêm `videoUrl`/`bunnyVideoId`. Body KHÔNG chứa `timeLimitMin`/`poolSize`/`shuffle*`/`passingScore`/`maxAttempts`.
- Sửa lời thoại audio trên trang ⇒ `metaDirty` (đầu bài/huy hiệu báo thay đổi) và lưu được qua đường lưu meta.
- Đổi video/âm thanh ⇒ PATCH ngay (không cần lưu meta), body KHÔNG có trường khoá.
- Bật/tắt tự động lưu ⇒ `localStorage` đổi ngay.
- Có thay đổi + bấm link qua `ShellLeaveGuardProvider`/`GuardedLink` ⇒ hộp thoại rời trang; "Rời trang" ⇒ `router.push(href)`.
- Xoá bài ⇒ hộp xác nhận ⇒ DELETE `/api/lessons/{id}` ⇒ `router.push("/teach/courses/{courseId}")`.
- Bài QUIZ: giá trị giới hạn thời gian/điểm đạt/số lần làm sửa trong cấu hình tới được props của `QuizEditor` (stub ghi lại props).
  BlockEditor (fetch mock):
- Ctrl+S khi bẩn ⇒ PUT `/api/lessons/{id}/content`; tự động lưu sau chu kỳ ⇒ PUT, KHÔNG toast; bấm nút Lưu ⇒ PUT + toast thành công; lỗi ⇒ toast lỗi, editor còn dữ liệu.

- [ ] Viết → xanh trên code hiện tại. Đột biến: bỏ `audioTranscript` khỏi body `saveMeta` ⇒ đỏ; hoàn tác.
- [ ] Commit `test(teach): chốt hành vi soạn bài trước khi đổi giao diện`.

### Task 2: `BlockEditor` mở rộng + `Toolbar` gom nhóm (agy)

**Files:** `src/components/BlockEditor/BlockEditor.tsx`, `Toolbar.tsx` (+ test), i18n.

**Produces (BlockEditor props thêm, mặc định ⇒ hành vi cũ):**

```ts
hideSaveBar?: boolean;                       // ẩn nút Lưu + SaveStatus ở đáy
toolbarContainer?: HTMLElement | null;       // có ⇒ createPortal(Toolbar, container)
onSaveStateChange?: (s: BlockSaveState) => void;
saveRef?: MutableRefObject<(() => Promise<boolean>) | null>; // lưu theo lệnh; true = thành công
export interface BlockSaveState { dirty: boolean; saving: boolean; savedAt: string | null; error: boolean }
```

- Bỏ `LoadingOverlay open={saving}` (`BlockEditor.tsx:202`) ở MỌI chế độ: lưu tay chỉ đổi trạng thái. Lưu lỗi ⇒ `error: true` (giữ toast lỗi hiện có).
- Nội dung gõ SAU khi request lưu bắt đầu không được đánh dấu "đã lưu": so phiên bản nội dung lúc gửi với lúc nhận (spec §13).
- Ctrl+S, tự động lưu (silent) giữ nguyên.
- `Toolbar` theo spec §11.4, thứ tự: Hoàn tác, Làm lại | menu "Kiểu chữ" (Đoạn văn, H1, H2, H3; nhãn nút = kiểu hiện tại) | In đậm, In nghiêng, Gạch ngang, Mã trong dòng, Màu
  chữ, Tô nền (hai `ColorMenu` như cũ), `SymbolPicker`, `MathButton` | Danh sách chấm, Danh sách số, Trích dẫn, menu "Căn lề" (trái/giữa/phải) | Ảnh, menu "Chèn" (Video,
  Bảng, Khung ghi chú, Khối mã, Đường kẻ ngang, — , Nhúng nội dung ngoài với gate cũ) | khoảng trống | menu "⋯" (Chỉ số dưới, Chỉ số trên). Một hàng, không xuống
  dòng: dưới 900px `overflowX: auto` trong chính nó. Menu dùng MUI `Menu` (bàn phím được), mục có icon + chữ. Mọi lệnh cũ còn dùng được; trạng thái bật (B…) nền
  `action.selected`. i18n mới: `editor.toolbar.textStyle` "Kiểu chữ"/"Text style", `paragraph` "Đoạn văn"/"Paragraph", `align` "Căn lề"/"Align", `insert` "Chèn"/"Insert",
  `more` "Công cụ khác"/"More tools".
- [ ] Test: mỗi lệnh cũ vẫn gọi được (qua menu nếu đã gom) — kiểm qua trạng thái editor (ví dụ `editor.isActive("heading",{level:2})`) hoặc HTML đầu ra, không chỉ
      mock; `hideSaveBar` ẩn nút Lưu; `toolbarContainer` ⇒ toolbar nằm trong container; `onSaveStateChange` báo dirty/saving/savedAt/error; `saveRef.current()` trả
      true/false; không còn `LoadingOverlay` khi lưu tay. `BlockEditor.pin.test.tsx` xanh (chỉ sửa helper nếu cần).
- [ ] Đột biến: bỏ so phiên bản ⇒ test "gõ trong lúc lưu" đỏ. Commit `feat(editor): BlockEditor báo trạng thái lưu, toolbar gom nhóm một hàng`.

### Task 3: Mục lục — cờ khoá + bài trước/sau (OrcaRouter)

**Files:** `src/app/teach/components/author/outline.ts` (+ test). (page đã truyền `course.modules`, kiểm kiểu.)

```ts
// OutlineLesson / OutlineGroup / OutlineChapter thêm: locked: boolean
// buildCourseOutline nhận thêm (tuỳ chọn) trên module/section/lesson: hasPassword?, availableFrom?, availableUntil? (Date | string | null)
export function flattenOutline(chapters: OutlineChapter[]): OutlineLesson[]; // chương → nhóm → bài theo thứ tự
export function outlineNeighbors(
  chapters: OutlineChapter[],
  lessonId: string,
): { prev: OutlineLesson | null; next: OutlineLesson | null };
```

- [ ] Test: cờ khoá đúng cấp (module khoá ⇒ chương `locked`, bài không bị đánh dấu thừa); không có trường khoá ⇒ `false`; neighbors vượt ranh giới chương; bài đầu ⇒
      prev null; bài cuối ⇒ next null; id lạ ⇒ cả hai null. Commit `feat(teach): mục lục có cờ khoá và bài trước/sau`.

### Task 4: `LessonOutline` + `PrevNextLessons` (agy)

**Files:** Create `src/app/teach/components/author/LessonOutline.tsx`, `PrevNextLessons.tsx` (+ test). (`CourseOutlineRail.tsx` giữ tới Task 6 rồi xoá nếu hết chỗ dùng.)

- `LessonOutline({ courseId, courseTitle, chapters, currentLessonId, readiness: {ready,total} | null, onNavigate })`: theo spec §11.2 + mockup — đầu dính (link "Về trang
  khoá học" `/teach/courses/{courseId}`, tên khoá 2 dòng, thanh "x/y có nội dung"); chương gập được (chương chứa bài hiện tại mở sẵn); dòng "Chương N · K bài" + tên chương;
  tên nhóm khi có; bài một dòng (icon loại bài màu `--lh-lesson-*`, tên "…", chấm cảnh báo nếu `!hasContent`, `aria-current`); ổ khoá đúng cấp; "Thêm bài" (hành vi cũ của
  `CourseOutlineRail`) và "Thêm chương" dính đáy. Mọi link đi qua `onNavigate(href)` (để cảnh báo rời trang). Nhớ chương gập trong `localStorage` (try/catch).
- `PrevNextLessons({ courseId, prev, next, onNavigate })`: hai thẻ spec §11.8; null ⇒ "Về trang khoá học".
- [ ] Test hành vi (đủ các ý trên). Commit `feat(teach): mục lục soạn bài và lối bài trước/sau`.

### Task 5: `ModernDialog` mở rộng + `LessonConfigDialog` (agy)

**Files:** `src/components/ModernDialog/index.tsx` (+ test), Create `src/app/teach/components/lesson/LessonConfigDialog.tsx` (+ test).

- `ModernDialog` thêm `width?: number`, `height?: number`, `fullScreenBelow?: "sm" | "md"` (mặc định ⇒ hành vi cũ cho 72 chỗ đang dùng). Có width/height ⇒ paper
  `width: min(<width>px, 100% - 48px)`, `height: min(<height>px, 100% - 48px)`; dưới mốc ⇒ `fullScreen`.
- `LessonConfigDialog({ open, title, subtitle, sections, onClose, onSave, onDiscard, onDelete, dirty, saving })`:
  `sections: { id: string; label: string; icon: ReactNode; content: ReactNode; changed: boolean; hidden?: boolean }[]`. Bố cục spec §11.7: 780×640 (`fullScreenBelow="sm"`),
  cột trái 196px (mục đang xem nền giấy + viền), thân một cột cuộn chứa mọi mục; bấm mục ⇒ cuộn tới; cuộn tay ⇒ mục sáng theo (IntersectionObserver hoặc tính
  `offsetTop`); cuộn đáy ⇒ mục cuối sáng; chấm khi `changed`; dưới 600px cột trái thành hàng tab cuộn ngang. Chân: "Xoá bài học" (trái) | "Huỷ", "Lưu cấu hình"
  (không bao giờ disabled). Đóng (×, Huỷ, Esc, nền mờ) khi `dirty` ⇒ chân đổi thành dải "Có thay đổi chưa lưu." + "Tiếp tục sửa" + "Bỏ thay đổi" (gọi `onDiscard` rồi đóng).
  Mở ⇒ focus ô đầu tiên trong thân; đóng ⇒ focus về phần tử mở (truyền qua MUI `Dialog` restore). i18n mới cần thiết (vi + en).
- [ ] Test: ModernDialog mặc định không đổi DOM/props cũ; LessonConfigDialog đủ hành vi trên (không mock chính nó). Commit `feat(teach): hộp thoại cấu hình bài học có cột trái`.

### Task 6: `LessonEditor` thành bàn làm việc (agy)

**Files:** `src/app/teach/components/LessonEditor.tsx`, `src/app/teach/lessons/[id]/page.tsx` (truyền `readiness` dạng `{ready,total}` nếu cần), các test `LessonEditor*.test.tsx`,
Create `src/app/teach/@crumbs/lessons/[id]/page.tsx` (+ test), Delete `author/CourseAuthorBar.tsx` (+ test) và `author/CourseOutlineRail.tsx` (+ test) nếu hết chỗ dùng, i18n.

- Gốc: `AppPage variant="workbench"` thay `Box component="main"` (`:1876`). Lưới `280px minmax(0,1fr)` từ 1280px; 900–1279px mục lục là `Drawer` mở bằng nút đầu bài;
  dưới 900px như vậy + nút đầu bài chỉ icon (`aria-label` + tooltip). Ẩn/hiện mục lục nhớ `localStorage`.
- Đầu bài (spec §11.3): nút ẩn/hiện mục lục · ô icon loại bài · tên bài (h1 Bricolage 600 20px một dòng "…") + "Loại · Chương N · tên chương" · trạng thái lưu gộp ·
  nút Lưu · vạch · "Xem như học sinh" (đích hiện có) · "Cấu hình" (`aria-haspopup="dialog"`). Trạng thái gộp từ các `BlockEditor` (`onSaveStateChange`) + meta trên giấy
  - `dirty`; 4 trạng thái spec §11.6 (Đã lưu lúc HH:mm / Đang lưu… / Có thay đổi chưa lưu ⇒ Lưu thành nút chính / Lỗi ⇒ "Thử lại"). Lưu = gọi `saveRef` của từng BlockEditor
    bẩn + `saveMeta` nếu trường trên giấy (lời thoại audio) bẩn; từng phần độc lập.
- Khe toolbar ngay dưới đầu bài cho READING/DISCUSSION (`toolbarContainer`); các BlockEditor trên trang `hideSaveBar`.
- Vùng cuộn: nền `background.body`, giấy `maxWidth 960`, nền giấy, bo `--lh-radius-sm`, bóng nhẹ, padding 40/56px (16px dưới 600px); nội dung theo loại (§11.5): giữ đúng
  component hiện có; bỏ `maxWidth: 640`; QUIZ giữ `QuizEditor` nguyên; cuối giấy `AttachmentManager` rồi `PrevNextLessons` (từ `outlineNeighbors`, đi qua `requestLeave`).
- Thanh trạng thái 32px: số liệu theo loại giữ đúng nguồn biến hiện có (`wordCount`, `readingMinutes`, `imageCount`, `videoSeconds`/`videoProvider`, `quizStats`, …) + cảnh
  báo bài dài (`readingMinutes >= 30`, chữ `warning.dark`); phải: "Tự động lưu mỗi N giây" / "Tự động lưu đang tắt".
- Hộp thoại cấu hình: thay `ModernFormDrawer` (`:1065-1577`) bằng `LessonConfigDialog`, giữ nguyên nội dung từng mục (cùng trường, gợi ý, tooltip, gate). `changed` theo
  bảng spec §11.7: Cơ bản/Hoàn thành/Truy cập tính từ `changedFields` (`:567-629`) — map trường → mục; Chế độ thi và Tự động lưu không tính. `dirty` của dialog = các mục đó;
  `onDiscard` khôi phục đúng các trường đó về giá trị `lesson` (đã lưu), KHÔNG đụng lời thoại/URL. Lưu cấu hình gọi `saveMeta`; không bao giờ disabled: không bẩn ⇒ đóng;
  không hợp lệ ⇒ hiện lỗi dưới ô + cuộn tới mục đó.
- Bỏ: `CourseAuthorBar`, `ModernBreadcrumb`, `handlePublish`/`publishing`, h5 "Nội dung bài học", `StatStrip`, `ModernAlert` bài dài, Fab cuộn-lên nếu không còn nghĩa
  (vùng cuộn mới) — giữ nếu vẫn dùng được trong vùng cuộn.
- `@crumbs/lessons/[id]/page.tsx`: kiểm `admin || isCourseTeacher` qua khoá của bài TRƯỚC khi đọc tên; được ⇒ `[Khoá học → /teach/courses, <tên khoá> → /teach/courses/{id},
<tên bài>]`; không ⇒ `RailCrumb`. Không optional catch-all.
- Test cũ `LessonEditor*.test.tsx`: sửa LỐI MỞ (helper dùng chung `src/app/teach/components/lessonEditorTestUtils.ts`), giữ ý nghĩa assertion (D-393 mục 3); test về
  `CourseAuthorBar`/publish trên trang soạn bài chuyển thành test "không còn nút Công khai". `LessonEditor.pin.test.tsx` xanh (chỉ sửa helper).
- [ ] Test mới theo Review Focus 1–5 + đầu bài 4 trạng thái + mục lục/drawer + dialog thay drawer + crumbs (quyền). Đột biến: không gọi `saveMeta` khi lời thoại bẩn ⇒ đỏ;
      `onDiscard` khôi phục cả lời thoại ⇒ đỏ; bỏ kiểm quyền crumbs ⇒ đỏ.
- [ ] Commit `feat(teach): bàn soạn bài — mục lục, đầu bài, giấy, hộp thoại cấu hình, bài trước/sau`.

### Task 7: `GradingDesk` vào workbench + đường dẫn (agy, song song Task 6)

**Files:** `src/app/teach/components/grading/GradingDesk.tsx` (`:650`) (+ test), `src/app/teach/grading/[lessonId]/page.tsx` (nếu cần), Create
`src/app/teach/@crumbs/grading/[lessonId]/page.tsx` (+ test).

- `AppPage variant="workbench"` bọc; bên trong một `Box` cuộn (`flex:1, minHeight:0, overflowY:auto`) với padding trang (`CHROME.pagePad`); bỏ `maxWidth: 1400` và padding
  cũ; bố cục bên trong giữ nguyên. Crumbs: đọc bài → `requireClassroomAccess(courseId)` TRƯỚC khi trả tên; `[Hôm nay → /teach, <tên bài>]`; lỗi/không quyền ⇒ `RailCrumb`.
- [ ] Test: một `main[data-app-page="workbench"]`; không còn `maxWidth` 1400; crumbs quyền. Commit `feat(teach): bàn chấm vào khung workbench`.

### Task 8: Playwright (agy viết, controller chạy)

`e2e/layout/workspace-frame.spec.ts` thêm (lấy URL bài đầu tiên từ trang soạn khoá đầu tiên: `a[href^="/teach/lessons/"]`):

- 1440: `teach-rail` có `data-rail="collapsed"` trên trang soạn bài dù cookie `expanded`; giấy (đặt `data-testid="lesson-paper"`) rộng 960±1; bấm "Cấu hình" ⇒ hộp thoại rộng
  780±1; ẩn mục lục ⇒ giấy vẫn 960 (bị giới hạn max).
- 390: không cuộn ngang ở trang soạn bài và `/teach/grading/<id>` nếu giáo viên có bài chấm (lấy từ link "Chấm" ở `/teach`; không có thì `test.info().annotations` ghi rõ và bỏ
  phần chấm — KHÔNG throw vì dữ liệu chứ không phải tài khoản).
  Commit `test(layout): đo bàn soạn bài và bàn chấm`.

### Task 9: [Controller] cổng (chạy lại toàn bộ `src/app/teach` + `src/components`; toàn bộ vitest), build, `test:layout`, trình duyệt 1440 + 390 so `ban-soan-bai.html`

(bài đọc, video, audio, bài kiểm tra; hộp thoại mở; mục lục ẩn/hiện; drawer 1024px), đủ 4 vai, reviewer Opus 4 vai (tối đa 3 vòng), Decision Log D-452, memory.
