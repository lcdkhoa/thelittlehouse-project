# QA Audit 2026-08-05 — Sửa 3 lỗi HIGH — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: dùng `superpowers:executing-plans` (Inline
> Execution, tuần tự trong phiên, dừng ở checkpoint để owner xem). **KHÔNG** dùng
> `superpowers:subagent-driven-development` — đây là luật của repo (CLAUDE.md §Conventions).
> Các bước dùng checkbox (`- [ ]`) để theo dõi.

**Goal:** Đóng 3 lỗi HIGH tìm được trong đợt audit QA 2026-08-05: (H1) không còn đường upload/đổi
tên tệp cấp khoá học, (H2) server không kiểm giới hạn thời gian bài thi, (H3) dung lượng tệp đính
kèm do client khai nên vượt được quota trả phí.

**Architecture:** Ba mảng độc lập, không phụ thuộc nhau, commit riêng.

- **H1** — không viết component mới: mount lại `AttachmentManager` (phạm vi khoá) **bên trong**
  khối "tệp cấp khoá" của `CourseFileHub`, thêm đúng **một** prop tuỳ chọn `onChanged` để hub tự
  tải lại lưới/quota sau khi con thay đổi dữ liệu. Tuân thủ luật "reuse shared components".
- **H2** — thêm một hàm thuần vào `src/lib/quiz-exam.ts` (`isAttemptOverdue`) + hằng grace, rồi
  chốt ở route submit theo semantics **Moodle `autoabandon`**: quá hạn ⇒ finalize attempt thành
  điểm 0/`passed:false` (để không tái sử dụng được) và trả `DomainError("QUIZ_TIME_EXPIRED", 409)`.
- **H3** — cho `objectExists` một người bạn `objectSize` (đã có sẵn `HeadObjectCommand`, chỉ là
  đang bỏ `ContentLength`), rồi route register lấy **kích cỡ thật từ R2** làm chân lý, kiểm lại
  hạn mức/quota trên số đó, và xoá object mồ côi khi từ chối.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9, Prisma 7, Vitest + RTL, zod, `@aws-sdk/client-s3`.

---

## Global Constraints

Áp cho **mọi** task dưới đây, không nhắc lại từng chỗ:

- **KHÔNG BỊA CODE.** Mọi khẳng định về hành vi phải dựa trên thứ vừa đọc trong repo. Chưa chắc thì
  `grep`/`Read` trước, hoặc dừng hỏi owner.
- **TDD bắt buộc.** Bug fix ⇒ **phải** có test tái hiện bug, viết TRƯỚC khi sửa, và **phải thấy nó
  ĐỎ** rồi mới sửa cho xanh. Không có test đỏ ⇒ chưa chứng minh được là bug.
- **Ngưỡng coverage cho phần code mới: ~70%** là đủ để merge. **TUYỆT ĐỐI không hạ**
  `coverage-baseline.json` hay floor trong `vitest.config.ts`.
- **i18n:** mọi chữ người dùng thấy phải có ở **cả** `src/i18n/messages/vi.ts` **và**
  `src/i18n/messages/en.ts`. Không hardcode tiếng Việt/Anh trong component.
- **Test đủ 4 vai** khi hành vi rẽ theo vai: `student` / `teacher` (owner) / **co-teacher ACCEPTED** /
  `admin`. Assert **hành vi quan sát được**, không assert lời gọi mock.
- **Prettier:** chỉ chạy `npx prettier --write <đúng file đã sửa>`. **KHÔNG** `npm run format`
  (format cả repo, ~873 file churn do CRLF).
- **Git:** author `lcdkhoa <lcdkhoa@hotmail.com>`, **KHÔNG** thêm trailer `Co-Authored-By:`.
  Commit message nhiều dòng thì dùng `git commit -F <file>` (here-string là cú pháp PowerShell,
  chạy trong Bash sẽ làm subject sai).
- **Không đụng DB thật, không tạo migration.** Cả 3 fix đều không cần đổi schema.
- Chạy test **có khoanh vùng** (`npx vitest run <path>`), không chạy full suite trừ bước cuối.
- Biết trước: `format:check` báo ~873 file do CRLF — **đừng đuổi theo**. `QuizEditor.test.tsx` /
  `CourseEditor.test.tsx` có test save-flow flaky sẵn.

---

## Bối cảnh: 3 lỗi HIGH (chứng cứ đã xác minh tận mắt)

### H1 — D-331 xoá mất đường DUY NHẤT để upload tệp cấp khoá học

- `git show 257247f9 -- src/app/teach/components/CourseEditor.tsx` cho thấy ngăn kéo "Tệp" đã đổi
  `<AttachmentManager courseId lessonId={null} />` → `<CourseFileHub …>`.
- `CourseFileHub.tsx` **không** import `ModernDropzone`, **không** gọi `upload-url`
  (`grep -c "upload\|Dropzone" src/app/teach/components/CourseFileHub.tsx` ⇒ `0`).
- `AttachmentManager` giờ chỉ còn 1 nơi dùng: `LessonEditor.tsx:1747` với `lessonId={lesson.id}`;
  thẻ "Tệp của khoá học" trong đó là `readOnly` (`AttachmentManager.tsx:286`).
- ⇒ Khoá **chưa có bài nào**: không thể tạo tệp cấp khoá bằng bất kỳ cách nào. Khoá có bài: chỉ còn
  đường vòng upload-vào-bài → hub → lưới → chọn → Move. Tệp cấp khoá cũng **không đổi tên được nữa**.

### H2 — Giới hạn thời gian bài thi không được kiểm ở server

- `start/route.ts:257` gửi `timeLimitSeconds` cho client; `submit/route.ts:198-201` chỉ dùng
  `pendingAttempt.startedAt` để **tính** `durationSeconds`.
- `grep -rn "timeLimit" src/lib src/app/api` ⇒ **không có** chỗ nào so elapsed vs hạn.
- Đồng hồ chỉ tồn tại ở client (`src/contexts/QuizTimerContext.tsx`), có auto-submit khi hết giờ
  và cả khi quay lại thấy đã hết giờ — nên người dùng **trung thực** nộp gần đúng hạn (cần grace
  cho lệch đồng hồ + mạng), còn kẻ can thiệp client thì nộp lúc nào cũng được, điểm tính bình thường.

### H3 — `sizeBytes` do client khai ⇒ vượt quota trả phí

- `courses/[id]/attachments/route.ts:197` lưu `sizeBytes: body.sizeBytes` (client gửi).
- Bước xác thực duy nhất là `attachmentObjectExists` → `objectExists`
  (`cloudflare-bucket.ts:117-129`) — **gọi `HeadObjectCommand` rồi bỏ luôn `ContentLength`**.
- `presignAttachmentPut` (`attachment-content.ts:34-40`) chỉ ký `Key` + `ContentType`: presigned
  PUT **không** ràng buộc content-length.
- `usedBytesForOwner` (`media-storage.ts:21-24`) cộng đúng cột sai đó ⇒ quota, thanh dung lượng và
  cổng chặn upload đều sai theo.

---

## File Structure

| File                                                    | Trách nhiệm sau khi sửa                                                     |
| ------------------------------------------------------- | --------------------------------------------------------------------------- |
| `src/app/teach/components/AttachmentManager.tsx`        | (H1) thêm prop tuỳ chọn `onChanged?: () => void`, gọi sau upload/rename/xoá |
| `src/app/teach/components/AttachmentManager.test.tsx`   | (H1) test `onChanged` + test upload ở phạm vi khoá (`lessonId={null}`)      |
| `src/app/teach/components/CourseFileHub.tsx`            | (H1) khối tệp cấp khoá = `<AttachmentManager lessonId={null} onChanged>`    |
| `src/app/teach/components/CourseFileHub.test.tsx`       | (H1) stub `./AttachmentManager` + test wiring                                |
| `src/lib/quiz-exam.ts`                                  | (H2) `EXAM_SUBMIT_GRACE_SECONDS`, `isAttemptOverdue()`                       |
| `src/lib/quiz-exam.test.ts`                             | (H2) test biên của `isAttemptOverdue`                                        |
| `src/app/api/lessons/[id]/quiz/submit/route.ts`         | (H2) chốt quá hạn: abandon attempt + 409                                     |
| `src/app/api/lessons/[id]/quiz/submit/route.test.ts`    | (H2) test đỏ + sửa 1 fixture `startedAt` cũ                                  |
| `src/utils/cloudflare-bucket.ts`                        | (H3) `objectSize(key): Promise<number \| null>`                              |
| `src/utils/cloudflare-bucket.test.ts`                   | (H3) test `objectSize`                                                       |
| `src/utils/attachment-content.ts`                       | (H3) `attachmentObjectSize(key)`                                             |
| `src/app/api/courses/[id]/attachments/route.ts`         | (H3) dùng size thật của R2, kiểm lại cap+quota, xoá object mồ côi            |
| `src/app/api/courses/[id]/attachments/route.test.ts`    | (H3) test đỏ cho size gian lận                                               |
| `src/i18n/messages/vi.ts` / `en.ts`                     | (H2) `errors.domain.QUIZ_TIME_EXPIRED`; (H3) `errors.field.attachmentSizeMismatch` |
| `docs/changelogs.html`                                  | Cuối phiên: append `D-333`                                                   |

---

# PHẦN A — H1: trả lại đường upload/đổi tên tệp cấp khoá học

## Task 1: `AttachmentManager` báo cho cha biết dữ liệu đã đổi

**Files:**

- Modify: `src/app/teach/components/AttachmentManager.tsx` (thêm prop, gọi ở 3 chỗ)
- Test: `src/app/teach/components/AttachmentManager.test.tsx`

**Interfaces:**

- Produces:
  ```ts
  export default function AttachmentManager({
    courseId,
    lessonId,
    onChanged,
  }: {
    courseId: string;
    lessonId: string | null;
    /** Gọi sau MỖI lần dữ liệu tệp đổi thật (upload xong 1 tệp / đổi tên xong / xoá xong).
     *  Cha dùng để tải lại danh sách tổng + quota. Tuỳ chọn: LessonEditor không cần. */
    onChanged?: () => void;
  });
  ```
- Consumes: không.

> **Vì sao thêm prop chứ không fork:** CLAUDE.md cấm tạo component gần-trùng; luật là "extend that
> component (e.g. add a prop) and ask the user before doing so". Owner đã duyệt hướng này khi duyệt
> plan — **không hỏi lại**.

- [ ] **Step 1: Viết test ĐỎ**

Thêm vào cuối `src/app/teach/components/AttachmentManager.test.tsx` (đọc đầu file trước để dùng
đúng helper `render`/`mockFetch` đang có ở đó — **không** tự dựng helper mới):

```tsx
describe("AttachmentManager — onChanged (H1)", () => {
  it("gọi onChanged sau khi upload xong một tệp ở phạm vi KHOÁ", async () => {
    const onChanged = vi.fn();
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      const u = String(url);
      if (u.includes("/upload-url")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: { uploadUrl: "https://r2.example/put", key: "courses/c1/attachments/x.pdf" },
          }),
        } as never;
      }
      if (u === "https://r2.example/put") return { ok: true, status: 200 } as never;
      if (init?.method === "POST") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              attachment: {
                id: "a9",
                name: "moi.pdf",
                fileName: "moi.pdf",
                mime: "application/pdf",
                sizeBytes: 10,
                lessonId: null,
              },
            },
          }),
        } as never;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: { attachments: [] } }),
      } as never;
    }) as never;

    render(<AttachmentManager courseId="c1" lessonId={null} onChanged={onChanged} />);

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, new File(["x"], "moi.pdf", { type: "application/pdf" }));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("gọi onChanged sau khi xoá xong", async () => {
    const onChanged = vi.fn();
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "DELETE") return { ok: true, status: 200 } as never;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            attachments: [
              {
                id: "a1",
                name: "Đề cương",
                fileName: "de-cuong.pdf",
                mime: "application/pdf",
                sizeBytes: 1024,
                lessonId: null,
              },
            ],
          },
        }),
      } as never;
    }) as never;

    render(<AttachmentManager courseId="c1" lessonId={null} onChanged={onChanged} />);
    await screen.findByText("Đề cương");

    await userEvent.click(screen.getByLabelText("Xoá"));
    await userEvent.click(screen.getByRole("button", { name: "Xoá" }));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("KHÔNG gọi onChanged khi thao tác thất bại (xoá lỗi)", async () => {
    const onChanged = vi.fn();
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "DELETE") return { ok: false, status: 500 } as never;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            attachments: [
              {
                id: "a1",
                name: "Đề cương",
                fileName: "de-cuong.pdf",
                mime: "application/pdf",
                sizeBytes: 1024,
                lessonId: null,
              },
            ],
          },
        }),
      } as never;
    }) as never;

    render(<AttachmentManager courseId="c1" lessonId={null} onChanged={onChanged} />);
    await screen.findByText("Đề cương");
    await userEvent.click(screen.getByLabelText("Xoá"));
    await userEvent.click(screen.getByRole("button", { name: "Xoá" }));

    await waitFor(() => expect(screen.getByText("Đề cương")).toBeInTheDocument());
    expect(onChanged).not.toHaveBeenCalled();
  });
});
```

> **Bẫy đã biết (D-329):** `renderWithProviders` mặc định `locale: "en"`. Nếu helper `render` trong
> file test này **không** truyền `{ locale: "vi" }` thì mọi chuỗi assert ở trên phải là tiếng Anh
> (`"Delete"`, …). **ĐỌC đầu file trước khi viết**, rồi dùng đúng locale mà file đang dùng — đừng
> đoán. Nhãn nút lấy từ `teach.attachments.deleteYes` / `.rename` / `.deleteNo`.

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/app/teach/components/AttachmentManager.test.tsx -t "onChanged"
```

Kỳ vọng: FAIL — `onChanged` không bao giờ được gọi (prop chưa tồn tại; TS cũng sẽ báo prop lạ).

- [ ] **Step 3: Sửa tối thiểu**

`src/app/teach/components/AttachmentManager.tsx`:

1. Đổi signature (khoảng dòng 52-58):

```tsx
export default function AttachmentManager({
  courseId,
  lessonId,
  onChanged,
}: {
  courseId: string;
  lessonId: string | null;
  /**
   * Gọi sau MỖI lần dữ liệu tệp đổi thật. Cha (CourseFileHub) dùng để tải lại
   * lưới + thanh dung lượng, vì hai component giữ hai bản danh sách riêng và
   * bản của cha sẽ cũ ngay sau lần upload đầu (H1, audit 2026-08-05).
   * Tuỳ chọn: LessonEditor không có gì để làm mới nên không truyền.
   */
  onChanged?: () => void;
}) {
```

2. Trong `saveRename`, ngay sau `setRenaming(null);`:

```tsx
      onChanged?.();
```

3. Trong `handleFiles`, ngay sau `setFiles((prev) => [...prev, reg.data.attachment]);`:

```tsx
        onChanged?.();
```

4. Trong `remove`, đổi nhánh thành công:

```tsx
      if (res.ok) {
        setFiles((prev) => prev.filter((f) => f.id !== id));
        onChanged?.();
      } else snackbar.error(t("teach.attachments.uploadFailed"));
```

- [ ] **Step 4: Chạy lại toàn bộ file test này (không chỉ `-t`)**

```bash
npx vitest run src/app/teach/components/AttachmentManager.test.tsx
```

Kỳ vọng: **PASS toàn bộ** (13 test cũ + 3 test mới). Nếu test cũ vỡ ⇒ dừng, đọc lỗi, KHÔNG sửa
test cũ để làm xanh trước khi hiểu vì sao vỡ.

- [ ] **Step 5: Test hồi quy cho nơi dùng còn lại**

```bash
npx vitest run src/app/teach/components/LessonEditor.attachments.test.tsx
```

Kỳ vọng: PASS (prop tuỳ chọn, `LessonEditor` không truyền ⇒ không đổi hành vi).

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/app/teach/components/AttachmentManager.tsx src/app/teach/components/AttachmentManager.test.tsx
git add src/app/teach/components/AttachmentManager.tsx src/app/teach/components/AttachmentManager.test.tsx
git commit -m "fix(attachments): AttachmentManager bao cho cha biet du lieu da doi (H1)"
```

---

## Task 2: Khối "tệp cấp khoá" của `CourseFileHub` dùng lại `AttachmentManager`

**Files:**

- Modify: `src/app/teach/components/CourseFileHub.tsx` (khối course-scope, dòng ~274-301)
- Test: `src/app/teach/components/CourseFileHub.test.tsx`

**Interfaces:**

- Consumes: `AttachmentManager` với prop `onChanged` (Task 1).
- Produces: không đổi API của `CourseFileHub` (`{ courseId, modules }` giữ nguyên) ⇒
  `CourseEditor.tsx:1287` **không cần sửa**.

> ### ⚠️ HAI BẪY TEST — đọc trước khi viết một dòng nào
>
> 1. **`CourseFileHub.test.tsx` khoá fetch theo key đã bỏ query string**
>    (`CourseFileHub.test.tsx:37-44`: `` `${init?.method ?? "GET"} ${String(url).split("?")[0]}` ``).
>    `AttachmentManager` gọi `GET /api/courses/c1/attachments?lessonId=course` ⇒ **trùng key** với
>    handler của hub và sẽ nhận **cả** `FILES` (gồm tệp của bài `l1`), làm test
>    `"tách tệp cấp khoá lên khối riêng, không trộn vào cây bài"` (dòng 59) vỡ.
>    ⇒ **Bắt buộc `vi.mock("./AttachmentManager", …)` trong file test này**, đúng như D-329 đã làm
>    với `LessonEditor.*.test.tsx`. Hành vi upload thật đã được Task 1 chứng minh ở đúng chỗ của nó.
> 2. **`CourseEditor.attachments.test.tsx` đã stub `./CourseFileHub`** (dòng 37) ⇒ task này
>    **không** làm vỡ nó. Vẫn phải chạy lại để xác nhận, đừng suy đoán.

- [ ] **Step 1: Viết test ĐỎ**

Thêm `vi.mock` vào `CourseFileHub.test.tsx`, **ngay sau `import CourseFileHub from "./CourseFileHub";`**
(vi.mock được hoist nên vị trí trong file không quan trọng, nhưng đặt cạnh import cho dễ đọc):

```tsx
// Con nặng: nó tự fetch danh sách của RIÊNG phạm vi khoá, và vì map fetch ở dưới
// bỏ query string nên nó sẽ nhận cả tệp của bài — làm nhoè phép assert "tách khối".
// Hành vi thật của nó được phủ ở AttachmentManager.test.tsx.
vi.mock("./AttachmentManager", () => ({
  default: ({ lessonId, onChanged }: { lessonId: string | null; onChanged?: () => void }) => (
    <div data-testid="attachment-manager" data-scope={lessonId === null ? "course" : lessonId}>
      <button type="button" onClick={() => onChanged?.()}>
        giả-lập-đã-đổi
      </button>
    </div>
  ),
}));
```

Rồi thêm describe mới ở cuối file:

```tsx
describe("CourseFileHub — upload tệp cấp khoá (H1)", () => {
  it("khối tệp cấp khoá có trình quản lý tệp ở ĐÚNG phạm vi khoá", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);

    const mgr = await screen.findByTestId("attachment-manager");
    expect(mgr).toHaveAttribute("data-scope", "course");
  });

  it("con báo đã đổi ⇒ hub tải lại danh sách + dung lượng", async () => {
    const list = vi.fn(listOk());
    mockFetch({ "GET /api/courses/c1/attachments": list });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await screen.findByTestId("attachment-manager");
    expect(list).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: "giả-lập-đã-đổi" }));

    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/app/teach/components/CourseFileHub.test.tsx -t "H1"
```

Kỳ vọng: FAIL — không tìm thấy `attachment-manager` (hub chưa render con nào).

- [ ] **Step 3: Sửa tối thiểu**

`src/app/teach/components/CourseFileHub.tsx`:

1. Thêm import (cạnh các import `./` khác):

```tsx
import AttachmentManager from "./AttachmentManager";
```

2. Thay **phần thân** của khối tệp cấp khoá. Hiện tại (dòng ~296-300) là:

```tsx
            <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.75 }}>
              {courseFiles.map((f) => (
                <FileChip key={f.id} file={f} t={t} />
              ))}
            </Stack>
```

Đổi thành:

```tsx
            {/* Dùng lại AttachmentManager thay vì vẽ chip tĩnh: D-331 thay ngăn kéo
                AttachmentManager → CourseFileHub và làm MẤT luôn đường upload/đổi
                tên tệp cấp khoá (audit 2026-08-05, H1). Đây là chỗ đúng để trả nó
                về — khối này CHÍNH LÀ phạm vi khoá. `onChanged` để lưới + thanh
                dung lượng của hub không bị cũ sau lần upload đầu. */}
            <AttachmentManager courseId={courseId} lessonId={null} onChanged={load} />
```

3. Xoá `courseFiles` nếu không còn chỗ dùng (dòng 112) và xoá `FileChip` nếu không còn chỗ dùng.
   **Kiểm bằng grep trước khi xoá**, vì `FileChip` còn được dùng cho tệp của bài trong cây (dòng ~382):

```bash
grep -n "courseFiles\|FileChip" src/app/teach/components/CourseFileHub.tsx
```

Chỉ xoá thứ **thật sự** không còn ai gọi. `FileChip` sẽ vẫn còn dùng ⇒ **giữ**. `courseFiles` sẽ
thành biến chết ⇒ xoá (ESLint `no-unused-vars` sẽ bắt nếu để lại).

- [ ] **Step 4: Chạy lại TOÀN BỘ file test + file lân cận**

```bash
npx vitest run src/app/teach/components/CourseFileHub.test.tsx src/app/teach/components/CourseEditor.attachments.test.tsx
```

Kỳ vọng: PASS toàn bộ. Nếu test dòng 59 (`"tách tệp cấp khoá lên khối riêng"`) vỡ ⇒ `vi.mock` ở
Step 1 chưa được thêm hoặc sai đường dẫn.

- [ ] **Step 5: Kiểm bằng mắt trong app thật (checkpoint owner)**

Chạy `npm run dev`, mở `/teach/courses/<slug>` → thanh quản lí khoá → **Tệp**. Phải thấy:
dropzone + hint "Tối đa N MB" trong khối "Tệp của khoá học", thả một PDF vào ⇒ nó hiện ra, đổi tên
được, xoá được; lưới ("Lưới") và thanh dung lượng dưới cùng cập nhật theo.

> **Lưu ý khi kiểm:** hint MB đọc từ `useOwnerLimit("lesson_attachment_max_mb")`
> (`OwnerEntitlementContext.tsx:63-68`) — **không có provider thì trả 0**. Trong app thật provider
> có ở `src/app/teach/courses/[id]/page.tsx:99` nên số phải đúng theo tier CHỦ KHOÁ. Nếu thấy
> "0 MB" trong app thật ⇒ đó là bug khác, báo owner, đừng tự vá.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/app/teach/components/CourseFileHub.tsx src/app/teach/components/CourseFileHub.test.tsx
git add src/app/teach/components/CourseFileHub.tsx src/app/teach/components/CourseFileHub.test.tsx
git commit -m "fix(attachments): tra lai duong upload/doi ten tep cap khoa trong Trung tam tep (H1)"
```

---

# PHẦN B — H2: server chốt giới hạn thời gian bài thi

> **Semantics đã chọn (Moodle `autoabandon`) — nếu owner muốn khác thì DỪNG và hỏi:**
> quá `timeLimitSeconds + 120s` ⇒ attempt bị **finalize thành 0 điểm, `passed: false`** (để không
> nộp lại được) và request trả **409 `QUIZ_TIME_EXPIRED`**; **không** ghi `LessonProgress`,
> **không** gọi `checkAndIssueCert`.
> Lý do chọn: CLAUDE.md — "khi hai mô hình mâu thuẫn, **Moodle thắng**"; Moodle mặc định
> `overduehandling = autoabandon`. Phương án B (nhận nhưng đánh dấu quá hạn) cần thêm cột DB
> ⇒ ngoài phạm vi.
> Lý do có grace 120s: client tự auto-submit khi hết giờ (`QuizTimerContext.tsx:141-159`), nên một
> lượt nộp trung thực luôn tới **sau** hạn vài giây (lệch đồng hồ máy + độ trễ mạng). 120s là đủ
> rộng để không phạt oan, đủ hẹp để không thành cửa sau.

## Task 3: Hàm thuần `isAttemptOverdue`

**Files:**

- Modify: `src/lib/quiz-exam.ts`
- Test: `src/lib/quiz-exam.test.ts`

**Interfaces:**

- Produces:
  ```ts
  export const EXAM_SUBMIT_GRACE_SECONDS = 120;
  export function isAttemptOverdue(
    startedAt: Date | null,
    timeLimitSeconds: number | null,
    now: Date,
  ): boolean;
  ```
- Consumes: không.

- [ ] **Step 1: Viết test ĐỎ**

Thêm vào cuối `src/lib/quiz-exam.test.ts` (đọc đầu file để khớp style import đang có):

```ts
describe("isAttemptOverdue (H2)", () => {
  const t0 = new Date("2026-08-05T10:00:00Z");
  const at = (sec: number) => new Date(t0.getTime() + sec * 1000);

  it("chưa hết giờ ⇒ false", () => {
    expect(isAttemptOverdue(t0, 600, at(599))).toBe(false);
  });

  it("vừa hết giờ, còn trong grace ⇒ false (client auto-submit luôn tới muộn vài giây)", () => {
    expect(isAttemptOverdue(t0, 600, at(600))).toBe(false);
    expect(isAttemptOverdue(t0, 600, at(600 + EXAM_SUBMIT_GRACE_SECONDS))).toBe(false);
  });

  it("quá grace một giây ⇒ true", () => {
    expect(isAttemptOverdue(t0, 600, at(600 + EXAM_SUBMIT_GRACE_SECONDS + 1))).toBe(true);
  });

  it("quiz không giới hạn thời gian (null hoặc 0) ⇒ không bao giờ quá hạn", () => {
    expect(isAttemptOverdue(t0, null, at(99_999))).toBe(false);
    expect(isAttemptOverdue(t0, 0, at(99_999))).toBe(false);
  });

  it("không có startedAt (attempt legacy) ⇒ không quá hạn, vì không có mốc để so", () => {
    expect(isAttemptOverdue(null, 600, at(99_999))).toBe(false);
  });

  it("đồng hồ lệch âm (now trước startedAt) ⇒ không quá hạn", () => {
    expect(isAttemptOverdue(t0, 600, at(-5_000))).toBe(false);
  });
});
```

Nhớ thêm `isAttemptOverdue`, `EXAM_SUBMIT_GRACE_SECONDS` vào dòng import ở đầu file test.

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/lib/quiz-exam.test.ts -t "isAttemptOverdue"
```

Kỳ vọng: FAIL — `isAttemptOverdue is not a function`.

- [ ] **Step 3: Sửa tối thiểu**

Thêm vào `src/lib/quiz-exam.ts` (sau `isExamQuiz`):

```ts
/**
 * Ân hạn cho một lượt nộp bài thi tới sau hạn (H2, audit 2026-08-05).
 *
 * Đồng hồ đếm ngược sống ở CLIENT (`QuizTimerContext`) và nó tự nộp khi về 0, nên
 * một lượt nộp TRUNG THỰC luôn tới sau hạn vài giây: lệch đồng hồ máy học sinh +
 * độ trễ mạng + thời gian gói tin đi. Không có ân hạn thì chính người dùng thật
 * bị phạt, còn kẻ can thiệp client thì vẫn chỉ cần lùi 1 giây.
 */
export const EXAM_SUBMIT_GRACE_SECONDS = 120;

/**
 * Lượt làm bài đã quá hạn CHƯA (tính từ `startedAt` do SERVER ghi lúc /start).
 *
 * Trả false một cách có chủ ý ở ba trường hợp, vì không có căn cứ để phạt:
 *   - quiz không đặt giới hạn (`null` hoặc `0` — cùng nghĩa "không giới hạn",
 *     đúng như `isExamQuiz` đang hiểu);
 *   - attempt không có `startedAt` (dữ liệu cũ) — không có mốc để so;
 *   - `now` trước `startedAt` (đồng hồ server/DB lệch) — elapsed âm.
 */
export function isAttemptOverdue(
  startedAt: Date | null,
  timeLimitSeconds: number | null,
  now: Date,
): boolean {
  if (!startedAt) return false;
  if (timeLimitSeconds == null || timeLimitSeconds <= 0) return false;
  const elapsedSec = (now.getTime() - startedAt.getTime()) / 1000;
  if (elapsedSec < 0) return false;
  return elapsedSec > timeLimitSeconds + EXAM_SUBMIT_GRACE_SECONDS;
}
```

- [ ] **Step 4: Chạy để thấy XANH**

```bash
npx vitest run src/lib/quiz-exam.test.ts
```

Kỳ vọng: PASS toàn bộ file.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/quiz-exam.ts src/lib/quiz-exam.test.ts
git add src/lib/quiz-exam.ts src/lib/quiz-exam.test.ts
git commit -m "feat(quiz): ham isAttemptOverdue + an han 120s cho lan nop bai thi (H2)"
```

---

## Task 4: Route submit từ chối lượt nộp quá hạn

**Files:**

- Modify: `src/app/api/lessons/[id]/quiz/submit/route.ts`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`
- Test: `src/app/api/lessons/[id]/quiz/submit/route.test.ts`

**Interfaces:**

- Consumes: `isAttemptOverdue`, `EXAM_SUBMIT_GRACE_SECONDS` (Task 3);
  `DomainError` từ `@/lib/api-helpers` (re-export của `src/lib/domain-error.ts:13`, ctor
  `(code: string, status = 400, field?: string)`).
- Produces: HTTP **409** với envelope `{ success: false, error: "QUIZ_TIME_EXPIRED" }`.

> **Vì sao dùng `DomainError` chứ không `jsonError`:** `handleApiError` (`api-helpers.ts:90-99`)
> trả `error.message` ở cấp gốc; client `QuizRunner.tsx:377` `throw new Error(json.error)` →
> `serverErrorMessage` → `serverErrorText` (`resolve-field-error.ts:57-68`) thấy mã khớp
> `DOMAIN_CODE_SHAPE` ⇒ tra `errors.domain.QUIZ_TIME_EXPIRED`. **Không cần sửa QuizRunner** — chỉ
> cần thêm key i18n. Đã kiểm: `/^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/` khớp `QUIZ_TIME_EXPIRED`.

- [ ] **Step 1: Viết test ĐỎ**

Trong `describe("POST /api/lessons/[id]/quiz/submit — exam attempts")` của
`src/app/api/lessons/[id]/quiz/submit/route.test.ts`, thêm:

```ts
it("409 QUIZ_TIME_EXPIRED khi nộp quá hạn + grace, và KHÔNG ghi tiến độ (H2)", async () => {
  // 600s giới hạn, bắt đầu 2 tiếng trước ⇒ quá hạn xa.
  prismaMock.quizAttempt.findFirst.mockResolvedValue({
    id: "a1",
    startedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
    servedQuestions: [{ questionId: "que1", optionIds: ["o1", "o2"] }],
  });
  prismaMock.quizAttempt.updateMany.mockResolvedValue({ count: 1 });

  const res = await POST(makeReq({ answers: { que1: ["o1"] }, attemptId: "a1" }), params);
  const body = await res.json();

  expect(res.status).toBe(409);
  expect(body.error).toBe("QUIZ_TIME_EXPIRED");
  // Attempt bị đóng lại thành 0 điểm để không nộp lại được…
  const call = prismaMock.quizAttempt.updateMany.mock.calls[0][0];
  expect(call.where).toMatchObject({ id: "a1", score: null });
  expect(call.data).toMatchObject({ score: 0, passed: false });
  // …nhưng KHÔNG có tiến độ, KHÔNG có chứng chỉ.
  expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  expect(mockedCheckAndIssueCert).not.toHaveBeenCalled();
});

it("vẫn chấm bình thường khi nộp trong khoảng ân hạn (H2)", async () => {
  // Hết giờ 30s trước → còn trong grace 120s.
  prismaMock.quizAttempt.findFirst.mockResolvedValue({
    id: "a1",
    startedAt: new Date(Date.now() - (600 + 30) * 1000),
    servedQuestions: [{ questionId: "que1", optionIds: ["o1", "o2"] }],
  });
  prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
  prismaMock.lessonProgress.upsert.mockResolvedValue({});
  prismaMock.quizAttempt.updateMany.mockResolvedValue({ count: 1 });

  const res = await POST(makeReq({ answers: { que1: ["o1"] }, attemptId: "a1" }), params);
  const body = await res.json();

  expect(res.status).toBe(200);
  expect(body.data.score).toBe(100);
});

it("owner xem trước KHÔNG bị chặn bởi hạn giờ (không có attempt để so) (H2)", async () => {
  mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: true } as never);
  asUser({ id: "u-teacher", role: "teacher" });

  const res = await POST(
    makeReq({ answers: { que1: ["o1"] }, servedQuestionIds: ["que1"] }, "?preview=1"),
    params,
  );

  expect(res.status).toBe(200);
  expect(prismaMock.quizAttempt.updateMany).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run "src/app/api/lessons/[id]/quiz/submit/route.test.ts" -t "H2"
```

Kỳ vọng: test đầu FAIL với `expected 409, received 200` (route hiện chấm bình thường).

- [ ] **Step 3: Sửa tối thiểu**

`src/app/api/lessons/[id]/quiz/submit/route.ts`:

1. Đổi import (dòng 13):

```ts
import { isExamQuiz, parseServed, isAttemptOverdue } from "@/lib/quiz-exam";
```

2. Thêm `DomainError` vào import từ `@/lib/api-helpers` (dòng 3):

```ts
import { DomainError, handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
```

3. Ngay **sau** khối lấy `pendingAttempt` + `gradableQuestions` (sau dòng 79, tức sau
   `gradableQuestions = quiz.questions.filter((q) => servedIds.has(q.id));` trong nhánh
   `if (exam && !preview0)`), thêm:

```ts
      // ── Hạn giờ: chốt Ở SERVER (H2, audit 2026-08-05) ──
      // Đồng hồ đếm ngược chỉ sống ở client (QuizTimerContext), nên trước đây một
      // lượt nộp muộn hàng giờ vẫn được chấm như thường. `startedAt` là mốc SERVER
      // ghi lúc /start, không giả được từ client.
      //
      // Semantics = Moodle `autoabandon`: đóng attempt lại thành 0 điểm để nó
      // không nộp lại được (và hiện ra trong sổ điểm với durationSeconds tố giác),
      // rồi trả 409. KHÔNG ghi LessonProgress, KHÔNG phát chứng chỉ.
      if (isAttemptOverdue(pendingAttempt.startedAt, quiz.timeLimitSeconds, new Date())) {
        await prisma.quizAttempt.updateMany({
          where: { id: pendingAttempt.id, score: null },
          data: {
            score: 0,
            passed: false,
            durationSeconds: pendingAttempt.startedAt
              ? Math.round((Date.now() - pendingAttempt.startedAt.getTime()) / 1000)
              : null,
          },
        });
        throw new DomainError("QUIZ_TIME_EXPIRED", 409);
      }
```

4. i18n — thêm vào `errors.domain` của **cả hai** file (cạnh các mã `CLASS_*`):

`src/i18n/messages/vi.ts`:

```ts
      QUIZ_TIME_EXPIRED:
        "Đã quá thời gian làm bài nên lượt này không được tính. Hãy liên hệ giáo viên nếu bạn gặp sự cố kỹ thuật.",
```

`src/i18n/messages/en.ts`:

```ts
      QUIZ_TIME_EXPIRED:
        "The time limit for this attempt has passed, so it was not graded. Contact your teacher if you hit a technical problem.",
```

- [ ] **Step 4: Chạy để thấy XANH — và SỬA 1 FIXTURE CŨ SẼ VỠ**

```bash
npx vitest run "src/app/api/lessons/[id]/quiz/submit/route.test.ts"
```

> ### ⚠️ Test cũ sẽ vỡ — đã xác định chính xác
>
> `route.test.ts:557-573` (`"finalizes the pending attempt against its served snapshot"`) dùng
> `startedAt: new Date("2026-01-01T00:00:00Z")` với `examQuiz.timeLimitSeconds = 600`. Hôm nay là
> 2026-08-05 ⇒ elapsed **hơn 7 tháng** ⇒ giờ nó sẽ trả 409.
> **Sửa fixture, KHÔNG nới lỏng logic:** đổi dòng đó thành
> `startedAt: new Date(Date.now() - 60_000), // 60s trước — trong hạn 600s`
> và thêm comment `// H2: startedAt phải là mốc TƯƠNG ĐỐI, không được cắm ngày cứng, vì route giờ so hạn giờ thật.`
>
> Test ở dòng 617-628 dùng `Date.now() - 90_000` ⇒ **an toàn**, đừng đụng.
> Ngoài hai chỗ đó, `grep -c "startedAt"` trong file = 5; **kiểm lại từng chỗ bằng grep** trước khi
> kết luận đã xong.

Kỳ vọng cuối bước: PASS toàn bộ file.

- [ ] **Step 5: Hồi quy phía client (route đổi status code)**

```bash
npx vitest run src/app/courses/components/QuizRunner.test.tsx src/app/courses/components/QuizRunner.branches.test.tsx
```

Kỳ vọng: PASS (không sửa QuizRunner; các test này stub fetch nên không đi qua route thật).

- [ ] **Step 6: Commit**

```bash
npx prettier --write "src/app/api/lessons/[id]/quiz/submit/route.ts" "src/app/api/lessons/[id]/quiz/submit/route.test.ts" src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add "src/app/api/lessons/[id]/quiz/submit/route.ts" "src/app/api/lessons/[id]/quiz/submit/route.test.ts" src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "fix(quiz): server chan lan nop qua han bai thi, dong attempt thanh 0 diem (H2)"
```

---

# PHẦN C — H3: dung lượng tệp lấy từ R2, không tin client

## Task 5: `objectSize` — đọc `ContentLength` mà `HeadObject` vẫn đang trả về

**Files:**

- Modify: `src/utils/cloudflare-bucket.ts` (cạnh `objectExists`, dòng 117-129)
- Modify: `src/utils/attachment-content.ts` (thêm wrapper)
- Test: `src/utils/cloudflare-bucket.test.ts` (kiểm file có tồn tại; nếu chưa có thì tạo)

**Interfaces:**

- Produces:
  ```ts
  // src/utils/cloudflare-bucket.ts
  export async function objectSize(key: string): Promise<number | null>; // null = object không tồn tại
  // src/utils/attachment-content.ts
  export function attachmentObjectSize(key: string): Promise<number | null>;
  ```
- Consumes: không.

> **Không đổi `objectExists`** — nó còn được dùng ở `src/utils/get-course-readiness.ts:43`
> (đã grep). Thêm hàm mới, giữ hàm cũ nguyên chữ ký.

- [ ] **Step 1: Xem file test đã tồn tại chưa và mock đang dùng kiểu gì**

```bash
ls src/utils/cloudflare-bucket.test.ts && grep -n "vi.mock\|HeadObject" src/utils/cloudflare-bucket.test.ts | head -20
```

Dùng lại đúng khuôn mock đang có. **Đừng** tự dựng khuôn mới. Nếu file chưa tồn tại, tạo theo khuôn
của một test util khác cùng thư mục.

- [ ] **Step 2: Viết test ĐỎ**

```ts
describe("objectSize (H3)", () => {
  it("trả ContentLength khi object tồn tại", async () => {
    // …arrange: HeadObjectCommand resolve { ContentLength: 5_242_880 }
    await expect(objectSize("courses/c1/attachments/a.pdf")).resolves.toBe(5_242_880);
  });

  it("trả null khi object không tồn tại (404/NotFound), không ném", async () => {
    // …arrange: send() reject với { name: "NotFound", $metadata: { httpStatusCode: 404 } }
    await expect(objectSize("khong-co")).resolves.toBeNull();
  });

  it("trả null khi R2 không cho biết ContentLength", async () => {
    // …arrange: HeadObject resolve {} (không có ContentLength)
    await expect(objectSize("courses/c1/attachments/a.pdf")).resolves.toBeNull();
  });

  it("ném lại lỗi KHÁC 404 (mất quyền, mạng) — không được lặng lẽ coi là 'không có'", async () => {
    // …arrange: send() reject với { name: "AccessDenied", $metadata: { httpStatusCode: 403 } }
    await expect(objectSize("courses/c1/attachments/a.pdf")).rejects.toThrow();
  });
});
```

- [ ] **Step 3: Chạy để thấy ĐỎ**

```bash
npx vitest run src/utils/cloudflare-bucket.test.ts -t "objectSize"
```

- [ ] **Step 4: Sửa tối thiểu**

`src/utils/cloudflare-bucket.ts` — thêm **ngay dưới** `objectExists`:

```ts
/**
 * Kích cỡ thật của object trên R2, hoặc null nếu object không tồn tại (H3).
 *
 * `objectExists` ngay trên đã gọi HeadObject rồi **bỏ luôn `ContentLength`** —
 * chính chỗ đó khiến route register tệp đính kèm phải tin con số client khai và
 * quota trả phí vượt được. Tách hàm riêng thay vì đổi `objectExists` vì hàm đó
 * còn dùng ở get-course-readiness.ts và không cần biết kích cỡ.
 *
 * Lỗi KHÁC 404 được ném lại: coi "mất quyền" thành "không có tệp" sẽ biến một sự
 * cố hạ tầng thành thông báo sai cho giáo viên.
 */
export async function objectSize(key: string): Promise<number | null> {
  try {
    const head = await getR2Client().send(
      new HeadObjectCommand({ Bucket: getR2Bucket(), Key: key }),
    );
    return typeof head.ContentLength === "number" ? head.ContentLength : null;
  } catch (error) {
    if (error instanceof Error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata
        ?.httpStatusCode;
      if (error.name === "NoSuchKey" || error.name === "NotFound" || status === 404) return null;
    }
    throw error;
  }
}
```

`src/utils/attachment-content.ts` — sửa import và thêm wrapper cạnh `attachmentObjectExists`:

```ts
import {
  buildObjectKey,
  deleteObject,
  getR2Bucket,
  getR2Client,
  objectExists,
  objectSize,
} from "./cloudflare-bucket";
```

```ts
/**
 * Kích cỡ THẬT của object (byte), null nếu chưa có. Route register dùng con số
 * này làm chân lý thay cho `sizeBytes` client gửi (H3).
 */
export function attachmentObjectSize(key: string): Promise<number | null> {
  return objectSize(key);
}
```

- [ ] **Step 5: Chạy để thấy XANH**

```bash
npx vitest run src/utils/cloudflare-bucket.test.ts
```

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/utils/cloudflare-bucket.ts src/utils/attachment-content.ts src/utils/cloudflare-bucket.test.ts
git add src/utils/cloudflare-bucket.ts src/utils/attachment-content.ts src/utils/cloudflare-bucket.test.ts
git commit -m "feat(r2): objectSize doc ContentLength tu HeadObject (H3)"
```

---

## Task 6: Route register lấy kích cỡ từ R2, kiểm lại hạn mức + quota

**Files:**

- Modify: `src/app/api/courses/[id]/attachments/route.ts` (hàm `POST`, dòng 157-208)
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`
- Test: `src/app/api/courses/[id]/attachments/route.test.ts`

**Interfaces:**

- Consumes: `attachmentObjectSize` (Task 5); `getLimitForTier`, `assertStorageWithin`,
  `effectiveTier` (đã có sẵn ở route `upload-url` — dùng **cùng** cách).
- Produces: `sizeBytes` trong DB luôn = con số R2 báo.

**Thiết kế (đọc kỹ, có 3 quyết định):**

1. **`attachmentObjectSize` thay `attachmentObjectExists`** ở bước "object có thật chưa": `null` ⇒
   vẫn là lỗi `attachmentUploadIncomplete` như hiện tại (một lần gọi R2, không thêm round-trip).
2. **Kiểm lại cả hai hạn mức trên size THẬT** (`lesson_attachment_max_mb` + `assertStorageWithin`),
   vì presign chỉ kiểm con số client khai. Admin vẫn bỏ qua, giống `upload-url/route.ts:75`.
3. **Từ chối ⇒ xoá object mồ côi** (`deleteAttachmentObject`) rồi mới ném lỗi: không xoá thì kẻ gian
   vẫn để lại bits trên R2 mà không có row nào để dọn (best-effort, lỗi xoá chỉ log).

- [ ] **Step 1: Viết test ĐỎ**

Thêm vào `src/app/api/courses/[id]/attachments/route.test.ts` (dùng đúng helper `asMock` + `params`
đang có ở đầu file; `beforeEach` ở đó đã nạp lại default cho các mock):

```ts
describe("POST — kích cỡ lấy từ R2, không tin client (H3)", () => {
  beforeEach(() => {
    asMock(requirePermission).mockResolvedValue({ user: { id: "t1", role: "teacher" } });
    asMock(prisma.course.findUnique).mockResolvedValue({
      ownerId: "t1",
      owner: { tier: "free", tierExpiresAt: null },
    });
    asMock(getLimitForTier).mockResolvedValue(10); // 10 MB/tệp
    asMock(usedBytesForOwner).mockResolvedValue(0);
  });

  const body = {
    key: "courses/c1/attachments/abc.pdf",
    fileName: "de-cuong.pdf",
    name: "Đề cương",
    mime: "application/pdf",
    sizeBytes: 1024, // client khai 1 KB…
  };

  it("ghi kích cỡ THẬT của R2 vào DB, bỏ qua con số client khai", async () => {
    asMock(attachmentObjectSize).mockResolvedValue(5 * 1024 * 1024); // …thật ra 5 MB
    asMock(prisma.lessonAttachment.create).mockResolvedValue({ ...ROW, sizeBytes: 5 * 1024 * 1024 });

    const res = await POST(makeReq(body), params);

    expect(res.status).toBe(200);
    const created = asMock(prisma.lessonAttachment.create).mock.calls[0][0].data;
    expect(created.sizeBytes).toBe(5 * 1024 * 1024);
  });

  it("413 khi tệp THẬT vượt hạn mức mỗi tệp dù client khai nhỏ — và xoá object mồ côi", async () => {
    asMock(attachmentObjectSize).mockResolvedValue(500 * 1024 * 1024); // 500 MB > 10 MB

    const res = await POST(makeReq(body), params);
    const json = await res.json();

    expect(res.status).toBe(413);
    expect(json.field).toBe("file");
    expect(prisma.lessonAttachment.create).not.toHaveBeenCalled();
    expect(deleteAttachmentObject).toHaveBeenCalledWith("courses/c1/attachments/abc.pdf");
  });

  it("object chưa có trên R2 (size null) ⇒ vẫn là attachmentUploadIncomplete", async () => {
    asMock(attachmentObjectSize).mockResolvedValue(null);

    const res = await POST(makeReq(body), params);
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.error).toBe("errors.field.attachmentUploadIncomplete");
    expect(prisma.lessonAttachment.create).not.toHaveBeenCalled();
  });

  it("admin bỏ qua hạn mức nhưng VẪN ghi kích cỡ thật", async () => {
    asMock(requirePermission).mockResolvedValue({ user: { id: "ad", role: "admin" } });
    asMock(attachmentObjectSize).mockResolvedValue(500 * 1024 * 1024);
    asMock(prisma.lessonAttachment.create).mockResolvedValue(ROW);

    const res = await POST(makeReq(body), params);

    expect(res.status).toBe(200);
    expect(asMock(prisma.lessonAttachment.create).mock.calls[0][0].data.sizeBytes).toBe(
      500 * 1024 * 1024,
    );
  });
});
```

> Đầu file test hiện mock `@/utils/attachment-content` với đúng 2 hàm
> (`attachmentObjectExists`, `deleteAttachmentObject`) — **phải thêm `attachmentObjectSize: vi.fn()`
> vào factory đó và import nó**, nếu không sẽ nhận `undefined is not a function`. Cũng cần
> `vi.mock("@/lib/media-storage", …)` đã có `usedBytesForOwner`; thêm `assertStorageWithin: vi.fn()`.
> Kiểm `makeReq` đã tồn tại trong file chưa — nếu chưa, dùng đúng khuôn tạo request của các test
> POST đang có ở đó.

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run "src/app/api/courses/[id]/attachments/route.test.ts" -t "H3"
```

Kỳ vọng: FAIL — DB nhận `sizeBytes: 1024` (con số client), và test 413 trả 200.

- [ ] **Step 3: Sửa tối thiểu**

`src/app/api/courses/[id]/attachments/route.ts`:

1. Import:

```ts
import { assertStorageWithin, usedBytesForOwner } from "@/lib/media-storage";
import { attachmentObjectSize, deleteAttachmentObject } from "@/utils/attachment-content";
```

(bỏ `attachmentObjectExists` khỏi import nếu không còn dùng ở file này — grep để chắc.)

2. Trong `POST`, **thay** khối kiểm tồn tại (dòng 179-181) và **chuyển** phần tra `course` lên
   trước nó, thành:

```ts
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { ownerId: true, owner: { select: { tier: true, tierExpiresAt: true } } },
    });
    if (!course) return jsonError(404, "Course not found");

    // ── Kích cỡ: chân lý là R2, KHÔNG phải body (H3, audit 2026-08-05) ──
    // presign chỉ ký Key + ContentType nên presigned PUT không ràng buộc
    // content-length; `sizeBytes` client gửi trước đây được ghi thẳng vào DB, tức
    // một request khai 1 KB cho tệp 500 MB vừa vượt hạn mức gói, vừa làm lệch
    // `usedBytesForOwner` (cột này chính là cột quota).
    const realSize = await attachmentObjectSize(body.key);
    if (realSize == null) {
      throw new DomainError("errors.field.attachmentUploadIncomplete", 400, "file");
    }

    // Kiểm lại CẢ HAI hạn mức trên số thật. Admin bỏ qua, giống route upload-url.
    if (user!.role !== "admin") {
      const ownerTier = effectiveTier(course.owner?.tier, course.owner?.tierExpiresAt, new Date());
      const capMb = await getLimitForTier(ownerTier, "lesson_attachment_max_mb");
      if (realSize > capMb * 1024 * 1024) {
        await discardOrphanObject(body.key);
        throw new DomainError("errors.field.attachmentTooLarge", 413, "file");
      }
      try {
        await assertStorageWithin({
          ownerId: course.ownerId!,
          ownerTier,
          addBytes: realSize,
        });
      } catch (err) {
        await discardOrphanObject(body.key);
        throw err;
      }
    }
```

3. Đổi `create` để dùng `realSize`:

```ts
        sizeBytes: realSize,
```

4. Thêm helper ở cuối file (ngoài hàm `POST`):

```ts
/**
 * Xoá bits của một upload bị từ chối. Best-effort: không xoá được thì chỉ log —
 * đã từ chối rồi, không có row nào ăn quota, nên đừng để lỗi dọn rác biến thành
 * lỗi trả về cho giáo viên.
 */
async function discardOrphanObject(key: string): Promise<void> {
  try {
    await deleteAttachmentObject(key);
  } catch (err) {
    console.error("[attachments] không xoá được object bị từ chối", key, err);
  }
}
```

5. i18n: `errors.field.attachmentTooLarge` **đã có** ở cả vi và en (đã kiểm:
   `vi.ts` ~dòng 99). **Không cần thêm key mới** cho task này — nếu quyết định dùng thông điệp
   riêng ("tệp thật lớn hơn khai báo") thì phải thêm ở **cả hai** file.

- [ ] **Step 4: Chạy để thấy XANH — kể cả 12 test cũ**

```bash
npx vitest run "src/app/api/courses/[id]/attachments/route.test.ts"
```

Kỳ vọng: PASS toàn bộ. Test cũ nào còn stub `attachmentObjectExists` mà route không gọi nữa thì
sửa **test** cho khớp hành vi mới (stub `attachmentObjectSize` trả một số), **không** giữ lại lời
gọi `attachmentObjectExists` chỉ để test cũ xanh.

- [ ] **Step 5: Hồi quy các file lân cận**

```bash
npx vitest run src/lib/media-storage.test.ts src/utils/attachment-content.test.ts "src/app/api/courses/[id]/attachments/upload-url/route.test.ts"
```

(Bỏ file nào không tồn tại — kiểm bằng `ls` trước.)

- [ ] **Step 6: Comment bổ sung ở route upload-url (không đổi code)**

Thêm một dòng vào docblock của `src/app/api/courses/[id]/attachments/upload-url/route.ts` để phiên
sau không tưởng cổng ở đây là cổng duy nhất:

```
// LƯU Ý: cổng ở đây chạy trên `size` do CLIENT khai (chỉ để chặn sớm, tiết kiệm
// một upload vô ích). Cổng THẬT nằm ở POST /attachments, chạy trên kích cỡ R2 báo
// về (H3, audit 2026-08-05).
```

- [ ] **Step 7: Commit**

```bash
npx prettier --write "src/app/api/courses/[id]/attachments/route.ts" "src/app/api/courses/[id]/attachments/route.test.ts" "src/app/api/courses/[id]/attachments/upload-url/route.ts"
git add "src/app/api/courses/[id]/attachments/route.ts" "src/app/api/courses/[id]/attachments/route.test.ts" "src/app/api/courses/[id]/attachments/upload-url/route.ts"
git commit -m "fix(attachments): dung kich co that tu R2 lam chan ly, chan vuot quota (H3)"
```

---

# PHẦN D — Chốt phiên

## Task 7: Xác minh toàn cục + ghi sổ

- [ ] **Step 1: Lint**

```bash
npm run lint
```

Kỳ vọng: 0 error. Cảnh báo có sẵn từ trước thì giữ nguyên, đừng dọn kèm.

- [ ] **Step 2: Build đầy đủ**

```bash
npm run build
```

Kỳ vọng: thành công. Nếu type lỗi ở route đã bị xoá từ trước ⇒ xoá `.next` rồi build lại
(`rm -rf .next && npm run build`).

- [ ] **Step 3: Chạy trọn các vùng đã đụng**

```bash
npx vitest run src/app/teach/components/AttachmentManager.test.tsx src/app/teach/components/CourseFileHub.test.tsx src/app/teach/components/CourseEditor.attachments.test.tsx src/app/teach/components/LessonEditor.attachments.test.tsx src/lib/quiz-exam.test.ts "src/app/api/lessons/[id]/quiz/submit/route.test.ts" "src/app/api/courses/[id]/attachments/route.test.ts" src/utils/cloudflare-bucket.test.ts
```

Kỳ vọng: **tất cả xanh**. Mốc đỏ của repo là 0 (D-296) ⇒ mọi đỏ đều là của nhánh này.

- [ ] **Step 4: Tự soi như QA khó tính (bắt buộc — CLAUDE.md)**

Trả lời bằng chữ, trong tin nhắn cho owner, cho **từng** fix:

- Hành vi **ẩn**: prop nào bị cha bơm vào? default schema nào? `null` vs `undefined`?
- **Edge case**: rỗng / 0 / âm / rất lớn / trùng / mất mạng / double-click / unmount giữa chừng.
- **4 vai**: student / teacher-owner / co-teacher ACCEPTED / admin — nhánh nào khác nhau?
  Cụ thể phải nói được: H1 co-teacher có upload được tệp cấp khoá không (route đã cho, UI giờ
  cũng cho); H2 owner preview và guest share-link có bị chặn hạn giờ không (không, vì
  `preview0` return trước); H3 admin có bỏ qua hạn mức nhưng vẫn ghi size thật không.

Nêu ra **mọi** rủi ro đã thấy kể cả khi không sửa. Im lặng cho qua là vi phạm quy tắc repo.

- [ ] **Step 5: Decision Log — `docs/changelogs.html`**

Append **một** object vào cuối mảng `DECISIONS[]` bằng cách `Edit` phần đuôi `];`
(**KHÔNG đọc cả file** — ~100k token). ID tiếp theo là **D-333** (D-332 đã dùng cho bản ghi audit).

```js
,{ "id":"D-333", "date":"<ngày thực thi>", "decision":"**Đóng 3 lỗi HIGH của audit 2026-08-05.** (H1) Khối tệp cấp khoá trong `CourseFileHub` dùng lại `AttachmentManager` (prop mới `onChanged`) — D-331 đã thay ngăn kéo và làm mất đường upload/đổi tên tệp cấp khoá. (H2) Route submit chốt hạn giờ ở SERVER theo semantics Moodle `autoabandon`: quá `timeLimitSeconds + 120s` ⇒ attempt đóng thành 0 điểm/`passed:false` + 409 `QUIZ_TIME_EXPIRED`, không ghi tiến độ, không phát chứng chỉ. (H3) `POST /attachments` lấy kích cỡ thật từ R2 (`objectSize` đọc `ContentLength` mà `HeadObject` vốn đã trả) làm chân lý, kiểm lại cả `lesson_attachment_max_mb` và `storage_max_mb` trên số đó, từ chối thì xoá object mồ côi.",
   "notes":"Grace 120s có chủ ý: đồng hồ đếm ngược sống ở client (`QuizTimerContext`) và tự nộp khi về 0, nên lượt nộp TRUNG THỰC luôn tới sau hạn vài giây — không có ân hạn là phạt oan người thật. Phương án 'nhận nhưng đánh dấu quá hạn' bị loại vì cần thêm cột DB. `objectExists` giữ nguyên chữ ký (còn dùng ở `get-course-readiness.ts`), thêm `objectSize` bên cạnh. Cổng size ở route `upload-url` VẪN chạy trên số client khai — cố ý, nó chỉ để chặn sớm; cổng thật ở register. Hai bẫy test đã gặp: `CourseFileHub.test.tsx` khoá fetch theo key đã bỏ query string nên phải stub `./AttachmentManager` (đúng bài học D-329), và `submit/route.test.ts` có một fixture `startedAt: new Date('2026-01-01')` cắm cứng — hạn giờ mới làm nó thành quá hạn 7 tháng, phải đổi sang mốc tương đối. CÒN NỢ: 13 phát hiện Medium/Low của cùng đợt audit, xem `docs/superpowers/plans/2026-08-05-qa-high-fixes.md` §Phụ lục.",
   "tags":["Authoring","Learning","Security","Storage","Testing"] }
```

- [ ] **Step 6: Memory (NGOÀI repo)**

Cập nhật `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\qa-audit-2026-08-05.md`:
đổi trạng thái H1/H2/H3 thành **đã sửa + commit nào**, giữ nguyên phần 13 finding Medium/Low.
Sửa cả dòng chỉ mục trong `MEMORY.md` cùng thư mục nếu nội dung móc câu đã lệch.

- [ ] **Step 7: Báo cáo cho owner**

Nói rõ: đã sửa gì, test nào xanh (dán số liệu thật, không phỏng đoán), rủi ro còn lại, và **13
finding Medium/Low chưa làm** (liệt kê mã M4→L16 ở phụ lục dưới) để owner quyết đợt sau.

---

## Phụ lục — 13 phát hiện Medium/Low CHƯA sửa (giữ nguyên văn để không mất chi tiết)

Đây là **phạm vi ngoài** plan này. Không tự ý làm. Owner sẽ chốt đợt sau.

**MEDIUM**

- **M4 — Học sinh liệt kê được tên tệp của module đang KHOÁ.** `GET /api/courses/<id>/attachments`
  không truyền `lessonId` trả **mọi** tệp của khoá, chỉ cần `canViewContent`
  (`src/app/api/courses/[id]/attachments/route.ts:78-102`). Player che đúng
  (`get-course-player.ts:289`) và download vẫn bị chặn (`lesson-attachments.ts:27`), nhưng tên +
  dung lượng + id thì lộ. Mâu thuẫn với chốt bảo mật #2 của D-329. Rủi ro thật:
  `"Đề thi cuối kỳ - đáp án.pdf"`. → Filter theo lock khi người gọi không phải owner/co-teacher/admin.
- **M5 — Khách share-link thấy danh sách tệp khoá, bấm vào ra JSON thô.**
  `get-course-player.ts:350` luôn trả `courseAttachments` cho mọi người xem được player, kể cả
  guest; nhưng `canDownloadAttachment` bắt buộc đăng nhập (`lesson-attachments.ts:22`) và route
  download trả `jsonError(403)` ⇒ trình duyệt điều hướng và hiện `{"success":false,…}`. Cùng triệu
  chứng khi session hết hạn ở tab khác. → Ẩn tab Tệp cho guest, hoặc 302 về `/login?next=…` khi
  request là navigation.
- **M6 — Hub: lựa chọn sống sót qua tìm kiếm và qua đổi kiểu xem ⇒ xoá cả tệp không nhìn thấy.**
  `selected` (`CourseFileHub.tsx:82`) không bị prune khi `query` đổi (`visible` chỉ lọc lúc render,
  dòng 124-127) và không reset khi `view` đổi. Cây dùng `FileChip` — không có dấu đã chọn. Hộp xác
  nhận chỉ nói số lượng + tổng dung lượng, không liệt kê tên. → Prune `selected` theo `visible`,
  hoặc liệt kê tên trong dialog xoá.
- **M7 — Dòng trạng thái bảng "Quản lí khoá" cũ ngay sau khi người dùng đổi.**
  `CourseEditor.tsx:401-415` fetch `ops-summary` một lần, dep `[course.id]`; `router.refresh()`
  không đổi `course.id` ⇒ effect không chạy lại. Bật chứng chỉ xong menu vẫn nói "Chưa bật".
  Dạng stale-baseline-qua-`router.refresh()`. → Thêm `refreshKey` bump sau khi đóng drawer liên quan.
- **M8 — Allowlist MIME chặt hơn thực tế trình duyệt ⇒ từ chối oan tệp hợp lệ.**
  `isAllowedAttachment` (`attachment-mime.ts:54-61`) đòi ext khớp đúng ext chuẩn của MIME;
  `EXTRA_EXT` chỉ có `jpeg`. Từ code suy ra chắc chắn: `("application/vnd.ms-excel","data.csv")` ⇒
  reject; `("application/x-zip-compressed","bai.zip")` ⇒ reject (MIME không có trong bảng);
  `File.type === ""` ⇒ zod `.min(1)` fail ⇒ 400 chung. **Phần MIME thật của Windows/Excel CHƯA kiểm
  trên máy thật** — phải kiểm trước khi sửa. → Map thêm `application/x-zip-compressed`, cho `csv`
  nhận cả `vnd.ms-excel`, xử lý `application/octet-stream` + whitelist theo ext.
- **M9 — Dropzone nằm NGOÀI hai thẻ phạm vi.** `AttachmentManager.tsx:238-246` render dropzone
  **trước** `ModernTabs` (dòng 254), và `handleFiles` luôn gửi `lessonId` của bài (dòng 162/195).
  Đang đọc thẻ khoá (có banner "chỉ đọc") mà thả tệp ⇒ tệp vào BÀI, danh sách đang xem không đổi.
  → Ẩn/khoá dropzone khi `scopeTab === "course"`.
  ⚠️ **Task 2 của plan này làm M9 nặng hơn một chút** ở màn hub (hub giờ mount
  `AttachmentManager` với `lessonId={null}` nên **không** có tab ⇒ không bị M9); M9 chỉ còn ở
  `LessonEditor`.

**LOW**

- **L10 — Bulk all-or-nothing + giữ lựa chọn.** 1 id đã bị xoá ở tab khác ⇒ `bulk/route.ts:39` trả
  404 → `CourseFileHub.tsx:150-155` báo lỗi chung, giữ `selected`, **không** `load()` lại ⇒ bấm lại
  vẫn lỗi mãi, không biết id nào hỏng.
- **L11 — 404 trước khi authorize ⇒ oracle tồn tại.** `attachments/[id]/route.ts:33`,
  `bulk/route.ts:39`. Id là cuid nên rủi ro thấp.
- **L12 — Schema zod của 3 route attachment mới không có key i18n** ⇒ tên tệp > 300 ký tự trả câu
  tiếng Anh thô của zod, lệch quy tắc 3 tầng D-317. Đối chiếu bản làm đúng:
  `media/assets/[id]/route.ts:24-37`. Vị trí: `attachments/route.ts:60-67`,
  `upload-url/route.ts:17-23`.
- **L13 — Bề mặt chết.** `ops-summary` trả `attachments` nhưng không chỗ nào hiển thị
  (`CourseActionMenu.tsx:24`); `PATCH sortOrder` có nhưng không có UI sắp xếp
  (`attachments/[id]/route.ts:18`).
- **L14 — (đã biết, xác nhận vẫn còn)** `AttachmentList locked` không nơi nào truyền `true`
  (`AttachmentList.tsx:42`) — `LessonPane.tsx:693` chỉ render rail khi module mở ⇒ thông điệp
  "tệp bị khoá" là code chết.
- **L15 — Race rebase meta.** `CourseEditor.tsx:276-300`: lưu xong, `router.refresh()` về **sau**
  khi người dùng đã gõ tiếp ⇒ effect `pendingMetaSyncRef` ghi đè phần vừa gõ.
- **L16 — Hub không có nút tải về** (cả cây lẫn lưới) ⇒ muốn tải tệp cấp khoá phải mở một bài rồi
  vào thẻ readOnly. (Task 2 **sửa được một nửa**: khối tệp cấp khoá giờ là `AttachmentManager` nên
  có nút tải; tệp của **bài** trong cây thì vẫn chưa.)

---

## Phụ lục — Đã kiểm và KHÔNG thấy lỗi (để phiên sau không quét lại)

- **Toàn bộ 108 route ghi** trong `src/app/api/**`: mọi POST/PATCH/PUT/DELETE đều có chốt quyền.
  8 route thoạt trông "không có guard" là **dương tính giả** — dùng helper riêng
  (`requireCourseBackupAccess`, `requireCertOwner`, `requireProctorOwner`) hoặc cố ý ẩn danh
  (`device-link` + cookie `pollSecret`, `payments/vietqr/webhook`).
- **Ngữ nghĩa `requirePermission`** (`auth.ts:173-213`): student chỉ `read`; admin bypass ownership;
  `courseId` ⇒ owner **hoặc** co-teacher ACCEPTED; `requireOwner` cho quyền chỉ-chủ-khoá.
- **Chống giả mạo upload:** prefix `courses/<courseId>/attachments/` + chặn `..`
  (`attachments/route.ts:163-181`). Cross-course: POST, PATCH đơn lẻ **và** bulk đều kiểm bài đích
  thuộc đúng khoá (`[id]/route.ts:52-60`, `bulk/route.ts:50-59`).
- **3 chốt download** (`lesson-attachments.ts`): bắt buộc đăng nhập, che theo module lock, không có
  `publicUrlFor` cho attachment; presigned GET 5 phút + `Cache-Control: no-store`;
  `contentDispositionAttachment` đúng RFC 5987.
- **Quota 2 nguồn:** `usedBytesForOwner` cộng cả `mediaAsset` + `lessonAttachment`, và
  `usage-metering.ts:92` dùng chung hàm này (bug D-331 đã sửa thật).
- **`?withStorage=1` tính trên chủ khoá** (`attachments/route.ts:113-135`), kể cả nhánh khoá mồ côi
  ⇒ `storage: null`.
- **Vòng đời auto-duration / videoSeconds khi MỞ LẠI bài** (2 bug lịch sử, D-197/199):
  `LessonEditor.tsx:381-401` đọc lại độ dài từ route status của Bunny khi re-edit; `userTouchedMeta`
  chặn dirty giả. Cả hai bản vá còn nguyên.
- **i18n:** cả 22 key `teach.attachments.*` mà `CourseFileHub` dùng đều có ở **cả** `vi.ts` và
  `en.ts`.
- **Quiz submit** (`submit/route.ts`): re-check cap trong transaction Serializable, đòi enrollment
  tồn tại, guard double-submit bằng `score: null`, chấm theo `servedQuestions` chốt lúc start,
  proctor `risk` tính lại ở server. Chỉ thiếu duy nhất kiểm thời gian ⇒ chính là H2.
