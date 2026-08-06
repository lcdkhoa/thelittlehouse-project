# QA Audit 2026-08-05 — 13 lỗi Medium/Low còn nợ — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: dùng `superpowers:executing-plans` (Inline
> Execution, tuần tự trong phiên). **KHÔNG** dùng `superpowers:subagent-driven-development` —
> luật repo (CLAUDE.md §Conventions). Bước dùng checkbox (`- [ ]`) để theo dõi.

**Goal:** Đóng 13 phát hiện Medium/Low của đợt audit QA 2026-08-05 (phụ lục
`docs/superpowers/plans/2026-08-05-qa-high-fixes.md`), sau khi đã xác minh lại từng cái với code
thật ngày 2026-08-05 muộn hơn (6 commit H1-H3 đã đụng CourseFileHub/AttachmentManager/attachments
route).

**Đã xác minh lại — quyết định owner cho 2 finding cần chốt hướng:**

- **M5** (khách share-link thấy tên tệp, bấm tải ra 403 thô): code thật KHÁC mô tả gốc — rail Tệp
  hiện đang **tắt hoàn toàn** cho guest (`LessonPane.tsx:681` gate `notesEnabled` yêu cầu
  `isAuthenticated`, comment dòng 690 xác nhận "rail đã tắt cho guest"). Leak thật là
  `courseAttachments`/`lesson.attachments` vẫn được truyền vào props của `LessonPane` (client
  component) nên rơi vào RSC payload dù UI không vẽ ra. Owner chốt: **xây mới** — hiện tab Tệp cho
  guest, khoá nút tải + tooltip "đăng nhập để tải", không phải chỉ vá leak dữ liệu.
- **M8** (allowlist MIME chặt hơn thực tế Windows/Excel): owner chốt sửa dựa trên kiến thức nền đã
  biết rộng rãi (không đo được trên máy Windows/Excel thật trong môi trường này) — map thêm
  `application/x-zip-compressed`, cho `.csv` chấp nhận cả `application/vnd.ms-excel`. KHÔNG động
  tới `application/octet-stream`/MIME rỗng — đó là đánh đổi bảo mật (tin đuôi file thay MIME) ngoài
  phạm vi "sửa quirk đã biết".

**Không sửa trong đợt này (đã xác minh, không có "→" hướng sửa trong phụ lục gốc, chỉ là quan sát):**

- **L11** — 404 trước khi authorize ở `attachments/[id]/route.ts` và `bulk/route.ts`: xác nhận còn
  đúng như audit, nhưng chính audit đã ghi "id là cuid, rủi ro thấp" và không đề hướng sửa. Giữ
  nguyên, chỉ ghi lại rủi ro đã biết vào memory.
- **L13** — `ops-summary.attachments` không nơi nào hiển thị; `PATCH sortOrder` không có UI. Audit
  không đề hướng sửa (không phải bug, là bề mặt chưa dùng). Giữ nguyên — xoá một API field đang
  hoạt động hoặc gỡ khả năng PATCH chỉ vì UI chưa gọi tới là suy diễn ngoài yêu cầu.
- **L14** — `AttachmentList`'s `locked` prop không nơi nào truyền `true` (đã tự xác nhận:
  `LessonPane.tsx:681` chỉ mount rail khi module KHÔNG khoá). Audit ghi "(đã biết, xác nhận vẫn
  còn)", không đề hướng sửa. Giữ nguyên.

**Architecture:** 10 mảng độc lập, commit riêng, thứ tự M4→M9 rồi L10→L16 (nhóm M5/M8 xen giữa vì
cần chốt hướng trước khi viết task).

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9, Prisma 7, Vitest + RTL, zod.

---

## Global Constraints

- **KHÔNG BỊA CODE.** Mọi dòng code trong plan này đã được đọc tận mắt từ repo thật ngày hôm nay
  (2026-08-05) trong phiên viết plan — không suy từ phụ lục cũ.
- **TDD bắt buộc** — mỗi task: viết test ĐỎ trước, chạy thấy đỏ, rồi sửa cho xanh.
- **Test đủ 4 vai** khi hành vi rẽ theo vai (M4, M9's AttachmentManager co-teacher path via H1).
- **Prettier:** chỉ `npx prettier --write <đúng file đã sửa>`. KHÔNG `npm run format`.
- **Git:** author `lcdkhoa <lcdkhoa@hotmail.com>`, KHÔNG trailer `Co-Authored-By:`. Message tiếng
  Việt không dấu.
- Test khoanh vùng (`npx vitest run <path>`) mỗi task; full suite chỉ ở bước chốt phiên.
- i18n: mọi chữ mới phải có ở CẢ `src/i18n/messages/vi.ts` và `en.ts`.

---

# Task 1 — M4: chặn lộ tên tệp của module đang khoá qua GET trực tiếp

**Vấn đề (đã xác minh):** `GET /api/courses/[id]/attachments` (`src/app/api/courses/[id]/attachments/route.ts:78-102`)
chỉ gác bằng `access.canViewContent`, không lọc theo module lock. Player
(`src/utils/get-course-player.ts:289`) che đúng (`attachments: lock.locked ? [] : ...`), nhưng gọi
route này trực tiếp (student đã ghi danh, có `canViewContent`) vẫn thấy tên/dung lượng/id của tệp
thuộc bài trong module đang khoá.

**Files:**
- Modify: `src/app/api/courses/[id]/attachments/route.ts`
- Test: `src/app/api/courses/[id]/attachments/route.test.ts`

**Interfaces:**
- Consumes: `computeModuleLock` từ `@/lib/module-gating` (đã có, chữ ký
  `(opts: {passwordHash, availableFrom, availableUntil, isUnlocked, isOwnerOrAdmin}) => ModuleLock`).
- Produces: không đổi shape response, chỉ lọc bớt phần tử khi người gọi không phải
  owner/co-teacher/admin.

- [ ] **Step 1: Viết test ĐỎ**

Sửa mock `@/lib/prisma` ở đầu `route.test.ts` (dòng 16-22) — thêm `findMany` cho `lesson`:

```ts
vi.mock("@/lib/prisma", () => ({
  prisma: {
    course: { findUnique: vi.fn() },
    lesson: { findUnique: vi.fn(), findMany: vi.fn() },
    lessonAttachment: { findMany: vi.fn(), create: vi.fn(), aggregate: vi.fn() },
  },
}));
```

Thêm vào `describe("GET /api/courses/[id]/attachments")`:

```ts
it("học sinh KHÔNG thấy tệp của bài trong module đang KHOÁ (M4)", async () => {
  asMock(prisma.lessonAttachment.findMany).mockResolvedValue([
    { ...ROW, id: "a1", lessonId: null },
    { ...ROW, id: "a2", lessonId: "l-locked" },
  ]);
  asMock(prisma.lesson.findMany).mockResolvedValue([
    {
      id: "l-locked",
      module: {
        passwordHash: "hash",
        availableFrom: null,
        availableUntil: null,
        unlocks: [],
      },
    },
  ]);
  const res = await GET(new Request("http://x/api/courses/c1/attachments") as never, params);
  const json = await res.json();
  const ids = json.data.attachments.map((a: { id: string }) => a.id);
  expect(ids).toEqual(["a1"]);
});

it("module đã mở khoá (đã unlock) thì học sinh vẫn thấy tệp của bài đó (M4)", async () => {
  asMock(prisma.lessonAttachment.findMany).mockResolvedValue([
    { ...ROW, id: "a2", lessonId: "l-unlocked" },
  ]);
  asMock(prisma.lesson.findMany).mockResolvedValue([
    {
      id: "l-unlocked",
      module: {
        passwordHash: "hash",
        availableFrom: null,
        availableUntil: null,
        unlocks: [{ id: "u1" }],
      },
    },
  ]);
  const res = await GET(new Request("http://x/api/courses/c1/attachments") as never, params);
  const json = await res.json();
  expect(json.data.attachments.map((a: { id: string }) => a.id)).toEqual(["a2"]);
});

it("chủ khoá/admin/co-teacher (isOwnerOrAdmin) thấy MỌI tệp, không lọc theo khoá — và không truy vấn lock", async () => {
  asMock(getCourseViewAccess).mockResolvedValue({
    isOwnerOrAdmin: true,
    canViewContent: true,
    ownerId: "owner-1",
  });
  asMock(prisma.lessonAttachment.findMany).mockResolvedValue([
    { ...ROW, id: "a2", lessonId: "l-locked" },
  ]);
  const res = await GET(new Request("http://x/api/courses/c1/attachments") as never, params);
  const json = await res.json();
  expect(json.data.attachments.map((a: { id: string }) => a.id)).toEqual(["a2"]);
  expect(prisma.lesson.findMany).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run "src/app/api/courses/[id]/attachments/route.test.ts" -t "M4"
```

Kỳ vọng: test đầu FAIL (`ids` vẫn chứa `"a2"` — route chưa lọc); test thứ 3 FAIL vì
`prisma.lesson.findMany` hiện chưa tồn tại trong route nên assertion "not.toHaveBeenCalled" pass
giả (false positive) — chạy đủ cả 3 để xác nhận đúng chỗ hỏng ở test 1.

- [ ] **Step 3: Sửa tối thiểu**

`src/app/api/courses/[id]/attachments/route.ts` — thêm import:

```ts
import { computeModuleLock } from "@/lib/module-gating";
```

Trong `GET`, thay đoạn từ `const rows = await prisma.lessonAttachment.findMany(...)` tới
`return jsonOk({...})` — chèn khối lọc SAU khi có `rows`, TRƯỚC khối `withStorage`:

```ts
    const rows = await prisma.lessonAttachment.findMany({
      where: {
        courseId,
        ...(lessonId === undefined
          ? {}
          : lessonId === "course"
            ? { lessonId: null }
            : { lessonId }),
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: DTO_SELECT,
    });

    // Player (get-course-player.ts:289) che rỗng attachments của bài trong module
    // đang khoá; route này (dùng cho cả Trung tâm tệp của giáo viên) trước đây
    // KHÔNG lọc, nên gọi trực tiếp lộ tên/dung lượng/id của tệp thuộc module
    // chưa tới hạn mở (M4, audit 2026-08-05). Tệp cấp khoá (lessonId null)
    // không thuộc module nào nên không bị lọc — khớp quy tắc của player.
    let visibleRows = rows;
    if (!access.isOwnerOrAdmin) {
      const lessonIds = [...new Set(rows.map((r) => r.lessonId).filter((v): v is string => !!v))];
      if (lessonIds.length > 0) {
        const lessons = await prisma.lesson.findMany({
          where: { id: { in: lessonIds } },
          select: {
            id: true,
            module: {
              select: {
                passwordHash: true,
                availableFrom: true,
                availableUntil: true,
                unlocks: { where: { userId: user?.id ?? "" }, select: { id: true } },
              },
            },
          },
        });
        const lockedLessonIds = new Set(
          lessons
            .filter(
              (l) =>
                computeModuleLock({
                  passwordHash: l.module.passwordHash,
                  availableFrom: l.module.availableFrom,
                  availableUntil: l.module.availableUntil,
                  isUnlocked: l.module.unlocks.length > 0,
                  isOwnerOrAdmin: false,
                }).locked,
            )
            .map((l) => l.id),
        );
        if (lockedLessonIds.size > 0) {
          visibleRows = rows.filter((r) => !r.lessonId || !lockedLessonIds.has(r.lessonId));
        }
      }
    }
```

Rồi đổi `return jsonOk({ attachments: rows.map(toAttachmentDto), ... })` thành
`attachments: visibleRows.map(toAttachmentDto)`.

- [ ] **Step 4: Chạy để thấy XANH — cả file**

```bash
npx vitest run "src/app/api/courses/[id]/attachments/route.test.ts"
```

Kỳ vọng: PASS toàn bộ (test cũ không mock `prisma.lesson.findMany` vẫn PASS vì `lessonId` toàn
`null` trong `ROW` mặc định ⇒ `lessonIds.length === 0` ⇒ không gọi truy vấn mới).

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/courses/[id]/attachments/route.ts" "src/app/api/courses/[id]/attachments/route.test.ts"
git add "src/app/api/courses/[id]/attachments/route.ts" "src/app/api/courses/[id]/attachments/route.test.ts"
git commit -m "fix(attachments): loc tep thuoc module dang khoa khoi GET truc tiep (M4)"
```

---

# Task 2 — M6: hộp xoá hàng loạt liệt kê ĐÚNG tên tệp đã chọn

**Vấn đề (đã xác minh):** `CourseFileHub.tsx` — `selected` (Set id) không bị prune khi `query` đổi
(chỉ `visible` lọc lúc render, không đụng `selected`) và không reset khi đổi `view`. Hộp xoá hàng
loạt (`ModernDialog` dòng ~524-551) chỉ nói SỐ LƯỢNG + TỔNG DUNG LƯỢNG, không nói TÊN — người dùng
chọn ở lưới, gõ tìm kiếm ẩn vài tệp đã chọn, bấm xoá vẫn xoá cả tệp không còn thấy mà không biết.

**Quyết định:** liệt kê tên (nguồn `files`, KHÔNG phải `visible`) — không prune `selected` theo
tìm kiếm, vì test đã có từ trước (`"bulk hỏng thì báo lỗi và GIỮ nguyên lựa chọn để thử lại"`) xác
nhận ý định giữ lựa chọn qua các lượt thao tác; prune sẽ phá vỡ luồng "chọn qua nhiều lượt tìm
kiếm khác nhau".

**Files:**
- Modify: `src/app/teach/components/CourseFileHub.tsx`
- Test: `src/app/teach/components/CourseFileHub.test.tsx`

- [ ] **Step 1: Viết test ĐỎ**

Thêm vào cuối `describe("CourseFileHub", ...)`:

```tsx
it("hộp xoá liệt kê ĐÚNG tên tệp đã chọn, kể cả tệp đang bị tìm kiếm ẩn đi (M6)", async () => {
  mockFetch({ "GET /api/courses/c1/attachments": listOk() });
  render(<CourseFileHub courseId="c1" modules={MODULES} />);
  await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
  await userEvent.click(await screen.findByRole("button", { name: /Đề cương/ }));
  await userEvent.click(await screen.findByRole("button", { name: /Slide bài mở đầu/ }));

  await userEvent.type(screen.getByRole("textbox", { name: /Tìm theo tên/ }), "Đề cương");
  await waitFor(() => expect(screen.queryByText("Slide bài mở đầu")).not.toBeInTheDocument());

  await userEvent.click(screen.getByRole("button", { name: "Xoá" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("Đề cương")).toBeInTheDocument();
  // Vẫn liệt kê được — dù đang bị tìm kiếm ẩn khỏi lưới ở phía sau.
  expect(within(dialog).getByText("Slide bài mở đầu")).toBeInTheDocument();
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/app/teach/components/CourseFileHub.test.tsx -t "M6"
```

Kỳ vọng: FAIL — dialog hiện tại không có "Slide bài mở đầu" (chỉ có tiêu đề + tổng dung lượng).

- [ ] **Step 3: Sửa tối thiểu**

`CourseFileHub.tsx` — thay tính `selectedTotal` (dòng ~137-139) thành dùng chung một biến
`selectedFiles`:

```tsx
  const selectedFiles = files.filter((f) => selected.has(f.id));
  const selectedTotal = selectedFiles.reduce((n, f) => n + f.sizeBytes, 0);
```

Rồi trong `ModernDialog` xoá hàng loạt, thêm danh sách tên NGAY SAU `deleteManyBody`, TRƯỚC
`deleteManyTotal`:

```tsx
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {t("teach.attachments.deleteManyBody")}
        </Typography>
        {/* M6 (audit 2026-08-05): liệt kê tên từ `files`, KHÔNG phải `visible` —
            tìm kiếm chỉ ẩn khỏi lưới, không bỏ khỏi lựa chọn, nên hộp xoá phải
            nói rõ ĐANG xoá gì kể cả phần đang bị lọc ẩn. */}
        <Stack sx={{ gap: 0.5, mt: 1, maxHeight: 160, overflowY: "auto" }}>
          {selectedFiles.map((f) => (
            <Typography key={f.id} variant="caption" sx={{ fontWeight: 600 }} noWrap>
              {f.name}
            </Typography>
          ))}
        </Stack>
        <Typography variant="caption" sx={{ display: "block", mt: 1, color: "text.secondary" }}>
          {t("teach.attachments.deleteManyTotal", { size: formatSize(selectedTotal, t) })}
        </Typography>
```

- [ ] **Step 4: Chạy lại cả file**

```bash
npx vitest run src/app/teach/components/CourseFileHub.test.tsx
```

Kỳ vọng: PASS toàn bộ (test cũ chỉ kiểm tiêu đề "Xoá 1 tệp?" và không kiểm phần thân, không vỡ).

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/teach/components/CourseFileHub.tsx src/app/teach/components/CourseFileHub.test.tsx
git add src/app/teach/components/CourseFileHub.tsx src/app/teach/components/CourseFileHub.test.tsx
git commit -m "fix(attachments): hop xoa hang loat liet ke dung ten tep da chon (M6)"
```

---

# Task 3 — L10: bulk lỗi vì id đã xoá ở tab khác thì không còn lỗi lặp vô hạn

**Vấn đề (đã xác minh):** `runBulk` khi lỗi chỉ báo snackbar, GIỮ `selected`, KHÔNG `load()` lại. Nếu
lỗi là do 1 id đã bị xoá ở tab khác (`bulk/route.ts:39` trả 404 all-or-nothing), bấm lại vẫn dùng
đúng bộ id cũ (gồm id đã hỏng) ⇒ lỗi mãi, không có cách tự thoát.

**Files:**
- Modify: `src/app/teach/components/CourseFileHub.tsx` (cùng file Task 2, commit riêng)
- Test: `src/app/teach/components/CourseFileHub.test.tsx`

**Interfaces:**
- Produces: `load()` giờ trả `Promise<Attachment[] | null>` (thêm giá trị trả về, không đổi các
  lời gọi `void load()` / `await load()` sẵn có — `onChanged={load}` của `AttachmentManager` nhận
  `() => void`, TypeScript cho phép hàm trả giá trị khác void khớp kiểu đó).

- [ ] **Step 1: Viết test ĐỎ**

Thêm vào cuối `describe("CourseFileHub", ...)`:

```tsx
it("bulk lỗi vì id đã bị xoá ở tab khác ⇒ nạp lại và bỏ id hỏng khỏi lựa chọn (L10)", async () => {
  let getCount = 0;
  global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      return {
        ok: false,
        status: 404,
        json: async () => ({ success: false, error: "Attachment not found" }),
      } as never;
    }
    getCount++;
    // Lần nạp lại (sau khi bulk lỗi) trả danh sách KHÔNG còn "a1" — mô phỏng
    // nó đã bị xoá ở tab khác trong lúc đang chọn ở tab này.
    const attachments = getCount === 1 ? FILES : FILES.filter((f) => f.id !== "a1");
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { attachments, storage: null } }),
    } as never;
  }) as never;

  render(<CourseFileHub courseId="c1" modules={MODULES} />);
  await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
  await userEvent.click(await screen.findByRole("button", { name: /Đề cương/ }));
  await userEvent.click(screen.getByRole("button", { name: "Xoá" }));
  await userEvent.click(await screen.findByRole("button", { name: "Xoá 1 tệp" }));

  await waitFor(() => expect(getCount).toBeGreaterThan(1));
  await waitFor(() => expect(screen.queryByText(/tệp đang chọn/)).not.toBeInTheDocument());
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/app/teach/components/CourseFileHub.test.tsx -t "L10"
```

Kỳ vọng: FAIL — `getCount` không tăng (route không gọi lại GET sau lỗi) và "1 tệp đang chọn" còn
hiện.

- [ ] **Step 3: Sửa tối thiểu**

`CourseFileHub.tsx` — đổi `load` để trả về danh sách vừa nạp:

```tsx
  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/courses/${courseId}/attachments?withStorage=1`);
      const json = await res.json();
      if (res.ok && json.success && Array.isArray(json.data?.attachments)) {
        setFiles(json.data.attachments);
        setStorage((json.data.storage ?? null) as Storage);
        return json.data.attachments as Attachment[];
      }
    } catch {
      // Danh sách hỏng không nên làm trắng cả ngăn kéo.
    }
    return null;
  }, [courseId]);
```

Rồi trong `runBulk`, đổi nhánh lỗi:

```tsx
      if (!res.ok || !json.success) {
        // L10 (audit 2026-08-05): một id có thể đã bị xoá ở tab khác. Nạp lại
        // danh sách và bỏ khỏi `selected` những id không còn tồn tại — nếu
        // không, bấm lại sẽ dùng đúng bộ id cũ (gồm id hỏng) và lỗi mãi.
        snackbar.error(t("teach.attachments.bulkFailed"));
        const fresh = await load();
        if (fresh) {
          const freshIds = new Set(fresh.map((f) => f.id));
          setSelected((prev) => new Set([...prev].filter((id) => freshIds.has(id))));
        }
        return;
      }
```

- [ ] **Step 4: Chạy lại cả file**

```bash
npx vitest run src/app/teach/components/CourseFileHub.test.tsx
```

Kỳ vọng: PASS toàn bộ, kể cả `"bulk hỏng thì báo lỗi và GIỮ nguyên lựa chọn để thử lại"` (mock của
nó trả GET luôn `listOk()` — id gốc vẫn còn trong danh sách nạp lại ⇒ vẫn được giữ lại đúng như
tên test).

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/teach/components/CourseFileHub.tsx src/app/teach/components/CourseFileHub.test.tsx
git add src/app/teach/components/CourseFileHub.tsx src/app/teach/components/CourseFileHub.test.tsx
git commit -m "fix(attachments): bulk loi vi id da xoa o tab khac thi nap lai, bo id hong (L10)"
```

---

# Task 4 — M7: bảng "Quản lí khoá" tải lại số liệu sau khi đóng ngăn kéo liên quan

**Vấn đề (đã xác minh):** `CourseEditor.tsx` — effect nạp `ops-summary` (dòng ~401-415) có dep
`[course.id]`. `router.refresh()` (trong `run()`) không đổi `course.id` ⇒ effect không chạy lại.
Bật chứng chỉ xong đóng ngăn kéo, bảng vẫn nói "Chưa bật".

**Files:**
- Modify: `src/app/teach/components/CourseEditor.tsx`
- Test: `src/app/teach/components/CourseEditor.branches4.test.tsx`

- [ ] **Step 1: Viết test ĐỎ**

Thêm vào cuối file (trước dấu đóng file nếu có `describe` ngoài cùng, hoặc như một `describe` mới
ở cuối):

```tsx
describe("CourseEditor — bảng Quản lí khoá tải lại sau khi đóng ngăn kéo (M7)", () => {
  it("đóng ngăn kéo Chứng chỉ ⇒ ops-summary được gọi lại", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/ops-summary")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              coTeachers: 0,
              announcements: 0,
              certEnabled: false,
              certIssued: 0,
              proctorEnabled: false,
              attachments: 0,
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: [] }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderEditor(courseFixture({ ownerId: null }));

    const opsCalls = () =>
      fetchMock.mock.calls.filter((c) => String(c[0]).includes("ops-summary")).length;
    await waitFor(() => expect(opsCalls()).toBe(1));

    await user.click(screen.getByRole("button", { name: "Manage course" }));
    await user.click(await screen.findByRole("button", { name: /Completion certificate/ }));
    await user.click(await screen.findByRole("button", { name: "Close" }));

    await waitFor(() => expect(opsCalls()).toBe(2));
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/app/teach/components/CourseEditor.branches4.test.tsx -t "M7"
```

Kỳ vọng: FAIL — `opsCalls()` dừng ở 1.

- [ ] **Step 3: Sửa tối thiểu**

`CourseEditor.tsx` — thêm state ngay trước effect nạp `ops` (khoảng dòng 400):

```tsx
  // Bump sau khi đóng một ngăn kéo có thể đã đổi số liệu bảng bên dưới (Chứng
  // chỉ/Giám sát/Lớp học) — router.refresh() không đổi course.id nên effect
  // theo course.id không tự chạy lại (M7, audit 2026-08-05).
  const [opsRefreshKey, setOpsRefreshKey] = useState(0);
  const [ops, setOps] = useState<CourseOpsSummary | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch(`/api/courses/${course.id}/ops-summary`);
        const json = await res.json();
        if (alive && res.ok && json.success) setOps(json.data as CourseOpsSummary);
      } catch {
        // Im lặng có chủ đích: đây là số liệu trang trí cho một cái menu.
      }
    })();
    return () => {
      alive = false;
    };
  }, [course.id, opsRefreshKey]);
```

Rồi đổi 3 `onClose` của các ngăn kéo mà `CourseActionMenu` hiển thị số liệu (Chứng chỉ, Giám sát,
Lớp học — KHÔNG đụng Sao lưu/Tệp, vì ô của chúng không có số liệu sống):

```tsx
        open={certOpen}
        onClose={() => {
          setCertOpen(false);
          setOpsRefreshKey((k) => k + 1);
        }}
```

```tsx
        open={proctorOpen}
        onClose={() => {
          setProctorOpen(false);
          setOpsRefreshKey((k) => k + 1);
        }}
```

```tsx
        open={classroomOpen}
        onClose={() => {
          setClassroomOpen(false);
          setOpsRefreshKey((k) => k + 1);
        }}
```

(Giữ nguyên các nút "Close" trong `footer` của 3 drawer này — chúng gọi `onClick={() => setCertOpen(false)}`
v.v., KHÔNG qua `onClose`; đổi luôn 3 chỗ đó thành cùng pattern để nút Close trong footer cũng bump:)

```tsx
            <Button
              variant="outlined"
              onClick={() => {
                setCertOpen(false);
                setOpsRefreshKey((k) => k + 1);
              }}
            >
              {t("common.close")}
            </Button>
```

(tương tự cho nút Close trong footer của Proctor và Classroom.)

- [ ] **Step 4: Chạy lại cả file**

```bash
npx vitest run src/app/teach/components/CourseEditor.branches4.test.tsx
```

Kỳ vọng: PASS toàn bộ (không đổi hành vi nào khác — chỉ thêm một dep + bump).

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/teach/components/CourseEditor.tsx src/app/teach/components/CourseEditor.branches4.test.tsx
git add src/app/teach/components/CourseEditor.tsx src/app/teach/components/CourseEditor.branches4.test.tsx
git commit -m "fix(teach): bang quan li khoa tai lai so lieu sau khi dong ngan keo (M7)"
```

---

# Task 5 — M9: dropzone không còn upload nhầm vào bài khi đang xem thẻ "Tệp của khoá học"

**Vấn đề (đã xác minh, còn lại sau H1 Task 2):** `AttachmentManager.tsx` — dropzone (dòng 250-258)
render TRƯỚC `ModernTabs` (dòng 266-281) và `handleFiles` luôn gửi `lessonId` = prop cố định (không
theo `scopeTab`). Đang xem thẻ "Tệp của khoá học" (readonly, chỉ có ở `LessonEditor` — hub giờ
mount `lessonId={null}` nên không có 2 thẻ, không bị lỗi này) mà thả tệp ⇒ tệp vẫn vào BÀI, danh
sách đang xem (khoá) không đổi — gây hiểu lầm "upload không tác dụng".

**Files:**
- Modify: `src/app/teach/components/AttachmentManager.tsx`
- Test: `src/app/teach/components/AttachmentManager.test.tsx`

- [ ] **Step 1: Viết test ĐỎ**

Thêm vào `describe("panel tệp nâng cấp (D-331)", ...)`:

```tsx
it("ẩn dropzone khi đang xem thẻ readonly 'Tệp của khoá học' (M9)", async () => {
  mockFetch({
    "GET /api/courses/c1/attachments": () => ({
      success: true,
      data: { attachments: [LESSON_ROW] },
    }),
  });
  render(<AttachmentManager courseId="c1" lessonId="l1" />);
  await screen.findByRole("button", { name: /Tệp của bài này/ });
  expect(document.querySelector('input[type="file"]')).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: /Tệp của khoá học/ }));
  expect(document.querySelector('input[type="file"]')).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: /Tệp của bài này/ }));
  expect(document.querySelector('input[type="file"]')).toBeInTheDocument();
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/app/teach/components/AttachmentManager.test.tsx -t "M9"
```

Kỳ vọng: FAIL ở assertion thứ hai — dropzone (`input[type="file"]`) vẫn còn khi đang ở thẻ "Tệp của
khoá học".

- [ ] **Step 3: Sửa tối thiểu**

`AttachmentManager.tsx` — bọc khối `ModernField`+`ModernDropzone` (dòng 250-258) trong điều kiện:

```tsx
      {/* Ẩn dropzone khi đang xem thẻ readonly "Tệp của khoá học" — handleFiles
          luôn gửi `lessonId` cố định của prop nên thả tệp lúc đó sẽ vào BÀI
          trong khi danh sách đang xem là khoá, gây hiểu lầm "upload không tác
          dụng" (M9, audit 2026-08-05; hub course-scope không có 2 thẻ nên
          không bị ảnh hưởng). */}
      {lessonId && scopeTab === "course" ? null : (
        <ModernField {...fieldProps("file")}>
          <ModernDropzone
            onFiles={(list) => void handleFiles(list)}
            busy={uploading}
            disabled={uploading}
            label={uploading ? t("teach.attachments.uploading") : t("teach.attachments.add")}
            hint={t("teach.attachments.hint", { size: maxMb })}
          />
        </ModernField>
      )}
```

- [ ] **Step 4: Chạy lại cả file**

```bash
npx vitest run src/app/teach/components/AttachmentManager.test.tsx
```

Kỳ vọng: PASS toàn bộ (không có test cũ nào dựa vào dropzone hiện diện khi ở thẻ course).

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/teach/components/AttachmentManager.tsx src/app/teach/components/AttachmentManager.test.tsx
git add src/app/teach/components/AttachmentManager.tsx src/app/teach/components/AttachmentManager.test.tsx
git commit -m "fix(attachments): an dropzone khi dang xem the readonly Tep cua khoa hoc (M9)"
```

---

# Task 6 — M8: allowlist MIME chấp nhận quirk Windows/Excel đã biết

**Vấn đề (đã xác minh):** `src/lib/attachment-mime.ts` — `.csv` khai `application/vnd.ms-excel`
(Excel cũ trên Windows liên kết .csv với Excel) và `.zip` khai `application/x-zip-compressed`
(bộ nén tích hợp Windows) đều bị `isAllowedAttachment` từ chối oan. Owner chốt sửa dựa trên kiến
thức nền đã biết rộng rãi (MDN/tài liệu kỹ thuật), KHÔNG đo trên máy Windows/Excel thật.
KHÔNG động tới `application/octet-stream`/MIME rỗng — đó là đánh đổi bảo mật khác, ngoài phạm vi.

**Files:**
- Modify: `src/lib/attachment-mime.ts`
- Test: `src/lib/attachment-mime.test.ts`

- [ ] **Step 1: Viết test ĐỎ**

Thêm vào `src/lib/attachment-mime.test.ts` (đọc đầu file để khớp style import/describe đang có):

```ts
describe("isAllowedAttachment — quirk MIME của Windows/Excel (M8)", () => {
  it("chấp nhận .csv khai application/vnd.ms-excel (Excel cũ trên Windows)", () => {
    expect(isAllowedAttachment("application/vnd.ms-excel", "data.csv")).toBe(true);
  });

  it("vẫn chấp nhận .xls khai application/vnd.ms-excel như trước — không đổi hành vi cũ", () => {
    expect(isAllowedAttachment("application/vnd.ms-excel", "so-lieu.xls")).toBe(true);
  });

  it("chấp nhận .zip khai application/x-zip-compressed (bộ nén Windows)", () => {
    expect(isAllowedAttachment("application/x-zip-compressed", "bai.zip")).toBe(true);
  });

  it("KHÔNG nới lỏng thành chặn theo đuôi bất kỳ — đuôi lạ với hai MIME trên vẫn bị từ chối", () => {
    expect(isAllowedAttachment("application/vnd.ms-excel", "payload.exe")).toBe(false);
    expect(isAllowedAttachment("application/x-zip-compressed", "payload.exe")).toBe(false);
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/lib/attachment-mime.test.ts -t "M8"
```

Kỳ vọng: 2 test đầu FAIL (`false` thay vì `true`); 2 test cuối PASS ngay (không phải bằng chứng của
fix, chỉ là chưa vỡ).

- [ ] **Step 3: Sửa tối thiểu**

`attachment-mime.ts`:

```ts
export const ATTACHMENT_MIME: Record<string, string> = {
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "text/plain": "txt",
  "text/csv": "csv",
  "application/zip": "zip",
  // Bộ nén tích hợp của Windows Explorer khai MIME này cho cùng loại tệp
  // (M8, audit 2026-08-05) — kiến thức nền đã biết rộng rãi, không đo trên
  // máy Windows thật trong môi trường này.
  "application/x-zip-compressed": "zip",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** Đuôi khác cũng chấp nhận cho cùng một MIME (Word/Excel cũ, jpeg, csv). */
const EXTRA_EXT: Record<string, string[]> = {
  "image/jpeg": ["jpeg"],
  "application/zip": [],
  "application/x-zip-compressed": [],
  // Excel cũ trên Windows liên kết .csv với chính nó nên khai MIME .xls cho
  // một tệp .csv thật (M8, audit 2026-08-05).
  "application/vnd.ms-excel": ["csv"],
};
```

- [ ] **Step 4: Chạy lại cả file**

```bash
npx vitest run src/lib/attachment-mime.test.ts
```

Kỳ vọng: PASS toàn bộ.

- [ ] **Step 5: Hồi quy nơi dùng `isAllowedAttachment`/`attachmentExt`**

```bash
npx vitest run "src/app/api/courses/[id]/attachments/route.test.ts" "src/app/api/courses/[id]/attachments/upload-url/route.test.ts"
```

Kỳ vọng: PASS — hai route chỉ gọi hàm, không định nghĩa lại bảng MIME.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/lib/attachment-mime.ts src/lib/attachment-mime.test.ts
git add src/lib/attachment-mime.ts src/lib/attachment-mime.test.ts
git commit -m "fix(attachments): allowlist MIME nhan quirk Windows zip va Excel-csv (M8)"
```

---

# Task 7 — L12: lỗi zod của 3 route attachment trả key i18n, không câu tiếng Anh thô

**Vấn đề (đã xác minh):** `registerSchema` (`attachments/route.ts`), `bodySchema`
(`upload-url/route.ts`), `patchSchema` (`attachments/[id]/route.ts`) không gắn message i18n cho
zod, khác với khuôn đã làm đúng ở `media/assets/[id]/route.ts:25-29`
(`.min(1, "errors.field.mediaNameRequired")`). Tên tệp > 300 ký tự (hoặc rỗng) trả message tiếng
Anh thô của zod trong `fields.name`/`fields.fileName`.

**Quyết định phạm vi:** chỉ gắn message cho các trường NGƯỜI DÙNG có thể chạm tới trực tiếp
(`name`, `fileName`) — `key`/`mime`/`sizeBytes`/`lessonId`/`sortOrder` do code client tự dựng,
không phải input người dùng gõ, nên lỗi ở đó là bug client chứ không cần thông điệp i18n riêng
(khớp cách `media/assets/[id]/route.ts` chỉ gắn message cho `name`/`description`/`transcript`).

**Files:**
- Modify: `src/app/api/courses/[id]/attachments/route.ts` (registerSchema)
- Modify: `src/app/api/courses/[id]/attachments/upload-url/route.ts` (bodySchema)
- Modify: `src/app/api/attachments/[id]/route.ts` (patchSchema)
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`
- Test: cả 3 file `route.test.ts` tương ứng

- [ ] **Step 1: i18n keys**

`src/i18n/messages/vi.ts`, ngay sau `attachmentUploadIncomplete` (dòng 100):

```ts
      attachmentUploadIncomplete: "Tệp chưa tải lên xong. Hãy thử lại.",
      attachmentNameRequired: "Nhập tên cho tệp này (tối đa 300 ký tự).",
      attachmentFileNameRequired: "Tên tệp không hợp lệ (tối đa 300 ký tự).",
```

`src/i18n/messages/en.ts`, cùng vị trí:

```ts
      attachmentUploadIncomplete: "The upload did not finish. Please try again.",
      attachmentNameRequired: "Enter a name for this file (300 characters or fewer).",
      attachmentFileNameRequired: "That file name is not valid (300 characters or fewer).",
```

- [ ] **Step 2: Viết test ĐỎ (3 file)**

`src/app/api/courses/[id]/attachments/route.test.ts`, thêm vào `describe("POST /api/courses/[id]/attachments", ...)`:

```ts
it("tên tệp > 300 ký tự trả key i18n, không câu tiếng Anh của zod (L12)", async () => {
  const res = await POST(makeReq({ ...body, name: "a".repeat(301) }), params);
  const json = await res.json();
  expect(res.status).toBe(400);
  expect(json.fields?.name).toBe("errors.field.attachmentNameRequired");
});

it("fileName rỗng trả key i18n (L12)", async () => {
  const res = await POST(makeReq({ ...body, fileName: "" }), params);
  const json = await res.json();
  expect(res.status).toBe(400);
  expect(json.fields?.fileName).toBe("errors.field.attachmentFileNameRequired");
});
```

(Kiểm biến `body`/`makeReq` đã tồn tại trong `describe` đó trước khi paste — dùng đúng tên đang có,
đừng tự đặt tên mới.)

`src/app/api/courses/[id]/attachments/upload-url/route.test.ts`, thêm vào
`describe("POST /api/courses/[id]/attachments/upload-url", ...)`:

```ts
it("fileName > 300 ký tự trả key i18n (L12)", async () => {
  const res = await POST(req({ ...ok, fileName: `${"a".repeat(297)}.pdf` }), params);
  const json = await res.json();
  expect(res.status).toBe(400);
  expect(json.fields?.fileName).toBe("errors.field.attachmentFileNameRequired");
});
```

`src/app/api/attachments/[id]/route.test.ts`, thêm ngay sau test
`"từ chối tên rỗng ở tầng field"`:

```ts
it("tên > 300 ký tự trả key i18n, không câu tiếng Anh của zod (L12)", async () => {
  asMock(prisma.lessonAttachment.findUnique).mockResolvedValue({ courseId: "c1", r2Key: "k" });
  const res = await PATCH(req({ name: "a".repeat(301) }), params);
  const json = await res.json();
  expect(res.status).toBe(400);
  expect(json.fields?.name).toBe("errors.field.attachmentNameRequired");
});
```

- [ ] **Step 3: Chạy để thấy ĐỎ**

```bash
npx vitest run "src/app/api/courses/[id]/attachments/route.test.ts" -t "L12"
npx vitest run "src/app/api/courses/[id]/attachments/upload-url/route.test.ts" -t "L12"
npx vitest run "src/app/api/attachments/[id]/route.test.ts" -t "L12"
```

Kỳ vọng: cả 4 test FAIL — `fields.name`/`fields.fileName` hiện là câu tiếng Anh thô của zod
(`"String must contain at most 300 character(s)"` hoặc tương tự), không phải key i18n.

- [ ] **Step 4: Sửa tối thiểu**

`src/app/api/courses/[id]/attachments/route.ts` — đổi `registerSchema`:

```ts
const registerSchema = z.object({
  key: z.string().trim().min(1).max(600),
  fileName: z
    .string()
    .trim()
    .min(1, "errors.field.attachmentFileNameRequired")
    .max(300, "errors.field.attachmentFileNameRequired"),
  name: z
    .string()
    .trim()
    .min(1, "errors.field.attachmentNameRequired")
    .max(300, "errors.field.attachmentNameRequired"),
  mime: z.string().trim().min(1),
  sizeBytes: z.number().int().positive(),
  lessonId: z.string().min(1).nullable().optional(),
});
```

`src/app/api/courses/[id]/attachments/upload-url/route.ts` — đổi `bodySchema`:

```ts
const bodySchema = z.object({
  fileName: z
    .string()
    .trim()
    .min(1, "errors.field.attachmentFileNameRequired")
    .max(300, "errors.field.attachmentFileNameRequired"),
  contentType: z.string().trim().min(1),
  size: z.number().int().positive(),
  lessonId: z.string().min(1).nullable().optional(),
});
```

`src/app/api/attachments/[id]/route.ts` — đổi `patchSchema`:

```ts
const patchSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "errors.field.attachmentNameRequired")
    .max(300, "errors.field.attachmentNameRequired")
    .optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  lessonId: z.string().min(1).nullable().optional(),
});
```

- [ ] **Step 5: Chạy lại cả 3 file test**

```bash
npx vitest run "src/app/api/courses/[id]/attachments/route.test.ts" "src/app/api/courses/[id]/attachments/upload-url/route.test.ts" "src/app/api/attachments/[id]/route.test.ts"
```

Kỳ vọng: PASS toàn bộ (test cũ `"từ chối tên rỗng ở tầng field"` chỉ kiểm status 400, không kiểm
message, nên không vỡ).

- [ ] **Step 6: Commit**

```bash
npx prettier --write "src/app/api/courses/[id]/attachments/route.ts" "src/app/api/courses/[id]/attachments/route.test.ts" "src/app/api/courses/[id]/attachments/upload-url/route.ts" "src/app/api/courses/[id]/attachments/upload-url/route.test.ts" "src/app/api/attachments/[id]/route.ts" "src/app/api/attachments/[id]/route.test.ts" src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add "src/app/api/courses/[id]/attachments/route.ts" "src/app/api/courses/[id]/attachments/route.test.ts" "src/app/api/courses/[id]/attachments/upload-url/route.ts" "src/app/api/courses/[id]/attachments/upload-url/route.test.ts" "src/app/api/attachments/[id]/route.ts" "src/app/api/attachments/[id]/route.test.ts" src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "fix(attachments): loi zod tra key i18n cho ten/tenfile, khong cau tieng Anh tho (L12)"
```

---

# Task 8 — L15: lưu xong không ghi đè phần người dùng đã gõ tiếp trong lúc chờ router.refresh()

**Vấn đề (đã xác minh):** `CourseEditor.tsx` — effect rebase `meta` sau `saveMeta()` (dòng
267-300, `pendingMetaSyncRef`) ghi đè TOÀN BỘ `meta` bằng giá trị từ `course` mới bất cứ khi nào
`course` đổi identity SAU một lần lưu — kể cả khi người dùng đã gõ tiếp một trường KHÁC (hoặc cùng
trường) trong lúc `router.refresh()` đang round-trip. BUG#6 (đã vá) chỉ giải quyết trường hợp
server normalize field vừa lưu; nó không phân biệt "trường vừa lưu, chưa ai đụng lại" với "trường
người dùng vừa gõ tiếp".

**Quyết định:** rebase THEO TỪNG TRƯỜNG — chỉ ghi đè field nào mà giá trị hiện tại của `meta` vẫn
CÒN KHỚP với giá trị đã gửi lên lúc `saveMeta()` (nghĩa là chưa ai đụng lại từ đó); field nào khác
snapshot đó (người dùng đã gõ tiếp) thì GIỮ nguyên giá trị mới hơn.

**Files:**
- Modify: `src/app/teach/components/CourseEditor.tsx`
- Test: `src/app/teach/components/CourseEditor.branches4.test.tsx`

**Interfaces:**
- Produces: hàm module-scope `metaFromCourse(course: SafeCourseDetail)` và
  `mergeMetaAfterSave<T>(prev: T, submitted: T, fresh: T): T` (thuần, không phụ thuộc React).

- [ ] **Step 1: Viết test ĐỎ**

Thêm vào cuối file:

```tsx
describe("CourseEditor — không ghi đè phần đang gõ dở khi router.refresh() về muộn (L15)", () => {
  it("giữ giá trị MỚI người dùng gõ tiếp sau khi bấm lưu, nhưng vẫn rebase field khác không bị đụng", async () => {
    const fetchMock = okFetch();
    const { rerender } = renderEditor(
      courseFixture({ ownerId: null, title: "Khoá gốc", tags: ["a", "b"] }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));

    fireEvent.change(screen.getByDisplayValue("Khoá gốc"), { target: { value: "Khoá đã lưu" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => c[0] === "/api/courses/c1")).toBe(true),
    );

    // Người dùng gõ tiếp TRONG LÚC router.refresh() còn đang round-trip.
    fireEvent.change(screen.getByDisplayValue("Khoá đã lưu"), {
      target: { value: "Khoá đang gõ tiếp" },
    });

    // router.refresh() về, course prop mới khớp ĐÚNG cái vừa gửi lên (không bị
    // server normalize khác) — mô phỏng round-trip hoàn tất muộn.
    rerender(
      withSnackbar(
        <CourseEditor
          course={courseFixture({ ownerId: null, title: "Khoá đã lưu", tags: ["a", "b"] })}
          readiness={null}
          categories={[]}
        />,
      ),
    );

    // Field đang gõ dở KHÔNG bị ghi đè về giá trị đã lưu.
    expect(screen.getByDisplayValue("Khoá đang gõ tiếp")).toBeInTheDocument();
    // "Save details" vẫn enabled vì title giờ khác course.title mới nhất.
    expect(screen.getByRole("button", { name: "Save details" })).toBeEnabled();
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/app/teach/components/CourseEditor.branches4.test.tsx -t "L15"
```

Kỳ vọng: FAIL — input hiện "Khoá đã lưu" (bị effect ghi đè), không phải "Khoá đang gõ tiếp".

- [ ] **Step 3: Sửa tối thiểu**

`CourseEditor.tsx` — thêm 2 hàm module-scope NGAY TRÊN định nghĩa component (cạnh các type/hàm
top-level khác của file, trước `export default function CourseEditor`):

```tsx
function metaFromCourse(course: SafeCourseDetail) {
  return {
    title: course.title,
    slug: course.slug,
    excerpt: course.excerpt,
    description: course.description ?? "",
    coverImage: course.coverImage ?? "",
    coverPosition: course.coverPosition ?? "50% 50%",
    categoryId: course.categoryId ?? "",
    level: course.level,
    tags: course.tags.join(", "),
    visibility: course.visibility,
    accentKey: (course.accentKey ?? null) as CourseAccentKey | null,
    bgType: (course.bgType ?? "none") as CourseBackground["bgType"],
    bgColor: course.bgColor ?? null,
    bgImage: course.bgImage ?? null,
    outcomes: (course.outcomes ?? []) as string[],
    seriesId: course.seriesId ?? "",
    seriesOrder: course.seriesOrder ?? 0,
  };
}

function metaFieldEqual(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return JSON.stringify(a) === JSON.stringify(b);
  return a === b;
}

/**
 * Rebase field-by-field sau một `saveMeta()` round-trip (L15, audit
 * 2026-08-05). Chỉ lấy giá trị SERVER cho field nào `prev` vẫn còn khớp với
 * cái đã GỬI LÊN (`submitted`) — field đó chưa bị ai đụng lại từ lúc bấm lưu.
 * Field nào `prev` đã khác `submitted` (người dùng gõ tiếp trong lúc
 * router.refresh() round-trip) thì GIỮ `prev`, không ghi đè.
 */
function mergeMetaAfterSave<T extends Record<string, unknown>>(prev: T, submitted: T, fresh: T): T {
  const next = { ...prev };
  for (const key of Object.keys(fresh) as (keyof T)[]) {
    if (metaFieldEqual(prev[key], submitted[key])) {
      next[key] = fresh[key];
    }
  }
  return next;
}
```

Đổi khởi tạo `meta` (dòng ~231) để dùng lại `metaFromCourse`:

```tsx
  const [meta, setMeta] = useState(() => metaFromCourse(course));
```

Thêm `metaSnapshotRef` cạnh `pendingMetaSyncRef` (dòng ~276):

```tsx
  const pendingMetaSyncRef = useRef(false);
  const metaSnapshotRef = useRef<ReturnType<typeof metaFromCourse> | null>(null);
  useEffect(() => {
    if (!pendingMetaSyncRef.current) return;
    pendingMetaSyncRef.current = false;
    const submitted = metaSnapshotRef.current;
    metaSnapshotRef.current = null;
    const fresh = metaFromCourse(course);
    setMeta((prev) => (submitted ? mergeMetaAfterSave(prev, submitted, fresh) : fresh));
  }, [course]);
```

(Xoá khối `setMeta({ title: course.title, ... })` cũ dài — đã thay bằng `metaFromCourse`.)

Trong `saveMeta` (dòng ~358), chụp snapshot NGAY TRƯỚC khi gửi request:

```tsx
  const saveMeta = () =>
    run(async () => {
      metaSnapshotRef.current = meta;
      await api(`/api/courses/${course.id}`, "PATCH", {
        title: meta.title,
        slug: meta.slug,
        excerpt: meta.excerpt,
        description: meta.description || undefined,
        coverImage: meta.coverImage || null,
        coverPosition: meta.coverImage ? meta.coverPosition : null,
        categoryId: meta.categoryId || null,
        level: meta.level,
        tags: meta.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        visibility: meta.visibility,
        accentKey: meta.accentKey,
        bgType: meta.bgType,
        bgColor: meta.bgColor,
        bgImage: meta.bgImage,
        outcomes: meta.outcomes.map((o) => o.trim()).filter(Boolean),
        ...(isOwner ? { seriesId: meta.seriesId || null, seriesOrder: meta.seriesOrder } : {}),
      });
      pendingMetaSyncRef.current = true;
    }, t("teach.course.metaSaved"));
```

- [ ] **Step 4: Chạy lại cả file — PHẢI xanh cả test BUG#6 cũ**

```bash
npx vitest run src/app/teach/components/CourseEditor.branches4.test.tsx
```

Kỳ vọng: PASS toàn bộ, gồm cả `"resyncs meta from a fresh course prop after a save round-trip,
clearing false-positive dirty (BUG #6)"` — trong test đó không ai gõ gì sau khi lưu, nên MỌI field
vẫn khớp `submitted` ⇒ rebase toàn bộ như cũ, hành vi BUG#6 không đổi.

- [ ] **Step 5: Hồi quy toàn CourseEditor**

```bash
npx vitest run src/app/teach/components/CourseEditor.test.tsx src/app/teach/components/CourseEditor.branches.test.tsx src/app/teach/components/CourseEditor.branches2.test.tsx src/app/teach/components/CourseEditor.branches3.test.tsx src/app/teach/components/CourseEditor.owner-gate.test.tsx
```

Kỳ vọng: PASS toàn bộ (biết trước: file này có test save-flow flaky sẵn — nếu một test KHÁC L15
đỏ, chạy lại 1-2 lần trước khi kết luận là do thay đổi này).

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/app/teach/components/CourseEditor.tsx src/app/teach/components/CourseEditor.branches4.test.tsx
git add src/app/teach/components/CourseEditor.tsx src/app/teach/components/CourseEditor.branches4.test.tsx
git commit -m "fix(teach): rebase meta sau khi luu theo tung field, khong de phan dang go tiep (L15)"
```

---

# Task 9 — L16: Trung tâm tệp có nút tải về ở CẢ cây lẫn lưới

**Vấn đề (đã xác minh):** `CourseFileHub.tsx` — `FileChip` (cây, tệp của bài) và thẻ trong `view
=== "grid"` đều KHÔNG có nút tải về; muốn tải tệp của một bài phải mở bài đó ra rồi vào thẻ readonly
"Tệp của khoá học" trong `AttachmentManager`. (Tệp CẤP KHOÁ đã có nút tải từ H1 Task 2, vì khối đó
giờ là `AttachmentManager` thật.)

**Files:**
- Modify: `src/app/teach/components/CourseFileHub.tsx`
- Test: `src/app/teach/components/CourseFileHub.test.tsx`

- [ ] **Step 1: Viết test ĐỎ**

Thêm vào cuối `describe("CourseFileHub", ...)`:

```tsx
it("tệp của bài trong CÂY có nút tải về (L16)", async () => {
  mockFetch({ "GET /api/courses/c1/attachments": listOk() });
  render(<CourseFileHub courseId="c1" modules={MODULES} />);
  await userEvent.click(await screen.findByRole("button", { name: "Chương 1" }));
  expect(await screen.findByRole("link", { name: /Tải về/ })).toHaveAttribute(
    "href",
    "/api/attachments/a2/download",
  );
});

it("tệp trong LƯỚI có nút tải về, bấm không làm đổi lựa chọn (L16)", async () => {
  mockFetch({ "GET /api/courses/c1/attachments": listOk() });
  render(<CourseFileHub courseId="c1" modules={MODULES} />);
  await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
  const link = await screen.findByRole("link", { name: /Tải về Đề cương/ });
  expect(link).toHaveAttribute("href", "/api/attachments/a1/download");
});
```

(Kiểm nhãn chương 1 mở sẵn hay cần bấm — `MODULES[0]` mở mặc định theo `open` state khởi tạo
`new Set([modules[0]?.id])`, nên "Chương 1" (`m1`) đã mở sẵn; bỏ dòng click nếu redundant, giữ nếu
an toàn hơn (bấm khi đang mở thì đóng lại — kiểm bằng `screen.findByText("Bài mở đầu")` trước nếu
cần chắc chắn nó đang mở, đừng đoán, chạy thử rồi quyết).

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/app/teach/components/CourseFileHub.test.tsx -t "L16"
```

Kỳ vọng: FAIL — không tìm thấy role "link" tên "Tải về" ở cả cây và lưới.

- [ ] **Step 3: Sửa tối thiểu**

`CourseFileHub.tsx` — thêm import:

```tsx
import { Box, IconButton, Link as MuiLink, Popover, Stack, Typography } from "@mui/material";
import { ChevronIcon, DownloadIcon, TrashIcon, XIcon } from "@/components/icons";
```

Đổi `FileChip` (cây) — thêm nút tải:

```tsx
function FileChip({ file, t }: { file: Attachment; t: Translator }) {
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
        {formatSize(file.sizeBytes, t)}
      </Typography>
      {/* L16 (audit 2026-08-05): trước đây phải mở bài rồi vào thẻ readonly
          mới tải được tệp của bài — thêm thẳng vào đây. */}
      <IconButton
        size="small"
        component={MuiLink}
        href={`/api/attachments/${file.id}/download`}
        aria-label={`${t("teach.attachments.download")} ${file.name}`}
      >
        <DownloadIcon size={13} />
      </IconButton>
    </Stack>
  );
}
```

Trong khối `view === "grid"`, bọc thẻ trong một `Box` ngoài để đặt nút tải làm ANH EM (không phải
con) của `<Stack component="button">` — tránh lồng `<a>`/nút tải vào trong thẻ `<button>` (không
hợp lệ HTML, và click sẽ kích hoạt cả 2 xử lý). Đổi:

```tsx
          {visible.map((f) => {
            const isSel = selected.has(f.id);
            return (
              <Stack
                key={f.id}
                component="button"
                type="button"
                aria-pressed={isSel}
                onClick={() => toggle(f.id)}
                sx={{...same as before...}}
              >
                ...same children as before...
              </Stack>
            );
          })}
```

thành:

```tsx
          {visible.map((f) => {
            const isSel = selected.has(f.id);
            return (
              <Box key={f.id} sx={{ position: "relative" }}>
                <Stack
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
                    width: "100%",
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
                {/* Anh em, KHÔNG lồng trong <button> ở trên — bấm không kích
                    hoạt chọn/bỏ chọn (L16, audit 2026-08-05). */}
                <IconButton
                  size="small"
                  component={MuiLink}
                  href={`/api/attachments/${f.id}/download`}
                  aria-label={`${t("teach.attachments.download")} ${f.name}`}
                  sx={{
                    position: "absolute",
                    top: 6,
                    right: 6,
                    bgcolor: "background.paper",
                    border: "1px solid",
                    borderColor: "divider",
                    "&:hover": { bgcolor: "action.hover" },
                  }}
                >
                  <DownloadIcon size={13} />
                </IconButton>
              </Box>
            );
          })}
```

- [ ] **Step 4: Chạy lại cả file**

```bash
npx vitest run src/app/teach/components/CourseFileHub.test.tsx
```

Kỳ vọng: PASS toàn bộ — các test cũ tương tác với thẻ lưới bằng
`getByRole("button", { name: /Đề cương/ })` vẫn khớp (`Stack component="button"` vẫn còn, chỉ thêm
một `IconButton` anh em cạnh nó trong `Box` cha; accessible name của nút button KHÔNG đổi vì
`IconButton` là phần tử tách biệt, không lồng trong nó).

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/teach/components/CourseFileHub.tsx src/app/teach/components/CourseFileHub.test.tsx
git add src/app/teach/components/CourseFileHub.tsx src/app/teach/components/CourseFileHub.test.tsx
git commit -m "feat(attachments): trung tam tep co nut tai ve o ca cay lan luoi (L16)"
```

---

# Task 10 — M5: guest xem qua share-link thấy tab Tệp, tải bị khoá kèm gợi ý đăng nhập

**Vấn đề thật (khác mô tả gốc — đã xác minh, owner đã chốt hướng xây mới):** rail bên phải
(`LessonSideRail`, nơi có tab "Tệp") hiện đang **tắt hoàn toàn** cho guest —
`LessonPane.tsx:681` chỉ mount khi `notesEnabled` (đòi `isAuthenticated`). Leak dữ liệu thật là
`courseAttachments`/`lesson.attachments` vẫn được truyền vào props của `LessonPane` (client
component) cho MỌI viewer kể cả guest, rơi vào RSC payload dù UI không vẽ tab ra. Owner chốt: xây
mới trải nghiệm guest — hiện tab Tệp, tên/dung lượng thấy được, nút tải hoá thành khoá + tooltip
"Đăng nhập để tải tệp này", trỏ sang `/login`. Notes/Hints/Transcript VẪN chỉ dành người đã đăng
nhập (D-145) — không mở rộng.

**Files:**
- Modify: `src/app/courses/components/LessonPane.tsx`
- Modify: `src/app/courses/components/LessonSideRail.tsx`
- Modify: `src/app/courses/components/AttachmentList.tsx`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`
- Test: `src/app/courses/components/AttachmentList.test.tsx`,
  `src/app/courses/components/LessonSideRail.test.tsx`,
  `src/app/courses/components/LessonPane.test.tsx`

**Interfaces:**
- `AttachmentList` produces/consumes mới: `isGuest?: boolean`, `loginHref?: string` (thêm cạnh
  `locked`/`lessonFiles`/`courseFiles` đã có).
- `LessonSideRail` produces/consumes mới: `isGuest?: boolean`, `loginHref?: string`.

## Bước 1 — i18n

`src/i18n/messages/vi.ts`, ngay sau `filesLocked` (dòng 1438):

```ts
      filesLocked: "Tệp của chương sẽ xuất hiện khi chương được mở theo lịch.",
      filesGuestLocked: "Đăng nhập để tải tệp này.",
```

`src/i18n/messages/en.ts`, cùng vị trí:

```ts
      filesLocked: "Files for this section appear once it unlocks on schedule.",
      filesGuestLocked: "Log in to download this file.",
```

## Bước 2 — `AttachmentList.tsx`: viết test ĐỎ

Thêm vào cuối `describe("AttachmentList", ...)` (thêm `import userEvent from
"@testing-library/user-event";` ở đầu file):

```tsx
it("khách (share-link) thấy tên tệp nhưng nút tải trỏ sang đăng nhập (M5)", () => {
  renderWithProviders(
    <AttachmentList lessonFiles={[F()]} courseFiles={[]} isGuest loginHref="/login?next=%2Ffoo" />,
    { locale: "vi" },
  );
  const link = screen.getByRole("link", { name: /Syllabus/ });
  expect(link).toHaveAttribute("href", "/login?next=%2Ffoo");
});

it("hover vào nút tải khoá của khách hiện lời nhắc đăng nhập (M5)", async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <AttachmentList lessonFiles={[F()]} courseFiles={[]} isGuest loginHref="/login" />,
    { locale: "vi" },
  );
  await user.hover(screen.getByRole("link", { name: /Syllabus/ }));
  expect(await screen.findByText("Đăng nhập để tải tệp này.")).toBeInTheDocument();
});
```

Chạy: `npx vitest run src/app/courses/components/AttachmentList.test.tsx -t "M5"` — kỳ vọng FAIL
(`isGuest` chưa là prop hợp lệ, href vẫn là `/api/attachments/a1/download`).

## Bước 3 — `AttachmentList.tsx`: sửa tối thiểu

Đổi import đầu file:

```tsx
import { Box, Link as MuiLink, Stack, Tooltip, Typography } from "@mui/material";
```

Đổi signature + JSX gọi `Group`:

```tsx
export default function AttachmentList({
  lessonFiles,
  courseFiles,
  locked = false,
  isGuest = false,
  loginHref,
}: {
  lessonFiles: PlayerAttachment[];
  courseFiles: PlayerAttachment[];
  locked?: boolean;
  /**
   * Khách xem qua share-link (M5, audit 2026-08-05): dòng vẫn hiện tên/dung
   * lượng, nhưng nút tải khoá lại và trỏ sang `loginHref` — server
   * (`canDownloadAttachment`, lesson-attachments.ts) đòi phiên thật, nên một
   * link sống ở đây chỉ để nhận 403 thô.
   */
  isGuest?: boolean;
  loginHref?: string;
}) {
  const { t } = useTranslation();

  if (locked) {
    return (...same as before...);
  }

  if (lessonFiles.length === 0 && courseFiles.length === 0) {
    return (...same as before...);
  }

  return (
    <Stack sx={{ gap: 2 }}>
      {lessonFiles.length > 0 ? (
        <Group
          title={t("courses.notes.filesLesson")}
          files={lessonFiles}
          isGuest={isGuest}
          loginHref={loginHref}
        />
      ) : null}
      {courseFiles.length > 0 ? (
        <Group
          title={t("courses.notes.filesCourse")}
          files={courseFiles}
          isGuest={isGuest}
          loginHref={loginHref}
        />
      ) : null}
    </Stack>
  );
}
```

Đổi `Group`/`Row`:

```tsx
function Group({
  title,
  files,
  isGuest,
  loginHref,
}: {
  title: string;
  files: PlayerAttachment[];
  isGuest?: boolean;
  loginHref?: string;
}) {
  return (
    <Box>
      <Typography
        variant="caption"
        sx={{ fontWeight: 700, color: "text.secondary", display: "block", mb: 0.75 }}
      >
        {title}
      </Typography>
      <Stack sx={{ gap: 0.5 }}>
        {files.map((f) => (
          <Row key={f.id} file={f} isGuest={isGuest} loginHref={loginHref} />
        ))}
      </Stack>
    </Box>
  );
}

function Row({
  file,
  isGuest,
  loginHref,
}: {
  file: PlayerAttachment;
  isGuest?: boolean;
  loginHref?: string;
}) {
  const { t } = useTranslation();
  const row = (
    <MuiLink
      href={isGuest ? (loginHref ?? "/login") : `/api/attachments/${file.id}/download`}
      underline="none"
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        px: 1.25,
        py: 0.85,
        borderRadius: `${tokens.radius.sm}px`,
        bgcolor: "action.hover",
        color: "text.primary",
        "&:hover": { bgcolor: "action.selected" },
      }}
    >
      <Box
        aria-hidden
        sx={{
          width: 28,
          height: 28,
          flexShrink: 0,
          display: "grid",
          placeItems: "center",
          borderRadius: `${tokens.radius.xs}px`,
          bgcolor: "background.paper",
          color: TONE_COLOR[attachmentTone(file.mime)],
          fontSize: 8.5,
          fontWeight: 700,
        }}
      >
        {attachmentLabel(file.mime, file.fileName)}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
          {file.name}
        </Typography>
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {formatSize(file.sizeBytes, t)}
        </Typography>
      </Box>
      {isGuest ? (
        <LockIcon size={16} sx={{ color: "text.secondary", flexShrink: 0 }} />
      ) : (
        <DownloadIcon size={16} sx={{ color: "text.secondary", flexShrink: 0 }} />
      )}
    </MuiLink>
  );
  // M5 (audit 2026-08-05): khoá + tooltip cho khách, thay vì một link sống mà
  // server luôn từ chối.
  return isGuest ? <Tooltip title={t("courses.notes.filesGuestLocked")}>{row}</Tooltip> : row;
}
```

Chạy lại: `npx vitest run src/app/courses/components/AttachmentList.test.tsx` — kỳ vọng PASS toàn
bộ (test cũ không truyền `isGuest` ⇒ mặc định `false` ⇒ hành vi cũ giữ nguyên).

Commit riêng phần này CÙNG Bước 4-6 dưới (một feature, xuyên 3 file) — đừng commit half-done.

## Bước 4 — `LessonSideRail.tsx`: viết test ĐỎ

Thêm vào cuối file (dùng lại `setup()` đã có):

```tsx
describe("LessonSideRail — khách xem qua share-link (M5, audit 2026-08-05)", () => {
  const FILE = {
    id: "a1",
    name: "Đề cương",
    fileName: "de-cuong.pdf",
    mime: "application/pdf",
    sizeBytes: 1024,
  };

  it("chỉ hiện tab Tệp — ẩn Ghi chú/Gợi ý/Phụ đề khi isGuest", () => {
    setup({
      isGuest: true,
      courseFiles: [FILE],
      hintsLessonId: "l1",
      transcript: "một đoạn phụ đề",
    });
    expect(screen.getByRole("button", { name: "Files" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Notes" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Transcript" })).not.toBeInTheDocument();
  });

  it("mở tab Tệp cho khách thì link tải trỏ về loginHref, không phải route download", async () => {
    const user = userEvent.setup();
    setup({ isGuest: true, courseFiles: [FILE], loginHref: "/login?next=%2Ffoo" });
    await user.click(screen.getByRole("button", { name: "Files" }));
    expect(screen.getByRole("link", { name: /Đề cương/ })).toHaveAttribute(
      "href",
      "/login?next=%2Ffoo",
    );
  });
});
```

Chạy: `npx vitest run src/app/courses/components/LessonSideRail.test.tsx -t "M5"` — kỳ vọng FAIL
(cả 4 tab hiện ra, `isGuest` chưa là prop hợp lệ).

## Bước 5 — `LessonSideRail.tsx`: sửa tối thiểu

Đổi signature (thêm `isGuest`, `loginHref`):

```tsx
export default function LessonSideRail({
  notes,
  onUpdate,
  onDelete,
  controls,
  transcript = null,
  hintsLessonId = null,
  lessonFiles = [],
  courseFiles = [],
  isGuest = false,
  loginHref,
}: {
  notes: LessonNoteDto[];
  onUpdate: (id: string, patch: { body?: string }) => void;
  onDelete: (id: string) => void;
  controls: PlayerControls | null;
  transcript?: string | null;
  hintsLessonId?: string | null;
  lessonFiles?: PlayerAttachment[];
  courseFiles?: PlayerAttachment[];
  /**
   * Khách xem qua share-link (M5, audit 2026-08-05). Thu hẹp dải tab về CHỈ
   * Tệp — Ghi chú/Gợi ý/Phụ đề vẫn chỉ dành người đã đăng nhập (D-145) — và
   * báo cho `AttachmentList` khoá nút tải.
   */
  isGuest?: boolean;
  /** Đích của nút tải đã khoá cho khách. Chuyển tiếp cho AttachmentList. */
  loginHref?: string;
}) {
```

Đổi state `tab` khởi tạo:

```tsx
  // Khách không có tab Ghi chú (bị lọc khỏi `visibleTabs` dưới) — mở thẳng
  // Tệp thay vì một tab họ không chạm tới được.
  const [tab, setTab] = useState<TabKey>(isGuest ? "files" : "notes");
```

Sau khối `const TABS = [...]`, thêm:

```tsx
  // M5 (audit 2026-08-05): khách chỉ được thấy Tệp — Ghi chú/Gợi ý/Phụ đề vẫn
  // chỉ dành người đã đăng nhập (D-145).
  const visibleTabs = isGuest ? TABS.filter((it) => it.key === "files") : TABS;
```

Đổi icon strip: `{TABS.map((it) => {` → `{visibleTabs.map((it) => {`.

Đổi khối render nội dung tab Tệp (dòng ~338):

```tsx
              <AttachmentList
                lessonFiles={lessonFiles}
                courseFiles={courseFiles}
                isGuest={isGuest}
                loginHref={loginHref}
              />
```

Chạy lại: `npx vitest run src/app/courses/components/LessonSideRail.test.tsx` — kỳ vọng PASS toàn
bộ.

## Bước 6 — `LessonPane.tsx`: viết test ĐỎ

Thêm vào cuối `describe("guest mode", ...)` trong `LessonPane.test.tsx`:

```tsx
it("hiện tab Tệp cho khách, nút tải trỏ về đăng nhập (M5)", async () => {
  localStorage.setItem("guest-name:course-1", "Minh Anh");
  const user = userEvent.setup();
  renderPane(
    <LessonPane
      {...BASE_PROPS}
      isAuthenticated={false}
      isGuest
      shareToken="tok"
      lesson={makeLesson()}
      module={makeModule()}
      courseAttachments={[
        {
          id: "att-1",
          name: "Đề cương",
          fileName: "de-cuong.pdf",
          mime: "application/pdf",
          sizeBytes: 1024,
        },
      ]}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Files" }));
  const link = screen.getByRole("link", { name: /Đề cương/ });
  expect(link.getAttribute("href")).toMatch(/^\/login/);
});
```

Chạy: `npx vitest run src/app/courses/components/LessonPane.test.tsx -t "M5"` — kỳ vọng FAIL (rail
không mount cho guest ⇒ không tìm thấy nút "Files").

## Bước 7 — `LessonPane.tsx`: sửa tối thiểu

Sau dòng định nghĩa `notesEnabled` (~119):

```tsx
  const notesEnabled = Boolean(lesson?.id && isAuthenticated && !preview && !module?.lock.locked);
  // Rail: Ghi chú vẫn chỉ dành người đã đăng nhập (D-145), nhưng tab Tệp giờ
  // cũng hiện cho khách xem qua share-link — khoá nút tải, không khoá cả tab
  // (M5, audit 2026-08-05). `LessonSideRail` tự lọc mọi tab khác khi `isGuest`.
  const railEnabled = Boolean(
    lesson?.id && !preview && !module?.lock.locked && (isAuthenticated || isGuest),
  );
```

Đổi khối render rail (~679-696):

```tsx
      {/* Right side rail — Notes for every lesson type (D-221), Files also for
          a share-link guest (M5, audit 2026-08-05). Desktop-only; mobile keeps
          the rail's full-page "My notes" link. */}
      {railEnabled && lesson ? (
        <LessonSideRail
          notes={notes}
          onUpdate={(id, patch) => void updateNote(id, patch)}
          onDelete={(id) => void removeNote(id)}
          controls={videoControls}
          transcript={lesson.audioTranscript ?? null}
          // Sample answers for a writing assignment (D-256). The rail hides
          // every tab except Files for a guest, so the hints tab still can't
          // appear on that path even though the rail now mounts for them —
          // and skip the fetch entirely instead of doing it for nothing.
          hintsLessonId={!isGuest && lesson.type === "ASSIGNMENT" ? lesson.id : null}
          lessonFiles={lesson.attachments ?? []}
          courseFiles={courseAttachments ?? []}
          isGuest={isGuest}
          loginHref={loginHref}
        />
      ) : null}
```

- [ ] **Step 8: Chạy lại toàn bộ 3 file test đã đụng**

```bash
npx vitest run src/app/courses/components/AttachmentList.test.tsx src/app/courses/components/LessonSideRail.test.tsx src/app/courses/components/LessonPane.test.tsx
```

Kỳ vọng: PASS toàn bộ.

- [ ] **Step 9: Commit**

```bash
npx prettier --write src/app/courses/components/LessonPane.tsx src/app/courses/components/LessonSideRail.tsx src/app/courses/components/AttachmentList.tsx src/app/courses/components/AttachmentList.test.tsx src/app/courses/components/LessonSideRail.test.tsx src/app/courses/components/LessonPane.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/courses/components/LessonPane.tsx src/app/courses/components/LessonSideRail.tsx src/app/courses/components/AttachmentList.tsx src/app/courses/components/AttachmentList.test.tsx src/app/courses/components/LessonSideRail.test.tsx src/app/courses/components/LessonPane.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(player): khach xem qua share-link thay tab Tep, tai bi khoa kem goi y dang nhap (M5)"
```

**Rủi ro đã thấy, KHÔNG sửa trong task này (nói ra theo luật, không im lặng):** `transcript`
(`lesson.audioTranscript`) vẫn được truyền vào props của `LessonPane`/`LessonSideRail` cho MỌI
viewer kể cả guest, giống đúng lớp leak mà M5 vừa vá cho attachments — nội dung transcript đầy đủ
rơi vào RSC payload dù tab Phụ đề bị ẩn với guest. Ngoài phạm vi đợt này (audit không nêu, và độ
nhạy cảm của transcript so với tên tệp cần owner tự đánh giá) — cần một quyết định riêng nếu muốn
vá.

---

# Task 11 — Chốt phiên

- [ ] **Step 1: Lint**

```bash
npm run lint
```

- [ ] **Step 2: Build đầy đủ**

```bash
npm run build
```

Nếu type lỗi do route cũ / `.next` stale: `rm -rf .next && npm run build`.

- [ ] **Step 3: Chạy trọn mọi vùng đã đụng trong đợt này**

```bash
npx vitest run "src/app/api/courses/[id]/attachments/route.test.ts" "src/app/api/courses/[id]/attachments/upload-url/route.test.ts" "src/app/api/attachments/[id]/route.test.ts" src/app/teach/components/CourseFileHub.test.tsx src/app/teach/components/AttachmentManager.test.tsx src/app/teach/components/CourseEditor.branches4.test.tsx src/lib/attachment-mime.test.ts src/app/courses/components/AttachmentList.test.tsx src/app/courses/components/LessonSideRail.test.tsx src/app/courses/components/LessonPane.test.tsx
```

Kỳ vọng: tất cả xanh. Mốc đỏ repo = 0 (D-296) ⇒ mọi đỏ là của nhánh này.

- [ ] **Step 4: Tự soi như QA khó tính — nói ra TRONG báo cáo cuối, không chỉ nghĩ trong đầu**

Với TỪNG task đã sửa: hành vi ẩn nào (prop cha bơm vào, default schema, null vs undefined), edge
case nào (rỗng/0/âm/trùng/mất mạng/double-click/unmount giữa chừng), và 4 vai
(student/teacher-owner/co-teacher ACCEPTED/admin) khác nhau ở đâu — đặc biệt M4 (co-teacher/admin
bypass lọc lock), M5 (guest là vai thứ 5 ở lối riêng, không lẫn với 4 vai chuẩn), M7 (chỉ 3/5
ngăn kéo bump refreshKey — Sao lưu/Tệp không có số liệu sống nên cố ý bỏ qua).

- [ ] **Step 5: Decision Log — `docs/changelogs.html`**

Append vào cuối `DECISIONS[]` (Edit phần đuôi `];`, không đọc cả file). ID = **D-334**.

```js
,{ "id":"D-334", "date":"<ngày thực thi>", "decision":"**Đóng 10/13 phát hiện Medium/Low của audit 2026-08-05** (3 còn lại — L11/L13/L14 — xác nhận vẫn đúng như audit nhưng phụ lục gốc không đề hướng sửa, giữ nguyên).** M4: `GET /api/courses/[id]/attachments` lọc bớt tệp thuộc module đang khoá cho người xem không phải owner/co-teacher/admin — trước đây route này bỏ qua module lock mà player vẫn áp. M5: xác minh lại thấy rail Tệp đang TẮT hoàn toàn cho guest (khác mô tả gốc), owner chốt xây mới — guest giờ thấy tab Tệp với nút tải khoá + tooltip đăng nhập, Ghi chú/Gợi ý/Phụ đề vẫn chỉ dành người đăng nhập. M6+L10: hộp xoá hàng loạt liệt kê tên tệp đã chọn (nguồn `files`, không phải `visible`); bulk lỗi thì nạp lại danh sách và bỏ id đã mất khỏi lựa chọn. M7: bảng Quản lí khoá bump lại số liệu sau khi đóng ngăn kéo Chứng chỉ/Giám sát/Lớp học. M8: allowlist MIME nhận thêm quirk Windows (`application/x-zip-compressed`) và Excel cũ khai `.csv` bằng MIME `.xls`. M9: dropzone ẩn khi đang xem thẻ readonly 'Tệp của khoá học' trong AttachmentManager (chỉ còn ở LessonEditor, hub course-scope không bị). L12: 3 schema zod của route attachment (register/upload-url/patch) trả key i18n cho `name`/`fileName` thay câu tiếng Anh thô của zod. L15: rebase `meta` sau lưu theo TỪNG field — chỉ field chưa bị gõ tiếp mới lấy giá trị server, tránh ghi đè phần người dùng gõ trong lúc `router.refresh()` round-trip. L16: Trung tâm tệp có nút tải ở cả cây và lưới (tệp cấp khoá đã có từ D-333/H1).","notes":"L11 (404 trước authorize) và L13 (ops-summary.attachments + PATCH sortOrder không có UI) và L14 (AttachmentList.locked là code chết) xác nhận CÒN ĐÚNG khi đọc lại code nhưng phụ lục gốc không đề hướng sửa (L11 tự ghi 'rủi ro thấp vì cuid'; L13/L14 không có mũi tên '→' trong audit) — cố ý không đụng để tránh suy diễn phạm vi ngoài audit. M5 là finding duy nhất premise-audit sai với code thật: rail vốn tắt cho guest, không phải 'hiện rồi lỗi khi tải' — owner đã xác nhận hướng xây mới sau khi thấy sai biệt này. Rủi ro MỚI phát hiện, CHƯA vá: `lesson.audioTranscript` cùng lớp leak RSC-payload-cho-props-client như courseAttachments từng bị, vẫn truyền cho guest dù tab Phụ đề bị ẩn — cần quyết định riêng.","tags":["Authoring","Learning","Security","Testing","Player"] }
```

- [ ] **Step 6: Memory (NGOÀI repo)**

Cập nhật `qa-audit-2026-08-05.md`: đổi trạng thái M4→L16 thành "đã sửa + commit nào" / "không sửa
+ lý do" (L11/L13/L14), ghi rõ M5 premise sai + hướng owner chốt, ghi transcript-leak là rủi ro mới
phát hiện chưa vá. Cập nhật dòng chỉ mục `MEMORY.md`.

- [ ] **Step 7: Báo cáo cho owner**

10 finding đã sửa (M4, M5, M6, M7, M8, M9, L10, L12, L15, L16) + commit tương ứng; 3 finding giữ
nguyên có lý do (L11, L13, L14); rủi ro mới phát hiện (transcript leak) nêu rõ để owner quyết đợt
sau.
