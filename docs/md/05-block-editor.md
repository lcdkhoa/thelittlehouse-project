# 5. Trình soạn thảo nội dung (Block Editor — Tiptap)

> Nội dung bài học "Reading" được soạn bằng Tiptap v3 (block WYSIWYG), lưu dưới dạng JSON ProseMirror trong Cloudflare R2; Postgres chỉ giữ metadata của `Lesson` — không có cột nào chứa nội dung bài.

## Vai trò trong hệ thống

Đây là công cụ tác giả (authoring) chính dưới `/teach`, dùng cho lesson `type = READING`. Nó liên quan tới:

- **Cơ sở dữ liệu** (`01-co-so-du-lieu`) — `Lesson` chỉ lưu metadata (`type`, `completionRule`, `sortOrder`...), không lưu nội dung (`prisma/schema.prisma:439-479`).
- **Ghi danh học / Course player** (`04-ghi-danh-hoc`) — người học đọc lại đúng JSON này qua renderer `renderDoc` khi xem bài.
- **Phân quyền (RBAC)** (`03-phan-quyen-rbac`) — mọi thao tác đọc/ghi nội dung đều đi qua `requirePermission`/`getLessonGate`, không có route nào bỏ qua.
- **Gói cước & tính năng** (`06-goi-cuoc-va-tinh-nang`) — 2 tính năng authoring bị gate theo plan: `autosave` (boolean) và `quiz_import_docx` (boolean), khai báo tại `src/configs/features.ts:60-66`.
- **Cloudflare R2** — kho lưu blob JSON, dùng chung cơ chế client S3-compatible với module "learning" cũ.

## Model / Schema liên quan

Không có bảng riêng cho nội dung bài. Bảng `Lesson` (`prisma/schema.prisma:439`) chỉ có:

| Field                                                       | Ý nghĩa                                                                    |
| ----------------------------------------------------------- | -------------------------------------------------------------------------- |
| `type`                                                      | `READING \| VIDEO \| QUIZ \| DISCUSSION` — chỉ `READING` dùng Block Editor |
| `videoUrl`                                                  | Riêng cho lesson `VIDEO` — không liên quan Block Editor                    |
| `completionRule`/`completionThreshold`/`completionEnforced` | Quy tắc hoàn thành, không phải nội dung                                    |
| _(không có cột content)_                                    | Nội dung Reading nằm 100% ở R2                                             |

Nội dung thật nằm ở object storage, khoá xây dựng bởi `lessonContentKey(courseId, lessonId)` (`src/utils/lesson-content.ts:12-14`):

```
courses/<courseId>/lessons/<lessonId>.json
```

Giá trị JSON tại khoá đó là **ProseMirror Document** (chuẩn của Tiptap), ví dụ rút gọn:

```json
{
  "type": "doc",
  "content": [
    {
      "type": "paragraph",
      "content": [{ "type": "text", "text": "Xin chào", "marks": [{ "type": "bold" }] }]
    },
    {
      "type": "contentImage",
      "attrs": { "src": "...", "alt": "...", "width": 80, "align": "left" }
    },
    { "type": "mathInline", "attrs": { "latex": "x^2" } }
  ]
}
```

Schema các node/mark hợp lệ được định nghĩa trong `buildExtensions()` (`src/components/BlockEditor/extensions/index.ts:21-48`): `StarterKit` (heading h1-h3, bold/italic/strike, list, blockquote, code, hr...), `TextAlign`, `TableKit`, marks `TextStyle`/`Color`/`Highlight`/`Subscript`/`Superscript`, node tuỳ biến `CalloutNode`, `ImageNode` (node type `contentImage`), `VideoNode`, `MathInline`/`MathBlock` (node `MathNode.tsx`).

`DiscussionMessage.imageUrl` (String?, nullable) là ngoại lệ nhỏ liên quan — ảnh đính kèm thảo luận không đi qua Block Editor, xem phần "Rủi ro".

## Luồng xử lý chính

### Luồng đọc/ghi nội dung (teacher soạn bài)

```mermaid
sequenceDiagram
    participant UI as LessonEditor (client)
    participant BE as BlockEditor.tsx
    participant API as /api/lessons/[id]/content
    participant Auth as auth.ts + course-access.ts
    participant R2 as Cloudflare R2

    UI->>BE: mount với lessonId
    BE->>API: GET /api/lessons/{id}/content
    API->>Auth: getAuthContext + getLessonGate(id, user)
    Auth-->>API: canView / lock / courseId
    API->>R2: readLessonContent(courseId, lessonId)
    R2-->>API: JSON hoặc null
    API-->>BE: { content }
    BE->>BE: editor.commands.setContent(content)

    Note over BE: Giáo viên gõ nội dung → editor "update" event
    BE->>BE: setDirty(true) + đặt lại debounce timer (nếu autosave bật)
    BE->>API: PUT /api/lessons/{id}/content { content: editor.getJSON() }
    API->>Auth: getLessonContext(id) + requirePermission("update","lesson",{ownerId})
    Auth-->>API: OK (chủ sở hữu hoặc admin)
    API->>R2: writeLessonContent(courseId, lessonId, content)
    R2-->>API: 200
    API-->>BE: { ok: true }
    BE->>BE: setDirty(false), setSavedAt(now)
```

Các bước, kèm file:dòng xử lý:

1. `LessonEditor.tsx` render `<BlockEditor lessonId=... autosaveEnabled=... />` (`src/app/teach/components/LessonEditor.tsx:1027`).
2. `BlockEditor` khởi tạo Tiptap qua `useEditor({ extensions: buildExtensions(...), immediatelyRender: false })` (`src/components/BlockEditor/BlockEditor.tsx:62-66`) — `immediatelyRender: false` bắt buộc để tương thích Next SSR.
3. Load nội dung: `GET /api/lessons/[id]/content` (`src/components/BlockEditor/BlockEditor.tsx:74-77`) → route `src/app/api/lessons/[id]/content/route.ts:16-30` gọi `getAuthContext` + `getLessonGate(id, ctx.user)` (`src/lib/course-access.ts:139`) để tính `canView`/khoá module, rồi `readLessonContent(gate.courseId, id)` (`src/utils/lesson-content.ts:16-27`) đọc file JSON từ R2 qua `getObjectText` và `JSON.parse`.
4. Ghi nội dung: nút Save hoặc autosave gọi `save()` (`src/components/BlockEditor/BlockEditor.tsx:112-133`) → `PUT /api/lessons/[id]/content` → route (`src/app/api/lessons/[id]/content/route.ts:34-48`) gọi `getLessonContext(id)` (`src/lib/course-access.ts:75-97`) lấy `ownerId`, sau đó `requirePermission(req, "update", "lesson", { ownerId })` (RBAC — xem `03-phan-quyen-rbac.html`), parse `content` qua `lessonContentSchema` (zod, `src/lib/validation.ts`), rồi `writeLessonContent(courseId, id, content)` (`src/utils/lesson-content.ts:29-42`) ghi đè object JSON bằng `PutObjectCommand`.
5. R2 client là singleton `getR2Client()` (`src/utils/cloudflare-bucket.ts:65-78`) — credential S3-compatible được **derive** từ Cloudflare API token: `accessKeyId = CLOUDFLARE_R2_ACCESS_KEY_ID`, `secretAccessKey = sha256(CLOUDFLARE_API_TOKEN)` nếu không có secret tường minh (`src/utils/cloudflare-bucket.ts:49-60`).

### Autosave (debounce)

6. Mỗi lần editor bắn sự kiện `update`, handler tại `src/components/BlockEditor/BlockEditor.tsx:139-156` set `dirty = true`, rồi nếu `ready.current` (đã load xong nội dung ban đầu) và `enabledRef.current` (tính năng autosave đang bật cho user này) là true thì reset một `setTimeout` gọi `saveRef.current(true)` (silent save, không hiện overlay/toast) sau `clampInterval(intervalSec)` giây.
7. `autosaveEnabled`/`autosaveIntervalSec` do `LessonEditor.tsx:166-181` tính: `canAutosave` từ `useFeature(FEATURES.AUTOSAVE)` (gate theo gói cước — xem `06-goi-cuoc-va-tinh-nang.html`), nhân với preference cá nhân đọc/ghi `localStorage` qua `readAutosavePref()`/`writeAutosavePref()` (`src/lib/autosave-pref.ts:26-44`, khoá `autosave_enabled`/`autosave_interval_sec`, khoảng hợp lệ 3–900 giây).
8. Ctrl+S cũng gọi `save(false)` (non-silent) nếu đang `dirty` và không `saving`/`loading` (`src/components/BlockEditor/BlockEditor.tsx:164-178`).

### Import quiz từ file .docx

```mermaid
flowchart TD
    A["Teacher chọn file .docx trong QuizEditor"] --> B["POST /api/lessons/[id]/quiz/import-docx\n(multipart/form-data)"]
    B --> C["withFeature(FEATURES.QUIZ_IMPORT_DOCX, handler)"]
    C -->|"plan không có quyền"| D["402/403 FEATURE_LOCKED\n(UpgradeForm/openUpgrade)"]
    C -->|"OK"| E["getLessonContext + requirePermission('update','quiz',{ownerId})"]
    E --> F["Validate: size <= 5MB, đuôi .docx,\nmagic bytes PK\\x03\\x04 (ZIP)"]
    F --> G["parseDocxQuiz(buffer)"]
    G --> H["Trả về { questions, warnings } — CHƯA lưu DB"]
    H --> I["Teacher xem lại trong QuizEditor,\nbấm Save → PUT .../quiz để persist"]
```

9. UI: `QuizEditor.tsx` đọc gate `useFeature(FEATURES.QUIZ_IMPORT_DOCX)` (`src/app/teach/components/QuizEditor.tsx:822`); nếu không được phép thì nút mở `openUpgrade(FEATURES.QUIZ_IMPORT_DOCX)` (`:1305`) thay vì gọi API.
10. Route `POST /api/lessons/[id]/quiz/import-docx` (`src/app/api/lessons/[id]/quiz/import-docx/route.ts:25-70`) được bọc bởi `withFeature(FEATURES.QUIZ_IMPORT_DOCX, ...)` — chặn gói không đủ quyền trước khi chạm DB/parse file; bên trong vẫn có `requirePermission(req, "update", "quiz", { ownerId })` (double-check RBAC, không chỉ dựa vào feature gate).
11. Validate phòng thủ theo thứ tự: rỗng → quá 5MB → đuôi file `.docx` + MIME → **magic bytes** `PK\x03\x04` (ZIP container) — không tin MIME client khai báo (`route.ts:38-54`).
12. `parseDocxQuiz(buffer)` (`src/lib/docx-quiz-parser.ts`) parse nội dung thành câu hỏi/đáp án; route **không ghi DB** — trả JSON để giáo viên xem lại trong editor rồi tự bấm lưu qua route quiz PUT hiện có (`route.ts:21-23,68`).

### Upload ảnh trong editor

13. Toolbar → nút ảnh mở `ImagePickerDialog` (`src/components/Media/`) → upload lên Cloudinary qua `POST /api/media/upload-image` (`src/app/api/media/upload-image/route.ts:19-52`, RBAC chặn `role === "student"`, giới hạn 5MB) → chèn node `contentImage` với `src`/`alt`/`caption`.
14. Ảnh không đi qua R2 — R2 chỉ giữ JSON tài liệu; ảnh thật nằm trên Cloudinary, node ProseMirror chỉ lưu URL.

## Điểm vào API / route liên quan

| Method | Path                                 | File                                                    | Mô tả                                                                                      |
| ------ | ------------------------------------ | ------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| GET    | `/api/lessons/[id]/content`          | `src/app/api/lessons/[id]/content/route.ts:16`          | Đọc JSON nội dung từ R2, gate theo `getLessonGate` (draft/khoá module chỉ owner/admin xem) |
| PUT    | `/api/lessons/[id]/content`          | `src/app/api/lessons/[id]/content/route.ts:34`          | Ghi đè JSON nội dung, chỉ owner/admin (`requirePermission`)                                |
| POST   | `/api/lessons/[id]/quiz/import-docx` | `src/app/api/lessons/[id]/quiz/import-docx/route.ts:25` | Parse file .docx thành quiz draft, gate `FEATURES.QUIZ_IMPORT_DOCX`, không tự lưu DB       |
| POST   | `/api/media/upload-image`            | `src/app/api/media/upload-image/route.ts:19`            | Upload ảnh chèn vào block editor lên Cloudinary, chặn role `student`                       |
| POST   | `/api/discussion/upload-image`       | (xem `docs/editor-rich-content.md` Phase D)             | Ảnh đính kèm thảo luận (khác luồng, không dùng Block Editor)                               |

## Best practice đã áp dụng

- **Tách metadata (Postgres) khỏi blob nội dung (R2)** — DB quan hệ giữ nhỏ/nhanh cho truy vấn (liệt kê lesson, sắp xếp, tiến độ...), object storage rẻ và scale tốt cho JSON có thể vài trăm KB/bài (`src/utils/lesson-content.ts:5-9`). DB là nguồn sự thật cho "lesson này tồn tại", R2 là nguồn sự thật cho "nội dung lesson là gì".
- **Dùng chuẩn ProseMirror JSON thay vì tự chế format** — `editor.getJSON()`/`setContent()` là API chuẩn Tiptap, có thể mở rộng thêm node (toán học, bảng, video) chỉ bằng cách đăng ký `Node` mới, không cần viết parser riêng.
- **Renderer và editor dùng chung schema + component hiển thị** (`src/components/content/`) — một transform áp trong editor (xoay ảnh, wrap text) hiển thị y hệt ở player, tránh lệch giao diện giữa "lúc soạn" và "lúc học".
- **Silent autosave không có overlay/toast** (`silent` flag trong `save()`) — tránh làm phiền người dùng khi gõ liên tục, chỉ hiển thị trạng thái qua `SaveStatus`.
- **`ready.current` chặn autosave chạy trước khi load xong nội dung ban đầu** — nếu không có cờ này, `setContent()` lúc load sẽ tự kích hoạt autosave và ghi đè nội dung rỗng/cũ lên R2.
- **Validate file .docx bằng magic bytes, không tin MIME/đuôi file** — chặn file giả mạo đổi tên/MIME (`import-docx/route.ts:41-54`).
- **Import docx là bước "preview" tách khỏi "persist"** — route trả JSON để giáo viên review trước, không tự ghi DB, giảm rủi ro import sai làm hỏng quiz đang có.
- **Double-gate: feature check (`withFeature`) + RBAC (`requirePermission`) độc lập nhau** — feature gate quyết định "gói cước có được dùng tính năng", RBAC quyết định "user có quyền sửa lesson/quiz này"; thiếu một trong hai đều chặn.
- **Credential R2 derive từ 1 token duy nhất** (`sha256(CLOUDFLARE_API_TOKEN)`) — giảm số secret cần quản lý khi chỉ có Cloudflare API token, vẫn hỗ trợ secret tường minh nếu cần.

## Rủi ro / lưu ý khi mở rộng hoặc tự xây lại

- **Renderer parity là bắt buộc, không tự động kiểm tra.** Thêm node/mark mới vào `extensions/index.ts` mà quên thêm case tương ứng trong `render/renderDoc.tsx` → nội dung **âm thầm biến mất** ở player (không lỗi, không cảnh báo). Đây là rủi ro lớn nhất khi mở rộng — không có test nào canh việc này (`docs/BLOCK_EDITOR.md` mục "Adding a new node type").
- **Xoá `Lesson` trong DB không tự xoá file JSON trên R2.** Cascade từ `Module`/`Course` xoá hàng loạt lesson chỉ xoá metadata; blob R2 mồ côi trừ khi code gọi rõ `deleteLessonContent()` (`src/utils/lesson-content.ts:44-46`) — kiểm tra route xoá lesson/module/course có gọi hàm này trước khi coi là "xoá sạch".
- **Autosave mất dữ liệu khi mất mạng giữa chừng.** `save(true)` chỉ set lỗi vào state `error`, không có hàng đợi/retry hay lưu cục bộ (không có offline queue, không dùng `navigator.sendBeacon` khi đóng tab) — nếu mất mạng đúng lúc autosave bắn, thay đổi sau lần lưu thành công gần nhất có thể mất nếu người dùng đóng trang trước khi mạng khôi phục và tự bấm lưu lại.
- **Race điều kiện ghi đè khi 2 tab/2 người cùng sửa 1 lesson.** `PUT` không có optimistic lock (không so `updatedAt`/ETag) — ai bấm lưu sau cùng thắng, tab kia mất thay đổi mà không có cảnh báo conflict.
- **`quiz_import_docx` chỉ preview, giáo viên vẫn phải tự bấm lưu quiz** — nếu build UI mới cho luồng này, đừng quên bước xác nhận/lưu thủ công; API import không có side-effect ghi DB.
- **Rich-content epic (toán/ký hiệu/màu) đã code xong Phase A–D theo `docs/editor-rich-content.md` (cập nhật 2026-06-29)**, nhưng migration Phase D (`DiscussionMessage.imageUrl`, `prisma/migrations/20260628010000_add_discussion_image/`) **đã viết nhưng chưa chắc đã áp dụng vào DB thật** — tài liệu gốc ghi rõ "chưa apply" tại thời điểm viết; trước khi dựa vào tính năng ảnh đính kèm thảo luận, xác nhận migration đã chạy (`npm run db:migrate:deploy` hoặc kiểm tra `prisma migrate status`). Phase E (vẽ cấu trúc hoá học kiểu ChemDraw) **chưa làm, chỉ là kế hoạch bị hoãn** — đừng giả định đã có.
- **Màu chữ/highlight giới hạn theo allowlist `ALLOWED_COLOR_VALUES`** (`src/components/BlockEditor/render/renderDoc.tsx:7,61-77`) — nếu một tài liệu cũ hoặc dữ liệu nhập tay chứa giá trị màu ngoài danh sách, `renderDoc` **bỏ qua mark đó im lặng** (không lỗi, không màu) thay vì hiển thị hex tuỳ ý — cố ý để tránh phá theme dark mode, nhưng dễ gây thắc mắc "sao màu tôi chọn không hiện".
- **KaTeX chạy `trust: false`** — công thức LaTeX không thể nhúng lệnh nguy hiểm (`\href`, `\includegraphics`), nhưng cũng đồng nghĩa một số lệnh LaTeX hợp lệ về mặt toán học sẽ bị chặn nếu chúng nằm trong danh sách "trust-required" của KaTeX.
- **`immediatelyRender: false` là bắt buộc cho Next SSR** — bỏ dòng này khi refactor `useEditor` dễ gây lỗi hydration mismatch giữa server và client.

## Tham chiếu chéo

- `docs/html/00-tong-quan.html` — mục lục toàn bộ blueprint.
- `docs/html/01-co-so-du-lieu.html` — vì sao `Lesson` không có cột content, model đầy đủ.
- `docs/html/03-phan-quyen-rbac.html` — chi tiết `requirePermission`, action `update` trên resource `lesson`/`quiz`.
- `docs/html/06-goi-cuoc-va-tinh-nang.html` — cách `FEATURES.AUTOSAVE`/`FEATURES.QUIZ_IMPORT_DOCX` được resolve theo plan, `useFeature`/`withFeature`.
- `docs/BLOCK_EDITOR.md` — tài liệu gốc chi tiết toolbar, floating image menu, checklist thêm node mới.
- `docs/editor-rich-content.md` — spec đầy đủ epic rich-content (toán/ký hiệu/màu), decision log D-89/A1-A5/B1, trạng thái từng phase.
- `docs/learning-platform-redesign.md` §3 — kiến trúc authoring tổng thể, Decision Log D-03/D-08/D-90.
