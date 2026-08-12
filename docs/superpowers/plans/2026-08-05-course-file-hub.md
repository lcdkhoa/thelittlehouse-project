# Trung tâm tệp của khoá & panel tệp bài học — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: dùng `superpowers:executing-plans` để thi hành plan
> này theo từng task (Inline Execution). **KHÔNG dùng `subagent-driven-development`** — `CLAUDE.md`
> §Conventions cấm. Các step dùng checkbox (`- [ ]`) để theo dõi.

**Goal:** Nâng phần quản lí tệp đính kèm (D-329) từ "một vùng thả + danh sách phẳng" lên: panel
trong trình soạn bài có 2 thẻ phạm vi + tải về + đổi tên + xác nhận xoá tại dòng, và một **Trung tâm
tệp** cấp khoá (ngăn kéo 840px) xem được toàn bộ tệp theo cây chương→bài hoặc dạng lưới, chọn nhiều,
đổi phạm vi, xoá hàng loạt.

**Architecture:** Không có bảng DB mới — `LessonAttachment` (D-329) đã đủ. Mở rộng `PATCH
/api/attachments/[id]` để nhận `sortOrder` + `lessonId`, thêm `POST /api/attachments/bulk` cho thao
tác hàng loạt, và thêm cờ `?withStorage=1` vào GET danh sách để Hub lấy được dung lượng **của chủ
khoá**. Ba UI (panel bài, Hub, danh sách học sinh) dùng chung một module hiển thị
`src/lib/attachment-display.ts`.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9, Prisma 7 + PostgreSQL, Vitest + RTL.

## Global Constraints

- **KHÔNG BỊA CODE.** Mọi khẳng định về hành vi phải dựa trên thứ đọc tận mắt trong repo.
- **Không bao giờ lộ `r2Key` ra client.** DTO hiện có (`src/app/api/courses/[id]/attachments/route.ts:16-25`)
  cố ý không chứa nó; giữ nguyên nguyên tắc đó ở mọi route mới.
- **Không dùng public R2 domain.** Mọi lượt tải đi qua `/api/attachments/<id>/download`.
- **Gate resolve trên tier của course OWNER** (D-219): client dùng `useOwnerLimit` từ
  `OwnerEntitlementContext`, **không** `useFeature`/`useLimit` của actor.
- **Admin bypass** mọi tier check và ownership check.
- **Mọi chữ người dùng thấy phải có i18n cả `vi` và `en`.**
- **Báo lỗi form 3 tầng:** lỗi thuộc một ô ⇒ viền đỏ + helper text (không toast); nghiệp vụ không
  thuộc ô nào ⇒ `ModernAlert severity="error"`; 500/mất mạng ⇒ toast. Server trả **key i18n**.
  Client **không được** vứt body lỗi.
- **Reuse component sẵn có:** `ModernDropzone`, `ModernField`, `ModernAlert`, `ModernButton`,
  `ModernDialog`, `ModernFormDrawer`, `ModernTabs`, `useFormErrors`. Cần sửa component dùng chung ⇒
  **hỏi owner trước**.
- **Test đủ 4 vai (D-213):** `student` / `teacher` (owner) / **co-teacher ACCEPTED** / `admin`.
- **Ngưỡng test:** ~70% trên code mới. File mới trong `src/lib/`, `src/app/api/**` ⇒ **phải** có
  `.test.ts`. Component có logic ⇒ **phải** có `.test.tsx`. Bug fix ⇒ test đỏ TRƯỚC.
- **Prettier:** chỉ `npx prettier --write <file đã sửa>`. **KHÔNG** `npm run format`.
- **Commit:** author `lcdkhoa <lcdkhoa@hotmail.com>`, **KHÔNG** trailer `Co-Authored-By:`.

## Nền đã có (D-329) — đọc trước khi bắt đầu

| Thứ                      | Ở đâu                                                       | Ghi chú                                                                                     |
| ------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Model `LessonAttachment` | `prisma/schema.prisma:854`                                  | `lessonId == null` ⇒ tệp cấp khoá                                                           |
| DTO + GET/POST danh sách | `src/app/api/courses/[id]/attachments/route.ts`             | GET **đã** hỗ trợ: không truyền `lessonId` ⇒ trả cả khoá; `?lessonId=course` ⇒ chỉ cấp khoá |
| PATCH đổi tên + DELETE   | `src/app/api/attachments/[id]/route.ts`                     | PATCH hiện **chỉ** nhận `name`                                                              |
| Presign PUT / GET        | `src/utils/attachment-content.ts`                           |                                                                                             |
| Allowlist MIME           | `src/lib/attachment-mime.ts`                                |                                                                                             |
| Panel hiện tại           | `src/app/teach/components/AttachmentManager.tsx` (223 dòng) | dropzone + list phẳng + `window.confirm`                                                    |
| Danh sách học sinh       | `src/app/courses/components/AttachmentList.tsx` (106 dòng)  | có `formatSize` cục bộ                                                                      |
| Quota                    | `src/lib/media-storage.ts`                                  | `usedBytesForOwner` **đã** cộng attachment                                                  |

**GET danh sách đã trả cả khoá trong một lượt** — Hub **không** cần route mới cho việc đó.

## File Structure

**Tạo mới**

| File                                              | Trách nhiệm                                               |
| ------------------------------------------------- | --------------------------------------------------------- |
| `src/lib/attachment-display.ts`                   | Nhãn loại tệp + tông màu + `formatSize` — dùng chung 3 UI |
| `src/lib/attachment-display.test.ts`              | Test cho trên                                             |
| `src/app/api/attachments/bulk/route.ts`           | POST xoá / đổi phạm vi nhiều tệp                          |
| `src/app/api/attachments/bulk/route.test.ts`      | Test cho trên                                             |
| `src/app/teach/components/CourseFileHub.tsx`      | Trung tâm tệp: cây + lưới + chọn nhiều                    |
| `src/app/teach/components/CourseFileHub.test.tsx` | Test cho trên                                             |

**Sửa**

| File                                             | Sửa gì                                       |
| ------------------------------------------------ | -------------------------------------------- |
| `src/lib/usage-metering.ts`                      | **Bug:** dung lượng phải cộng cả attachment  |
| `src/app/api/attachments/[id]/route.ts`          | PATCH nhận thêm `sortOrder` + `lessonId`     |
| `src/app/api/courses/[id]/attachments/route.ts`  | GET nhận `?withStorage=1`                    |
| `src/app/teach/components/AttachmentManager.tsx` | 2 thẻ phạm vi, tải về, đổi tên, xoá tại dòng |
| `src/app/courses/components/AttachmentList.tsx`  | Dùng `attachment-display`; trạng thái khoá   |
| `src/app/teach/components/CourseEditor.tsx`      | Drawer tệp → `CourseFileHub`, `width={840}`  |
| `src/i18n/messages/vi.ts`, `en.ts`               | Chuỗi mới                                    |
| `docs/changelogs.html`                           | Entry D-331                                  |

---

### Task 1: BUG — trang Mức sử dụng không đếm tệp đính kèm

**Files:**

- Modify: `src/lib/usage-metering.ts:85`
- Test: `src/lib/usage-metering.test.ts`

**Bug:** `getUsageSummary` tính dung lượng bằng `prisma.mediaAsset.aggregate(...)` trực tiếp, trong
khi cổng chặn upload (`assertStorageWithin` → `usedBytesForOwner`, `src/lib/media-storage.ts:15`)
cộng **cả** `mediaAsset` **lẫn** `lessonAttachment` từ D-329. Hệ quả: giáo viên thấy "54/200 MB" ở
trang Mức sử dụng nhưng bị chặn upload vì thực tế đã dùng 96,5 MB — con số hiển thị nói dối.

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/lib/usage-metering.test.ts` (giữ khuôn mock sẵn có của file; bổ sung
`lessonAttachment.aggregate` vào mock prisma nếu chưa có):

```ts
it("dung lượng hiển thị phải khớp cổng chặn upload — cộng cả tệp đính kèm", async () => {
  // 50 MB media + 50 MB attachment = 100 MB, không phải 50.
  asMock(prisma.mediaAsset.aggregate).mockResolvedValue({
    _sum: { sizeBytes: 50 * 1024 * 1024 },
  });
  asMock(prisma.lessonAttachment.aggregate).mockResolvedValue({
    _sum: { sizeBytes: 50 * 1024 * 1024 },
  });
  const summary = await getUsageSummary("owner-1");
  expect(summary.storageMb.used).toBe(100);
});
```

> **Cần đọc trước:** phần đầu `src/lib/usage-metering.test.ts` để biết tên helper mock (`asMock`?)
> và cách mock `@/lib/prisma`. Nếu file test chưa mock `mediaAsset.aggregate`, thêm vào mock chung
> chứ đừng dựng mock thứ hai.

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/lib/usage-metering.test.ts`
Expected: FAIL — nhận 50, mong 100 (hoặc `prisma.lessonAttachment is undefined`).

- [ ] **Step 3: Sửa**

Trong `src/lib/usage-metering.ts`, thêm import:

```ts
import { usedBytesForOwner } from "@/lib/media-storage";
```

Trong `getUsageSummary`, thay phần tử thứ 3 của `Promise.all` (dòng 85) — bỏ
`prisma.mediaAsset.aggregate({ where: { ownerId }, _sum: { sizeBytes: true } })`, thay bằng
`usedBytesForOwner(ownerId)`; đổi tên biến nhận từ `storageAgg` thành `storageBytes`, rồi sửa dòng
tính `usedMb`:

```ts
// Dùng usedBytesForOwner (KHÔNG tự aggregate mediaAsset) để con số hiển thị
// luôn khớp với cổng chặn upload — assertStorageWithin cũng gọi đúng hàm này.
// Trước D-331 chỗ này chỉ cộng mediaAsset, nên từ khi có tệp đính kèm (D-329)
// trang Mức sử dụng báo thiếu và giáo viên bị chặn upload ở một con số khác
// với con số họ nhìn thấy.
const usedMb = storageBytes / (1024 * 1024);
```

- [ ] **Step 4: Chạy test, xác nhận XANH**

Run: `npx vitest run src/lib/usage-metering.test.ts src/lib/media-storage.test.ts`
Expected: PASS cả hai.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/usage-metering.ts src/lib/usage-metering.test.ts
git add src/lib/usage-metering.ts src/lib/usage-metering.test.ts
git commit -m "fix(usage): dung luong hien thi cong ca tep dinh kem (D-331)"
```

---

### Task 2: Chuỗi i18n

**Files:**

- Modify: `src/i18n/messages/vi.ts` (khối `teach.attachments`, ~dòng 1497)
- Modify: `src/i18n/messages/en.ts` (khối `teach.attachments`, ~dòng 1498)

**Làm trước các task UI** để test UI có chuỗi thật mà assert.

Các khoá `common.*` đã có sẵn và **phải tái sử dụng**, đừng tạo bản sao: `common.delete`,
`common.close` (đã thấy dùng trong `AttachmentManager.tsx:213` và `CourseEditor.tsx:1258`). Nếu
`common.cancel` / `common.save` / `common.search` chưa có thì thêm khoá riêng trong
`teach.attachments` thay vì đụng vào `common`.

- [ ] **Step 1: Bổ sung khối vi**

Trong `src/i18n/messages/vi.ts`, **thêm vào bên trong** khối `attachments: {` của `teach` (khối bắt
đầu ~dòng 1497, sau `uploadFailed`):

```ts
      tabLesson: "Tệp của bài này",
      tabCourse: "Tệp của khoá học",
      courseReadonly:
        "Những tệp này hiện ở mọi bài của khoá. Sửa chúng trong Trung tâm tệp để tránh đổi nhầm phạm vi.",
      openHub: "Trung tâm tệp",
      download: "Tải về",
      rename: "Đổi tên",
      renameSave: "Lưu",
      renameCancel: "Huỷ",
      deleteAsk: "Xoá tệp này?",
      deleteYes: "Xoá",
      deleteNo: "Giữ lại",
      hubTitle: "Tệp của khoá học",
      hubSubtitle: "{count} tệp · cập nhật gần nhất {date}",
      viewTree: "Theo bài",
      viewGrid: "Tất cả",
      search: "Tìm theo tên tệp",
      courseScopeTitle: "Tệp chung của khoá",
      courseScopeHint: "Đề cương, lịch trình, tài liệu tra cứu — thứ học sinh cần ở bất kỳ bài nào.",
      shownInAll: "Hiện ở cả {count} bài",
      addFile: "Thêm tệp",
      moduleNoFiles: "Chưa có tệp",
      fileCount: "{count} tệp",
      selectedCount: "{count} tệp đang chọn",
      move: "Đổi phạm vi",
      moveTitle: "Chuyển {count} tệp sang",
      moveToCourse: "Cả khoá học",
      moveToCourseEffect: "Sẽ hiện ở cả {count} bài",
      moveToLesson: "Một bài khác…",
      moveConfirm: "Chuyển",
      moveDone: "Đã chuyển {count} tệp.",
      clearSelection: "Bỏ chọn",
      deleteManyTitle: "Xoá {count} tệp?",
      deleteManyBody:
        "Học sinh sẽ không tải về được nữa. Không khôi phục được — muốn có lại thì phải tải lên từ đầu.",
      deleteManyTotal: "Tổng {size}",
      deleteManyConfirm: "Xoá {count} tệp",
      storageUsed: "Dung lượng đã dùng",
      storageMedia: "Video & ảnh {size}",
      storageFiles: "Tệp đính kèm {size}",
      bulkFailed: "Không thực hiện được thao tác. Hãy thử lại.",
```

Và trong khối `courses.notes.*` (grep `filesEmpty` để tìm đúng chỗ) thêm:

```ts
      filesLocked: "Tệp của chương sẽ xuất hiện khi chương được mở theo lịch.",
```

- [ ] **Step 2: Bổ sung khối en**

`src/i18n/messages/en.ts`, cùng vị trí trong `teach.attachments`:

```ts
      tabLesson: "This lesson's files",
      tabCourse: "Course files",
      courseReadonly:
        "These appear in every lesson. Edit them in the file hub so you don't change scope by accident.",
      openHub: "File hub",
      download: "Download",
      rename: "Rename",
      renameSave: "Save",
      renameCancel: "Cancel",
      deleteAsk: "Delete this file?",
      deleteYes: "Delete",
      deleteNo: "Keep",
      hubTitle: "Course files",
      hubSubtitle: "{count} files · last updated {date}",
      viewTree: "By lesson",
      viewGrid: "All",
      search: "Search by file name",
      courseScopeTitle: "Shared course files",
      courseScopeHint: "Syllabus, schedule, reference material — what students need in any lesson.",
      shownInAll: "Shown in all {count} lessons",
      addFile: "Add file",
      moduleNoFiles: "No files",
      fileCount: "{count} files",
      selectedCount: "{count} files selected",
      move: "Change scope",
      moveTitle: "Move {count} files to",
      moveToCourse: "The whole course",
      moveToCourseEffect: "Will appear in all {count} lessons",
      moveToLesson: "Another lesson…",
      moveConfirm: "Move",
      moveDone: "Moved {count} files.",
      clearSelection: "Clear selection",
      deleteManyTitle: "Delete {count} files?",
      deleteManyBody:
        "Students will no longer be able to download them. This cannot be undone — you would have to upload them again.",
      deleteManyTotal: "{size} total",
      deleteManyConfirm: "Delete {count} files",
      storageUsed: "Storage used",
      storageMedia: "Video & images {size}",
      storageFiles: "Attachments {size}",
      bulkFailed: "That action failed. Please try again.",
```

Và trong `courses.notes.*`:

```ts
      filesLocked: "Files for this section appear once it unlocks on schedule.",
```

- [ ] **Step 3: Xác nhận**

Run: `npx vitest run src/i18n`
Expected: PASS — hai khối phải có **cùng bộ khoá**.

- [ ] **Step 4: Commit**

```bash
npx prettier --write src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(attachments): chuoi i18n vi+en cho trung tam tep (D-331)"
```

---

### Task 3: Module hiển thị dùng chung `attachment-display.ts`

**Files:**

- Create: `src/lib/attachment-display.ts`
- Test: `src/lib/attachment-display.test.ts`
- Modify: `src/app/courses/components/AttachmentList.tsx` (bỏ `formatSize` cục bộ, import từ lib)

**Interfaces:**

- Produces:
  - `attachmentLabel(mime: string, fileName: string): string` — nhãn ngắn in trên thẻ ("PDF",
    "DOCX", "ZIP"), viết hoa, tối đa 4 ký tự.
  - `attachmentTone(mime: string): AttachmentTone` với
    `type AttachmentTone = "pdf" | "doc" | "sheet" | "slides" | "archive" | "image" | "plain"`.
  - `formatSize(bytes: number, t: Translator): string` — chuyển nguyên từ
    `AttachmentList.tsx:101-106`, giữ y hệt hành vi.

**Vì sao tách ra:** ba UI (panel bài, Hub, danh sách học sinh) đều cần đúng nhãn + màu này. Để mỗi
nơi tự viết là kiểu gì cũng lệch — đúng cái bẫy D-183/D-187 đã dính với renderer câu hỏi.

**Màu lấy từ ramp của brand, không phải màu logo hãng.** Component tự map `tone` → khoá palette
(`error.main`, `info.main`, `success.main`, `secondary.main`, `warning.main`, `primary.main`,
`text.secondary`); module này **không** trả mã hex — trả hex là đóng băng một brand vào code, vi
phạm quy tắc multi-brand.

- [ ] **Step 1: Viết test đỏ**

Tạo `src/lib/attachment-display.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { attachmentLabel, attachmentTone, formatSize } from "./attachment-display";

const t = ((key: string, vars?: Record<string, unknown>) => `${key}:${vars?.size}`) as never;

describe("attachmentLabel", () => {
  it("lấy đuôi file làm nhãn, viết hoa", () => {
    expect(attachmentLabel("application/pdf", "de-cuong.pdf")).toBe("PDF");
    expect(
      attachmentLabel(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "huong-dan.docx",
      ),
    ).toBe("DOCX");
  });

  it("tên nhiều dấu chấm thì lấy đoạn cuối cùng", () => {
    expect(attachmentLabel("application/zip", "de.thi.hk1.zip")).toBe("ZIP");
  });

  it("đuôi dài bất thường bị cắt còn 4 ký tự để không vỡ thẻ", () => {
    expect(attachmentLabel("application/pdf", "x.pdfffffff").length).toBeLessThanOrEqual(4);
  });

  it("tên không có đuôi thì lùi về đuôi chuẩn của MIME", () => {
    expect(attachmentLabel("application/pdf", "de-cuong")).toBe("PDF");
  });

  it("MIME lạ và tên không đuôi thì trả nhãn chung, không trả rỗng", () => {
    expect(attachmentLabel("application/x-unknown", "file")).toBe("FILE");
  });
});

describe("attachmentTone", () => {
  it("gộp các định dạng cùng họ về một tông", () => {
    expect(attachmentTone("application/pdf")).toBe("pdf");
    expect(attachmentTone("application/msword")).toBe("doc");
    expect(
      attachmentTone("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    ).toBe("doc");
    expect(attachmentTone("application/vnd.ms-excel")).toBe("sheet");
    expect(
      attachmentTone("application/vnd.openxmlformats-officedocument.presentationml.presentation"),
    ).toBe("slides");
    expect(attachmentTone("application/zip")).toBe("archive");
    expect(attachmentTone("image/png")).toBe("image");
    expect(attachmentTone("text/plain")).toBe("plain");
  });

  it("MIME không nhận ra vẫn có tông, không undefined", () => {
    expect(attachmentTone("application/x-unknown")).toBe("plain");
  });

  it("không phân biệt hoa thường", () => {
    expect(attachmentTone("APPLICATION/PDF")).toBe("pdf");
  });
});

describe("formatSize", () => {
  it("dưới 1 MB thì tính bằng KB", () => {
    expect(formatSize(2048, t)).toBe("courses.attachments.sizeKb:2");
  });

  it("từ 1 MB trở lên thì tính bằng MB, làm tròn 1 chữ số", () => {
    expect(formatSize(2.15 * 1024 * 1024, t)).toBe("courses.attachments.sizeMb:2.2");
  });

  it("tệp bé xíu vẫn hiện 1 KB chứ không phải 0", () => {
    expect(formatSize(10, t)).toBe("courses.attachments.sizeKb:1");
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/lib/attachment-display.test.ts`
Expected: FAIL — `Cannot find module './attachment-display'`.

- [ ] **Step 3: Cài đặt**

Tạo `src/lib/attachment-display.ts`:

```ts
import { attachmentExt } from "@/lib/attachment-mime";
import type { Translator } from "@/i18n";

/**
 * Cách hiển thị một tệp đính kèm — dùng chung cho panel soạn bài, Trung tâm tệp
 * và danh sách phía học sinh (D-331).
 *
 * CỐ Ý không trả mã màu: chỉ trả một "tông", để component tự map sang khoá
 * palette của theme đang chạy. Trả hex ở đây là đóng băng brand Nhà Nhỏ vào
 * code, làm hỏng multi-brand (D-154) và theme skin (D-181).
 *
 * CỐ Ý không dùng icon riêng cho từng định dạng: nhãn chữ ("PDF", "DOCX") đọc
 * được ngay, không cần học bộ icon, và không mượn màu thương hiệu của hãng khác.
 */

export type AttachmentTone = "pdf" | "doc" | "sheet" | "slides" | "archive" | "image" | "plain";

const TONE_BY_MIME: Record<string, AttachmentTone> = {
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "doc",
  "application/vnd.ms-excel": "sheet",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "sheet",
  "text/csv": "sheet",
  "application/vnd.ms-powerpoint": "slides",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "slides",
  "application/zip": "archive",
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "text/plain": "plain",
};

/** Tông màu của một MIME. MIME lạ vẫn có tông trung tính, không bao giờ undefined. */
export function attachmentTone(mime: string): AttachmentTone {
  return TONE_BY_MIME[mime.trim().toLowerCase()] ?? "plain";
}

/**
 * Nhãn ngắn in trên thẻ loại tệp. Ưu tiên đuôi thật của tên file (giáo viên
 * nhận ra "DOCX" nhanh hơn "Word"), lùi về đuôi chuẩn của MIME khi tên không có
 * đuôi, và cuối cùng là "FILE" — không bao giờ trả chuỗi rỗng, vì một cái thẻ
 * trống trông như lỗi render.
 */
export function attachmentLabel(mime: string, fileName: string): string {
  const idx = fileName.lastIndexOf(".");
  const fromName = idx > 0 && idx < fileName.length - 1 ? fileName.slice(idx + 1) : "";
  const raw = fromName || attachmentExt(mime) || "file";
  return raw.toUpperCase().slice(0, 4);
}

/**
 * KB dưới 1 MB, còn lại MB — làm tròn cho gọn trong rail hẹp.
 * Chuyển nguyên từ AttachmentList (D-329), giữ y hệt hành vi để con số hiển thị
 * ở ba màn không lệch nhau.
 */
export function formatSize(bytes: number, t: Translator): string {
  const mb = bytes / (1024 * 1024);
  if (mb < 1)
    return t("courses.attachments.sizeKb", { size: Math.max(1, Math.round(bytes / 1024)) });
  return t("courses.attachments.sizeMb", { size: Math.round(mb * 10) / 10 });
}
```

- [ ] **Step 4: Chạy test, xác nhận XANH**

Run: `npx vitest run src/lib/attachment-display.test.ts`
Expected: PASS toàn bộ.

- [ ] **Step 5: Cho `AttachmentList` dùng bản dùng chung**

Trong `src/app/courses/components/AttachmentList.tsx`: **xoá** hàm `formatSize` cục bộ (dòng
100-106) và import `Translator` nếu không còn dùng; thêm:

```ts
import { formatSize } from "@/lib/attachment-display";
```

- [ ] **Step 6: Xác nhận không vỡ**

Run: `npx vitest run src/app/courses/components/AttachmentList.test.tsx`
Expected: PASS — hành vi không đổi, chỉ đổi chỗ ở của hàm.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/lib/attachment-display.ts src/lib/attachment-display.test.ts src/app/courses/components/AttachmentList.tsx
git add src/lib/attachment-display.ts src/lib/attachment-display.test.ts src/app/courses/components/AttachmentList.tsx
git commit -m "feat(attachments): module hien thi dung chung cho 3 UI (D-331)"
```

---

### Task 4: `PATCH /api/attachments/[id]` nhận `sortOrder` + `lessonId`

**Files:**

- Modify: `src/app/api/attachments/[id]/route.ts:13` (schema) và thân `PATCH`
- Test: `src/app/api/attachments/[id]/route.test.ts`

**Interfaces:**

- Produces: `PATCH { name?, sortOrder?, lessonId? }` → `jsonOk({ attachment })` với DTO gồm
  `{ id, name, lessonId, sortOrder }`.
- `lessonId: null` ⇒ chuyển lên cấp khoá. `lessonId: "<id>"` ⇒ chuyển sang bài đó.

**Bẫy phải chặn:** bài đích **phải thuộc đúng khoá của tệp**. Không kiểm thì một giáo viên có quyền
trên khoá A đẩy được tệp sang bài của khoá B. POST register đã kiểm y hệt
(`courses/[id]/attachments/route.ts:129-137`) — PATCH phải kiểm lại, vì đây là đường thứ hai đặt
`lessonId`.

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/app/api/attachments/[id]/route.test.ts` (giữ khuôn mock sẵn có của file):

```ts
describe("PATCH đổi phạm vi (D-331)", () => {
  it("chuyển tệp lên cấp khoá bằng lessonId: null", async () => {
    asMock(prisma.lessonAttachment.findUnique).mockResolvedValue({
      courseId: "c1",
      r2Key: "k",
    });
    asMock(prisma.lessonAttachment.update).mockResolvedValue({
      id: "a1",
      name: "X",
      lessonId: null,
      sortOrder: 0,
    });
    const res = await PATCH(req({ lessonId: null }), params);
    expect(res.status).toBe(200);
    expect(asMock(prisma.lessonAttachment.update).mock.calls[0][0].data).toEqual({
      lessonId: null,
    });
  });

  it("TỪ CHỐI chuyển sang bài của khoá khác", async () => {
    asMock(prisma.lessonAttachment.findUnique).mockResolvedValue({
      courseId: "c1",
      r2Key: "k",
    });
    asMock(prisma.lesson.findUnique).mockResolvedValue({ module: { courseId: "KHOA-KHAC" } });
    const res = await PATCH(req({ lessonId: "l9" }), params);
    expect(res.status).toBe(400);
    expect(prisma.lessonAttachment.update).not.toHaveBeenCalled();
  });

  it("TỪ CHỐI khi bài đích không tồn tại", async () => {
    asMock(prisma.lessonAttachment.findUnique).mockResolvedValue({
      courseId: "c1",
      r2Key: "k",
    });
    asMock(prisma.lesson.findUnique).mockResolvedValue(null);
    expect((await PATCH(req({ lessonId: "khong-co" }), params)).status).toBe(400);
  });

  it("nhận sortOrder để sắp lại thứ tự", async () => {
    asMock(prisma.lessonAttachment.findUnique).mockResolvedValue({
      courseId: "c1",
      r2Key: "k",
    });
    asMock(prisma.lessonAttachment.update).mockResolvedValue({
      id: "a1",
      name: "X",
      lessonId: null,
      sortOrder: 3,
    });
    const res = await PATCH(req({ sortOrder: 3 }), params);
    expect(res.status).toBe(200);
    expect(asMock(prisma.lessonAttachment.update).mock.calls[0][0].data).toEqual({ sortOrder: 3 });
  });

  it("body rỗng không ghi gì và báo 400 — tránh update rỗng vô nghĩa", async () => {
    asMock(prisma.lessonAttachment.findUnique).mockResolvedValue({
      courseId: "c1",
      r2Key: "k",
    });
    expect((await PATCH(req({}), params)).status).toBe(400);
    expect(prisma.lessonAttachment.update).not.toHaveBeenCalled();
  });

  it("đổi tên vẫn chạy như cũ (không hồi quy)", async () => {
    asMock(prisma.lessonAttachment.findUnique).mockResolvedValue({
      courseId: "c1",
      r2Key: "k",
    });
    asMock(prisma.lessonAttachment.update).mockResolvedValue({
      id: "a1",
      name: "Tên mới",
      lessonId: null,
      sortOrder: 0,
    });
    const res = await PATCH(req({ name: "Tên mới" }), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data.attachment.name).toBe("Tên mới");
  });
});
```

> **Cần đọc trước:** `src/app/api/attachments/[id]/route.test.ts` để lấy đúng tên helper `req(...)`,
> `params`, `asMock` và danh sách mock prisma. **Phải bổ sung `lesson: { findUnique: vi.fn() }`** vào
> mock prisma của file nếu chưa có.

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run "src/app/api/attachments/[id]/route.test.ts"`
Expected: FAIL — schema hiện chỉ nhận `name`, `lessonId` bị zod loại.

- [ ] **Step 3: Sửa route**

Trong `src/app/api/attachments/[id]/route.ts`, thay dòng 13:

```ts
// Cả ba trường đều tuỳ chọn, nhưng phải có ÍT NHẤT một — xem kiểm tra dưới.
// `lessonId: null` là giá trị có nghĩa (chuyển lên cấp khoá), nên không được
// dùng `?? undefined` ở đâu trong đường xử lý này.
const patchSchema = z.object({
  name: z.string().trim().min(1).max(300).optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  lessonId: z.string().min(1).nullable().optional(),
});
```

Thay thân `PATCH` (giữ nguyên phần tìm row + `requirePermission`):

```ts
const body = patchSchema.parse(await req.json());

// Phân biệt "không gửi" với "gửi null": lessonId === null là chuyển lên cấp
// khoá, còn vắng mặt là không đụng tới phạm vi.
const data: { name?: string; sortOrder?: number; lessonId?: string | null } = {};
if (body.name !== undefined) data.name = body.name;
if (body.sortOrder !== undefined) data.sortOrder = body.sortOrder;
if (body.lessonId !== undefined) data.lessonId = body.lessonId;

if (Object.keys(data).length === 0) {
  return jsonError(400, "errors.validation", { field: "name" });
}

// Bài đích phải thuộc ĐÚNG khoá của tệp. Thiếu chốt này thì một giáo viên có
// quyền trên khoá A đẩy được tệp sang bài của khoá B — POST register đã chặn
// y hệt, PATCH là đường thứ hai đặt lessonId nên phải chặn lại.
if (typeof data.lessonId === "string") {
  const lesson = await prisma.lesson.findUnique({
    where: { id: data.lessonId },
    select: { module: { select: { courseId: true } } },
  });
  if (lesson?.module.courseId !== row.courseId) {
    return jsonError(400, "errors.validation", { field: "lessonId" });
  }
}

const attachment = await prisma.lessonAttachment.update({
  where: { id },
  data,
  select: { id: true, name: true, lessonId: true, sortOrder: true },
});
return jsonOk({ attachment });
```

Cập nhật comment đầu hàm PATCH cho khớp:

```ts
// ─── PATCH /api/attachments/[id] ─────────────────────────────────────────────
// Đổi tên HIỂN THỊ, thứ tự sắp xếp, hoặc phạm vi (bài ↔ khoá).
// `fileName` (tên lúc tải về) và `r2Key` KHÔNG đổi được: đổi fileName sẽ làm tên
// tải về lệch khỏi tệp thật, còn r2Key là handle nội bộ.
```

- [ ] **Step 4: Chạy test, xác nhận XANH**

Run: `npx vitest run "src/app/api/attachments/[id]/route.test.ts"`
Expected: PASS toàn bộ.

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/attachments/[id]/route.ts" "src/app/api/attachments/[id]/route.test.ts"
git add "src/app/api/attachments/[id]"
git commit -m "feat(attachments): PATCH nhan sortOrder va doi pham vi co chan cheo khoa (D-331)"
```

---

### Task 5: `POST /api/attachments/bulk`

**Files:**

- Create: `src/app/api/attachments/bulk/route.ts`
- Test: `src/app/api/attachments/bulk/route.test.ts`

**Interfaces:**

- Produces: `POST { ids: string[], action: "delete" | "move", lessonId?: string | null }` →
  `jsonOk({ affected: number })`.

**Vì sao một route thay vì client gọi lặp:** 20 tệp = 20 request và 20 cơ hội hỏng giữa chừng, để
lại trạng thái nửa vời mà người dùng không hiểu. Quan trọng hơn: kiểm quyền phải chạy **trên từng
tệp**, và làm ở server thì không thể quên.

**Bẫy phải chặn:** mọi tệp trong `ids` phải thuộc **cùng một khoá**. Nếu không, một request trộn tệp
của khoá mình với tệp của khoá người khác sẽ chỉ được kiểm quyền một lần rồi xoá cả hai.

- [ ] **Step 1: Viết test đỏ**

Tạo `src/app/api/attachments/bulk/route.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({ requirePermission: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    lessonAttachment: { findMany: vi.fn(), deleteMany: vi.fn(), updateMany: vi.fn() },
    lesson: { findUnique: vi.fn() },
  },
}));
vi.mock("@/utils/attachment-content", () => ({
  deleteAttachmentObject: vi.fn(async () => undefined),
}));

import { POST } from "./route";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteAttachmentObject } from "@/utils/attachment-content";

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;
const req = (body: unknown) =>
  new Request("http://x/api/attachments/bulk", {
    method: "POST",
    body: JSON.stringify(body),
  }) as never;

const ROWS = [
  { id: "a1", courseId: "c1", r2Key: "courses/c1/attachments/1.pdf" },
  { id: "a2", courseId: "c1", r2Key: "courses/c1/attachments/2.pdf" },
];

beforeEach(() => {
  vi.clearAllMocks();
  asMock(requirePermission).mockResolvedValue({ user: { id: "owner-1", role: "teacher" } });
  asMock(prisma.lessonAttachment.findMany).mockResolvedValue(ROWS);
  asMock(prisma.lessonAttachment.deleteMany).mockResolvedValue({ count: 2 });
  asMock(prisma.lessonAttachment.updateMany).mockResolvedValue({ count: 2 });
});

describe("POST /api/attachments/bulk", () => {
  it("xoá nhiều tệp: gỡ bits trên R2 rồi xoá row", async () => {
    const res = await POST(req({ ids: ["a1", "a2"], action: "delete" }));
    expect(res.status).toBe(200);
    expect((await res.json()).data.affected).toBe(2);
    expect(deleteAttachmentObject).toHaveBeenCalledTimes(2);
  });

  it("R2 hỏng vẫn xoá row — không để lại tệp ma không xoá được", async () => {
    asMock(deleteAttachmentObject).mockRejectedValue(new Error("R2 down"));
    const res = await POST(req({ ids: ["a1", "a2"], action: "delete" }));
    expect(res.status).toBe(200);
    expect(prisma.lessonAttachment.deleteMany).toHaveBeenCalled();
  });

  it("đổi phạm vi lên cấp khoá", async () => {
    const res = await POST(req({ ids: ["a1", "a2"], action: "move", lessonId: null }));
    expect(res.status).toBe(200);
    expect(asMock(prisma.lessonAttachment.updateMany).mock.calls[0][0].data).toEqual({
      lessonId: null,
    });
  });

  it("TỪ CHỐI khi các tệp không thuộc cùng một khoá", async () => {
    asMock(prisma.lessonAttachment.findMany).mockResolvedValue([
      { id: "a1", courseId: "c1", r2Key: "k1" },
      { id: "a2", courseId: "c2", r2Key: "k2" },
    ]);
    const res = await POST(req({ ids: ["a1", "a2"], action: "delete" }));
    expect(res.status).toBe(400);
    expect(prisma.lessonAttachment.deleteMany).not.toHaveBeenCalled();
  });

  it("TỪ CHỐI chuyển sang bài của khoá khác", async () => {
    asMock(prisma.lesson.findUnique).mockResolvedValue({ module: { courseId: "c2" } });
    const res = await POST(req({ ids: ["a1"], action: "move", lessonId: "l9" }));
    expect(res.status).toBe(400);
    expect(prisma.lessonAttachment.updateMany).not.toHaveBeenCalled();
  });

  it("kiểm quyền trên khoá của các tệp, không tin courseId client gửi", async () => {
    await POST(req({ ids: ["a1", "a2"], action: "delete" }));
    expect(asMock(requirePermission).mock.calls[0][3]).toEqual({ courseId: "c1" });
  });

  it("id không tồn tại thì 404, không âm thầm xoá phần còn lại", async () => {
    asMock(prisma.lessonAttachment.findMany).mockResolvedValue([ROWS[0]]);
    const res = await POST(req({ ids: ["a1", "khong-co"], action: "delete" }));
    expect(res.status).toBe(404);
    expect(prisma.lessonAttachment.deleteMany).not.toHaveBeenCalled();
  });

  it("danh sách rỗng bị từ chối", async () => {
    expect((await POST(req({ ids: [], action: "delete" }))).status).toBe(400);
  });

  it("chặn danh sách quá dài để một request không khoá bảng", async () => {
    const ids = Array.from({ length: 201 }, (_, i) => `a${i}`);
    expect((await POST(req({ ids, action: "delete" }))).status).toBe(400);
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/app/api/attachments/bulk/route.test.ts`
Expected: FAIL — `Cannot find module './route'`.

- [ ] **Step 3: Cài đặt**

Tạo `src/app/api/attachments/bulk/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteAttachmentObject } from "@/utils/attachment-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  // Trần 200: đủ cho mọi khoá thật, mà vẫn chặn một request quét cả bảng.
  ids: z.array(z.string().min(1)).min(1).max(200),
  action: z.enum(["delete", "move"]),
  /** Chỉ dùng cho action "move". null = chuyển lên cấp khoá. */
  lessonId: z.string().min(1).nullable().optional(),
});

// ─── POST /api/attachments/bulk ──────────────────────────────────────────────
// Xoá hoặc đổi phạm vi nhiều tệp trong MỘT lượt (D-331).
//
// CỐ Ý làm ở server thay vì để client gọi lặp: 20 tệp là 20 request và 20 cơ hội
// hỏng giữa chừng, để lại trạng thái nửa vời. Quan trọng hơn — kiểm quyền phải
// chạy trên khoá của CHÍNH các tệp đó, và làm ở đây thì không thể quên.
//
// Hai chốt an toàn, cả hai đều phải chạy TRƯỚC khi ghi:
//   1. Mọi id phải tìm thấy — thiếu một cái là 404, không âm thầm làm phần còn
//      lại. Người dùng chọn 5 tệp mà chỉ xoá 4 thì không ai biết cái nào trượt.
//   2. Mọi tệp phải thuộc CÙNG một khoá — nếu không, một request trộn tệp khoá
//      mình với tệp khoá người khác chỉ bị kiểm quyền một lần.
export async function POST(req: NextRequest) {
  try {
    const { ids, action, lessonId } = bodySchema.parse(await req.json());

    const rows = await prisma.lessonAttachment.findMany({
      where: { id: { in: ids } },
      select: { id: true, courseId: true, r2Key: true },
    });
    if (rows.length !== ids.length) return jsonError(404, "Attachment not found");

    const courseIds = new Set(rows.map((r) => r.courseId));
    if (courseIds.size !== 1) return jsonError(400, "errors.validation");
    const courseId = rows[0].courseId;

    await requirePermission(req, action === "delete" ? "delete" : "update", "lesson", { courseId });

    if (action === "move") {
      // Bài đích phải thuộc đúng khoá này — cùng chốt như PATCH đơn lẻ.
      if (typeof lessonId === "string") {
        const lesson = await prisma.lesson.findUnique({
          where: { id: lessonId },
          select: { module: { select: { courseId: true } } },
        });
        if (lesson?.module.courseId !== courseId) {
          return jsonError(400, "errors.validation", { field: "lessonId" });
        }
      }
      const res = await prisma.lessonAttachment.updateMany({
        where: { id: { in: ids } },
        data: { lessonId: lessonId ?? null },
      });
      return jsonOk({ affected: res.count });
    }

    // Gỡ bits trước, rồi xoá row. R2 hỏng thì VẪN xoá row — cùng lý lẽ với
    // DELETE đơn lẻ (attachments/[id]/route.ts:41-44): để row lại sẽ khiến giáo
    // viên thấy một tệp không xoá được và vẫn bị tính quota mãi.
    await Promise.allSettled(rows.map((r) => deleteAttachmentObject(r.r2Key)));
    const res = await prisma.lessonAttachment.deleteMany({ where: { id: { in: ids } } });
    return jsonOk({ affected: res.count });
  } catch (error) {
    return handleApiError(error, "POST /api/attachments/bulk");
  }
}
```

- [ ] **Step 4: Chạy test, xác nhận XANH**

Run: `npx vitest run src/app/api/attachments/bulk/route.test.ts`
Expected: PASS toàn bộ.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/api/attachments/bulk/route.ts src/app/api/attachments/bulk/route.test.ts
git add src/app/api/attachments/bulk
git commit -m "feat(attachments): route bulk xoa/doi pham vi nhieu tep (D-331)"
```

---

### Task 6: `GET …/attachments?withStorage=1`

**Files:**

- Modify: `src/app/api/courses/[id]/attachments/route.ts` (thân `GET`)
- Test: `src/app/api/courses/[id]/attachments/route.test.ts`

**Interfaces:**

- Produces: khi có `?withStorage=1`, response thêm
  `storage: { usedMb: number; limitMb: number }` — tính trên **chủ khoá**, không phải người gọi.

**Vì sao không dùng `/api/teach/usage`:** route đó trả hạn mức của **chính người đăng nhập**
(`getUsageSummary(user.id)`). Một co-teacher mở Trung tâm tệp của khoá người khác sẽ thấy quota của
chính mình — sai con số, và sai theo hướng khó phát hiện. Dung lượng phải tính trên chủ khoá, giống
hệt cách cổng upload làm.

Mặc định **tắt**: panel tệp trong trình soạn bài gọi cùng route này rất thường xuyên, không nên bắt
nó trả giá cho hai truy vấn tổng hợp.

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/app/api/courses/[id]/attachments/route.test.ts`:

```ts
describe("GET ?withStorage=1 (D-331)", () => {
  it("không truyền cờ thì KHÔNG có khối storage và không tính quota", async () => {
    const res = await GET(reqUrl("http://x/api/courses/c1/attachments"), params);
    const json = await res.json();
    expect(json.data.storage).toBeUndefined();
    expect(usedBytesForOwner).not.toHaveBeenCalled();
  });

  it("có cờ thì trả dung lượng tính trên CHỦ KHOÁ, không phải người gọi", async () => {
    asMock(prisma.course.findUnique).mockResolvedValue({
      ownerId: "owner-1",
      owner: { tier: "premium", tierExpiresAt: null },
    });
    asMock(usedBytesForOwner).mockResolvedValue(50 * 1024 * 1024);
    asMock(getLimitForTier).mockResolvedValue(200);
    const res = await GET(reqUrl("http://x/api/courses/c1/attachments?withStorage=1"), params);
    const json = await res.json();
    expect(usedBytesForOwner).toHaveBeenCalledWith("owner-1");
    expect(json.data.storage).toEqual({ usedMb: 50, limitMb: 200 });
  });

  it("khoá mồ côi (ownerId null) không làm sập route", async () => {
    asMock(prisma.course.findUnique).mockResolvedValue({ ownerId: null, owner: null });
    const res = await GET(reqUrl("http://x/api/courses/c1/attachments?withStorage=1"), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data.storage).toBeNull();
  });
});
```

> **Cần đọc trước:** file test này để lấy đúng helper tạo request và bổ sung mock cho
> `@/lib/media-storage` (`usedBytesForOwner`), `@/lib/entitlements` (`getLimitForTier`),
> `@/lib/subscription-core` (`effectiveTier`) nếu chưa có.

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run "src/app/api/courses/[id]/attachments/route.test.ts"`
Expected: FAIL — `json.data.storage` là `undefined` ở test thứ hai.

- [ ] **Step 3: Sửa route**

Thêm import vào `src/app/api/courses/[id]/attachments/route.ts`:

```ts
import { getLimitForTier } from "@/lib/entitlements";
import { usedBytesForOwner } from "@/lib/media-storage";
import { effectiveTier } from "@/lib/subscription-core";
```

Trong `GET`, sau khi có `rows` và trước `return`:

```ts
// Dung lượng chỉ tính khi Trung tâm tệp hỏi (?withStorage=1). Panel trong
// trình soạn bài gọi route này liên tục, không nên bắt nó trả giá cho hai
// truy vấn tổng hợp mà nó không hiển thị.
//
// Tính trên CHỦ KHOÁ chứ không phải người gọi: /api/teach/usage trả quota
// của chính người đăng nhập, nên một co-teacher sẽ thấy con số của mình —
// sai, và sai theo kiểu khó phát hiện. Cổng upload cũng tính trên chủ khoá.
let storage: { usedMb: number; limitMb: number } | null | undefined;
if (url.searchParams.get("withStorage") === "1") {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { ownerId: true, owner: { select: { tier: true, tierExpiresAt: true } } },
  });
  if (!course?.ownerId) {
    // Khoá mồ côi (chủ đã bị xoá): không có ai để tính quota. Trả null để
    // client ẩn thanh dung lượng, thay vì hiện 0/0 trông như hết chỗ.
    storage = null;
  } else {
    const ownerTier = effectiveTier(course.owner?.tier, course.owner?.tierExpiresAt, new Date());
    const [usedBytes, limitMb] = await Promise.all([
      usedBytesForOwner(course.ownerId),
      getLimitForTier(ownerTier, "storage_max_mb"),
    ]);
    storage = {
      usedMb: Math.round((usedBytes / (1024 * 1024)) * 100) / 100,
      limitMb,
    };
  }
}

return jsonOk({
  attachments: rows.map(toAttachmentDto),
  ...(storage === undefined ? {} : { storage }),
});
```

> **Kiểm trước khi code:** grep `storage_max_mb` trong `src/configs/features.ts` để xác nhận đúng
> tên khoá. Nếu registry dùng tên khác, sửa lời gọi cho khớp — **đừng** thêm khoá mới.

- [ ] **Step 4: Chạy test, xác nhận XANH**

Run: `npx vitest run "src/app/api/courses/[id]/attachments/route.test.ts"`
Expected: PASS toàn bộ.

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/courses/[id]/attachments/route.ts" "src/app/api/courses/[id]/attachments/route.test.ts"
git add "src/app/api/courses/[id]/attachments"
git commit -m "feat(attachments): GET withStorage tinh quota tren chu khoa (D-331)"
```

---

### Task 7: Panel tệp trong trình soạn bài

**Files:**

- Modify: `src/app/teach/components/AttachmentManager.tsx` (viết lại phần render + thêm handler)
- Test: `src/app/teach/components/AttachmentManager.test.tsx`

**Interfaces:**

- Props **không đổi**: `{ courseId: string; lessonId: string | null }`.
- Consumes: `attachmentLabel` / `attachmentTone` / `formatSize` (Task 3); PATCH (Task 4).

**Thêm gì:** thẻ "Tệp của khoá học" (chỉ đọc) khi `lessonId != null` · nút tải về · đổi tên tại chỗ ·
xác nhận xoá tại dòng thay `window.confirm`.

**Cố ý KHÔNG làm trong task này:** kéo thả sắp thứ tự (Task 10, hoãn được) và thanh tiến trình từng
tệp (giữ `busy` của `ModernDropzone` — thêm tiến trình thật cần đổi `fetch` sang `XMLHttpRequest`
để đọc `upload.onprogress`, đủ lớn để tách riêng; xem Nợ kỹ thuật).

**Dropzone giữ nguyên bố cục dọc của `ModernDropzone`** — bản thiết kế vẽ một dropzone ngang thấp,
nhưng làm thế phải thêm prop `dense` vào component dùng chung, mà `CLAUDE.md` bắt hỏi owner trước.
Chênh lệch này là **cố ý**.

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/app/teach/components/AttachmentManager.test.tsx` (giữ khuôn `mockFetch` / `ROW` /
`render` sẵn có ở đầu file):

```tsx
const LESSON_ROW = { ...ROW, id: "a2", name: "Slide bài 1", lessonId: "l1" };

describe("panel tệp nâng cấp (D-331)", () => {
  it("bài học: có 2 thẻ phạm vi", async () => {
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({
        success: true,
        data: { attachments: [LESSON_ROW] },
      }),
    });
    render(<AttachmentManager courseId="c1" lessonId="l1" />);
    expect(await screen.findByRole("tab", { name: /Tệp của bài này/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Tệp của khoá học/ })).toBeInTheDocument();
  });

  it("cấp khoá: KHÔNG có thẻ phạm vi (đang ở chính phạm vi đó rồi)", async () => {
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [ROW] } }),
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    await screen.findByText("Syllabus");
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });

  it("thẻ Tệp của khoá học chỉ đọc — không có nút xoá", async () => {
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({
        success: true,
        data: { attachments: [LESSON_ROW] },
      }),
    });
    render(<AttachmentManager courseId="c1" lessonId="l1" />);
    await userEvent.click(await screen.findByRole("tab", { name: /Tệp của khoá học/ }));
    await screen.findByText(/hiện ở mọi bài/i);
    expect(screen.queryByRole("button", { name: "Xoá" })).not.toBeInTheDocument();
  });

  it("hiện nhãn loại tệp và dung lượng", async () => {
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [ROW] } }),
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    expect(await screen.findByText("PDF")).toBeInTheDocument();
    expect(screen.getByText(/2 KB/)).toBeInTheDocument();
  });

  it("có đường tải về trỏ qua route download, KHÔNG trỏ thẳng R2", async () => {
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [ROW] } }),
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    const link = await screen.findByRole("link", { name: /Tải về/ });
    expect(link).toHaveAttribute("href", "/api/attachments/a1/download");
  });

  it("đổi tên tại chỗ rồi lưu qua PATCH", async () => {
    const patch = vi.fn(() => ({
      success: true,
      data: { attachment: { id: "a1", name: "Đề cương", lessonId: null, sortOrder: 0 } },
    }));
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [ROW] } }),
      "PATCH /api/attachments/a1": patch,
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    await userEvent.click(await screen.findByRole("button", { name: /Đổi tên/ }));
    const input = screen.getByRole("textbox", { name: /Đổi tên/ });
    await userEvent.clear(input);
    await userEvent.type(input, "Đề cương");
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(patch).toHaveBeenCalled());
    expect(await screen.findByText("Đề cương")).toBeInTheDocument();
  });

  it("huỷ đổi tên thì giữ tên cũ và không gọi API", async () => {
    const patch = vi.fn();
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [ROW] } }),
      "PATCH /api/attachments/a1": patch,
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    await userEvent.click(await screen.findByRole("button", { name: /Đổi tên/ }));
    await userEvent.click(screen.getByRole("button", { name: "Huỷ" }));
    expect(patch).not.toHaveBeenCalled();
    expect(screen.getByText("Syllabus")).toBeInTheDocument();
  });

  it("tên rỗng không lưu được", async () => {
    const patch = vi.fn();
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [ROW] } }),
      "PATCH /api/attachments/a1": patch,
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    await userEvent.click(await screen.findByRole("button", { name: /Đổi tên/ }));
    await userEvent.clear(screen.getByRole("textbox", { name: /Đổi tên/ }));
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    expect(patch).not.toHaveBeenCalled();
  });

  it("xoá hỏi ngay tại dòng, KHÔNG dùng window.confirm", async () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    const del = vi.fn(() => ({ success: true, data: { deleted: true } }));
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [ROW] } }),
      "DELETE /api/attachments/a1": del,
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    await userEvent.click(await screen.findByRole("button", { name: "Xoá" }));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(await screen.findByText("Xoá tệp này?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Xoá" }));
    await waitFor(() => expect(del).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText("Syllabus")).not.toBeInTheDocument());
  });

  it("bấm Giữ lại thì không xoá", async () => {
    const del = vi.fn();
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [ROW] } }),
      "DELETE /api/attachments/a1": del,
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    await userEvent.click(await screen.findByRole("button", { name: "Xoá" }));
    await userEvent.click(await screen.findByRole("button", { name: "Giữ lại" }));
    expect(del).not.toHaveBeenCalled();
    expect(screen.getByText("Syllabus")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/app/teach/components/AttachmentManager.test.tsx`
Expected: FAIL — chưa có tab/tải về/đổi tên; `window.confirm` vẫn bị gọi.

- [ ] **Step 3: Viết lại `AttachmentManager.tsx`**

Giữ nguyên **toàn bộ** logic upload 3 bước (dòng 88-148) và khối docstring đầu file — chỉ **thêm**
vào docstring một đoạn về thẻ phạm vi. Thay phần state + render.

Thêm import:

```tsx
import { Box, IconButton, Link as MuiLink, Stack, Typography } from "@mui/material";
import ModernButton from "@/components/ModernButton";
import ModernTextField from "@/components/ModernTextField";
import ModernTabs from "@/components/ModernTabs";
import { DownloadIcon, PencilIcon, TrashIcon } from "@/components/icons";
import { attachmentLabel, attachmentTone, formatSize } from "@/lib/attachment-display";
import type { AttachmentTone } from "@/lib/attachment-display";
```

Thêm state (cạnh các `useState` sẵn có):

```tsx
const [scope, setScope] = useState<"lesson" | "course">("lesson");
const [courseFiles, setCourseFiles] = useState<AttachmentDto[]>([]);
const [renaming, setRenaming] = useState<string | null>(null);
const [renameText, setRenameText] = useState("");
const [confirming, setConfirming] = useState<string | null>(null);
```

Thêm effect tải tệp cấp khoá (chỉ khi đang soạn một bài):

```tsx
// Tệp cấp khoá hiện ở MỌI bài, nên giáo viên cần thấy chúng ngay đây — không
// thấy thì dễ tải trùng một bản đề cương vào từng bài. Chỉ tải khi đang soạn
// một bài; ở phạm vi khoá thì danh sách chính đã là nó rồi.
useEffect(() => {
  if (!lessonId) return;
  let alive = true;
  void (async () => {
    try {
      const res = await fetch(`/api/courses/${courseId}/attachments?lessonId=course`);
      const json = await res.json();
      if (alive && res.ok && json.success && Array.isArray(json.data?.attachments)) {
        setCourseFiles(json.data.attachments);
      }
    } catch {
      // Thẻ phụ không tải được không nên chặn việc soạn bài.
    }
  })();
  return () => {
    alive = false;
  };
}, [courseId, lessonId]);
```

Thêm handler đổi tên:

```tsx
const saveRename = async (id: string) => {
  const name = renameText.trim();
  // Tên rỗng thì thôi, không gọi API để nhận về đúng lỗi zod mình đoán trước được.
  if (!name) return;
  try {
    const res = await fetch(`/api/attachments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      applyError(json, res.status);
      return;
    }
    setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, name } : f)));
    setRenaming(null);
  } catch {
    snackbar.error(t("teach.attachments.uploadFailed"));
  }
};
```

Thay `remove` (bỏ `window.confirm`):

```tsx
// Xác nhận nằm ngay tại dòng thay vì window.confirm: hộp thoại xám của trình
// duyệt không nói được tệp nào, không theo theme, và không test được tử tế.
const remove = async (id: string) => {
  setConfirming(null);
  try {
    const res = await fetch(`/api/attachments/${id}`, { method: "DELETE" });
    if (res.ok) setFiles((prev) => prev.filter((f) => f.id !== id));
    else snackbar.error(t("teach.attachments.uploadFailed"));
  } catch {
    snackbar.error(t("teach.attachments.uploadFailed"));
  }
};
```

Thay phần render danh sách (dòng 192-220 hiện tại) bằng:

```tsx
{
  lessonId ? (
    <ModernTabs
      size="small"
      ariaLabel={t("teach.attachments.lessonTitle")}
      value={scope}
      onChange={(v) => setScope(v)}
      items={[
        { value: "lesson", label: `${t("teach.attachments.tabLesson")} (${files.length})` },
        {
          value: "course",
          label: `${t("teach.attachments.tabCourse")} (${courseFiles.length})`,
        },
      ]}
      sx={{ mt: 1.5 }}
    />
  ) : null;
}

{
  lessonId && scope === "course" ? (
    <>
      <ModernAlert severity="info" sx={{ mt: 1.5 }}>
        {t("teach.attachments.courseReadonly")}
      </ModernAlert>
      <Stack sx={{ gap: 0.5, mt: 1 }}>
        {courseFiles.map((f) => (
          <FileRow key={f.id} file={f} readOnly />
        ))}
      </Stack>
    </>
  ) : (
    <Stack sx={{ gap: 0.5, mt: 1.5 }}>
      {files.map((f) => (
        <FileRow key={f.id} file={f} readOnly={false} />
      ))}
    </Stack>
  );
}
```

Thêm `FileRow` **bên trong** component (nó cần `renaming`/`confirming`/`t`; định nghĩa ngoài sẽ
phải khoan 8 prop xuống):

```tsx
function FileRow({ file: f, readOnly }: { file: AttachmentDto; readOnly: boolean }) {
  const isRenaming = renaming === f.id;
  const isConfirming = confirming === f.id;
  return (
    <Stack
      direction="row"
      sx={{
        alignItems: "center",
        gap: 1,
        px: 1.25,
        py: 0.75,
        borderRadius: `${tokens.radius.sm}px`,
        bgcolor: "action.hover",
      }}
    >
      <TypeChip mime={f.mime} fileName={f.fileName} />
      {isRenaming ? (
        <>
          <ModernTextField
            id={`attachment-rename-${f.id}`}
            size="small"
            label={t("teach.attachments.rename")}
            value={renameText}
            onChange={(e) => setRenameText(e.target.value)}
            sx={{ flex: 1, minWidth: 0 }}
          />
          <ModernButton size="small" buttonVariant="primary" onClick={() => void saveRename(f.id)}>
            {t("teach.attachments.renameSave")}
          </ModernButton>
          <ModernButton size="small" buttonVariant="ghost" onClick={() => setRenaming(null)}>
            {t("teach.attachments.renameCancel")}
          </ModernButton>
        </>
      ) : (
        <>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
              {f.name}
            </Typography>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              {formatSize(f.sizeBytes, t)}
            </Typography>
          </Box>
          {isConfirming ? (
            <Stack direction="row" sx={{ alignItems: "center", gap: 0.75 }}>
              <Typography variant="caption" sx={{ color: "error.main", fontWeight: 600 }}>
                {t("teach.attachments.deleteAsk")}
              </Typography>
              {/* ĐÃ KIỂM: ModernButtonVariant chỉ có primary|secondary|ghost|son|straw
                    (src/components/ModernButton/index.tsx:7) — KHÔNG có "danger".
                    Đè màu bằng sx thay vì thêm variant vào component dùng chung. */}
              <ModernButton
                size="small"
                buttonVariant="primary"
                sx={{ bgcolor: "error.main", "&:hover": { bgcolor: "error.dark" } }}
                onClick={() => void remove(f.id)}
              >
                {t("teach.attachments.deleteYes")}
              </ModernButton>
              <ModernButton size="small" buttonVariant="ghost" onClick={() => setConfirming(null)}>
                {t("teach.attachments.deleteNo")}
              </ModernButton>
            </Stack>
          ) : (
            <Stack direction="row" sx={{ gap: 0.25 }}>
              {/* Link thật chứ không phải onClick+fetch: trình duyệt tự lo
                    phần tải, và route download trả 302 sang URL đã ký. */}
              <IconButton
                size="small"
                component={MuiLink}
                href={`/api/attachments/${f.id}/download`}
                aria-label={t("teach.attachments.download")}
              >
                <DownloadIcon size={16} />
              </IconButton>
              {readOnly ? null : (
                <>
                  <IconButton
                    size="small"
                    aria-label={t("teach.attachments.rename")}
                    onClick={() => {
                      setRenameText(f.name);
                      setRenaming(f.id);
                    }}
                  >
                    <PencilIcon size={16} />
                  </IconButton>
                  <IconButton
                    size="small"
                    color="error"
                    aria-label={t("teach.attachments.deleteYes")}
                    onClick={() => setConfirming(f.id)}
                  >
                    <TrashIcon size={16} />
                  </IconButton>
                </>
              )}
            </Stack>
          )}
        </>
      )}
    </Stack>
  );
}
```

Thêm `TypeChip` ở **cuối file, ngoài** component chính (thuần props → JSX, không state):

```tsx
/** Bảng tông → khoá palette. Đọc từ theme nên tự đúng theo brand/skin đang bật. */
const TONE_COLOR: Record<AttachmentTone, string> = {
  pdf: "error.main",
  doc: "info.main",
  sheet: "success.main",
  slides: "secondary.main",
  archive: "warning.main",
  image: "primary.main",
  plain: "text.secondary",
};

function TypeChip({ mime, fileName }: { mime: string; fileName: string }) {
  const color = TONE_COLOR[attachmentTone(mime)];
  return (
    <Box
      aria-hidden
      sx={{
        width: 34,
        height: 34,
        flexShrink: 0,
        display: "grid",
        placeItems: "center",
        borderRadius: `${tokens.radius.xs}px`,
        bgcolor: "background.paper",
        border: "1px solid",
        borderColor: "divider",
        color,
        fontSize: 9.5,
        fontWeight: 700,
        letterSpacing: ".03em",
      }}
    >
      {attachmentLabel(mime, fileName)}
    </Box>
  );
}
```

> **Đã kiểm sẵn, không phải tra lại:**
> (a) `ModernButtonVariant` = `"primary" | "secondary" | "ghost" | "son" | "straw"`
> (`src/components/ModernButton/index.tsx:7`) — **không có** `"danger"`, nên nút xoá đè màu bằng
> `sx` như code trên. **Đừng** thêm variant vào component dùng chung.
> (b) `ModernTabs.onChange` có chữ ký `(value: T) => void` (`src/components/ModernTabs/index.tsx:28`),
> **không** phải `(event, value)`.
> (c) `ModernTextField` extends `Omit<TextFieldProps, "variant">`
> (`src/components/ModernTextField/index.tsx:25`) nên `id` / `label` / `size` / `value` / `onChange`
> / `sx` đều đi thẳng xuống MUI `TextField` — cách gọi ở trên hợp lệ.
> (d) `TypeChip` để `aria-hidden` vì nhãn loại tệp đã nằm trong tên tệp ngay bên cạnh; đọc lại hai
> lần là nhiễu cho trình đọc màn hình.

- [ ] **Step 4: Chạy test, xác nhận XANH**

Run: `npx vitest run src/app/teach/components/AttachmentManager.test.tsx`
Expected: PASS toàn bộ, kể cả các test cũ của D-329.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/teach/components/AttachmentManager.tsx src/app/teach/components/AttachmentManager.test.tsx
git add src/app/teach/components/AttachmentManager.tsx src/app/teach/components/AttachmentManager.test.tsx
git commit -m "feat(attachments): panel tep co 2 the pham vi, tai ve, doi ten, xoa tai dong (D-331)"
```

---

### Task 8: `CourseFileHub` — Trung tâm tệp

**Files:**

- Create: `src/app/teach/components/CourseFileHub.tsx`
- Test: `src/app/teach/components/CourseFileHub.test.tsx`

**Interfaces:**

- Consumes: GET `?withStorage=1` (Task 6), bulk (Task 5), `attachment-display` (Task 3).
- Produces:

```ts
export interface HubLesson {
  id: string;
  title: string;
}
export interface HubModule {
  id: string;
  title: string;
  lessons: HubLesson[];
}

export default function CourseFileHub(props: {
  courseId: string;
  modules: HubModule[];
}): JSX.Element;
```

**Vì sao nhận `modules` qua prop:** `CourseEditor` đã có sẵn `course.modules` (từ
`SafeCourseDetail`). Gọi lại API để lấy cây chương là thừa một request cho dữ liệu đang nằm sẵn
trong bộ nhớ.

**Sống lưng phạm vi:** khối tệp cấp khoá nằm trên đầu, gắn vào một đường dọc chạy suốt cây; mỗi
chương là một nhánh rẽ ra từ đường đó. Hình vẽ nói ra quy tắc "tệp khoá hiện ở mọi bài" nên không
cần chú thích dài.

- [ ] **Step 1: Viết test đỏ**

Tạo `src/app/teach/components/CourseFileHub.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import CourseFileHub from "./CourseFileHub";

const MODULES = [
  { id: "m1", title: "Chương 1", lessons: [{ id: "l1", title: "Bài mở đầu" }] },
  { id: "m2", title: "Chương 2", lessons: [{ id: "l2", title: "Bài hai" }] },
];

const FILES = [
  {
    id: "a1",
    name: "Đề cương",
    fileName: "de-cuong.pdf",
    mime: "application/pdf",
    sizeBytes: 1024 * 1024,
    lessonId: null,
    sortOrder: 0,
    createdAt: "2026-08-01T00:00:00.000Z",
  },
  {
    id: "a2",
    name: "Slide bài mở đầu",
    fileName: "slide.pptx",
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    sizeBytes: 2 * 1024 * 1024,
    lessonId: "l1",
    sortOrder: 0,
    createdAt: "2026-08-02T00:00:00.000Z",
  },
];

function mockFetch(handlers: Record<string, () => unknown>) {
  global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${String(url).split("?")[0]}`;
    const handler = handlers[key];
    if (!handler) throw new Error(`unmocked: ${key}`);
    return { ok: true, status: 200, json: async () => handler() } as never;
  }) as never;
}

const listOk =
  (storage: unknown = { usedMb: 96.5, limitMb: 200 }) =>
  () => ({
    success: true,
    data: { attachments: FILES, storage },
  });

const render = (node: ReactNode) =>
  renderWithProviders(<SnackbarProvider>{node}</SnackbarProvider>, { locale: "vi" });

beforeEach(() => vi.clearAllMocks());

describe("CourseFileHub", () => {
  it("tách tệp cấp khoá lên khối riêng, không trộn vào cây bài", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    expect(await screen.findByText("Tệp chung của khoá")).toBeInTheDocument();
    expect(screen.getByText("Đề cương")).toBeInTheDocument();
  });

  it("nói rõ tệp khoá hiện ở bao nhiêu bài", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    expect(await screen.findByText(/Hiện ở cả 2 bài/)).toBeInTheDocument();
  });

  it("hiện dung lượng của CHỦ KHOÁ", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    expect(await screen.findByText(/96.5/)).toBeInTheDocument();
    expect(screen.getByText(/200/)).toBeInTheDocument();
  });

  it("khoá mồ côi (storage null) thì ẩn thanh dung lượng, không hiện 0/0", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk(null) });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await screen.findByText("Tệp chung của khoá");
    expect(screen.queryByText(/Dung lượng đã dùng/)).not.toBeInTheDocument();
  });

  it("chương không có tệp vẫn hiện, kèm nhãn cho biết trống", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    expect(await screen.findByText("Chương 2")).toBeInTheDocument();
    expect(screen.getByText("Chưa có tệp")).toBeInTheDocument();
  });

  it("đổi sang lưới thì thấy mọi tệp kèm nhãn phạm vi", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    expect(await screen.findByText("Cả khoá học")).toBeInTheDocument();
    expect(screen.getByText("Bài mở đầu")).toBeInTheDocument();
  });

  it("tìm kiếm lọc theo tên tệp", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    await userEvent.type(screen.getByRole("textbox", { name: /Tìm theo tên/ }), "slide");
    await waitFor(() => expect(screen.queryByText("Đề cương")).not.toBeInTheDocument());
    expect(screen.getByText("Slide bài mở đầu")).toBeInTheDocument();
  });

  it("chọn tệp thì hiện thanh hàng loạt kèm số lượng", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Đề cương/ }));
    expect(await screen.findByText("1 tệp đang chọn")).toBeInTheDocument();
  });

  it("đổi phạm vi KHÔNG hỏi lại lần hai — bảng chọn đích đã là bước cân nhắc", async () => {
    const bulk = vi.fn(() => ({ success: true, data: { affected: 1 } }));
    mockFetch({
      "GET /api/courses/c1/attachments": listOk(),
      "POST /api/attachments/bulk": bulk,
    });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Slide bài mở đầu/ }));
    await userEvent.click(screen.getByRole("button", { name: /Đổi phạm vi/ }));
    await userEvent.click(await screen.findByText("Cả khoá học"));
    await waitFor(() => expect(bulk).toHaveBeenCalled());
  });

  it("bảng chọn đích nói ra hệ quả trước khi bấm", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Slide bài mở đầu/ }));
    await userEvent.click(screen.getByRole("button", { name: /Đổi phạm vi/ }));
    expect(await screen.findByText(/Sẽ hiện ở cả 2 bài/)).toBeInTheDocument();
  });

  it("xoá hàng loạt CÓ hỏi lại, kèm số lượng — việc này không đảo ngược được", async () => {
    const bulk = vi.fn(() => ({ success: true, data: { affected: 1 } }));
    mockFetch({
      "GET /api/courses/c1/attachments": listOk(),
      "POST /api/attachments/bulk": bulk,
    });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Đề cương/ }));
    await userEvent.click(screen.getByRole("button", { name: "Xoá" }));
    expect(await screen.findByText("Xoá 1 tệp?")).toBeInTheDocument();
    expect(bulk).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Xoá 1 tệp" }));
    await waitFor(() => expect(bulk).toHaveBeenCalled());
  });

  it("bulk hỏng thì báo lỗi và GIỮ nguyên lựa chọn để thử lại", async () => {
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST")
        return { ok: false, status: 500, json: async () => ({ success: false }) } as never;
      return { ok: true, status: 200, json: async () => listOk()() } as never;
    }) as never;
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Đề cương/ }));
    await userEvent.click(screen.getByRole("button", { name: "Xoá" }));
    await userEvent.click(await screen.findByRole("button", { name: "Xoá 1 tệp" }));
    expect(await screen.findByText("1 tệp đang chọn")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/app/teach/components/CourseFileHub.test.tsx`
Expected: FAIL — `Cannot find module './CourseFileHub'`.

- [ ] **Step 3: Cài đặt component**

Tạo `src/app/teach/components/CourseFileHub.tsx`. Viết theo bố cục dưới; mọi hằng số màu đọc từ
theme, **không** hex.

```tsx
"use client";

import { Box, IconButton, Popover, Stack, Typography } from "@mui/material";
import { useCallback, useEffect, useMemo, useState } from "react";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { ChevronIcon, SearchIcon, TrashIcon, XIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { attachmentLabel, attachmentTone, formatSize } from "@/lib/attachment-display";
import type { AttachmentTone } from "@/lib/attachment-display";
import { tokens } from "@/styles/color";

export interface HubLesson {
  id: string;
  title: string;
}
export interface HubModule {
  id: string;
  title: string;
  lessons: HubLesson[];
}
interface Attachment {
  id: string;
  name: string;
  fileName: string;
  mime: string;
  sizeBytes: number;
  lessonId: string | null;
  sortOrder: number;
  createdAt: string;
}
type Storage = { usedMb: number; limitMb: number } | null;

const TONE_COLOR: Record<AttachmentTone, string> = {
  pdf: "error.main",
  doc: "info.main",
  sheet: "success.main",
  slides: "secondary.main",
  archive: "warning.main",
  image: "primary.main",
  plain: "text.secondary",
};

/**
 * Trung tâm tệp của khoá (D-331) — chỗ duy nhất nhìn thấy toàn bộ tệp đính kèm.
 *
 * Hai kiểu xem: CÂY theo chương→bài (để biết tệp nào thuộc đâu, và thêm tệp cho
 * một bài mà không phải mở bài đó), và LƯỚI phẳng (để dọn dẹp: chọn nhiều, đổi
 * phạm vi, xoá hàng loạt).
 *
 * SỐNG LƯNG PHẠM VI: khối tệp cấp khoá cắm vào đầu một đường dọc chạy suốt cây,
 * các chương rẽ nhánh từ đường đó. Quy tắc "tệp khoá hiện ở mọi bài" được VẼ ra
 * chứ không chỉ chú thích bằng chữ.
 *
 * MA SÁT TỈ LỆ VỚI MỨC KHÓ ĐẢO NGƯỢC (quyết định owner 2026-08-05):
 *   - Đổi phạm vi: chọn đích ĐÃ LÀ bước cân nhắc, và bảng chọn nói ra hệ quả
 *     ("Sẽ hiện ở cả N bài"). KHÔNG thêm hộp thoại xác nhận thứ hai.
 *   - Xoá: mất hẳn object trên R2, không lấy lại được ⇒ ModernDialog thật, kèm
 *     số lượng và tổng dung lượng.
 * CỐ Ý không dựa vào "Hoàn tác": useSnackbar() chỉ nhận message + severity,
 * không có nút hành động, nên ma sát phải đặt TRƯỚC lúc bấm.
 *
 * `modules` nhận qua prop vì CourseEditor đã có sẵn cây chương trong bộ nhớ —
 * gọi lại API cho dữ liệu đang nằm sẵn là thừa một request.
 */
export default function CourseFileHub({
  courseId,
  modules,
}: {
  courseId: string;
  modules: HubModule[];
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [files, setFiles] = useState<Attachment[]>([]);
  const [storage, setStorage] = useState<Storage>(null);
  const [view, setView] = useState<"tree" | "grid">("tree");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [moveAnchor, setMoveAnchor] = useState<HTMLElement | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Set<string>>(() => new Set(modules[0] ? [modules[0].id] : []));

  const lessonTitle = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of modules) for (const l of m.lessons) map.set(l.id, l.title);
    return map;
  }, [modules]);
  const lessonCount = useMemo(() => modules.reduce((n, m) => n + m.lessons.length, 0), [modules]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/courses/${courseId}/attachments?withStorage=1`);
      const json = await res.json();
      if (res.ok && json.success && Array.isArray(json.data?.attachments)) {
        setFiles(json.data.attachments);
        setStorage((json.data.storage ?? null) as Storage);
      }
    } catch {
      // Danh sách hỏng không nên làm trắng cả ngăn kéo.
    }
  }, [courseId]);

  useEffect(() => {
    void load();
  }, [load]);

  const courseFiles = files.filter((f) => f.lessonId === null);
  const byLesson = useMemo(() => {
    const map = new Map<string, Attachment[]>();
    for (const f of files) {
      if (!f.lessonId) continue;
      const list = map.get(f.lessonId) ?? [];
      list.push(f);
      map.set(f.lessonId, list);
    }
    return map;
  }, [files]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? files.filter((f) => f.name.toLowerCase().includes(q)) : files;
  }, [files, query]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const selectedTotal = files
    .filter((f) => selected.has(f.id))
    .reduce((n, f) => n + f.sizeBytes, 0);

  const runBulk = async (action: "delete" | "move", lessonId?: string | null) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/attachments/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [...selected], action, lessonId }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        // GIỮ nguyên lựa chọn: người dùng vừa mất công chọn, bắt chọn lại sau
        // một lỗi mạng là hình phạt vô cớ.
        snackbar.error(t("teach.attachments.bulkFailed"));
        return;
      }
      setSelected(new Set());
      setConfirmDelete(false);
      setMoveAnchor(null);
      await load();
    } catch {
      snackbar.error(t("teach.attachments.bulkFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box>
      {/* ── Thanh công cụ: DÍNH ở đỉnh vùng cuộn ──
          Không dính thì cuộn tới chương 6 là mất luôn ô tìm kiếm và nút đổi
          kiểu xem — đúng hai thứ cần nhất khi danh sách đã dài. */}
      <Stack
        direction="row"
        sx={{
          position: "sticky",
          top: 0,
          zIndex: 5,
          bgcolor: "background.paper",
          pt: 0.5,
          pb: 1.5,
          gap: 1,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <ModernTextField
          id="hub-search"
          size="small"
          label={t("teach.attachments.search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          sx={{ flex: 1, minWidth: 180 }}
        />
        <Stack direction="row" sx={{ gap: 0.5 }}>
          <ModernButton
            size="small"
            buttonVariant={view === "tree" ? "primary" : "ghost"}
            onClick={() => setView("tree")}
          >
            {t("teach.attachments.viewTree")}
          </ModernButton>
          <ModernButton
            size="small"
            buttonVariant={view === "grid" ? "primary" : "ghost"}
            onClick={() => setView("grid")}
          >
            {t("teach.attachments.viewGrid")}
          </ModernButton>
        </Stack>
      </Stack>

      {selected.size > 0 ? (
        <Stack
          direction="row"
          sx={{
            alignItems: "center",
            gap: 1,
            px: 1.5,
            py: 1,
            mb: 1.5,
            borderRadius: `${tokens.radius.sm}px`,
            bgcolor: "primary.main",
            color: "primary.contrastText",
          }}
        >
          <Typography variant="body2" sx={{ flex: 1, fontWeight: 600 }}>
            {t("teach.attachments.selectedCount", { count: selected.size })}
          </Typography>
          <ModernButton
            size="small"
            buttonVariant="ghost"
            disabled={busy}
            sx={{ color: "inherit" }}
            onClick={(e) => setMoveAnchor(e.currentTarget)}
          >
            {t("teach.attachments.move")}
          </ModernButton>
          <ModernButton
            size="small"
            buttonVariant="ghost"
            disabled={busy}
            sx={{ color: "inherit" }}
            onClick={() => setConfirmDelete(true)}
          >
            {t("teach.attachments.deleteYes")}
          </ModernButton>
          <IconButton
            size="small"
            sx={{ color: "inherit" }}
            aria-label={t("teach.attachments.clearSelection")}
            onClick={() => setSelected(new Set())}
          >
            <XIcon size={16} />
          </IconButton>
        </Stack>
      ) : null}

      {view === "tree" ? (
        <Box sx={{ position: "relative", pl: 3.75 }}>
          {/* Sống lưng: đường dọc nối tệp cấp khoá với mọi chương. */}
          <Box
            aria-hidden
            sx={{
              position: "absolute",
              left: 11,
              top: 14,
              bottom: 26,
              width: 2,
              borderRadius: 1,
              bgcolor: "primary.light",
              opacity: 0.5,
            }}
          />
          {/* Khối tệp cấp khoá — cắm vào THÂN, nên hiện ở mọi bài. */}
          <Box
            sx={{
              mb: 1,
              p: 2,
              border: "1.5px solid",
              borderColor: "primary.light",
              borderRadius: `${tokens.radius.md}px`,
              bgcolor: "action.hover",
            }}
          >
            <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, flex: 1 }}>
                {t("teach.attachments.courseScopeTitle")}
              </Typography>
              <Typography variant="caption" sx={{ color: "primary.main", fontWeight: 700 }}>
                {t("teach.attachments.shownInAll", { count: lessonCount })}
              </Typography>
            </Stack>
            <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mb: 1 }}>
              {t("teach.attachments.courseScopeHint")}
            </Typography>
            <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.75 }}>
              {courseFiles.map((f) => (
                <FileChip key={f.id} file={f} t={t} />
              ))}
            </Stack>
          </Box>

          {modules.map((m) => {
            const count = m.lessons.reduce((n, l) => n + (byLesson.get(l.id)?.length ?? 0), 0);
            const isOpen = open.has(m.id);
            return (
              <Box
                key={m.id}
                sx={{
                  position: "relative",
                  mb: 1,
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: `${tokens.radius.md}px`,
                  overflow: "hidden",
                  "&::before": {
                    content: '""',
                    position: "absolute",
                    left: -19,
                    top: 22,
                    width: 19,
                    height: 2,
                    bgcolor: "primary.light",
                    opacity: 0.5,
                  },
                }}
              >
                <Stack
                  component="button"
                  type="button"
                  direction="row"
                  aria-expanded={isOpen}
                  onClick={() =>
                    setOpen((prev) => {
                      const next = new Set(prev);
                      if (next.has(m.id)) next.delete(m.id);
                      else next.add(m.id);
                      return next;
                    })
                  }
                  sx={{
                    width: "100%",
                    alignItems: "center",
                    gap: 1.25,
                    px: 1.75,
                    py: 1.25,
                    border: "none",
                    bgcolor: "transparent",
                    cursor: "pointer",
                    font: "inherit",
                    color: "text.primary",
                    "&:hover": { bgcolor: "action.hover" },
                  }}
                >
                  <Typography variant="body2" sx={{ fontWeight: 600, flex: 1, textAlign: "left" }}>
                    {m.title}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{ color: count ? "text.secondary" : "text.disabled" }}
                  >
                    {count
                      ? t("teach.attachments.fileCount", { count })
                      : t("teach.attachments.moduleNoFiles")}
                  </Typography>
                  <ChevronIcon
                    size={18}
                    sx={{
                      color: "text.disabled",
                      transform: isOpen ? "rotate(180deg)" : "none",
                      transition: `transform ${tokens.motion.base} ${tokens.motion.ease}`,
                    }}
                  />
                </Stack>
                {isOpen ? (
                  <Box sx={{ borderTop: "1px solid", borderColor: "divider" }}>
                    {m.lessons.map((l) => (
                      <Box key={l.id} sx={{ px: 1.75, py: 1 }}>
                        <Typography variant="body2">{l.title}</Typography>
                        <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.75, mt: 0.75 }}>
                          {(byLesson.get(l.id) ?? []).map((f) => (
                            <FileChip key={f.id} file={f} t={t} />
                          ))}
                        </Stack>
                      </Box>
                    ))}
                  </Box>
                ) : null}
              </Box>
            );
          })}
        </Box>
      ) : (
        <Box
          sx={{
            display: "grid",
            gap: 1.5,
            gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
          }}
        >
          {visible.map((f) => {
            const isSel = selected.has(f.id);
            return (
              <Stack
                key={f.id}
                component="button"
                type="button"
                aria-pressed={isSel}
                onClick={() => toggle(f.id)}
                sx={{
                  p: 1.5,
                  gap: 0.75,
                  alignItems: "flex-start",
                  textAlign: "left",
                  border: "1.5px solid",
                  borderColor: isSel ? "primary.main" : "divider",
                  borderRadius: `${tokens.radius.md}px`,
                  bgcolor: "background.paper",
                  cursor: "pointer",
                  font: "inherit",
                  color: "text.primary",
                }}
              >
                <TypeChip mime={f.mime} fileName={f.fileName} />
                <Typography variant="body2" sx={{ fontWeight: 600, width: "100%" }} noWrap>
                  {f.name}
                </Typography>
                <Typography variant="caption" sx={{ color: "text.secondary" }}>
                  {formatSize(f.sizeBytes, t)}
                </Typography>
                <Typography
                  variant="caption"
                  sx={{
                    px: 0.75,
                    borderRadius: `${tokens.radius.xs}px`,
                    bgcolor: "action.hover",
                    color: f.lessonId ? "text.secondary" : "primary.main",
                    fontWeight: 700,
                    maxWidth: "100%",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {f.lessonId
                    ? (lessonTitle.get(f.lessonId) ?? f.lessonId)
                    : t("teach.attachments.moveToCourse")}
                </Typography>
              </Stack>
            );
          })}
        </Box>
      )}

      {/* Bảng chọn đích. KHÔNG có bước xác nhận sau nó — chọn đích chính là
          bước cân nhắc, và hệ quả được nói ra ngay tại đây. */}
      <Popover
        open={Boolean(moveAnchor)}
        anchorEl={moveAnchor}
        onClose={() => setMoveAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        slotProps={{ paper: { sx: { p: 1, width: 330, maxWidth: "100%" } } }}
      >
        <Typography
          variant="caption"
          sx={{ display: "block", px: 1.25, py: 1, fontWeight: 700, color: "text.secondary" }}
        >
          {t("teach.attachments.moveTitle", { count: selected.size })}
        </Typography>
        <Stack
          component="button"
          type="button"
          disabled={busy}
          onClick={() => void runBulk("move", null)}
          sx={{
            width: "100%",
            alignItems: "flex-start",
            p: 1.25,
            border: "none",
            borderRadius: `${tokens.radius.sm}px`,
            bgcolor: "transparent",
            cursor: "pointer",
            font: "inherit",
            color: "text.primary",
            "&:hover": { bgcolor: "action.hover" },
          }}
        >
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {t("teach.attachments.moveToCourse")}
          </Typography>
          <Typography variant="caption" sx={{ color: "primary.main", fontWeight: 600 }}>
            {t("teach.attachments.moveToCourseEffect", { count: lessonCount })}
          </Typography>
        </Stack>
        {modules.flatMap((m) =>
          m.lessons.map((l) => (
            <Stack
              key={l.id}
              component="button"
              type="button"
              disabled={busy}
              onClick={() => void runBulk("move", l.id)}
              sx={{
                width: "100%",
                alignItems: "flex-start",
                p: 1.25,
                border: "none",
                borderRadius: `${tokens.radius.sm}px`,
                bgcolor: "transparent",
                cursor: "pointer",
                font: "inherit",
                color: "text.primary",
                "&:hover": { bgcolor: "action.hover" },
              }}
            >
              <Typography variant="body2">{l.title}</Typography>
            </Stack>
          )),
        )}
      </Popover>

      {/* Xoá thì hỏi thật: mất object trên R2, không lấy lại được. */}
      <ModernDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t("teach.attachments.deleteManyTitle", { count: selected.size })}
        icon={<TrashIcon size={20} />}
        footer={
          <>
            <ModernButton buttonVariant="ghost" onClick={() => setConfirmDelete(false)}>
              {t("teach.attachments.deleteNo")}
            </ModernButton>
            <ModernButton
              buttonVariant="primary"
              disabled={busy}
              sx={{ bgcolor: "error.main", "&:hover": { bgcolor: "error.dark" } }}
              onClick={() => void runBulk("delete")}
            >
              {t("teach.attachments.deleteManyConfirm", { count: selected.size })}
            </ModernButton>
          </>
        }
      >
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {t("teach.attachments.deleteManyBody")}
        </Typography>
        <Typography variant="caption" sx={{ display: "block", mt: 1, color: "text.secondary" }}>
          {t("teach.attachments.deleteManyTotal", { size: formatSize(selectedTotal, t) })}
        </Typography>
      </ModernDialog>

      {storage ? (
        <Box sx={{ mt: 2, pt: 1.5, borderTop: "1px solid", borderColor: "divider" }}>
          <Stack direction="row" sx={{ justifyContent: "space-between", mb: 0.75 }}>
            <Typography variant="caption">{t("teach.attachments.storageUsed")}</Typography>
            <Typography variant="caption" sx={{ fontWeight: 700 }}>
              {storage.usedMb} / {storage.limitMb} MB
            </Typography>
          </Stack>
          <Box sx={{ height: 7, borderRadius: 1, bgcolor: "action.hover", overflow: "hidden" }}>
            <Box
              sx={{
                height: "100%",
                bgcolor: "primary.main",
                width: `${Math.min(100, (storage.usedMb / Math.max(1, storage.limitMb)) * 100)}%`,
              }}
            />
          </Box>
        </Box>
      ) : null}
    </Box>
  );
}

function FileChip({
  file,
  t,
}: {
  file: Attachment;
  t: (key: string, vars?: Record<string, unknown>) => string;
}) {
  return (
    <Stack
      direction="row"
      sx={{
        alignItems: "center",
        gap: 0.75,
        px: 1,
        py: 0.5,
        border: "1px solid",
        borderColor: "divider",
        borderRadius: `${tokens.radius.xs}px`,
        bgcolor: "background.paper",
      }}
    >
      <TypeChip mime={file.mime} fileName={file.fileName} small />
      <Typography variant="caption" sx={{ fontWeight: 600 }}>
        {file.name}
      </Typography>
      <Typography variant="caption" sx={{ color: "text.disabled" }}>
        {formatSize(file.sizeBytes, t as never)}
      </Typography>
    </Stack>
  );
}

function TypeChip({
  mime,
  fileName,
  small = false,
}: {
  mime: string;
  fileName: string;
  small?: boolean;
}) {
  const size = small ? 24 : 34;
  return (
    <Box
      aria-hidden
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        display: "grid",
        placeItems: "center",
        borderRadius: `${tokens.radius.xs}px`,
        bgcolor: "action.hover",
        color: TONE_COLOR[attachmentTone(mime)],
        fontSize: small ? 8 : 9.5,
        fontWeight: 700,
      }}
    >
      {attachmentLabel(mime, fileName)}
    </Box>
  );
}
```

> **Kiểm trước khi code:** (a) `ModernTextField` có nhận `label` + `id` + `size` không — xem
> `src/components/ModernTextField/index.tsx`; nếu chữ ký khác thì đổi lời gọi, **đừng** sửa component
> dùng chung. (b) Test dùng `getByRole("button", { name: /Đề cương/ })` — thẻ tệp trong lưới là
> `Stack component="button"`, tên khả truy cập sẽ ghép từ nội dung bên trong; nếu RTL không khớp,
> thêm `aria-label={f.name}` vào thẻ đó thay vì đổi test.

- [ ] **Step 4: Chạy test, xác nhận XANH**

Run: `npx vitest run src/app/teach/components/CourseFileHub.test.tsx`
Expected: PASS toàn bộ.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/teach/components/CourseFileHub.tsx src/app/teach/components/CourseFileHub.test.tsx
git add src/app/teach/components/CourseFileHub.tsx src/app/teach/components/CourseFileHub.test.tsx
git commit -m "feat(attachments): CourseFileHub cay song lung + luoi + hang loat (D-331)"
```

---

### Task 9: Ráp Hub vào `CourseEditor` (ngăn kéo 840px)

**Files:**

- Modify: `src/app/teach/components/CourseEditor.tsx` (~dòng 1266-1282)

**Quyết định đã chốt:** ngăn kéo, **không** phải tab riêng — cả 7 mục khác trên thanh quản lí đều mở
overlay, để một mục đổi cả trang là mục duy nhất lệch nhịp. `ModernFormDrawer` **đã có** prop `width`
(mặc định 520, `src/components/ModernFormDrawer/index.tsx:24`) và tự thu về `100%` dưới breakpoint
`sm`, nên **không** phải sửa component dùng chung.

- [ ] **Step 1: Đổi import**

Thay `import AttachmentManager from "./AttachmentManager";` (dòng 93) — **giữ lại** nếu còn chỗ khác
dùng; thêm:

```ts
import CourseFileHub from "./CourseFileHub";
```

- [ ] **Step 2: Thay nội dung ngăn kéo**

Trong khối `{/* ── Tệp của khoá học (D-329) ── */}` (~dòng 1266), đổi `ModernFormDrawer` thành:

```tsx
{
  /* ── Trung tâm tệp của khoá (D-329 → D-331) ──
          840px thay vì 520 mặc định: cây chương→bài và lưới thẻ đều cần bề
          ngang. `width` là prop có sẵn của ModernFormDrawer và nó tự thu về
          100% dưới breakpoint sm, nên máy nhỏ không bị tràn. */
}
<ModernFormDrawer
  open={filesOpen}
  onClose={() => setFilesOpen(false)}
  width={840}
  title={t("teach.attachments.hubTitle")}
  footer={
    <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end" }}>
      <Button variant="outlined" onClick={() => setFilesOpen(false)}>
        {t("common.close")}
      </Button>
    </Stack>
  }
>
  <CourseFileHub
    courseId={course.id}
    modules={course.modules.map((m) => ({
      id: m.id,
      title: resolveLocale(m.title as LocalizedString, locale),
      lessons: m.lessons.map((l) => ({
        id: l.id,
        title: resolveLocale(l.title as LocalizedString, locale),
      })),
    }))}
  />
</ModernFormDrawer>;
```

> **Kiểm trước khi code:** `resolveLocale` và `locale` đã được import/khai báo trong file này
> (`CourseEditor.tsx:104` dùng `useLocale`, dòng 108 import `resolveLocale`). Xác nhận tên biến
> locale thật trong component rồi dùng đúng tên đó. Nếu `m.title` đã là `string` sau
> `SafeCourseDetail`, bỏ `resolveLocale` đi cho gọn — **đọc kiểu thật trước khi quyết**.

- [ ] **Step 3: Chạy test + build**

```bash
npx vitest run src/app/teach/components/CourseEditor.test.tsx
npm run lint
npm run build
```

Expected: xanh. Test save-flow flaky có sẵn nếu đỏ thì chạy lại xác nhận là flake.

- [ ] **Step 4: Commit**

```bash
npx prettier --write src/app/teach/components/CourseEditor.tsx
git add src/app/teach/components/CourseEditor.tsx
git commit -m "feat(attachments): ngan keo tep dung CourseFileHub rong 840px (D-331)"
```

---

### Task 10: Danh sách tệp phía học sinh

**Files:**

- Modify: `src/app/courses/components/AttachmentList.tsx`
- Test: `src/app/courses/components/AttachmentList.test.tsx`

**Thêm gì:** thẻ loại tệp có màu (để phân biệt slide với bài tập mà không phải đọc hết tên) và
trạng thái "chương đang khoá" thay cho danh sách rỗng.

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/app/courses/components/AttachmentList.test.tsx`:

```tsx
it("hiện nhãn loại tệp cạnh mỗi dòng", () => {
  renderList({ lessonFiles: [FILE_PDF], courseFiles: [] });
  expect(screen.getByText("PDF")).toBeInTheDocument();
});

it("chương đang khoá thì nói rõ vì sao, không hiện danh sách rỗng", () => {
  renderList({ lessonFiles: [], courseFiles: [], locked: true });
  expect(screen.getByText(/khi chương được mở theo lịch/)).toBeInTheDocument();
  expect(screen.queryByText("Chưa có tệp nào")).not.toBeInTheDocument();
});
```

> **Cần đọc trước:** file test hiện có để lấy đúng helper render và fixture. `FILE_PDF` phải có
> `mime: "application/pdf"` và `fileName` kết thúc `.pdf`.

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/app/courses/components/AttachmentList.test.tsx`
Expected: FAIL — chưa có nhãn loại tệp, chưa có prop `locked`.

- [ ] **Step 3: Sửa component**

Thêm prop `locked?: boolean` vào `AttachmentList`, và nhánh sớm **trước** nhánh rỗng hiện có:

```tsx
// Chương bị khoá thì tệp cũng khoá — nhưng phải nói vì sao. Hiện "chưa có tệp
// nào" ở đây là nói dối: tệp có, chỉ chưa tới lúc.
if (locked) {
  return (
    <Box sx={{ textAlign: "center", color: "text.secondary", py: 4, px: 1 }}>
      <LockIcon size={40} sx={{ color: "text.disabled", mb: 1 }} />
      <Typography variant="body2" sx={{ maxWidth: "26ch", mx: "auto" }}>
        {t("courses.notes.filesLocked")}
      </Typography>
    </Box>
  );
}
```

Trong `Row`, thay `<FileIcon size={18} …/>` bằng thẻ nhãn loại tệp (dùng đúng `TONE_COLOR` +
`attachmentLabel` như Task 7; copy hàm `TypeChip` sang file này hoặc **tốt hơn** — nếu cả ba nơi
dùng y hệt, chuyển `TypeChip` thành `src/components/AttachmentTypeChip/index.tsx` rồi cả ba import).

> **Quyết định cần thực hiện ở bước này:** nếu tới đây đã có **ba** bản sao `TypeChip`
> (AttachmentManager, CourseFileHub, AttachmentList) thì **phải** rút thành component dùng chung
> `src/components/AttachmentTypeChip/` và sửa cả ba nơi import — `CLAUDE.md` §Conventions cấm nhân
> bản component. Tạo mới trong `src/components/` là được phép; đây là component MỚI, không phải sửa
> component dùng chung sẵn có, nên không cần hỏi owner.

- [ ] **Step 4: Truyền `locked` từ nơi gọi**

Grep `<AttachmentList` để tìm nơi render (dự kiến `LessonSideRail.tsx`). Truyền cờ khoá của module
đang xem xuống. Nếu chỗ đó **chưa có** thông tin khoá, **đừng** tự chế: để nguyên `locked` không
truyền (mặc định `false`) và ghi lại vào Nợ kỹ thuật — `get-course-player` đã che tệp của module bị
khoá nên hành vi vẫn đúng, chỉ là thông điệp chưa đẹp.

- [ ] **Step 5: Chạy test, xác nhận XANH**

Run: `npx vitest run src/app/courses/components/AttachmentList.test.tsx`
Expected: PASS toàn bộ.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/app/courses/components/AttachmentList.tsx src/app/courses/components/AttachmentList.test.tsx
git add src/app/courses/components/AttachmentList.tsx src/app/courses/components/AttachmentList.test.tsx
git commit -m "feat(attachments): danh sach hoc sinh co nhan loai tep va trang thai khoa (D-331)"
```

---

### Task 11: Decision Log + kiểm tra cuối

**Files:**

- Modify: `docs/changelogs.html`

- [ ] **Step 1: Chạy toàn bộ kiểm tra**

```bash
npm run lint
npm run build
npx vitest run src/lib/attachment-display.test.ts src/lib/usage-metering.test.ts src/app/api/attachments src/app/teach/components/AttachmentManager.test.tsx src/app/teach/components/CourseFileHub.test.tsx src/app/courses/components/AttachmentList.test.tsx
```

Expected: tất cả xanh.

- [ ] **Step 2: Append entry**

**KHÔNG đọc cả file.** `Edit` phần đuôi `];`, chèn ngay trước nó:

```js
,{ "id":"D-331", "date":"2026-08-05", "decision":"**Trung tâm tệp của khoá + panel tệp nâng cấp.** Ngăn kéo `ModernFormDrawer width={840}` (KHÔNG phải tab riêng — 7 mục khác trên thanh quản lí đều là overlay) chứa `CourseFileHub`: cây chương→bài có **sống lưng phạm vi** (đường dọc, tệp cấp khoá cắm vào thân nên hiện ở mọi bài) và lưới phẳng để chọn nhiều / đổi phạm vi / xoá hàng loạt. Panel trong trình soạn bài thêm thẻ 'Tệp của khoá học' (chỉ đọc), tải về, đổi tên tại chỗ, và xác nhận xoá tại dòng thay `window.confirm`.",
   "notes":"**Ma sát tỉ lệ với mức khó đảo ngược:** đổi phạm vi KHÔNG có hộp thoại xác nhận — bảng chọn đích đã là bước cân nhắc và nó nói ra hệ quả ('Sẽ hiện ở cả N bài'); xoá thì CÓ, vì mất object R2 là không lấy lại được. CỐ Ý không dựa vào 'Hoàn tác': `useSnackbar()` chỉ nhận message + severity, không có nút hành động, thêm undo là phải sửa context dùng chung. **Bug đã sửa kèm:** `getUsageSummary` tính dung lượng chỉ từ `mediaAsset`, không gọi `usedBytesForOwner`, nên từ D-329 trang Mức sử dụng báo thiếu tệp đính kèm trong khi cổng chặn upload lại tính — nay cả hai dùng chung một hàm. **Bẫy đã chặn:** PATCH và bulk đều kiểm bài đích thuộc đúng khoá (không thì đẩy được tệp sang khoá khác), bulk bắt mọi id cùng một khoá và 404 nếu thiếu id thay vì âm thầm làm phần còn lại. `?withStorage=1` tính quota trên **chủ khoá** chứ không phải người gọi — `/api/teach/usage` trả quota của chính người đăng nhập nên co-teacher sẽ thấy sai số.",
   "tags":["UI","Teaching","Storage"] }
```

- [ ] **Step 3: Commit**

```bash
git add docs/changelogs.html
git commit -m "docs: D-331 trung tam tep cua khoa"
```

---

## Nợ kỹ thuật (cố ý để lại)

| Món                                                       | Vì sao hoãn                                                                                                                                                          |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thanh tiến trình từng tệp lúc tải lên                     | Cần đổi `fetch` sang `XMLHttpRequest` để đọc `upload.onprogress` — `fetch` không báo tiến trình upload. Đủ lớn để tách riêng; hiện dùng `busy` của `ModernDropzone`. |
| Kéo thả sắp thứ tự tệp                                    | API đã sẵn sàng (Task 4 nhận `sortOrder`) nhưng UI cần `dnd-kit` như `CourseEditor` đang dùng. Làm sau, không chặn gì.                                               |
| Dropzone ngang thấp như bản thiết kế                      | Phải thêm prop `dense` vào `ModernDropzone` dùng chung ⇒ theo `CLAUDE.md` phải hỏi owner trước.                                                                      |
| Bits mồ côi trên R2 khi tải hỏng giữa chừng               | Có từ D-329. Trung tâm tệp là chỗ hợp lí để thêm mục dọn dẹp sau này.                                                                                                |
| `locked` cho `AttachmentList` nếu nơi gọi chưa có cờ khoá | Xem Task 10 Step 4 — hành vi vẫn đúng (player đã che), chỉ thiếu thông điệp.                                                                                         |

## Self-review

- **Spec coverage:** panel 2 thẻ + tải về + đổi tên + xoá tại dòng (Task 7) · Hub cây sống lưng +
  lưới + chọn nhiều (Task 8) · ngăn kéo 840 (Task 9) · đổi phạm vi không hỏi lại, xoá thì hỏi
  (Task 5 + 8) · dung lượng theo chủ khoá (Task 6) · học sinh (Task 10) · i18n vi+en (Task 2) ·
  Decision Log (Task 11). Tiến trình từng tệp và kéo-sắp-thứ-tự **cố ý** đẩy sang Nợ kỹ thuật, đã
  ghi lý do.
- **Không placeholder:** mọi step có code thật hoặc lệnh thật. Sáu chỗ yêu cầu đọc file trước khi
  viết đều nói rõ đọc gì và phải làm gì với từng khả năng — không để người thi hành tự đoán.
- **Type nhất quán:** `AttachmentTone` (7 giá trị) khai ở Task 3, dùng nguyên ở Task 7 và 8.
  `Attachment`/`AttachmentDto` cùng bộ trường với DTO server (`id, name, fileName, mime, sizeBytes,
lessonId, sortOrder, createdAt`). `storage` là `{usedMb, limitMb} | null` ở cả Task 6 (server) và
  Task 8 (client). Bulk body `{ids, action, lessonId?}` khớp giữa Task 5 và Task 8.
