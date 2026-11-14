# Đợt 2c-2 "Lề vở": Soạn khoá

- **Ngày:** 2026-11-09
- **Trạng thái:** owner chốt 2 hướng (mục 3 #1, #6). Spec chờ owner duyệt.
- **Spec tổng:** `docs/superpowers/specs/2026-11-03-ui-revamp-le-vo-design.md` mục 6 (đợt 2).
- **Thiết kế:** board `Editor` — `public/artifacts/Soạn khoá học-html/Editor.dc.html`.
- **Nhánh:** `feat/le-vo-phase2-teacher-desk`, chồng tiếp trên 2c-1. Không merge.
- **Implementer:** OrcaRouter (D-440); không gọi được thì agy.

## 1. Mục tiêu

Khi soạn một bài, giáo viên thấy cả chương trình của khoá bên cạnh và nhảy sang bài khác bằng một cú bấm. Cả hai trang soạn
(trang khoá và trang bài) dùng chung một thanh trên nói rõ khoá đang ở trạng thái nào.

## 2. Hiện trạng đã đo

- Trang khoá `/teach/courses/[id]` → `CourseEditor.tsx` (3218 dòng). Đầu trang: breadcrumb (`:641-656`), nhãn `teach.builder.eyebrow`,
  tiêu đề + chip hiển thị + đường dẫn `/courses/<slug>`, nút "Công khai" chỉ chủ khoá (`:712-737`, `publish` gọi
  `PATCH /api/courses/[id] { visibility: "PUBLIC" }` ở `:578-581`). Dưới đó là thanh quản lí D-330 (Cài đặt, Tệp, menu, Xem trước).
  Cây chương trình kéo-thả: `SortableModuleCard`, `SortableSection`, `SortableLessonRow` (`:1897-2202`); thêm chương/bài qua
  `ModuleDialog`, `LessonDialog`.
- Trang bài `/teach/lessons/[id]` → `LessonEditor.tsx` (2100 dòng), dùng cho mọi loại bài. Đầu trang (`:858-936`): breadcrumb, tiêu đề bài
  + chip loại bài, nút "Chi tiết bài", nút "Xem trước". Rời trang khi còn thay đổi chưa lưu đi qua `requestLeave(href)`.
  Trang chỉ nạp bài + chương của nó, không nạp cây chương trình.
- Bài học **không có** trạng thái xuất bản riêng (`model Lesson` không có cột status). "Chưa có nội dung" đã tính sẵn bằng
  `getCourseReadiness` (chấm mờ trên trang khoá).
- Khối callout: `CalloutNode.tsx` (4 loại `tip|info|warning|note`, ô chọn hiện giá trị thô, không nhãn), `content/Callout.tsx` (nhãn
  tiếng Anh viết cứng), `renderDoc.tsx:214`. Server không lọc giá trị `type`.
- Chữ tay: biến `--lh-font-hand` (D-439).

## 3. Quyết định

| #   | Quyết định                                                                                                                                                                                                                                                                                                                                                       | Ai chốt         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| 1   | Giữ 2 trang. Trang bài thêm rail "Chương trình" bên trái; trang khoá giữ vai cài đặt + cây kéo-thả. Hai trang dùng chung thanh trên.                                                                                                                                                                                                                                | Owner           |
| 2   | **Thanh trên `CourseAuthorBar`** (theo board): nút "Khoá học" về `/teach/courses`; tên khoá + dòng phụ "<hiển thị>, N lớp đang học" (N = lớp `MANAGED` `ACTIVE`; N = 0 thì bỏ vế sau); "Cài đặt khoá"; "Xem như học sinh" (link xem trước sẵn có, tab mới); "Công khai khoá" chỉ khi khoá `DRAFT` và người xem là chủ khoá. Trên trang bài, mọi lối rời trang đi qua `requestLeave`. | Board           |
| 3   | "Cài đặt khoá": trang khoá mở ngăn cài đặt như nút "Cài đặt" hiện nay; trang bài là link về `/teach/courses/[id]`. Thanh quản lí D-330 dưới thanh trên giữ nguyên trừ nút "Xem trước" (đã lên thanh trên).                                                                                                                                                 | Người viết spec |
| 4   | **Rail `CourseOutlineRail`** trên trang bài: mỗi chương là một dòng lề (`Chương N` ở lề, tên + "M bài" ở phải); dưới đó tiêu đề nhóm (nếu có) và từng bài: số thứ tự trong chương ở lề, tên bài, nhãn loại bài; bài chưa có nội dung có nhãn "Chưa có nội dung" (board ghi "Bản nháp", nhưng bài học không có trạng thái xuất bản — mục 2). Bài đang mở in đậm, `aria-current="page"`. | Board + spec    |
| 5   | Rail có "Thêm bài" (cuối mỗi chương) và "Thêm chương" (đầu rail), là link tới trang khoá với `?add=lesson&module=<id>` / `?add=module`; `CourseEditor` đọc tham số này một lần khi mở và mở đúng hộp thoại sẵn có, rồi xoá tham số khỏi URL. Chỉ người có quyền sửa khoá thấy (mọi ai vào được trang bài đều có quyền này).                              | Board + spec    |
| 6   | **Lời nhắc trong lề** = loại callout thứ 5 `reminder`: chữ tay `--lh-font-hand`, viền và nền theo bảng màu `error` (bút đỏ), nhãn "Lời nhắc". Hiện ở cả trình soạn và trình học. Ô chọn loại callout hiện nhãn i18n cho cả 5 loại.                                                                                                                         | Owner           |
| 7   | Bố cục trang bài: từ `md` trở lên là hai cột (rail ~300px, nội dung co giãn); dưới `md` rail thành một khối thu gọn "Chương trình" phía trên nội dung, mặc định đóng. Rail không dùng `position: sticky` (bẫy D-392 / memory sticky).                                                                                                                         | Người viết spec |
| 8   | Trang khoá bỏ breadcrumb, nhãn `teach.builder.eyebrow` và khối tiêu đề cũ. Dòng đường dẫn `/courses/<slug>` vẫn hiện ngay dưới thanh trên, vì giáo viên dùng nó để chia sẻ.                                                                                                                                                                              | Người viết spec |

## 4. Không làm

- Không gộp hai trang, không đổi route, không đổi cây kéo-thả của trang khoá (chỉ đổi phần đầu trang).
- Không đổi thanh công cụ của trình soạn khối (board vẽ 6 nút chèn; thanh hiện tại có ~20 nút định dạng — bỏ bớt là mất tính năng).
- Không thêm trạng thái xuất bản cho bài học, không schema, không migration.
- Không i18n lại nhãn tiếng Anh viết cứng của 4 loại callout cũ trong `content/Callout.tsx` (nợ có sẵn, ghi Decision Log); chỉ nhãn của
  `reminder` và ô chọn loại đi qua i18n.
- Không đụng file chịu lực (`TeachShell`, `PlayerShell`, `LessonPane`, …).

## 5. Dữ liệu

- Trang bài nạp thêm: cây chương trình của khoá (chương → nhóm → bài: `id`, `title`, `type`, thứ tự), kết quả `getCourseReadiness` cho
  từng bài, số lớp `MANAGED` `ACTIVE`, `visibility`, và cờ "người xem là chủ khoá". Dùng lại `getCourseDetailById` +
  `getCourseReadiness` + `listClasses` như trang khoá đang làm, không viết truy vấn thứ hai cho cùng dữ liệu.
- "Công khai khoá" trên trang bài gọi đúng `PATCH /api/courses/[id] { visibility: "PUBLIC" }`; lỗi đi theo 3 tầng (403 ⇒ banner,
  500/mạng ⇒ toast); thành công ⇒ `router.refresh()`.

## 6. Test theo vai và chế độ

- Thanh trên: chủ khoá + khoá `DRAFT` ⇒ có "Công khai khoá"; co-teacher `ACCEPTED` hoặc admin không phải chủ ⇒ không có; khoá đã công
  khai ⇒ không có. Dòng phụ: 0 lớp ⇒ chỉ có nhãn hiển thị; 2 lớp ⇒ "…, 2 lớp đang học".
- Trang bài: co-teacher `PENDING` / học sinh ⇒ 404 (giữ luật hiện tại, có test). Rail đánh dấu đúng bài đang mở; bài thiếu nội dung có
  nhãn; bấm một bài khi còn thay đổi chưa lưu ⇒ hộp thoại rời trang hiện, không điều hướng ngay.
- `?add=lesson&module=<id>` mở hộp thoại thêm bài của đúng chương; `module` không tồn tại ⇒ không mở gì, không lỗi.
- Callout `reminder`: trình học (`renderDoc`) hiện nhãn "Lời nhắc" và phần tử nội dung dùng `var(--lh-font-hand)`; loại lạ vẫn rơi về
  `info`.

## 7. Tiêu chí xong

- Cổng: lint, typecheck, `test:i18n`, `test:input-labels`, `test:style-literals`, `test:new-files`, `npm test`, build exit 0.
- Controller mở trang khoá và trang bài trên trình duyệt thật (giáo viên) ở 1440px và 390px: không tràn ngang; rail điều hướng được;
  hộp thoại rời trang chặn khi có thay đổi chưa lưu.
- Review Opus 4 vai sạch hoặc chỉ còn lỗi nhỏ.
