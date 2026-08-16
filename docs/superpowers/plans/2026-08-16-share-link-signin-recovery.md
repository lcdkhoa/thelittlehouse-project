# Share link — khôi phục đường đăng nhập (Implementation Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: `superpowers:executing-plans` (Inline Execution —
> CLAUDE.md bắt buộc, **KHÔNG** dùng `subagent-driven-development`). Các bước dùng cú pháp
> checkbox (`- [ ]`) để theo dõi.

**Goal:** Người nhận link chia sẻ đăng nhập xong thì vào đúng bài học, chứ không rơi về `/courses`
rồi 404.

**Architecture:** Ba lớp độc lập. (1) Đường điều hướng sau đăng nhập giữ lại `?next=` cho **cả**
Google lẫn cổng chọn vai trò. (2) Người đã đăng nhập mang token hợp lệ được mời **ghi danh** vào
lớp `OPEN` (0 ghế, miễn phí) — sau khi ghi danh mọi thứ phía sau chạy bằng đường ghi danh sẵn có,
nên **không** phải sửa `getLessonGate` hay 6 route API. (3) Token sai / khoá DRAFT trả về trang
giải thích thay cho 404.

**Tech Stack:** Next.js 16 App Router · React 19 · MUI 9 + Emotion · Prisma 7 / PostgreSQL ·
Better Auth · Vitest (2 project: `unit` node, `dom` jsdom).

---

## Global Constraints

- **Nhánh:** `git checkout -b fix/share-link-signin master`. **KHÔNG** commit lên `master` hay
  `deploy/*`. Trước mỗi commit chạy `git branch --show-current`.
- **Commit author:** `lcdkhoa <lcdkhoa@hotmail.com>`. **KHÔNG** thêm trailer `Co-Authored-By:`.
- **Prettier:** chỉ chạy `npx prettier --write <file vừa sửa>`. **KHÔNG** `npm run format`.
- **i18n:** mọi chữ người dùng thấy phải có ở **cả** `src/i18n/messages/vi.ts` **và**
  `src/i18n/messages/en.ts`. `vi.ts` là catalog chuẩn (định nghĩa type `Messages`); thiếu key bên
  `en.ts` là lỗi biên dịch.
- **Test:** mỗi file mới trong `src/lib/`, `src/app/api/**` ⇒ bắt buộc `.test.ts` cùng thư mục.
  Component mới có logic ⇒ bắt buộc `.test.tsx`. Bug fix ⇒ viết test tái hiện **TRƯỚC**, phải thấy
  nó **ĐỎ** rồi mới sửa. Ngưỡng merge: ~70% coverage trên code mới. **KHÔNG** hạ
  `coverage-baseline.json` hay floor trong `vitest.config.ts`.
- **Vị trí test quyết định project nào chạy nó** (`vitest.config.ts:100-146`):
  `src/lib/**/*.test.ts` và `src/app/**/*.test.ts` → project `unit` (node).
  `src/app/**/*.test.tsx` và `src/components/**/*.test.tsx` → project `dom` (jsdom).
  Đặt sai đuôi ⇒ test **không khớp project nào** và **im lặng không chạy**.
- **Nợ đỏ nền:** `QuizEditor.test.tsx` / `CourseEditor.test.tsx` có test save-flow flaky sẵn. Mốc
  hiện tại phải xác nhận ở Task 0 trước khi coi bất kỳ màu đỏ nào là do đợt này.
- **Không hardcode màu/kích thước.** Lấy từ `theme.palette.*` / `theme.typography.*`.
- **Không dùng `Switch` của MUI**, không dùng `<input type="date|time|datetime-local">`.

---

## Bối cảnh đã đo được (đừng đo lại)

Truy vấn production 2026-08-16 (chỉ đọc, qua `DIRECT_URL`):

| slug | visibility | shareToken |
|---|---|---|
| `he-tieu-hoa` | PRIVATE | có · **0 dòng ghi danh** |
| `gdkt-pl-bai-4-an-sinh-xa-hoi` | PRIVATE | có |
| `kham-pha-the-gioi-song-va-dao-dong` | PRIVATE | có |
| `xac-suat-thong-ke` | PUBLIC | có |
| `cong-dan-toan-cau-thich-ung-bien-doi-khi-hau` | PUBLIC | có |

11 khoá tổng: 3 PUBLIC, 6 PRIVATE, 2 DRAFT. **3 trong 5 link chia sẻ đang phát hành nằm trên khoá
PRIVATE** ⇒ lỗi ảnh hưởng phần lớn link, không phải ca lẻ. **Không có khoá DRAFT nào đang bật link
chia sẻ.**

Đường lỗi (đã đọc tận mắt):

- `src/components/Auth/SocialButtons.tsx:66` — `callbackURL: DEFAULT_ROUTE` cứng, không đọc `next`.
- `src/app/onboarding/role/page.tsx:64` — đích cứng `/teach` / `DEFAULT_ROUTE`.
- `src/components/AuthGuard/index.tsx:49` — `redirect(ONBOARDING_ROLE_PATH)` không mang `next`.
- `src/app/courses/[slug]/learn/page.tsx:57` — `!user && shareToken ? … : null` ⇒ có phiên là vứt token.
- `src/utils/get-course-player.ts:215-221` → `canViewContent` (`src/lib/course-access.ts:68-81`):
  PRIVATE + chưa ghi danh ⇒ `null` ⇒ `notFound()` ⇒ 404.
- `src/app/api/courses/[id]/enroll/route.ts:36-37` — muốn ghi danh phải **được mời bằng email**,
  nên người chỉ có link không tự cứu được.

Ràng buộc thư viện đã kiểm trong `node_modules` (đừng đoán lại):
`better-auth/dist/api/middlewares/origin-check.mjs:54` gọi
`isTrustedOrigin(url, { allowRelativePaths: true })`, và
`better-auth/dist/auth/trusted-origins.mjs:15` kiểm bằng regex
`/^\/(?!\/|\\|%2f|%5c)[\w\-.\+/@]*(?:\?[\w\-.\+/=&%@]*)?$/`.
Chuỗi `/courses/he-tieu-hoa/learn?share=839959b1319bdd18c9` **lọt** regex này. Một `next` có ký tự
ngoài tập đó (ví dụ `#`) sẽ bị ném `INVALID_CALLBACK_URL` và **nút Google chết hẳn** ⇒ phải tự lọc
trước, lùi về `DEFAULT_ROUTE`.

---

## Quyết định thiết kế đã chốt với owner (2026-08-16)

1. **Ghi danh có bước xác nhận.** Người đã đăng nhập + token hợp lệ + chưa ghi danh ⇒ hiện màn hình
   "Bạn được mời vào học khoá này — Ghi danh & bắt đầu học". **Không** ghi danh im lặng.
2. **Chuyển tiến độ khách có hỏi trước.** Nếu `localStorage['guest-progress:<courseId>']` có dữ
   liệu thì hỏi, đồng ý mới chuyển. **Không** đè lên tiến độ đã có trên server.
3. **Token hỏng ⇒ trang giải thích riêng**, không phải 404.

Ba luật bất biến do plan này đặt ra (viết ra để phiên sau đừng "tối ưu" mất):

- **L1 — Token KHÔNG bao giờ mở đường xem cho một người CÓ THỂ ghi danh.**
  Với `student`/`admin` (`canEnrollByRole` = true), token chỉ mở **cổng ghi danh**. Lý do: nếu cho
  xem mà không ghi danh thì `getLessonGate` (`src/lib/course-access.ts:323-328`) vẫn chặn mọi API
  ghi (tiến độ, quiz, nộp bài, ghi chú) ⇒ trang hiện ra nhưng học xong **mất sạch** — tệ hơn 404.
- **L2 — Token CHỈ mở đường xem cho người KHÔNG ghi danh được** (vai `teacher` không phải nhân sự
  của khoá; `assertLearner` chặn họ ở mọi route ghi danh). Đây đúng bằng ngoại lệ "giáo viên được
  mời" đã có sẵn ở `course-access.ts:80`, nên không sinh chênh lệch đọc/ghi mới.
- **L3 — Khoá DRAFT nằm ngoài luồng ghi danh.** `canViewContent:78` trả `false` cho DRAFT **kể cả
  khi đã ghi danh**, nên ghi danh không cứu được gì và sẽ đẻ ra chênh lệch đọc/ghi. Người đã đăng
  nhập mở link chia sẻ của khoá DRAFT ⇒ trang giải thích "khoá chưa xuất bản". Khách vô danh giữ
  nguyên hành vi cũ (D-233 cho phép). Production hiện có **0 khoá DRAFT bật link** nên đây là nước
  đi phòng xa, không phải hồi quy.

---

## File Structure

**Tạo mới**

| File | Trách nhiệm |
|---|---|
| `src/lib/safe-next.ts` | Lọc `?next=`: chống open-redirect + lọc theo regex better-auth. Thuần, không I/O. |
| `src/lib/safe-next.test.ts` | Test cho trên (project `unit`). |
| `src/lib/guest-progress-claim.ts` | Thuần: chuẩn hoá payload tiến độ khách → danh sách bản ghi hợp lệ. |
| `src/lib/guest-progress-claim.test.ts` | Test cho trên (project `unit`). |
| `src/app/api/courses/[id]/guest-progress/route.ts` | `POST` — chuyển tiến độ khách vào tài khoản. |
| `src/app/api/courses/[id]/guest-progress/route.test.ts` | Test route (project `unit`). |
| `src/app/courses/components/ShareEntryShell.tsx` | Khung toàn màn hình dùng chung: nền `WeatherScene`, top bar, thẻ giữa, mascot. Tách ra từ `GuestGate`. |
| `src/app/courses/components/ShareEntryShell.test.tsx` | Test khung (project `dom`). |
| `src/app/courses/components/ShareClaimGate.tsx` | Cổng ghi danh cho người đã đăng nhập + bước chuyển tiến độ khách. |
| `src/app/courses/components/ShareClaimGate.test.tsx` | Test cổng (project `dom`). |
| `src/app/courses/components/ShareLinkNotice.tsx` | Trang giải thích: `invalid` (link hết hiệu lực) / `draft` (chưa xuất bản). |
| `src/app/courses/components/ShareLinkNotice.test.tsx` | Test trang giải thích (project `dom`). |

**Sửa**

| File | Sửa gì |
|---|---|
| `src/components/Auth/LoginForm.tsx:22-34,72` | Bỏ `nextTarget()` cục bộ, dùng `safe-next.ts`. Hành vi giữ nguyên. |
| `src/components/Auth/SocialButtons.tsx:60-73` | `callbackURL` / `newUserCallbackURL` mang `next`. |
| `src/app/onboarding/role/page.tsx:64` | Học sinh đi tới `next` nếu có. |
| `src/components/AuthGuard/index.tsx:48-50` | Mang đường đang đứng vào `?next=` khi đá về cổng vai trò. |
| `src/lib/share-access.ts` | Thêm `resolveSharedCourse`; `resolveShareGuest` dựng lại trên nó. |
| `src/utils/get-course-player.ts:140-221` | Thêm `opts.shareGranted` bỏ qua `canViewContent`. |
| `src/app/api/courses/[id]/enroll/route.ts:26-58` | Nhận `?share=<token>` như một quyền ghi danh. |
| `src/app/courses/[slug]/learn/page.tsx:49-75` | Điều phối 5 nhánh (xem Task 8). |
| `src/app/courses/components/GuestGate.tsx` | Render qua `ShareEntryShell`, bỏ phần khung trùng lặp. |
| `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts` | Thêm nhóm `shareLink.*`. |

---

## Task 0: Chốt mốc đỏ nền + tạo nhánh

**Files:** không sửa file nào.

**Interfaces:**
- Produces: con số "bao nhiêu test đỏ trước khi bắt đầu" mà mọi task sau dùng để so.

- [ ] **Step 1: Tạo nhánh việc từ `master`**

```bash
git branch --show-current
git checkout -b fix/share-link-signin master
git branch --show-current   # phải in: fix/share-link-signin
```

- [ ] **Step 2: Chạy toàn bộ test và ghi lại con số**

```bash
npm run test 2>&1 | tail -30
```

Ghi vào ghi chú phiên: tổng số file / test / số đỏ. **Mọi màu đỏ xuất hiện thêm sau đây là do đợt
này**, không được đổ cho nợ cũ.

- [ ] **Step 3: Chạy lint + build để chốt mốc xanh**

```bash
npm run lint && npm run build
```

Nếu build đỏ vì type trên route cũ: xoá `.next` rồi build lại.

---

## Task 1: `safe-next.ts` — lọc `?next=` dùng chung

**Files:**
- Create: `src/lib/safe-next.ts`
- Test: `src/lib/safe-next.test.ts`

**Interfaces:**
- Consumes: `DEFAULT_ROUTE` từ `@/configs/constants`.
- Produces:
  - `safeNextPath(raw: string | null | undefined): string | null`
  - `authCallbackNext(raw: string | null | undefined): string`
  - `readNextParam(search: string): string | null`

- [ ] **Step 1: Viết test đỏ**

Tạo `src/lib/safe-next.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { authCallbackNext, readNextParam, safeNextPath } from "./safe-next";

describe("safeNextPath", () => {
  it("nhận đường dẫn cùng gốc có query", () => {
    expect(safeNextPath("/courses/he-tieu-hoa/learn?share=abc123")).toBe(
      "/courses/he-tieu-hoa/learn?share=abc123",
    );
  });

  it.each([
    ["null", null],
    ["rỗng", ""],
    ["tuyệt đối", "https://evil.com/x"],
    ["giao-thức-tương-đối", "//evil.com"],
    ["gạch ngược (trình duyệt chuẩn hoá thành //)", "/\\evil.com"],
    ["không bắt đầu bằng /", "courses"],
  ])("từ chối %s", (_label, input) => {
    expect(safeNextPath(input)).toBeNull();
  });
});

describe("authCallbackNext", () => {
  it("trả đúng đường dẫn khi better-auth chấp nhận được", () => {
    expect(authCallbackNext("/courses/he-tieu-hoa/learn?share=abc123")).toBe(
      "/courses/he-tieu-hoa/learn?share=abc123",
    );
  });

  // better-auth/dist/auth/trusted-origins.mjs:15 — regex không cho "#".
  // Truyền thô sẽ bị ném INVALID_CALLBACK_URL và nút Google chết hẳn.
  it("lùi về /courses khi đường dẫn có ký tự better-auth từ chối", () => {
    expect(authCallbackNext("/courses/x#frag")).toBe("/courses");
  });

  it("lùi về /courses khi next không an toàn", () => {
    expect(authCallbackNext("https://evil.com")).toBe("/courses");
  });

  it("lùi về /courses khi không có next", () => {
    expect(authCallbackNext(null)).toBe("/courses");
  });
});

describe("readNextParam", () => {
  it("đọc next từ chuỗi query", () => {
    expect(readNextParam("?next=%2Fcourses%2Fx%3Fshare%3D1")).toBe("/courses/x?share=1");
  });

  // searchParams.get() lấy giá trị ĐẦU; ta cố ý lấy CUỐI để một tham số bị nối
  // thêm không âm thầm ghi đè ý định của link gốc.
  it("lấy giá trị CUỐI khi next xuất hiện nhiều lần", () => {
    expect(readNextParam("?next=/a&next=/b")).toBe("/b");
  });

  it("trả null khi không có next", () => {
    expect(readNextParam("?foo=1")).toBeNull();
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/lib/safe-next.test.ts
```

Kỳ vọng: FAIL — `Failed to resolve import "./safe-next"`.

- [ ] **Step 3: Viết implementation tối thiểu**

Tạo `src/lib/safe-next.ts`:

```ts
import { DEFAULT_ROUTE } from "@/configs/constants";

/**
 * Lọc `?next=` dùng chung cho MỌI đường đăng nhập (D-147 review B1 mở rộng).
 *
 * Trước đây luật này là hàm riêng tư `nextTarget()` bên trong `LoginForm`, nên
 * nút Google ở `SocialButtons` không với tới được và đi thẳng về `DEFAULT_ROUTE`
 * — đúng lỗi người dùng báo với link chia sẻ. Đặt ở `src/lib/` để không còn hai
 * đường đăng nhập hiểu `next` khác nhau.
 */

/**
 * Regex better-auth dùng để nhận một `callbackURL` tương đối:
 * `node_modules/better-auth/dist/auth/trusted-origins.mjs:15`. Chép nguyên si.
 * Nếu nâng cấp better-auth thì đối chiếu lại file đó — lệch một ký tự là nút
 * đăng nhập xã hội ném FORBIDDEN INVALID_CALLBACK_URL và chết hẳn, chứ không
 * lặng lẽ đi sai chỗ.
 */
const BETTER_AUTH_RELATIVE = /^\/(?!\/|\\|%2f|%5c)[\w\-.\+/@]*(?:\?[\w\-.\+/=&%@]*)?$/;

/**
 * Đường dẫn cùng gốc, an toàn để `router.push`. Phải bắt đầu bằng đúng MỘT "/"
 * và không chứa "\": trình duyệt chuẩn hoá "\" thành "/", nên "/\evil.com" trở
 * thành "//evil.com" — một open redirect.
 */
export function safeNextPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (!raw.startsWith("/")) return null;
  if (raw.startsWith("//")) return null;
  if (raw.includes("\\")) return null;
  return raw;
}

/**
 * Giá trị an toàn để truyền vào `callbackURL` / `newUserCallbackURL` của
 * better-auth. Chặt hơn `safeNextPath` một bậc và **luôn** trả về một chuỗi:
 * đích không lọt cửa thì lùi về `DEFAULT_ROUTE` chứ không để better-auth ném.
 */
export function authCallbackNext(raw: string | null | undefined): string {
  const safe = safeNextPath(raw);
  if (!safe) return DEFAULT_ROUTE;
  return BETTER_AUTH_RELATIVE.test(safe) ? safe : DEFAULT_ROUTE;
}

/**
 * Đọc `next` từ một chuỗi query. Lấy giá trị **CUỐI** chứ không dùng
 * `URLSearchParams.get()` (vốn lấy giá trị ĐẦU) — nếu ai đó nối thêm `&next=`
 * vào một link đã có sẵn, ý định của người gửi link sau cùng là thứ ta theo.
 */
export function readNextParam(search: string): string | null {
  return new URLSearchParams(search).getAll("next").at(-1) ?? null;
}
```

- [ ] **Step 4: Chạy để thấy XANH**

```bash
npx vitest run src/lib/safe-next.test.ts
```

Kỳ vọng: PASS, 13 test.

- [ ] **Step 5: Prettier + commit**

```bash
npx prettier --write src/lib/safe-next.ts src/lib/safe-next.test.ts
git add src/lib/safe-next.ts src/lib/safe-next.test.ts
git commit -m "feat(auth): tach bo loc ?next= thanh helper dung chung"
```

---

## Task 2: `LoginForm` dùng helper (không đổi hành vi)

**Files:**
- Modify: `src/components/Auth/LoginForm.tsx:14,22-34,72`
- Test: `src/components/Auth/LoginForm.test.tsx` (đã có — phải giữ xanh, **không sửa assertion**)

**Interfaces:**
- Consumes: `safeNextPath`, `readNextParam` từ `@/lib/safe-next` (Task 1).
- Produces: không có API mới.

- [ ] **Step 1: Chạy test hiện có để chốt mốc xanh**

```bash
npx vitest run src/components/Auth/LoginForm.test.tsx
```

Ghi lại số test PASS. Sau khi sửa, con số này phải **y hệt** — đây là bằng chứng "refactor không
đổi hành vi".

- [ ] **Step 2: Thay `nextTarget()` bằng helper**

Trong `src/components/Auth/LoginForm.tsx`, **xoá** cả khối `nextTarget()` (dòng 18-34) và thay
bằng:

```ts
import { readNextParam, safeNextPath } from "@/lib/safe-next";

/**
 * Đích sau đăng nhập: tôn trọng `?next=` do cổng auth đặt, chỉ với đường dẫn
 * cùng gốc (chống open redirect). Luật nằm ở `@/lib/safe-next` để nút đăng nhập
 * Google dùng chung — trước đây nó là hàm riêng ở file này nên đường Google
 * không với tới được.
 */
function nextTarget(): string {
  /* v8 ignore next -- chỉ gọi từ handler submit phía client, `window` luôn có */
  if (typeof window === "undefined") return DEFAULT_ROUTE;
  return safeNextPath(readNextParam(window.location.search)) ?? DEFAULT_ROUTE;
}
```

Giữ nguyên `import { AUTH, DEFAULT_ROUTE } from "@/configs/constants";` và mọi chỗ gọi
`nextTarget()` ở dòng 72.

- [ ] **Step 3: Chạy lại test — số PASS phải y hệt Step 1**

```bash
npx vitest run src/components/Auth/LoginForm.test.tsx
```

Nếu phải sửa một assertion nào đó ⇒ **đã đổi hành vi**, quay lại Step 2.

- [ ] **Step 4: Prettier + commit**

```bash
npx prettier --write src/components/Auth/LoginForm.tsx
git add src/components/Auth/LoginForm.tsx
git commit -m "refactor(auth): LoginForm dung safe-next thay ham cuc bo"
```

---

## Task 3: Nút Google giữ lại `?next=`

**Files:**
- Modify: `src/components/Auth/SocialButtons.tsx:5-9,60-73`
- Test: `src/components/Auth/SocialButtons.test.tsx` (đã có — thêm case mới)

**Interfaces:**
- Consumes: `authCallbackNext`, `readNextParam` từ `@/lib/safe-next` (Task 1);
  `ONBOARDING_ROLE_PATH` từ `@/components/AuthGuard/needsRoleChoice`.
- Produces: không có API mới. Task 4 phụ thuộc vào việc `newUserCallbackURL` mang theo `?next=`.

- [ ] **Step 1: Viết test đỏ**

Thêm vào cuối `src/components/Auth/SocialButtons.test.tsx` (giữ nguyên phần mock đã có ở đầu file
— nếu file chưa mock `window.location`, dùng `vi.stubGlobal` như dưới):

```tsx
describe("giữ ?next= của link chia sẻ (bug 2026-08-16)", () => {
  const SHARE = "/courses/he-tieu-hoa/learn?share=839959b1319bdd18c9";

  function withSearch(search: string) {
    vi.stubGlobal("location", { ...window.location, search } as Location);
  }

  afterEach(() => vi.unstubAllGlobals());

  it("đưa next vào callbackURL cho người dùng CŨ", async () => {
    withSearch(`?next=${encodeURIComponent(SHARE)}`);
    render(<SocialButtons />);
    await userEvent.click(screen.getByRole("button", { name: /google/i }));
    expect(mockSignInSocial).toHaveBeenCalledWith(
      expect.objectContaining({ callbackURL: SHARE }),
    );
  });

  it("đưa next vào newUserCallbackURL cho người dùng MỚI", async () => {
    withSearch(`?next=${encodeURIComponent(SHARE)}`);
    render(<SocialButtons />);
    await userEvent.click(screen.getByRole("button", { name: /google/i }));
    expect(mockSignInSocial).toHaveBeenCalledWith(
      expect.objectContaining({
        newUserCallbackURL: `/onboarding/role?next=${encodeURIComponent(SHARE)}`,
      }),
    );
  });

  it("lùi về /courses khi không có next", async () => {
    withSearch("");
    render(<SocialButtons />);
    await userEvent.click(screen.getByRole("button", { name: /google/i }));
    expect(mockSignInSocial).toHaveBeenCalledWith(
      expect.objectContaining({ callbackURL: "/courses", newUserCallbackURL: "/onboarding/role" }),
    );
  });

  // Ràng buộc thư viện: better-auth từ chối "#" trong callbackURL tương đối
  // (trusted-origins.mjs:15) và ném FORBIDDEN ⇒ nút chết hẳn. Phải tự lùi trước.
  it("lùi về /courses khi next chứa ký tự better-auth từ chối", async () => {
    withSearch("?next=%2Fcourses%2Fx%23frag");
    render(<SocialButtons />);
    await userEvent.click(screen.getByRole("button", { name: /google/i }));
    expect(mockSignInSocial).toHaveBeenCalledWith(
      expect.objectContaining({ callbackURL: "/courses" }),
    );
  });
});
```

Nếu file test hiện chưa export `mockSignInSocial`, thêm ở đầu file:

```tsx
const mockSignInSocial = vi.fn();
vi.mock("@/lib/auth-client", () => ({
  authClient: { signIn: { social: (...a: unknown[]) => mockSignInSocial(...a) } },
}));
```

và đảm bảo `process.env.NEXT_PUBLIC_AUTH_GOOGLE` được stub `"true"` (component `return null` nếu
không — `SocialButtons.tsx:58`), ví dụ trong `beforeEach`:
`vi.stubEnv("NEXT_PUBLIC_AUTH_GOOGLE", "true")`.

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/components/Auth/SocialButtons.test.tsx
```

Kỳ vọng: 3 case mới FAIL với `callbackURL: "/courses"` trong khi mong đợi đường `/learn?share=…`.

- [ ] **Step 3: Sửa `SocialButtons.tsx`**

Thay khối `handle` (dòng 60-73) bằng:

```ts
  const handle = async () => {
    if (beforeStart && !beforeStart()) return;
    setPending(true);
    // `?next=` do cổng auth đặt (GuestGate → /login?next=…, AuthGuard, proxy).
    // Đọc tại thời điểm bấm chứ không lúc render: người dùng có thể vừa đổi URL.
    // `authCallbackNext` LUÔN trả một chuỗi hợp lệ — better-auth ném FORBIDDEN
    // nếu callbackURL không lọt regex của nó, và lúc đó nút này chết hẳn chứ
    // không chỉ đi sai chỗ.
    const next = authCallbackNext(
      typeof window === "undefined" ? null : readNextParam(window.location.search),
    );
    // Người dùng MỚI phải qua cổng chọn vai trò trước, nên đích thật được gửi
    // kèm và trang cổng tự chuyển tiếp (xem /onboarding/role).
    const newUserTarget =
      next === DEFAULT_ROUTE
        ? ONBOARDING_ROLE_PATH
        : `${ONBOARDING_ROLE_PATH}?next=${encodeURIComponent(next)}`;
    try {
      await authClient.signIn.social({
        provider: "google",
        callbackURL: next,
        newUserCallbackURL: newUserTarget,
        errorCallbackURL: "/login",
      });
    } finally {
      setPending(false);
    }
  };
```

Thêm import:

```ts
import { authCallbackNext, readNextParam } from "@/lib/safe-next";
```

Cập nhật khối chú thích đầu file (dòng 19-25) — thêm một dòng:

```
 * - Cả `callbackURL` lẫn `newUserCallbackURL` đều mang `?next=` (sửa 2026-08-16).
 *   Trước đó cả hai là hằng số, nên người nhận link chia sẻ đăng nhập bằng Google
 *   xong bị thả về /courses và không biết chuyện gì đã xảy ra.
```

- [ ] **Step 4: Chạy để thấy XANH**

```bash
npx vitest run src/components/Auth/SocialButtons.test.tsx
```

- [ ] **Step 5: Prettier + commit**

```bash
npx prettier --write src/components/Auth/SocialButtons.tsx src/components/Auth/SocialButtons.test.tsx
git add src/components/Auth/SocialButtons.tsx src/components/Auth/SocialButtons.test.tsx
git commit -m "fix(auth): nut Google giu lai ?next= thay vi luon ve /courses"
```

---

## Task 4: Cổng chọn vai trò + `AuthGuard` giữ đích đến

**Files:**
- Modify: `src/app/onboarding/role/page.tsx:10,49-71`
- Modify: `src/components/AuthGuard/index.tsx:44-50`
- Test: `src/app/onboarding/role/page.test.tsx` (đã có — thêm case)
- Test: `src/components/AuthGuard/index.test.tsx` (đã có — thêm case)

**Interfaces:**
- Consumes: `safeNextPath`, `readNextParam` từ `@/lib/safe-next` (Task 1);
  `newUserCallbackURL` mang `?next=` từ Task 3.
- Produces: không có API mới.

**Quyết định có chủ ý:** chọn **"Học sinh"** ⇒ đi tới `next` nếu có. Chọn **"Giáo viên"** ⇒ **luôn**
`/teach`. Lý do: người vừa tự khai là giáo viên đang dựng chỗ soạn bài, còn `/learn?share=` là bề
mặt của người học. Giáo viên mất link ⇒ họ mở lại link đó là vào được (Task 8 cho họ quyền xem).

- [ ] **Step 1: Viết test đỏ cho trang cổng vai trò**

Thêm vào `src/app/onboarding/role/page.test.tsx`:

```tsx
describe("giữ ?next= sau khi chọn vai trò (bug 2026-08-16)", () => {
  const SHARE = "/courses/he-tieu-hoa/learn?share=abc123";

  function withSearch(search: string) {
    vi.stubGlobal("location", { ...window.location, search } as Location);
  }
  afterEach(() => vi.unstubAllGlobals());

  it("học sinh đi tới next", async () => {
    withSearch(`?next=${encodeURIComponent(SHARE)}`);
    mockFetch.mockResolvedValue({ ok: true } as Response);
    render(<OnboardingRolePage />);
    await userEvent.click(screen.getByText("auth.onboarding.student"));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(SHARE));
  });

  it("học sinh về /courses khi không có next", async () => {
    withSearch("");
    mockFetch.mockResolvedValue({ ok: true } as Response);
    render(<OnboardingRolePage />);
    await userEvent.click(screen.getByText("auth.onboarding.student"));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/courses"));
  });

  // Cố ý: người tự khai là giáo viên đang dựng chỗ soạn bài, không phải đi học.
  it("giáo viên vẫn về /teach dù có next", async () => {
    withSearch(`?next=${encodeURIComponent(SHARE)}`);
    mockFetch.mockResolvedValue({ ok: true } as Response);
    render(<OnboardingRolePage />);
    await userEvent.click(screen.getByText("auth.onboarding.teacher"));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/teach"));
  });

  it("từ chối next trỏ ra ngoài (open redirect)", async () => {
    withSearch("?next=https%3A%2F%2Fevil.com");
    mockFetch.mockResolvedValue({ ok: true } as Response);
    render(<OnboardingRolePage />);
    await userEvent.click(screen.getByText("auth.onboarding.student"));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/courses"));
  });
});
```

(Dùng lại `mockPush` / `mockFetch` đã khai ở đầu file test hiện có; nếu chưa có `mockFetch`, thêm
`const mockFetch = vi.fn(); vi.stubGlobal("fetch", mockFetch);`.)

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/app/onboarding/role/page.test.tsx
```

Kỳ vọng: 2 case FAIL (`/courses` thay vì đường share).

- [ ] **Step 3: Sửa `page.tsx`**

Thêm import và sửa `router.push` trong `choose` (dòng 64):

```ts
import { readNextParam, safeNextPath } from "@/lib/safe-next";
```

```ts
      // Đích thật do `SocialButtons` gửi kèm khi tạo tài khoản mới bằng Google
      // (`newUserCallbackURL`). Không có nó thì người nhận link chia sẻ vừa đăng
      // ký xong bị thả về /courses — đúng lỗi 2026-08-16.
      //
      // CỐ Ý chỉ áp cho "học sinh": người vừa tự khai là giáo viên đang dựng chỗ
      // soạn bài, còn `/learn?share=` là bề mặt của người học.
      const next = safeNextPath(readNextParam(window.location.search));
      router.push(role === "teacher" ? "/teach" : (next ?? DEFAULT_ROUTE));
```

- [ ] **Step 4: Chạy để thấy XANH**

```bash
npx vitest run src/app/onboarding/role/page.test.tsx
```

- [ ] **Step 5: Viết test đỏ cho `AuthGuard`**

Thêm vào `src/components/AuthGuard/index.test.tsx`:

```tsx
it("mang đường đang đứng vào ?next= khi đá về cổng chọn vai trò", async () => {
  mockGetCurrentUser.mockResolvedValue({
    id: "u1",
    role: "student",
    email: "s@x.com",
    roleChosenAt: null,
  });
  mockHeaders.mockResolvedValue(
    new Map([["x-pathname", "/courses/he-tieu-hoa/learn?share=abc123"]]) as never,
  );
  await expect(AuthGuard({ children: <div>C</div> })).rejects.toBeTruthy();
  expect(mockRedirect).toHaveBeenCalledWith(
    "/onboarding/role?next=%2Fcourses%2Fhe-tieu-hoa%2Flearn%3Fshare%3Dabc123",
  );
});

it("đá về cổng vai trò không kèm next khi không có x-pathname", async () => {
  mockGetCurrentUser.mockResolvedValue({
    id: "u1",
    role: "student",
    email: "s@x.com",
    roleChosenAt: null,
  });
  mockHeaders.mockResolvedValue(new Map() as never);
  await expect(AuthGuard({ children: <div>C</div> })).rejects.toBeTruthy();
  expect(mockRedirect).toHaveBeenCalledWith("/onboarding/role");
});
```

(`next/navigation.redirect` ném để dừng render; dùng khuôn mock `redirect` đã có sẵn trong file
test đó. Nếu mock hiện tại không ném, giữ nguyên khuôn đó và bỏ `rejects` đi.)

- [ ] **Step 6: Chạy để thấy ĐỎ, rồi sửa `AuthGuard`**

```bash
npx vitest run src/components/AuthGuard/index.test.tsx
```

Sửa khối dòng 48-50 của `src/components/AuthGuard/index.tsx`:

```tsx
  if (needsRoleChoice(user)) {
    // Mang theo đường đang đứng: một tài khoản Google mới bị đá qua đây từ GIỮA
    // một link chia sẻ, và nếu cổng không biết đích thì sau khi chọn vai trò họ
    // rơi về /courses (lỗi 2026-08-16). `x-pathname` do proxy.ts đặt và có kèm
    // query, nên `?share=` đi cùng.
    const path = (await headers()).get("x-pathname");
    const next = path ? `?next=${encodeURIComponent(path)}` : "";
    redirect(`${ONBOARDING_ROLE_PATH}${next}`);
  }
```

- [ ] **Step 7: Chạy để thấy XANH**

```bash
npx vitest run src/components/AuthGuard/index.test.tsx src/app/onboarding/role/page.test.tsx
```

- [ ] **Step 8: Prettier + commit**

```bash
npx prettier --write src/app/onboarding/role/page.tsx src/app/onboarding/role/page.test.tsx src/components/AuthGuard/index.tsx src/components/AuthGuard/index.test.tsx
git add src/app/onboarding/role/page.tsx src/app/onboarding/role/page.test.tsx src/components/AuthGuard/index.tsx src/components/AuthGuard/index.test.tsx
git commit -m "fix(auth): cong chon vai tro va AuthGuard giu lai dich den"
```

**Checkpoint 1 — dừng cho owner xem.** Sau task này, đăng nhập bằng Google từ link chia sẻ sẽ quay
lại đúng URL `/learn?share=…`. Trang đó **vẫn 404** — đó là Task 5-9. Đừng báo là đã sửa xong.

---

## Task 5: `resolveSharedCourse` — tách phần "token này thuộc khoá nào"

**Files:**
- Modify: `src/lib/share-access.ts:12-27`
- Test: `src/lib/share-access.test.ts` (đã có — thêm case)

**Interfaces:**
- Produces: `resolveSharedCourse(slug: string, token: string | undefined | null): Promise<{ courseId: string; slug: string; visibility: Visibility } | null>`
- `resolveShareGuest` giữ nguyên chữ ký và hành vi (Task 8 và `learn/layout.tsx` vẫn gọi nó).

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/lib/share-access.test.ts`:

```ts
describe("resolveSharedCourse", () => {
  it("trả khoá kèm visibility khi (slug, token) khớp", async () => {
    prismaMock.course.findFirst.mockResolvedValue({
      id: "c1",
      slug: "he-tieu-hoa",
      visibility: "PRIVATE",
    });
    await expect(resolveSharedCourse("he-tieu-hoa", "tok")).resolves.toEqual({
      courseId: "c1",
      slug: "he-tieu-hoa",
      visibility: "PRIVATE",
    });
  });

  it("trả null khi token rỗng và KHÔNG chạm DB", async () => {
    await expect(resolveSharedCourse("he-tieu-hoa", null)).resolves.toBeNull();
    expect(prismaMock.course.findFirst).not.toHaveBeenCalled();
  });

  it("trả null khi token đã bị xoay vòng", async () => {
    prismaMock.course.findFirst.mockResolvedValue(null);
    await expect(resolveSharedCourse("he-tieu-hoa", "cu")).resolves.toBeNull();
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/lib/share-access.test.ts
```

- [ ] **Step 3: Sửa `share-access.ts`**

Thay khối `resolveShareGuest` (dòng 12-27) bằng:

```ts
export type SharedCourse = { courseId: string; slug: string; visibility: Visibility };

/**
 * Giải một link chia sẻ: cặp (slug, token) phải khớp một khoá có `shareToken`
 * đúng bằng `token`. Trả null trong mọi trường hợp khác — token sai, đã xoay
 * vòng, đã tắt, hoặc slug không tồn tại. **Không phân biệt** ba ca đó, để bên
 * gọi không vô tình làm lộ sự tồn tại của một khoá.
 *
 * Trả kèm `visibility` vì bên gọi cần nó để quyết định đường đi (khoá DRAFT nằm
 * ngoài luồng ghi danh — xem luật L3 trong plan 2026-08-16).
 */
export async function resolveSharedCourse(
  slug: string,
  token: string | undefined | null,
): Promise<SharedCourse | null> {
  if (!token) return null;
  const course = await prisma.course.findFirst({
    where: { slug, shareToken: token },
    select: { id: true, slug: true, visibility: true },
  });
  return course
    ? { courseId: course.id, slug: course.slug, visibility: course.visibility }
    : null;
}

/**
 * Khách VÔ DANH của một link chia sẻ (D-233). Giữ nguyên chữ ký cũ vì
 * `learn/layout.tsx` và `learn/page.tsx` đang dùng.
 */
export async function resolveShareGuest(
  slug: string,
  token: string | undefined | null,
): Promise<ShareGuest | null> {
  const shared = await resolveSharedCourse(slug, token);
  return shared ? { kind: "guest", courseId: shared.courseId, slug: shared.slug } : null;
}
```

Thêm import type ở đầu file:

```ts
import type { Visibility } from "@prisma/client";
```

- [ ] **Step 4: Chạy để thấy XANH (cả test cũ của `resolveShareGuest`)**

```bash
npx vitest run src/lib/share-access.test.ts
```

Test cũ của `resolveShareGuest` phải xanh **không cần sửa**.

- [ ] **Step 5: Prettier + commit**

```bash
npx prettier --write src/lib/share-access.ts src/lib/share-access.test.ts
git add src/lib/share-access.ts src/lib/share-access.test.ts
git commit -m "feat(share): them resolveSharedCourse tra kem visibility"
```

---

## Task 6: `getCoursePlayerData` nhận `shareGranted`

**Files:**
- Modify: `src/utils/get-course-player.ts:140-144, 206-221`
- Test: `src/utils/get-course-player.test.ts` (đã có — thêm case)

**Interfaces:**
- Consumes: không có gì mới.
- Produces: `getCoursePlayerData(slug, user, opts)` với `opts.shareGranted?: boolean`.
  Task 8 truyền cờ này.

**Luật L2 — cờ này CHỈ được bật cho người KHÔNG ghi danh được.** Bên gọi (Task 8) chịu trách nhiệm.
Loader chỉ thi hành.

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/utils/get-course-player.test.ts`:

```ts
describe("shareGranted (link chia sẻ cho người đã đăng nhập)", () => {
  it("giáo viên KHÔNG phải nhân sự xem được khoá PRIVATE khi có shareGranted", async () => {
    prismaMock.course.findUnique.mockResolvedValue(
      courseFixture({ visibility: "PRIVATE", ownerId: "owner-1" }),
    );
    const data = await getCoursePlayerData("he-tieu-hoa", otherTeacher, { shareGranted: true });
    expect(data).not.toBeNull();
    expect(data!.enrolled).toBe(false);
    expect(data!.isOwnerOrAdmin).toBe(false);
  });

  it("vẫn 'không thấy' khoá PRIVATE khi KHÔNG có shareGranted", async () => {
    prismaMock.course.findUnique.mockResolvedValue(
      courseFixture({ visibility: "PRIVATE", ownerId: "owner-1" }),
    );
    await expect(
      getCoursePlayerData("he-tieu-hoa", otherTeacher, {}),
    ).resolves.toBeNull();
  });

  it("shareGranted KHÔNG mở khoá module (lịch/mật khẩu vẫn có hiệu lực)", async () => {
    prismaMock.course.findUnique.mockResolvedValue(
      courseFixture({
        visibility: "PRIVATE",
        ownerId: "owner-1",
        modulePasswordHash: "hash",
      }),
    );
    const data = await getCoursePlayerData("he-tieu-hoa", otherTeacher, { shareGranted: true });
    expect(data!.modules[0].lock.locked).toBe(true);
  });
});
```

(Dùng lại helper `courseFixture` / các fixture vai đã có trong file test đó; nếu tên khác thì bám
theo tên thật trong file — **không** tạo helper trùng lặp.)

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/utils/get-course-player.test.ts
```

- [ ] **Step 3: Sửa `get-course-player.ts`**

Đổi chữ ký (dòng 140-144):

```ts
export async function getCoursePlayerData(
  slug: string,
  user: AuthUser | null,
  opts: { guest?: ShareGuest | null; simulate?: boolean; shareGranted?: boolean } = {},
): Promise<CoursePlayerData | null> {
```

Sửa khối kiểm quyền xem (dòng 210-221):

```ts
  // Co-teachers/owner/admin bypass visibility gating (they may preview drafts);
  // a valid share guest bypasses it too; everyone else is subject to the normal
  // PUBLIC / invited / enrolled rules.
  // Đây là PLAYER, tức nội dung bài học ⇒ `canViewContent` (§1.4): với khóa PRIVATE
  // một lời mời không còn đủ, phải đã ghi danh (trừ vai không ghi danh được — S1).
  //
  // `shareGranted` (2026-08-16) là cùng một ý cho người ĐÃ ĐĂNG NHẬP mà **không
  // ghi danh được** — vai `teacher` không phải nhân sự của khoá. Bên gọi
  // (`learn/page.tsx`) chỉ được bật cờ này khi `canEnrollByRole(user)` là false:
  // với người ghi danh được, cho xem mà không ghi danh sẽ khiến `getLessonGate`
  // chặn mọi API ghi ⇒ học xong mất sạch. Xem luật L1/L2, plan 2026-08-16.
  const shareGranted = Boolean(opts.shareGranted);
  if (
    !isOwnerOrAdmin &&
    !isGuest &&
    !shareGranted &&
    !canViewContent(course, user, { invited: course.invites.length > 0, enrolled })
  ) {
    return null;
  }
```

**Không** đụng vào `computeModuleLock` — `shareGranted` tuyệt đối không được chảy vào tham số
`isOwnerOrAdmin` của nó (đúng bài học D-349).

- [ ] **Step 4: Chạy để thấy XANH**

```bash
npx vitest run src/utils/get-course-player.test.ts
```

- [ ] **Step 5: Prettier + commit**

```bash
npx prettier --write src/utils/get-course-player.ts src/utils/get-course-player.test.ts
git add src/utils/get-course-player.ts src/utils/get-course-player.test.ts
git commit -m "feat(player): loader nhan co shareGranted cho vai khong ghi danh duoc"
```

---

## Task 7: Route ghi danh nhận token chia sẻ

**Files:**
- Modify: `src/app/api/courses/[id]/enroll/route.ts:1-8, 26-58`
- Test: `src/app/api/courses/[id]/enroll/route.test.ts` (đã có — thêm case)

**Interfaces:**
- Consumes: `verifyShareToken` từ `@/lib/share-access`.
- Produces: `POST /api/courses/[id]/enroll?share=<token>` — token hợp lệ thay cho lời mời email.
  Task 9 (`ShareClaimGate`) gọi đúng URL này.

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/app/api/courses/[id]/enroll/route.test.ts`:

```ts
describe("POST kèm ?share= (link chia sẻ, 2026-08-16)", () => {
  it("học sinh KHÔNG được mời vẫn ghi danh được khi token hợp lệ", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue({
      visibility: "PRIVATE",
      ownerId: "o1",
      isOwnerOrAdmin: false,
      canView: false, // không được mời ⇒ đường cũ trả 404
      canViewContent: false,
    } as never);
    mockedVerifyShareToken.mockResolvedValue(true);

    const res = await POST(makeReq("http://test/api/courses/c1/enroll?share=tok"), params);

    expect(res.status).toBe(201);
    expect(prismaMock.enrollment.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_courseId: { userId: "u-student", courseId: "c1" } },
        update: {},
      }),
    );
  });

  it("token sai ⇒ vẫn 404, không ghi danh", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue({
      visibility: "PRIVATE",
      ownerId: "o1",
      isOwnerOrAdmin: false,
      canView: false,
      canViewContent: false,
    } as never);
    mockedVerifyShareToken.mockResolvedValue(false);

    const res = await POST(makeReq("http://test/api/courses/c1/enroll?share=sai"), params);

    expect(res.status).toBe(404);
    expect(prismaMock.enrollment.upsert).not.toHaveBeenCalled();
  });

  // assertLearner ném 403 cho vai teacher — token KHÔNG được lách chốt đó.
  it("giáo viên có token vẫn bị chặn ghi danh", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-t", role: "teacher", email: "t@x.com" } as never);
    mockedAssertLearner.mockImplementation(() => {
      throw new AuthError(403, "Teachers cannot participate in courses as learners");
    });
    mockedVerifyShareToken.mockResolvedValue(true);

    const res = await POST(makeReq("http://test/api/courses/c1/enroll?share=tok"), params);

    expect(res.status).toBe(403);
    expect(prismaMock.enrollment.upsert).not.toHaveBeenCalled();
  });

  it("không có ?share= thì đường cũ không đổi (không được mời ⇒ 404)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetAccess.mockResolvedValue({
      visibility: "PRIVATE",
      ownerId: "o1",
      isOwnerOrAdmin: false,
      canView: false,
      canViewContent: false,
    } as never);

    const res = await POST(makeReq("http://test/api/courses/c1/enroll"), params);

    expect(res.status).toBe(404);
    expect(mockedVerifyShareToken).not.toHaveBeenCalled();
  });
});
```

Thêm mock ở đầu file test:

```ts
vi.mock("@/lib/share-access", () => ({ verifyShareToken: vi.fn() }));
import { verifyShareToken } from "@/lib/share-access";
const mockedVerifyShareToken = vi.mocked(verifyShareToken);
```

và trong `beforeEach`: `mockedVerifyShareToken.mockResolvedValue(false);`
`mockedAssertLearner.mockImplementation(() => {});`

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run "src/app/api/courses/[id]/enroll/route.test.ts"
```

- [ ] **Step 3: Sửa route**

Thêm import:

```ts
import { verifyShareToken } from "@/lib/share-access";
```

Thay khối kiểm quyền trong `POST` (dòng 33-37) bằng:

```ts
    // Mức OVERVIEW, cố ý: người được mời khóa PRIVATE chưa xem được nội dung
    // (`canViewContent`) và ghi danh chính là đường để họ tự cứu. Bám vào mức
    // content ở đây là khoá chết tính năng chia sẻ khóa PRIVATE.
    const access = await getCourseViewAccess(courseId, user);
    if (!access) return jsonError(404, "Course not found");

    // Link chia sẻ "Bất kỳ ai có link" (2026-08-16). D-233 đã chốt rằng một token
    // hợp lệ ĐỨNG THAY cho một lời mời; trước đây điều đó chỉ đúng với khách vô
    // danh, nên người vừa đăng nhập mất sạch quyền và 404. Token được kiểm ở đây
    // chứ không tin `?share=` có mặt là đủ.
    //
    // `assertLearner` ở trên vẫn là chốt chặn vai `teacher`: token KHÔNG lách nó.
    const shareToken = new URL(req.url).searchParams.get("share");
    const sharedGrant = shareToken ? await verifyShareToken(courseId, shareToken) : false;

    if (!access.canView && !sharedGrant) return jsonError(404, "Course not found");
```

- [ ] **Step 4: Chạy để thấy XANH**

```bash
npx vitest run "src/app/api/courses/[id]/enroll/route.test.ts"
```

- [ ] **Step 5: Prettier + commit**

```bash
npx prettier --write "src/app/api/courses/[id]/enroll/route.ts" "src/app/api/courses/[id]/enroll/route.test.ts"
git add "src/app/api/courses/[id]/enroll/route.ts" "src/app/api/courses/[id]/enroll/route.test.ts"
git commit -m "feat(enroll): token chia se dung thay loi moi email"
```

---

## Task 8: Điều phối ở `learn/page.tsx`

**Files:**
- Modify: `src/app/courses/[slug]/learn/page.tsx:1-24, 49-76`
- Test: `src/app/courses/[slug]/learn/page.test.tsx` (**tạo mới** — hiện chưa có)

**Interfaces:**
- Consumes: `resolveSharedCourse` (Task 5), `opts.shareGranted` (Task 6),
  `getCourseViewAccess` + `canEnrollByRole` từ `@/lib/course-access`,
  `ShareClaimGate` / `ShareLinkNotice` (Task 9, 10).
- Produces: không có API mới.

**Bảng nhánh — thi hành đúng thứ tự này:**

| # | Điều kiện | Kết quả |
|---|---|---|
| 1 | không có `?share=` | y hệt hôm nay (loader → `notFound()` nếu null) |
| 2 | `?share=` + **không** có phiên | Guest Mode như hôm nay (D-233) |
| 3 | `?share=` giải **không ra** khoá nào (sai/xoay vòng/slug không tồn tại) | `ShareLinkNotice kind="invalid"` — **cùng một trang cho mọi ca**, không lộ sự tồn tại của khoá |
| 4 | `?share=` hợp lệ + có phiên + đã có quyền xem nội dung (chủ / admin / trợ giảng / đã ghi danh) | bỏ qua token, player bình thường |
| 5 | `?share=` hợp lệ + có phiên + chưa có quyền + **ghi danh được** + khoá **DRAFT** | `ShareLinkNotice kind="draft"` (luật L3) |
| 6 | `?share=` hợp lệ + có phiên + chưa có quyền + **ghi danh được** | `ShareClaimGate` (luật L1) |
| 7 | `?share=` hợp lệ + có phiên + chưa có quyền + **không ghi danh được** (vai `teacher`) | player với `shareGranted: true` (luật L2) |

- [ ] **Step 1: Viết test đỏ**

Tạo `src/app/courses/[slug]/learn/page.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/share-access", () => ({ resolveSharedCourse: vi.fn(), resolveShareGuest: vi.fn() }));
vi.mock("@/lib/course-access", () => ({
  getCourseViewAccess: vi.fn(),
  canEnrollByRole: (v: { role: string } | null) => !!v && v.role !== "teacher",
}));
vi.mock("@/utils/get-course-player", () => ({ getCoursePlayerData: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }) }));
vi.mock("../../components/ShareClaimGate", () => ({ default: () => <div>CLAIM</div> }));
vi.mock("../../components/ShareLinkNotice", () => ({
  default: ({ kind }: { kind: string }) => <div>{`NOTICE:${kind}`}</div>,
}));
vi.mock("../../components/PlayerShell", () => ({ default: () => <div>PLAYER</div> }));

import { getCurrentUser } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { resolveSharedCourse } from "@/lib/share-access";
import { getCoursePlayerData } from "@/utils/get-course-player";
import CoursePlayerPage from "./page";

const mockUser = vi.mocked(getCurrentUser);
const mockShared = vi.mocked(resolveSharedCourse);
const mockAccess = vi.mocked(getCourseViewAccess);
const mockLoader = vi.mocked(getCoursePlayerData);

const student = { id: "u-s", role: "student", email: "s@x.com" };
const teacher = { id: "u-t", role: "teacher", email: "t@x.com" };

async function renderPage(share?: string) {
  const ui = await CoursePlayerPage({
    params: Promise.resolve({ slug: "he-tieu-hoa" }),
    searchParams: Promise.resolve(share ? { share } : {}),
  } as never);
  render(ui as React.ReactElement);
}

beforeEach(() => vi.clearAllMocks());

describe("learn page — link chia sẻ cho người đã đăng nhập (bug 2026-08-16)", () => {
  it("nhánh 6: học sinh chưa ghi danh, khoá PRIVATE ⇒ cổng ghi danh, KHÔNG 404", async () => {
    mockUser.mockResolvedValue(student as never);
    mockShared.mockResolvedValue({ courseId: "c1", slug: "he-tieu-hoa", visibility: "PRIVATE" });
    mockAccess.mockResolvedValue({
      visibility: "PRIVATE",
      ownerId: "o1",
      isOwnerOrAdmin: false,
      canView: false,
      canViewContent: false,
    } as never);

    await renderPage("tok");

    expect(screen.getByText("CLAIM")).toBeInTheDocument();
    // Chốt quan trọng: KHÔNG được nạp nội dung khi người ta chưa có quyền.
    expect(mockLoader).not.toHaveBeenCalled();
  });

  it("nhánh 3: token đã xoay vòng ⇒ trang giải thích, KHÔNG 404", async () => {
    mockUser.mockResolvedValue(student as never);
    mockShared.mockResolvedValue(null);

    await renderPage("cu");

    expect(screen.getByText("NOTICE:invalid")).toBeInTheDocument();
  });

  it("nhánh 5: khoá DRAFT ⇒ trang giải thích 'chưa xuất bản'", async () => {
    mockUser.mockResolvedValue(student as never);
    mockShared.mockResolvedValue({ courseId: "c1", slug: "he-tieu-hoa", visibility: "DRAFT" });
    mockAccess.mockResolvedValue({
      visibility: "DRAFT",
      ownerId: "o1",
      isOwnerOrAdmin: false,
      canView: false,
      canViewContent: false,
    } as never);

    await renderPage("tok");

    expect(screen.getByText("NOTICE:draft")).toBeInTheDocument();
  });

  it("nhánh 7: giáo viên không phải nhân sự ⇒ xem được, loader nhận shareGranted", async () => {
    mockUser.mockResolvedValue(teacher as never);
    mockShared.mockResolvedValue({ courseId: "c1", slug: "he-tieu-hoa", visibility: "PRIVATE" });
    mockAccess.mockResolvedValue({
      visibility: "PRIVATE",
      ownerId: "o1",
      isOwnerOrAdmin: false,
      canView: false,
      canViewContent: false,
    } as never);
    mockLoader.mockResolvedValue(playerDataFixture());

    await renderPage("tok");

    expect(mockLoader).toHaveBeenCalledWith(
      "he-tieu-hoa",
      expect.objectContaining({ role: "teacher" }),
      expect.objectContaining({ shareGranted: true }),
    );
  });

  it("nhánh 4: chủ khoá bỏ qua token hoàn toàn", async () => {
    mockUser.mockResolvedValue({ id: "o1", role: "teacher", email: "o@x.com" } as never);
    mockShared.mockResolvedValue({ courseId: "c1", slug: "he-tieu-hoa", visibility: "PRIVATE" });
    mockAccess.mockResolvedValue({
      visibility: "PRIVATE",
      ownerId: "o1",
      isOwnerOrAdmin: true,
      canView: true,
      canViewContent: true,
    } as never);
    mockLoader.mockResolvedValue(playerDataFixture());

    await renderPage("tok");

    expect(mockLoader).toHaveBeenCalledWith(
      "he-tieu-hoa",
      expect.anything(),
      expect.objectContaining({ shareGranted: false }),
    );
  });

  it("nhánh 1: không có token, không có quyền ⇒ vẫn notFound như cũ", async () => {
    mockUser.mockResolvedValue(student as never);
    mockLoader.mockResolvedValue(null);

    await expect(renderPage()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
```

`playerDataFixture()` — viết một helper tối thiểu trong chính file test này (khoá + 1 module +
1 bài + progress rỗng), đủ để `PlayerShell` (đã mock) nhận props mà không nổ. **Không** import
fixture từ nơi khác.

Ghi chú: file này là `.test.tsx` trong `src/app/**` ⇒ chạy ở project `dom`. Đúng ý — nó render JSX.

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run "src/app/courses/[slug]/learn/page.test.tsx"
```

Kỳ vọng: FAIL — `resolveSharedCourse` chưa được page gọi, và page hiện `notFound()`.

- [ ] **Step 3: Sửa `page.tsx`**

Thay khối dòng 49-76 bằng:

```tsx
export default async function CoursePlayerPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const sp = await searchParams;
  const requestedLessonId = typeof sp.lesson === "string" ? sp.lesson : undefined;
  const shareToken = typeof sp.share === "string" ? sp.share : undefined;

  const user = await getCurrentUser();

  // ── Link chia sẻ (D-233, sửa lớn 2026-08-16) ───────────────────────────────
  // Trước đây dòng này là `!user && shareToken ? … : null`, tức có phiên là VỨT
  // token. Với khoá PRIVATE thì `canViewContent` đòi đã ghi danh, nên người vừa
  // đăng nhập theo link rơi thẳng vào 404 — lỗi khách hàng báo.
  const shared = shareToken ? await resolveSharedCourse(slug, shareToken) : null;

  // Token có mặt nhưng không giải ra khoá nào: sai, đã tắt, đã xoay vòng, hoặc
  // slug không tồn tại. Trả CÙNG MỘT trang cho cả bốn ca — phân biệt là làm lộ
  // sự tồn tại của khoá.
  if (shareToken && !shared) return <ShareLinkNotice kind="invalid" slug={slug} />;

  const guest = !user && shared ? { kind: "guest" as const, courseId: shared.courseId, slug } : null;

  let shareGranted = false;
  if (user && shared) {
    const access = await getCourseViewAccess(shared.courseId, user);
    const alreadyIn = Boolean(access?.isOwnerOrAdmin || access?.canViewContent);
    if (!alreadyIn) {
      if (canEnrollByRole(user)) {
        // Luật L3: khoá DRAFT thì ghi danh cũng vô ích — `canViewContent` trả
        // false cho DRAFT KỂ CẢ khi đã ghi danh, nên cho ghi danh sẽ đẻ ra một
        // trạng thái đọc-được-nhưng-ghi-403. Nói thẳng ra thay vì giả vờ.
        if (shared.visibility === "DRAFT") return <ShareLinkNotice kind="draft" slug={slug} />;
        // Luật L1: người ghi danh ĐƯỢC thì phải ghi danh, không cho xem chay.
        // Xem chay ⇒ `getLessonGate` chặn mọi API ghi ⇒ học xong mất sạch.
        return (
          <ShareClaimGate
            courseId={shared.courseId}
            courseSlug={slug}
            shareToken={shareToken!}
          />
        );
      }
      // Luật L2: vai `teacher` không phải nhân sự của khoá KHÔNG ghi danh được
      // (`assertLearner`), nên token cấp quyền XEM. Đúng bằng ngoại lệ "giáo viên
      // được mời" đã có ở course-access.ts:80 — không sinh chênh lệch đọc/ghi mới.
      shareGranted = true;
    }
  }

  const wantsSimulate = sp.preview === "1" && sp.simulate === "1";
  const data = await getCoursePlayerData(slug, user, {
    guest,
    simulate: wantsSimulate,
    shareGranted,
  });
  if (!data) notFound();

  const isGuest = !user && !!guest;
  // … phần còn lại giữ NGUYÊN từ dòng 70 trở đi
```

Cập nhật import ở đầu file:

```ts
import { canEnrollByRole, getCourseViewAccess } from "@/lib/course-access";
import { resolveSharedCourse } from "@/lib/share-access";
import ShareClaimGate from "../../components/ShareClaimGate";
import ShareLinkNotice from "../../components/ShareLinkNotice";
```

và **xoá** import `resolveShareGuest` khỏi file này (`learn/layout.tsx` vẫn dùng nó — đừng xoá ở
`share-access.ts`).

- [ ] **Step 4: Chạy để thấy XANH**

Task 9 và 10 chưa xong nên hai component còn thiếu — nhưng test đã mock chúng, nên test này chạy
được. Nếu TypeScript kêu thiếu module, tạo hai file rỗng tạm:

```bash
printf 'export default function ShareClaimGate() { return null; }\n' > "src/app/courses/components/ShareClaimGate.tsx"
printf 'export default function ShareLinkNotice() { return null; }\n' > "src/app/courses/components/ShareLinkNotice.tsx"
npx vitest run "src/app/courses/[slug]/learn/page.test.tsx"
```

- [ ] **Step 5: Commit (chưa prettier hai file stub — Task 9/10 sẽ viết đè)**

```bash
npx prettier --write "src/app/courses/[slug]/learn/page.tsx" "src/app/courses/[slug]/learn/page.test.tsx"
git add "src/app/courses/[slug]/learn/page.tsx" "src/app/courses/[slug]/learn/page.test.tsx" src/app/courses/components/ShareClaimGate.tsx src/app/courses/components/ShareLinkNotice.tsx
git commit -m "fix(player): token chia se van co hieu luc khi da dang nhap"
```

**Checkpoint 2 — dừng cho owner xem.** Logic server đã đúng; giao diện hai màn hình mới còn rỗng.

---

## Task 9: Tách `ShareEntryShell` khỏi `GuestGate`

**Files:**
- Create: `src/app/courses/components/ShareEntryShell.tsx`
- Create: `src/app/courses/components/ShareEntryShell.test.tsx`
- Modify: `src/app/courses/components/GuestGate.tsx:62-143, 258-275`
- Test: `src/app/courses/components/GuestGate.test.tsx` (đã có — **phải xanh không cần sửa**)

**Interfaces:**
- Produces: `<ShareEntryShell>{children}</ShareEntryShell>` — nền `WeatherScene` + top bar
  (logo + `UtilityControls`) + thẻ trắng ở giữa + `MascotFigure` bên phải.

**Vì sao tách:** ba màn hình (`GuestGate`, `ShareClaimGate`, `ShareLinkNotice`) dùng chung đúng một
khung. Chép khung ba lần là thứ CLAUDE.md cấm ("Reuse shared components — don't duplicate").

- [ ] **Step 1: Chạy test `GuestGate` để chốt mốc**

```bash
npx vitest run src/app/courses/components/GuestGate.test.tsx
```

Ghi lại số PASS. Sau Task này con số phải y hệt, **không sửa một assertion nào**.

- [ ] **Step 2: Viết test cho shell**

Tạo `src/app/courses/components/ShareEntryShell.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/brands/BrandContext", () => ({
  useBrand: () => ({
    siteName: "Ngôi Nhà Nhỏ",
    assets: { logo: "/logo.png", favicon: "/fav.png", mascotClip: "/clips/hi.webm" },
  }),
}));
vi.mock("@/components/Landing/WeatherScene", () => ({ default: () => <div>SCENE</div> }));
vi.mock("@/components/Landing/MascotFigure", () => ({ default: () => <div>MASCOT</div> }));
vi.mock("@/components/Header/components/UtilityControls", () => ({
  default: () => <div>UTILS</div>,
}));

import ShareEntryShell from "./ShareEntryShell";

describe("ShareEntryShell", () => {
  it("dựng nền, thanh trên, mascot và nội dung con", () => {
    render(<ShareEntryShell>NỘI DUNG</ShareEntryShell>);
    expect(screen.getByText("SCENE")).toBeInTheDocument();
    expect(screen.getByText("UTILS")).toBeInTheDocument();
    expect(screen.getByText("MASCOT")).toBeInTheDocument();
    expect(screen.getByText("Ngôi Nhà Nhỏ")).toBeInTheDocument();
    expect(screen.getByText("NỘI DUNG")).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Chạy để thấy ĐỎ**

```bash
npx vitest run src/app/courses/components/ShareEntryShell.test.tsx
```

- [ ] **Step 4: Tạo `ShareEntryShell.tsx`**

Chuyển nguyên khối khung của `GuestGate.tsx` (dòng 62-143 phần bọc ngoài, và 260-271 phần mascot)
sang file mới. Nội dung thẻ trắng trở thành `children`:

```tsx
"use client";

import { Box, Typography } from "@mui/material";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useBrand } from "@/brands/BrandContext";
import UtilityControls from "@/components/Header/components/UtilityControls";
import MascotFigure from "@/components/Landing/MascotFigure";
import WeatherScene from "@/components/Landing/WeatherScene";

/**
 * Khung toàn màn hình dùng chung cho MỌI màn hình "cửa vào bằng link chia sẻ":
 * `GuestGate` (D-237), `ShareClaimGate` và `ShareLinkNotice` (2026-08-16).
 *
 * Tách ra vì ba màn hình chỉ khác nhau ở nội dung thẻ trắng; chép khung ba lần
 * là cách chắc chắn để chúng trôi khỏi nhau. Khung phủ kín player (`fixed
 * inset-0`, `zIndex 1400`) — không dùng MUI Modal, để không có gì phía sau lộ ra
 * hoặc bấm được.
 */
export default function ShareEntryShell({ children }: { children: React.ReactNode }) {
  const brand = useBrand();
  const clip = brand.assets.mascotClip ?? "/clips/hi.webm";
  const logoSrc = brand.assets.logo ?? brand.assets.favicon;

  // Giờ trong ngày cho lớp tint của WeatherScene — chỉ giải ở client (mặc định
  // ban ngày) để khung không bao giờ gây lệch hydrate.
  const [isDay, setIsDay] = useState(true);
  useEffect(() => {
    const hour = new Date().getHours();
    setIsDay(hour >= 5 && hour < 18);
  }, []);

  return (
    <Box
      sx={{
        position: "fixed",
        inset: 0,
        zIndex: 1400,
        overflow: "hidden",
        bgcolor: "background.default",
      }}
    >
      <WeatherScene isDay={isDay} />

      <Box
        sx={{
          position: "relative",
          zIndex: 3,
          height: "100%",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <Box
          component="header"
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            px: { xs: 2.5, sm: 5 },
            py: 2.5,
            flexShrink: 0,
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
            <Image
              src={logoSrc}
              alt={brand.siteName}
              width={60}
              height={60}
              style={{ objectFit: "contain" }}
            />
            <Typography
              sx={{
                fontFamily: "var(--font-display)",
                fontWeight: 800,
                fontSize: "1.1rem",
                letterSpacing: "-0.02em",
              }}
            >
              {brand.siteName}
            </Typography>
          </Box>
          <UtilityControls notifications={false} account={false} frosted sx={{ gap: 1.25 }} />
        </Box>

        <Box
          sx={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            px: { xs: 2.5, md: 6 },
            py: { xs: 3, md: 4 },
          }}
        >
          <Box
            sx={{
              width: "100%",
              maxWidth: 1040,
              display: "flex",
              flexDirection: { xs: "column-reverse", md: "row" },
              alignItems: "center",
              justifyContent: "center",
              gap: { xs: 2.5, md: 8 },
            }}
          >
            <Box
              sx={{
                position: "relative",
                width: "100%",
                maxWidth: 460,
                flexShrink: 0,
                borderRadius: "24px",
                bgcolor: "background.paper",
                border: "1px solid",
                borderColor: "divider",
                boxShadow: "0 20px 60px rgba(0,0,0,0.12)",
                p: { xs: 3, sm: 4 },
              }}
            >
              {children}
            </Box>

            <MascotFigure
              src={clip}
              label={`${brand.siteName} mascot`}
              sx={{
                display: { xs: "none", sm: "flex" },
                width: { xs: "min(70vw, 300px)", md: "clamp(300px, 30vw, 440px)" },
                height: { xs: "min(42vh, 340px)", md: "min(72vh, 560px)" },
              }}
            />
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
```

- [ ] **Step 5: Sửa `GuestGate.tsx` dùng shell**

Xoá phần khung (dòng 54-60 phần `isDay`, 62-143, 258-275) và bọc lại:

```tsx
  return (
    <ShareEntryShell>
      {!hydrated ? (
        …giữ nguyên toàn bộ nội dung thẻ như cũ…
      )}
    </ShareEntryShell>
  );
```

Xoá các import không còn dùng (`Image`, `useBrand`, `UtilityControls`, `MascotFigure`,
`WeatherScene`, `useEffect`); giữ `ChoiceRow` và mọi thứ khác. Thêm
`import ShareEntryShell from "./ShareEntryShell";`.

- [ ] **Step 6: Chạy — cả hai file phải xanh, `GuestGate.test.tsx` KHÔNG sửa**

```bash
npx vitest run src/app/courses/components/ShareEntryShell.test.tsx src/app/courses/components/GuestGate.test.tsx
```

Nếu phải sửa `GuestGate.test.tsx` ⇒ đã đổi output, quay lại Step 5. Ngoại lệ duy nhất được phép:
nếu test cũ mock trực tiếp `WeatherScene`/`MascotFigure`/`UtilityControls`, chỉ được **giữ nguyên**
những mock đó (chúng vẫn được render qua shell).

- [ ] **Step 7: Prettier + commit**

```bash
npx prettier --write src/app/courses/components/ShareEntryShell.tsx src/app/courses/components/ShareEntryShell.test.tsx src/app/courses/components/GuestGate.tsx
git add src/app/courses/components/ShareEntryShell.tsx src/app/courses/components/ShareEntryShell.test.tsx src/app/courses/components/GuestGate.tsx
git commit -m "refactor(player): tach khung ShareEntryShell dung chung"
```

---

## Task 10: i18n `shareLink.*`

**Files:**
- Modify: `src/i18n/messages/vi.ts` (thêm sau nhóm `guest`, ~dòng 3738)
- Modify: `src/i18n/messages/en.ts` (cùng vị trí tương ứng)

**Interfaces:**
- Produces: nhóm khoá `shareLink.*` mà Task 11 và 12 dùng.

Đặt tên `shareLink` chứ **không** `share` — `teach.share.*` đã tồn tại (hộp thoại chia sẻ của giáo
viên) và hai nhóm này phục vụ hai người khác nhau.

- [ ] **Step 1: Thêm vào `vi.ts`**

```ts
  shareLink: {
    claim: {
      heading: "Bạn được mời vào học khoá này",
      body: "Ghi danh để lưu tiến độ, làm bài và nhận chứng chỉ.",
      signedInAs: "Đăng nhập với {email}",
      enroll: "Ghi danh & bắt đầu học",
      overview: "Xem giới thiệu khoá học",
      failed: "Không ghi danh được. Hãy thử lại.",
    },
    migrate: {
      heading: "Chuyển tiến độ đã học?",
      body: "Bạn đã học {count} nội dung ở chế độ khách trên trình duyệt này.",
      confirm: "Chuyển vào tài khoản",
      skip: "Bỏ qua",
      failed: "Không chuyển được tiến độ. Bạn vẫn vào học bình thường.",
    },
    invalid: {
      heading: "Link chia sẻ này không còn hiệu lực",
      body: "Giáo viên có thể đã tắt hoặc tạo lại link chia sẻ. Hãy xin giáo viên link mới.",
    },
    draft: {
      heading: "Khoá học chưa được xuất bản",
      body: "Giáo viên chưa xuất bản khoá học này, nên chưa ghi danh được. Hãy quay lại sau hoặc hỏi giáo viên.",
    },
    backToCourses: "Danh sách khoá học",
  },
```

- [ ] **Step 2: Thêm bản `en.ts` cùng cấu trúc**

```ts
  shareLink: {
    claim: {
      heading: "You've been invited to this course",
      body: "Enroll to save your progress, take assessments, and earn a certificate.",
      signedInAs: "Signed in as {email}",
      enroll: "Enroll & start learning",
      overview: "View course overview",
      failed: "Couldn't enroll. Please try again.",
    },
    migrate: {
      heading: "Bring your progress over?",
      body: "You completed {count} items as a guest in this browser.",
      confirm: "Move to my account",
      skip: "Skip",
      failed: "Couldn't move your progress. You can still start learning.",
    },
    invalid: {
      heading: "This share link is no longer valid",
      body: "Your teacher may have turned the link off or reset it. Ask them for a new one.",
    },
    draft: {
      heading: "This course isn't published yet",
      body: "Your teacher hasn't published this course, so you can't enroll yet. Check back later or ask them.",
    },
    backToCourses: "All courses",
  },
```

- [ ] **Step 3: Kiểm type khớp hai catalog**

```bash
npx tsc --noEmit -p tsconfig.json 2>&1 | head -20
```

`en.ts` phải khớp shape của `vi.ts`; thiếu key là lỗi biên dịch ngay đây.
Nếu `tsc` im lặng bỏ qua vì `.next/dev/types` cũ (bẫy D-200), chạy `rm -rf .next` rồi `npm run build`.

- [ ] **Step 4: Prettier + commit**

```bash
npx prettier --write src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "chore(i18n): them nhom shareLink (vi + en)"
```

---

## Task 11: `ShareLinkNotice` — trang giải thích

**Files:**
- Create (ghi đè stub): `src/app/courses/components/ShareLinkNotice.tsx`
- Create: `src/app/courses/components/ShareLinkNotice.test.tsx`

**Interfaces:**
- Consumes: `ShareEntryShell` (Task 9), khoá `shareLink.invalid.*` / `shareLink.draft.*` /
  `shareLink.backToCourses` (Task 10).
- Produces: `<ShareLinkNotice kind="invalid" | "draft" slug={string} />` — Task 8 đã gọi đúng
  chữ ký này.

- [ ] **Step 1: Viết test đỏ**

Tạo `src/app/courses/components/ShareLinkNotice.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("./ShareEntryShell", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
// t trả về chính key ⇒ assertion không phụ thuộc bản dịch.
vi.mock("@/contexts/LocaleContext", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import ShareLinkNotice from "./ShareLinkNotice";

describe("ShareLinkNotice", () => {
  it("kind=invalid: nói link hết hiệu lực", () => {
    render(<ShareLinkNotice kind="invalid" slug="he-tieu-hoa" />);
    expect(screen.getByText("shareLink.invalid.heading")).toBeInTheDocument();
    expect(screen.getByText("shareLink.invalid.body")).toBeInTheDocument();
  });

  it("kind=draft: nói khoá chưa xuất bản", () => {
    render(<ShareLinkNotice kind="draft" slug="he-tieu-hoa" />);
    expect(screen.getByText("shareLink.draft.heading")).toBeInTheDocument();
  });

  it("luôn có đường thoát về danh sách khoá học", () => {
    render(<ShareLinkNotice kind="invalid" slug="he-tieu-hoa" />);
    expect(screen.getByRole("link", { name: "shareLink.backToCourses" })).toHaveAttribute(
      "href",
      "/courses",
    );
  });

  // Với kind=invalid ta KHÔNG biết khoá có tồn tại hay không (token sai và slug
  // sai trả về cùng một thứ), nên không được mời người ta bấm vào trang giới
  // thiệu của một slug có thể không tồn tại.
  it("kind=invalid KHÔNG dẫn tới trang giới thiệu khoá", () => {
    render(<ShareLinkNotice kind="invalid" slug="he-tieu-hoa" />);
    expect(screen.queryByRole("link", { name: "shareLink.claim.overview" })).toBeNull();
  });

  it("kind=draft có dẫn tới trang giới thiệu khoá (khoá chắc chắn tồn tại)", () => {
    render(<ShareLinkNotice kind="draft" slug="he-tieu-hoa" />);
    expect(screen.getByRole("link", { name: "shareLink.claim.overview" })).toHaveAttribute(
      "href",
      "/courses/he-tieu-hoa",
    );
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/app/courses/components/ShareLinkNotice.test.tsx
```

- [ ] **Step 3: Viết component**

Ghi đè `src/app/courses/components/ShareLinkNotice.tsx`:

```tsx
"use client";

import { Link as MuiLink, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useTranslation } from "@/contexts/LocaleContext";
import ShareEntryShell from "./ShareEntryShell";

/**
 * Màn hình giải thích thay cho 404 khi một link chia sẻ không dùng được
 * (2026-08-16). Trước đây `learn/page.tsx` gọi `notFound()`, nên người có link
 * thật nhưng đã hết hiệu lực đọc được đúng một câu: "trang không tồn tại".
 *
 * Hai ca, hai câu khác nhau:
 * - `invalid` — token sai / đã tắt / đã xoay vòng / slug không tồn tại. Bốn ca
 *   này CỐ Ý không phân biệt: phân biệt là làm lộ sự tồn tại của khoá. Vì vậy
 *   cũng KHÔNG có nút sang trang giới thiệu — slug có thể không có thật.
 * - `draft` — khoá có thật, token đúng, nhưng chưa xuất bản. `canViewContent`
 *   trả false cho DRAFT kể cả khi đã ghi danh, nên ghi danh không cứu được gì.
 */
export default function ShareLinkNotice({
  kind,
  slug,
}: {
  kind: "invalid" | "draft";
  slug: string;
}) {
  const { t } = useTranslation();
  return (
    <ShareEntryShell>
      <Stack spacing={2.5} sx={{ alignItems: "center", textAlign: "center" }}>
        <Typography variant="h4" sx={{ fontWeight: 800 }}>
          {t(`shareLink.${kind}.heading`)}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t(`shareLink.${kind}.body`)}
        </Typography>
        <Stack spacing={1} sx={{ alignItems: "center" }}>
          {kind === "draft" ? (
            <MuiLink component={Link} href={`/courses/${slug}`} underline="hover">
              {t("shareLink.claim.overview")}
            </MuiLink>
          ) : null}
          <MuiLink component={Link} href="/courses" underline="hover">
            {t("shareLink.backToCourses")}
          </MuiLink>
        </Stack>
      </Stack>
    </ShareEntryShell>
  );
}
```

- [ ] **Step 4: Chạy để thấy XANH**

```bash
npx vitest run src/app/courses/components/ShareLinkNotice.test.tsx
```

- [ ] **Step 5: Prettier + commit**

```bash
npx prettier --write src/app/courses/components/ShareLinkNotice.tsx src/app/courses/components/ShareLinkNotice.test.tsx
git add src/app/courses/components/ShareLinkNotice.tsx src/app/courses/components/ShareLinkNotice.test.tsx
git commit -m "feat(player): trang giai thich thay 404 cho link chia se hong"
```

---

## Task 12: `guest-progress-claim.ts` — chuẩn hoá tiến độ khách

**Files:**
- Create: `src/lib/guest-progress-claim.ts`
- Test: `src/lib/guest-progress-claim.test.ts`

**Interfaces:**
- Consumes: không có gì.
- Produces:
  - `type GuestProgressPayload = { completedLessonIds: string[]; quizScores: Record<string, { score: number; total: number }> }`
  - `normalizeGuestProgress(raw: unknown, allowedLessonIds: Set<string>): { lessonId: string; percent: number | null }[]`
  - `MAX_GUEST_PROGRESS_ITEMS = 500`

**Vì sao tách khỏi route:** đây là phần dễ sai nhất (đơn vị điểm, id lạ, payload khổng lồ) và là
phần đáng test kỹ nhất. Route chỉ còn phần I/O.

**Bẫy đơn vị điểm — đã đọc schema, đừng đoán lại:** `useSimulationSession` lưu
`{ score, total }` là **số câu đúng / tổng số câu** (`src/hooks/useSimulationSession.ts:19`), còn
`LessonProgress.score` là **phần trăm 0-100** (`prisma/schema.prisma:1370`). Chép thẳng là sai đơn vị.

- [ ] **Step 1: Viết test đỏ**

Tạo `src/lib/guest-progress-claim.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { MAX_GUEST_PROGRESS_ITEMS, normalizeGuestProgress } from "./guest-progress-claim";

const allowed = new Set(["l1", "l2", "l3"]);

describe("normalizeGuestProgress", () => {
  it("giữ bài đã hoàn thành, percent null khi không có điểm quiz", () => {
    expect(normalizeGuestProgress({ completedLessonIds: ["l1"], quizScores: {} }, allowed)).toEqual([
      { lessonId: "l1", percent: null },
    ]);
  });

  // guest lưu số câu đúng/tổng; LessonProgress.score là PHẦN TRĂM 0-100.
  it("đổi điểm quiz từ số câu sang phần trăm", () => {
    expect(
      normalizeGuestProgress(
        { completedLessonIds: ["l1"], quizScores: { l1: { score: 3, total: 4 } } },
        allowed,
      ),
    ).toEqual([{ lessonId: "l1", percent: 75 }]);
  });

  it("làm tròn phần trăm", () => {
    expect(
      normalizeGuestProgress(
        { completedLessonIds: ["l1"], quizScores: { l1: { score: 2, total: 3 } } },
        allowed,
      ),
    ).toEqual([{ lessonId: "l1", percent: 67 }]);
  });

  it("total = 0 ⇒ percent null, không chia cho 0", () => {
    expect(
      normalizeGuestProgress(
        { completedLessonIds: ["l1"], quizScores: { l1: { score: 0, total: 0 } } },
        allowed,
      ),
    ).toEqual([{ lessonId: "l1", percent: null }]);
  });

  it("loại bài không thuộc khoá này", () => {
    expect(
      normalizeGuestProgress({ completedLessonIds: ["l1", "kẻ-lạ"], quizScores: {} }, allowed),
    ).toEqual([{ lessonId: "l1", percent: null }]);
  });

  it("khử trùng lặp", () => {
    expect(
      normalizeGuestProgress({ completedLessonIds: ["l1", "l1"], quizScores: {} }, allowed),
    ).toHaveLength(1);
  });

  it("cắt ở trần MAX_GUEST_PROGRESS_ITEMS", () => {
    const many = Array.from({ length: MAX_GUEST_PROGRESS_ITEMS + 50 }, (_, i) => `x${i}`);
    const all = new Set(many);
    expect(normalizeGuestProgress({ completedLessonIds: many, quizScores: {} }, all)).toHaveLength(
      MAX_GUEST_PROGRESS_ITEMS,
    );
  });

  it.each([
    ["null", null],
    ["chuỗi", "hê"],
    ["thiếu mảng", { quizScores: {} }],
    ["completedLessonIds không phải mảng", { completedLessonIds: "l1", quizScores: {} }],
    ["phần tử không phải chuỗi", { completedLessonIds: [1, 2], quizScores: {} }],
  ])("trả mảng rỗng với payload rác: %s", (_label, raw) => {
    expect(normalizeGuestProgress(raw, allowed)).toEqual([]);
  });

  it("bỏ qua quizScores có shape sai thay vì nổ", () => {
    expect(
      normalizeGuestProgress(
        { completedLessonIds: ["l1"], quizScores: { l1: "sai" } },
        allowed,
      ),
    ).toEqual([{ lessonId: "l1", percent: null }]);
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/lib/guest-progress-claim.test.ts
```

- [ ] **Step 3: Viết implementation**

Tạo `src/lib/guest-progress-claim.ts`:

```ts
/**
 * Chuẩn hoá tiến độ học ở chế độ khách (localStorage) trước khi ghi vào DB
 * (2026-08-16). Payload này do CLIENT gửi lên, nên mọi thứ trong đó là lời khai,
 * không phải sự thật: id có thể thuộc khoá khác, mảng có thể dài vô hạn, kiểu có
 * thể sai. Hàm này là nơi duy nhất biến lời khai thành dữ liệu dùng được.
 *
 * Nguồn dữ liệu: `src/hooks/useSimulationSession.ts` — khoá localStorage
 * `guest-progress:<courseId>`, hình dạng
 * `{ completedLessonIds: string[], quizScores: { [lessonId]: { score, total } } }`.
 */

/** Trần số bài nhận trong một lần chuyển — chặn payload phình vô hạn. */
export const MAX_GUEST_PROGRESS_ITEMS = 500;

export type GuestProgressEntry = { lessonId: string; percent: number | null };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

/**
 * `allowedLessonIds` phải là tập bài **thuộc khoá này và KHÔNG nằm trong module
 * đang khoá** — bên gọi (route) dựng nó từ DB. Nếu không lọc, một payload nắn
 * tay sẽ đánh dấu hoàn thành cả bài của module chưa tới hạn mở.
 */
export function normalizeGuestProgress(
  raw: unknown,
  allowedLessonIds: Set<string>,
): GuestProgressEntry[] {
  if (!isRecord(raw)) return [];
  const ids = raw.completedLessonIds;
  if (!Array.isArray(ids)) return [];
  const scores = isRecord(raw.quizScores) ? raw.quizScores : {};

  const seen = new Set<string>();
  const out: GuestProgressEntry[] = [];
  for (const id of ids) {
    if (out.length >= MAX_GUEST_PROGRESS_ITEMS) break;
    if (typeof id !== "string") continue;
    if (!allowedLessonIds.has(id)) continue;
    if (seen.has(id)) continue;
    seen.add(id);

    // Điểm khách là SỐ CÂU ĐÚNG / TỔNG; LessonProgress.score là PHẦN TRĂM 0-100
    // (prisma/schema.prisma:1370). Chép thẳng là sai đơn vị.
    const s = scores[id];
    let percent: number | null = null;
    if (isRecord(s) && typeof s.score === "number" && typeof s.total === "number" && s.total > 0) {
      percent = Math.round((s.score / s.total) * 100);
    }
    out.push({ lessonId: id, percent });
  }
  return out;
}
```

- [ ] **Step 4: Chạy để thấy XANH**

```bash
npx vitest run src/lib/guest-progress-claim.test.ts
```

- [ ] **Step 5: Prettier + commit**

```bash
npx prettier --write src/lib/guest-progress-claim.ts src/lib/guest-progress-claim.test.ts
git add src/lib/guest-progress-claim.ts src/lib/guest-progress-claim.test.ts
git commit -m "feat(share): chuan hoa tien do khach truoc khi ghi DB"
```

---

## Task 13: Route chuyển tiến độ khách

**Files:**
- Create: `src/app/api/courses/[id]/guest-progress/route.ts`
- Test: `src/app/api/courses/[id]/guest-progress/route.test.ts`

**Interfaces:**
- Consumes: `normalizeGuestProgress`, `MAX_GUEST_PROGRESS_ITEMS` (Task 12);
  `verifyShareToken` (`@/lib/share-access`); `computeModuleLock` (`@/lib/module-gating`);
  `requireAuth`, `assertLearner` (`@/lib/auth`).
- Produces: `POST /api/courses/[id]/guest-progress`
  body `{ token: string, completedLessonIds: string[], quizScores: Record<string, {score,total}> }`
  → `{ migrated: number }`. Task 14 gọi route này.

**Bốn chốt an toàn, thiếu một là lỗ:**
1. `requireAuth` + `assertLearner` — vai `teacher` không có tiến độ để chuyển.
2. `verifyShareToken(courseId, token)` — không có token hợp lệ thì không được ghi gì.
3. **Phải đã ghi danh** — chuyển tiến độ vào một khoá mình không ở trong là vô nghĩa.
4. `allowedLessonIds` chỉ gồm bài **thuộc khoá này** và **module không bị khoá** — nếu không,
   payload nắn tay đánh dấu hoàn thành bài của module chưa tới hạn mở.

**Và một chốt về dữ liệu:** `upsert` với `update: {}` **rỗng** — tiến độ đã có trên server **không
bao giờ** bị ghi đè bởi lời khai từ localStorage.

- [ ] **Step 1: Viết test đỏ**

Tạo `src/app/api/courses/[id]/guest-progress/route.test.ts`:

```ts
import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(
      public status: 401 | 403,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  return { AuthError, requireAuth: vi.fn(), assertLearner: vi.fn() };
});
vi.mock("@/lib/share-access", () => ({ verifyShareToken: vi.fn() }));

import { POST } from "./route";
import { AuthError, assertLearner, requireAuth } from "@/lib/auth";
import { verifyShareToken } from "@/lib/share-access";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedAssertLearner = vi.mocked(assertLearner);
const mockedVerify = vi.mocked(verifyShareToken);

const student = { id: "u-s", role: "student", email: "s@x.com" };
const params = { params: Promise.resolve({ id: "c1" }) };

function makeReq(body: unknown): NextRequest {
  return {
    headers: new Headers(),
    url: "http://test/api/courses/c1/guest-progress",
    json: async () => body,
  } as unknown as NextRequest;
}

const NOW = new Date("2026-08-16T00:00:00Z");

function courseWithLessons() {
  return {
    modules: [
      {
        id: "m1",
        passwordHash: null,
        availableFrom: null,
        availableUntil: null,
        lessons: [{ id: "l1" }, { id: "l2" }],
      },
      {
        // Module bị khoá theo lịch: bài trong đó KHÔNG được nhận.
        id: "m2",
        passwordHash: null,
        availableFrom: new Date("2099-01-01T00:00:00Z"),
        availableUntil: null,
        lessons: [{ id: "l9" }],
      },
    ],
  };
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.setSystemTime(NOW);
  mockedRequireAuth.mockResolvedValue(student as never);
  mockedAssertLearner.mockImplementation(() => {});
  mockedVerify.mockResolvedValue(true);
  prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
  prismaMock.course.findUnique.mockResolvedValue(courseWithLessons());
  prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
  prismaMock.lessonProgress.upsert.mockResolvedValue({ id: "p1" });
});

describe("POST /api/courses/[id]/guest-progress", () => {
  it("ghi tiến độ đã hoàn thành, KHÔNG đè lên bản ghi có sẵn", async () => {
    const res = await POST(
      makeReq({ token: "tok", completedLessonIds: ["l1"], quizScores: { l1: { score: 3, total: 4 } } }),
      params,
    );
    expect(res.status).toBe(200);
    expect(prismaMock.lessonProgress.upsert).toHaveBeenCalledWith({
      where: { userId_lessonId: { userId: "u-s", lessonId: "l1" } },
      update: {},
      create: {
        userId: "u-s",
        lessonId: "l1",
        status: "COMPLETED",
        score: 75,
        completedAt: NOW,
      },
    });
  });

  it("bỏ bài thuộc module đang bị khoá", async () => {
    await POST(
      makeReq({ token: "tok", completedLessonIds: ["l1", "l9"], quizScores: {} }),
      params,
    );
    const ids = prismaMock.lessonProgress.upsert.mock.calls.map(
      (c) => (c[0] as { where: { userId_lessonId: { lessonId: string } } }).where.userId_lessonId.lessonId,
    );
    expect(ids).toEqual(["l1"]);
  });

  it("token sai ⇒ 403, không ghi gì", async () => {
    mockedVerify.mockResolvedValue(false);
    const res = await POST(makeReq({ token: "sai", completedLessonIds: ["l1"], quizScores: {} }), params);
    expect(res.status).toBe(403);
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  it("chưa ghi danh ⇒ 403, không ghi gì", async () => {
    prismaMock.enrollment.findUnique.mockResolvedValue(null);
    const res = await POST(makeReq({ token: "tok", completedLessonIds: ["l1"], quizScores: {} }), params);
    expect(res.status).toBe(403);
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  it("vai teacher bị assertLearner chặn ⇒ 403", async () => {
    mockedAssertLearner.mockImplementation(() => {
      throw new AuthError(403, "Teachers cannot participate in courses as learners");
    });
    const res = await POST(makeReq({ token: "tok", completedLessonIds: ["l1"], quizScores: {} }), params);
    expect(res.status).toBe(403);
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  it("bỏ id không thuộc khoá này", async () => {
    const res = await POST(
      makeReq({ token: "tok", completedLessonIds: ["kẻ-lạ"], quizScores: {} }),
      params,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ data: { migrated: 0 } });
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  it("payload rác ⇒ 200 với migrated 0, không nổ", async () => {
    const res = await POST(makeReq({ token: "tok", completedLessonIds: "hê" }), params);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ data: { migrated: 0 } });
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run "src/app/api/courses/[id]/guest-progress/route.test.ts"
```

- [ ] **Step 3: Viết route**

Tạo `src/app/api/courses/[id]/guest-progress/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { assertLearner, requireAuth } from "@/lib/auth";
import { normalizeGuestProgress } from "@/lib/guest-progress-claim";
import { computeModuleLock } from "@/lib/module-gating";
import { prisma } from "@/lib/prisma";
import { verifyShareToken } from "@/lib/share-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/courses/[id]/guest-progress ────────────────────────────────────
// Chuyển tiến độ đã học ở chế độ KHÁCH (localStorage) vào tài khoản vừa ghi danh
// (2026-08-16). D-233 ghi việc này là "follow-up idea, out of scope"; nay làm.
//
// Payload là LỜI KHAI của client, không phải sự thật. Bốn chốt, thiếu một là lỗ:
//   1. requireAuth + assertLearner — vai `teacher` không có tiến độ để chuyển.
//   2. verifyShareToken — không có token hợp lệ thì không được ghi gì.
//   3. phải ĐÃ GHI DANH khoá này.
//   4. chỉ nhận bài THUỘC KHOÁ và ở module KHÔNG bị khoá — nếu không, payload
//      nắn tay đánh dấu hoàn thành cả bài của module chưa tới hạn mở.
//
// `update: {}` RỖNG có chủ ý: tiến độ đã có trên server KHÔNG BAO GIỜ bị lời khai
// từ localStorage ghi đè. Chuyển tiến độ là bù vào chỗ trống, không phải đồng bộ.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);
    assertLearner(user);

    const body = (await req.json().catch(() => ({}))) as { token?: string };
    if (!(await verifyShareToken(courseId, body.token))) {
      return jsonError(403, "Invalid share token");
    }

    const enrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: user.id, courseId } },
      select: { id: true },
    });
    if (!enrollment) return jsonError(403, "Not enrolled in this course");

    const [course, unlocks] = await Promise.all([
      prisma.course.findUnique({
        where: { id: courseId },
        select: {
          modules: {
            select: {
              id: true,
              passwordHash: true,
              availableFrom: true,
              availableUntil: true,
              lessons: { select: { id: true } },
            },
          },
        },
      }),
      prisma.moduleUnlock.findMany({
        where: { userId: user.id, module: { courseId } },
        select: { moduleId: true },
      }),
    ]);
    if (!course) return jsonError(404, "Course not found");

    const unlockedIds = new Set(unlocks.map((u) => u.moduleId));
    const now = new Date();
    const allowed = new Set<string>();
    for (const m of course.modules) {
      const lock = computeModuleLock({
        passwordHash: m.passwordHash,
        availableFrom: m.availableFrom,
        availableUntil: m.availableUntil,
        isUnlocked: unlockedIds.has(m.id),
        // Cố ý false: đây là người HỌC, không phải nhân sự. Truyền true ở đây là
        // mở toang mọi module đang khoá.
        isOwnerOrAdmin: false,
        now,
      });
      if (lock.locked) continue;
      for (const l of m.lessons) allowed.add(l.id);
    }

    const entries = normalizeGuestProgress(body, allowed);
    for (const e of entries) {
      await prisma.lessonProgress.upsert({
        where: { userId_lessonId: { userId: user.id, lessonId: e.lessonId } },
        update: {},
        create: {
          userId: user.id,
          lessonId: e.lessonId,
          status: "COMPLETED",
          score: e.percent,
          completedAt: now,
        },
      });
    }

    return jsonOk({ migrated: entries.length });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/guest-progress");
  }
}
```

**Chú ý khi viết:** `normalizeGuestProgress(body, allowed)` nhận nguyên `body` — nó tự đọc
`completedLessonIds` / `quizScores` và tự chịu payload rác. Đừng bóc tay ở route.

- [ ] **Step 4: Chạy để thấy XANH**

```bash
npx vitest run "src/app/api/courses/[id]/guest-progress/route.test.ts"
```

- [ ] **Step 5: Prettier + commit**

```bash
npx prettier --write "src/app/api/courses/[id]/guest-progress/route.ts" "src/app/api/courses/[id]/guest-progress/route.test.ts"
git add "src/app/api/courses/[id]/guest-progress/route.ts" "src/app/api/courses/[id]/guest-progress/route.test.ts"
git commit -m "feat(share): route chuyen tien do khach vao tai khoan"
```

---

## Task 14: `ShareClaimGate` — cổng ghi danh + bước chuyển tiến độ

**Files:**
- Create (ghi đè stub): `src/app/courses/components/ShareClaimGate.tsx`
- Create: `src/app/courses/components/ShareClaimGate.test.tsx`

**Interfaces:**
- Consumes: `ShareEntryShell` (Task 9); khoá `shareLink.claim.*` / `shareLink.migrate.*` (Task 10);
  `POST /api/courses/[id]/enroll?share=<token>` (Task 7);
  `POST /api/courses/[id]/guest-progress` (Task 13);
  `useAuth()` từ `@/contexts/AuthContext` (email hiển thị);
  `useRouter` từ `nextjs-toploader/app` (khuôn của repo, **không** `next/navigation`).
- Produces: `<ShareClaimGate courseId courseSlug shareToken />` — Task 8 đã gọi đúng chữ ký này.

**Máy trạng thái:** `choice` → (bấm ghi danh) → `enrolling` → nếu có tiến độ khách thì `migrate`,
không thì `router.refresh()`.

**Ba bẫy đã biết, đừng đạp lại:**
- **Không disable nút** để "chặn" lỗi (CLAUDE.md, D-317→324) — bấm rồi hiện lỗi.
- Lỗi hiển thị bằng **banner `ModernAlert` trong thẻ** (tầng 2), **không** dùng toast: đây là lỗi
  nghiệp vụ của cả màn hình, không thuộc một ô nhập nào.
- **Không** đóng màn hình trước khi `await` xong (bẫy "eager close" đã ghi trong memory) — spinner
  sẽ chết giữa chừng.

- [ ] **Step 1: Viết test đỏ**

Tạo `src/app/courses/components/ShareClaimGate.test.tsx`:

```tsx
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./ShareEntryShell", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { email: "s@x.com" } }) }));

const mockRefresh = vi.fn();
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ refresh: mockRefresh }) }));

import ShareClaimGate from "./ShareClaimGate";

const mockFetch = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", mockFetch);
  localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

function renderGate() {
  render(<ShareClaimGate courseId="c1" courseSlug="he-tieu-hoa" shareToken="tok" />);
}

describe("ShareClaimGate", () => {
  it("gọi route ghi danh KÈM token khi bấm", async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
    renderGate();
    await userEvent.click(screen.getByRole("button", { name: "shareLink.claim.enroll" }));
    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/courses/c1/enroll?share=tok",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  it("ghi danh xong mà KHÔNG có tiến độ khách ⇒ refresh thẳng vào bài", async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
    renderGate();
    await userEvent.click(screen.getByRole("button", { name: "shareLink.claim.enroll" }));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(screen.queryByText("shareLink.migrate.heading")).toBeNull();
  });

  it("có tiến độ khách ⇒ HỎI trước, chưa chuyển gì", async () => {
    localStorage.setItem(
      "guest-progress:c1",
      JSON.stringify({ completedLessonIds: ["l1", "l2"], quizScores: {} }),
    );
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
    renderGate();
    await userEvent.click(screen.getByRole("button", { name: "shareLink.claim.enroll" }));
    await waitFor(() => expect(screen.getByText("shareLink.migrate.heading")).toBeInTheDocument());
    expect(mockFetch).toHaveBeenCalledTimes(1); // mới chỉ ghi danh
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("đồng ý chuyển ⇒ POST guest-progress rồi xoá blob localStorage", async () => {
    localStorage.setItem(
      "guest-progress:c1",
      JSON.stringify({ completedLessonIds: ["l1"], quizScores: { l1: { score: 1, total: 2 } } }),
    );
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
    renderGate();
    await userEvent.click(screen.getByRole("button", { name: "shareLink.claim.enroll" }));
    await screen.findByText("shareLink.migrate.heading");
    await userEvent.click(screen.getByRole("button", { name: "shareLink.migrate.confirm" }));
    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/courses/c1/guest-progress",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    await waitFor(() => expect(localStorage.getItem("guest-progress:c1")).toBeNull());
    expect(mockRefresh).toHaveBeenCalled();
  });

  it("bỏ qua ⇒ vào bài, KHÔNG gọi guest-progress, blob giữ nguyên", async () => {
    localStorage.setItem("guest-progress:c1", JSON.stringify({ completedLessonIds: ["l1"] }));
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
    renderGate();
    await userEvent.click(screen.getByRole("button", { name: "shareLink.claim.enroll" }));
    await screen.findByText("shareLink.migrate.heading");
    await userEvent.click(screen.getByRole("button", { name: "shareLink.migrate.skip" }));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("guest-progress:c1")).not.toBeNull();
  });

  it("ghi danh lỗi ⇒ banner lỗi trong thẻ, nút vẫn bấm lại được", async () => {
    mockFetch.mockResolvedValue({ ok: false, json: async () => ({ success: false, error: "x" }) });
    renderGate();
    const btn = screen.getByRole("button", { name: "shareLink.claim.enroll" });
    await userEvent.click(btn);
    await waitFor(() => expect(screen.getByText("shareLink.claim.failed")).toBeInTheDocument());
    expect(btn).not.toBeDisabled();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("chuyển tiến độ lỗi ⇒ vẫn vào bài, không kẹt lại ở cổng", async () => {
    localStorage.setItem("guest-progress:c1", JSON.stringify({ completedLessonIds: ["l1"] }));
    mockFetch
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ success: false }) });
    renderGate();
    await userEvent.click(screen.getByRole("button", { name: "shareLink.claim.enroll" }));
    await screen.findByText("shareLink.migrate.heading");
    await userEvent.click(screen.getByRole("button", { name: "shareLink.migrate.confirm" }));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  });

  it("hiện email đang đăng nhập để người dùng biết mình là ai", () => {
    renderGate();
    expect(screen.getByText("shareLink.claim.signedInAs")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/app/courses/components/ShareClaimGate.test.tsx
```

- [ ] **Step 3: Viết component**

Ghi đè `src/app/courses/components/ShareClaimGate.tsx`:

```tsx
"use client";

import { Link as MuiLink, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";
import ShareEntryShell from "./ShareEntryShell";

/**
 * Cổng ghi danh cho người ĐÃ ĐĂNG NHẬP đến từ một link chia sẻ (2026-08-16).
 *
 * Vì sao phải ghi danh chứ không chỉ "cho xem": với khoá PRIVATE,
 * `getLessonGate` (course-access.ts:323) chặn mọi API GHI của người chưa ghi
 * danh — tiến độ, quiz, nộp bài, ghi chú đều 403. Cho xem chay nghĩa là học xong
 * mất sạch, tệ hơn cả màn hình 404 mà cổng này thay thế. Xem luật L1, plan
 * 2026-08-16.
 *
 * Ghi danh rơi vào lớp OPEN của khoá ⇒ **0 ghế, miễn phí** (xem chú thích ở
 * `api/courses/[id]/enroll/route.ts`), nên đường này không đụng gì tới thương mại.
 */

/** Khoá localStorage của tiến độ khách — khuôn ở `useSimulationSession.ts:32`. */
const guestProgressKey = (courseId: string) => `guest-progress:${courseId}`;

function readGuestProgress(courseId: string): { completedLessonIds: string[] } | null {
  try {
    const raw = localStorage.getItem(guestProgressKey(courseId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { completedLessonIds?: unknown };
    const ids = Array.isArray(parsed.completedLessonIds) ? parsed.completedLessonIds : [];
    return ids.length > 0 ? { completedLessonIds: ids as string[] } : null;
  } catch {
    return null;
  }
}

export default function ShareClaimGate({
  courseId,
  courseSlug,
  shareToken,
}: {
  courseId: string;
  courseSlug: string;
  shareToken: string;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState<"choice" | "migrate">("choice");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guestCount, setGuestCount] = useState(0);

  /** Vào player. `refresh()` là đủ: server render lại và lần này thấy đã ghi danh. */
  const enter = () => router.refresh();

  const enroll = async () => {
    if (busy) return; // chốt chống double-click
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/courses/${courseId}/enroll?share=${shareToken}`, {
        method: "POST",
      });
      const json = (await res.json().catch(() => ({}))) as { success?: boolean };
      if (!res.ok || json.success === false) throw new Error("enroll failed");

      // Chỉ hỏi khi thật sự có gì để chuyển — hỏi suông là làm phiền.
      const guest = readGuestProgress(courseId);
      if (guest) {
        setGuestCount(guest.completedLessonIds.length);
        setStep("migrate");
        setBusy(false);
        return;
      }
      enter();
    } catch {
      // Tầng 2 (banner trong thẻ): lỗi này thuộc cả màn hình, không thuộc ô nào.
      // KHÔNG disable nút — disable giấu mất chỗ sai (D-317→324).
      setError(t("shareLink.claim.failed"));
      setBusy(false);
    }
  };

  const migrate = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const raw = localStorage.getItem(guestProgressKey(courseId));
      const parsed = raw ? JSON.parse(raw) : {};
      const res = await fetch(`/api/courses/${courseId}/guest-progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: shareToken, ...parsed }),
      });
      const json = (await res.json().catch(() => ({}))) as { success?: boolean };
      if (!res.ok || json.success === false) throw new Error("migrate failed");
      localStorage.removeItem(guestProgressKey(courseId));
    } catch {
      /* Chuyển tiến độ là việc phụ. Hỏng thì vẫn cho vào học — giữ người ta lại
         ở cổng vì một việc phụ là biến phiền toái nhỏ thành bế tắc. Blob giữ
         nguyên để lần sau còn thử lại được. */
    } finally {
      enter();
    }
  };

  return (
    <ShareEntryShell>
      {step === "choice" ? (
        <Stack spacing={2.5}>
          <Stack spacing={1} sx={{ alignItems: "center", textAlign: "center" }}>
            <Typography variant="h4" sx={{ fontWeight: 800 }}>
              {t("shareLink.claim.heading")}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t("shareLink.claim.body")}
            </Typography>
            <Typography variant="caption" color="text.disabled">
              {t("shareLink.claim.signedInAs", { email: user?.email ?? "" })}
            </Typography>
          </Stack>
          {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
          <Stack spacing={1} sx={{ alignItems: "center" }}>
            <ModernButton buttonVariant="primary" loading={busy} onClick={enroll} withArrow fullWidth>
              {t("shareLink.claim.enroll")}
            </ModernButton>
            <MuiLink component={Link} href={`/courses/${courseSlug}`} underline="hover">
              {t("shareLink.claim.overview")}
            </MuiLink>
          </Stack>
        </Stack>
      ) : (
        <Stack spacing={2.5}>
          <Stack spacing={1} sx={{ alignItems: "center", textAlign: "center" }}>
            <Typography variant="h4" sx={{ fontWeight: 800 }}>
              {t("shareLink.migrate.heading")}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t("shareLink.migrate.body", { count: guestCount })}
            </Typography>
          </Stack>
          <Stack spacing={1}>
            <ModernButton buttonVariant="primary" loading={busy} onClick={migrate} fullWidth>
              {t("shareLink.migrate.confirm")}
            </ModernButton>
            <ModernButton buttonVariant="ghost" size="small" onClick={enter}>
              {t("shareLink.migrate.skip")}
            </ModernButton>
          </Stack>
        </Stack>
      )}
    </ShareEntryShell>
  );
}
```

- [ ] **Step 4: Chạy để thấy XANH**

```bash
npx vitest run src/app/courses/components/ShareClaimGate.test.tsx
```

- [ ] **Step 5: Prettier + commit**

```bash
npx prettier --write src/app/courses/components/ShareClaimGate.tsx src/app/courses/components/ShareClaimGate.test.tsx
git add src/app/courses/components/ShareClaimGate.tsx src/app/courses/components/ShareClaimGate.test.tsx
git commit -m "feat(player): cong ghi danh cho nguoi da dang nhap tu link chia se"
```

**Checkpoint 3 — dừng cho owner xem.** Toàn bộ hành vi đã xong. Còn kiểm chứng thật + đóng phiên.

---

## Task 15: Kiểm chứng trên trình duyệt thật

**Files:** không sửa file nào (trừ khi phát hiện lỗi).

**Bắt buộc.** Memory của repo ghi rõ: **`curl` trả 200 KHÔNG chứng minh trang nhìn được — phải
chụp màn hình.** Test đơn vị mock hết `PlayerShell`, nên chưa có gì chứng minh ba màn hình mới dựng
lên thật sự đúng.

- [ ] **Step 1: Dựng dữ liệu thử trên DB dev**

Cần một khoá PRIVATE có `shareToken`, và một tài khoản `student` **chưa ghi danh** khoá đó.
Dùng skill `verify` (`.claude/skills/verify/`) để chạy dev server + Playwright.

- [ ] **Step 2: Chạy 5 kịch bản, mỗi kịch bản một ảnh chụp**

| # | Kịch bản | Kỳ vọng |
|---|---|---|
| 1 | Chưa đăng nhập, mở `/courses/<slug>/learn?share=<token>` | `GuestGate` như cũ (không hồi quy D-237) |
| 2 | Từ (1) bấm "Tôi đã có tài khoản" → đăng nhập **Google** | quay lại đúng URL `/learn?share=…`, **không** về `/courses` |
| 3 | Từ (2), tài khoản `student` chưa ghi danh | `ShareClaimGate`; bấm ghi danh → vào đúng bài học |
| 4 | Học vài bài ở chế độ khách rồi mới đăng nhập | hiện bước "Chuyển tiến độ", đồng ý → thanh tiến độ hiện đúng số |
| 5 | Sửa token trên URL thành chuỗi rác | `ShareLinkNotice` "link không còn hiệu lực", **không** phải robot 404 |

- [ ] **Step 3: Nếu có kịch bản sai — quay lại task tương ứng**

**Không** vá tại chỗ ở đây. Viết test tái hiện trước, thấy đỏ, rồi sửa.

- [ ] **Step 4: Ghi lại 5 ảnh vào ghi chú phiên để báo cáo owner**

---

## Task 16: Xanh toàn bộ + đóng phiên

**Files:**
- Modify: `docs/changelogs.html` (thêm entry mới ở cuối mảng `DECISIONS[]`)
- Create: `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\share-link-signin-fix.md`
- Modify: `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\MEMORY.md`

- [ ] **Step 1: Chạy toàn bộ test, lint, build**

```bash
npm run test 2>&1 | tail -30
npm run lint
npm run build
```

Số đỏ phải **bằng** con số đã chốt ở Task 0. Nhiều hơn ⇒ là do đợt này, phải sửa.

- [ ] **Step 2: Đo coverage phần code mới**

```bash
npm run test:coverage 2>&1 | tail -40
```

Bốn file mới (`safe-next.ts`, `guest-progress-claim.ts`, `guest-progress/route.ts`,
`ShareClaimGate.tsx`, `ShareLinkNotice.tsx`, `ShareEntryShell.tsx`) phải đạt **~70% branches**.
**Tuyệt đối không** hạ `coverage-baseline.json` hay floor trong `vitest.config.ts`.

- [ ] **Step 3: Thêm entry Decision Log**

**Đã xác minh 2026-08-16:** ID cuối cùng đang là **`D-390`** ⇒ entry mới là **`D-391`**. Mảng
`DECISIONS[]` **không** đóng ở cuối file — nó đóng ở `];` khoảng **dòng 4002**, ngay trước dòng
`// <</DECISIONS>>`. Định dạng thật trong file là **khoá không có nháy** và có dấu phẩy cuối, khác
với ví dụ rút gọn trong `CLAUDE.md` — bám theo file, không bám theo ví dụ.

Dùng `Edit` để chèn ngay trước `  ];` (**không đọc cả file** — ~100k token):

```js
    {
      id: "D-391",
      date: "2026-08-16",
      decision:
        "**Link chia sẻ dùng được sau khi đăng nhập — trước đó đăng nhập là hành động LẤY ĐI quyền.** Hai lỗi rời nhau: (1) `SocialButtons.tsx:66` cắm cứng `callbackURL: DEFAULT_ROUTE` nên nút Google **không bao giờ** đọc `?next=` (đường mật khẩu thì có, qua `nextTarget()` riêng tư trong `LoginForm`), và `/onboarding/role` cùng `AuthGuard:49` cũng đánh rơi đích lần nữa; (2) `learn/page.tsx:57` viết `!user && shareToken ? … : null` — **có phiên là vứt token** — nên với khoá PRIVATE `canViewContent` đòi đã ghi danh và người vừa đăng nhập rơi thẳng vào 404. Sửa: luật lọc `?next=` tách ra `src/lib/safe-next.ts` dùng chung cho **mọi** đường đăng nhập; token hợp lệ + đã đăng nhập + chưa ghi danh ⇒ **cổng ghi danh có xác nhận** (`ShareClaimGate`) đưa người học vào lớp `OPEN` (**0 ghế, miễn phí**); token hỏng ⇒ **trang giải thích** (`ShareLinkNotice`) thay cho robot 404; tiến độ học ở chế độ khách được **hỏi rồi mới chuyển** vào tài khoản (`POST /api/courses/[id]/guest-progress`) — món nợ D-233 tự ghi là 'follow-up idea, out of scope'.",
      notes:
        "**Đo trên production 2026-08-16:** `he-tieu-hoa` PRIVATE, có shareToken, **0 dòng ghi danh**; 11 khoá tổng (3 PUBLIC / 6 PRIVATE / 2 DRAFT), 5 khoá bật link chia sẻ và **3 trong 5 nằm trên khoá PRIVATE** ⇒ lỗi ảnh hưởng phần lớn link, không phải ca lẻ. **Ba luật bất biến do đợt này đặt:** **L1** — token KHÔNG bao giờ mở đường XEM cho người CÓ THỂ ghi danh, vì `getLessonGate` (`course-access.ts:323`) không biết tới token nên mọi API ghi sẽ 403 ⇒ trang hiện ra mà học xong mất sạch, tệ hơn 404; **L2** — token chỉ mở đường xem cho vai `teacher` không phải nhân sự (họ bị `assertLearner` chặn ghi danh), đúng bằng ngoại lệ 'giáo viên được mời' đã có ở `course-access.ts:80` nên không sinh chênh lệch đọc/ghi mới; **L3** — khoá **DRAFT** nằm ngoài luồng ghi danh vì `canViewContent:78` trả false cho DRAFT **kể cả khi đã ghi danh** (production hiện có 0 khoá DRAFT bật link, nên đây là nước đi phòng xa). **Ràng buộc thư viện đã đọc trong node_modules, đừng đoán lại:** better-auth kiểm `callbackURL` qua `isTrustedOrigin(url,{allowRelativePaths:true})` (`api/middlewares/origin-check.mjs:54`) với regex ở `auth/trusted-origins.mjs:15`; chuỗi `/courses/<slug>/learn?share=<hex>` **lọt**, nhưng một `next` chứa `#` bị ném `INVALID_CALLBACK_URL` và **nút Google chết hẳn** — nên `authCallbackNext()` phải tự lọc và lùi về `DEFAULT_ROUTE` chứ không truyền thô. **Bẫy đơn vị:** tiến độ khách lưu `{score,total}` là số câu đúng/tổng (`useSimulationSession.ts:19`) còn `LessonProgress.score` là **phần trăm 0-100** (`schema.prisma:1370`). Route chuyển tiến độ dùng `update:{}` **rỗng** — lời khai từ localStorage KHÔNG BAO GIỜ đè lên tiến độ đã có trên server — và chỉ nhận bài ở module **không bị khoá**. Khung ba màn hình cửa-vào gộp thành `ShareEntryShell` (tách khỏi `GuestGate`, test cũ giữ xanh không sửa).",
      tags: ["Auth", "Player", "RBAC", "UX"],
    },
```

- [ ] **Step 3b: Kiểm tài liệu blueprint**

Theo chính sách trong `CLAUDE.md`: đợt này **không** đổi mô hình auth/RBAC hay schema, chỉ nối lại
một đường đã có ⇒ **KHÔNG** đụng `docs/html/` và `docs/md/`. Ghi nhận quyết định này trong tin nhắn
cuối phiên để owner biết là đã cân nhắc, không phải bỏ sót.

- [ ] **Step 4: Ghi memory**

Tạo `share-link-signin-fix.md` trong thư mục memory:

```markdown
---
name: share-link-signin-fix
description: D-391 — link chia sẻ dùng được sau khi đăng nhập; ba luật L1/L2/L3 và các bẫy đo được
metadata:
  type: project
---

Nhánh `fix/share-link-signin`. Trạng thái: <điền lúc đóng phiên>.

**Thứ không suy được từ code:**
- Owner chốt 3 lựa chọn (2026-08-16): ghi danh **có bước xác nhận**; chuyển tiến độ khách **hỏi
  trước**; token hỏng ⇒ **trang giải thích** chứ không 404.
- Số đo production 2026-08-16: 11 khoá (3 PUBLIC / 6 PRIVATE / 2 DRAFT), 5 khoá bật link chia sẻ,
  **3/5 nằm trên khoá PRIVATE** ⇒ lỗi ảnh hưởng phần lớn link. `he-tieu-hoa` có **0 dòng ghi danh**.
- **Đừng "tối ưu" bằng cách cho xem-không-ghi-danh.** Đã cân nhắc và bác: `getLessonGate` không biết
  tới share token, nên mọi API ghi 403 ⇒ học xong mất sạch (luật L1).
- **Khoá DRAFT cố ý nằm ngoài luồng ghi danh** (L3): `canViewContent:78` trả false cho DRAFT kể cả
  khi đã ghi danh. Không phải bỏ sót.
- better-auth từ chối `callbackURL` tương đối có `#` và **ném FORBIDDEN** ⇒ nút Google chết hẳn,
  không phải đi sai chỗ. Regex ở `node_modules/better-auth/dist/auth/trusted-origins.mjs:15`.
  Nâng cấp better-auth thì đối chiếu lại `src/lib/safe-next.ts`.
- Đơn vị điểm: khách lưu số câu đúng/tổng, `LessonProgress.score` là phần trăm.

Liên quan: [[product-model-three-layers]], [[guest-mode-epic]], [[todo-google-oauth-onboarding]],
[[inline-execution-and-qa-discipline]].
```

Thêm một dòng vào đầu mục "Mới nhất" của `MEMORY.md`:

```markdown
- [Link chia sẻ dùng được sau đăng nhập — D-391](share-link-signin-fix.md) — **đăng nhập từng là hành động LẤY ĐI quyền**; 3 luật L1/L2/L3; better-auth ném FORBIDDEN nếu callbackURL có `#`; khoá DRAFT cố ý nằm ngoài luồng ghi danh.
```

- [ ] **Step 5: Commit cuối**

```bash
git add docs/changelogs.html
git commit -m "docs: ghi D-391 vao Decision Log"
git branch --show-current   # phải vẫn là fix/share-link-signin
```

- [ ] **Step 6: Báo cáo owner**

Nêu rõ: đã sửa gì, 5 ảnh chụp kiểm chứng, số test/coverage, và **những gì cố ý không làm**
(khoá DRAFT, blueprint docs, `getLessonGate` không nhận token).

---

## Self-Review

**Phủ hết yêu cầu?**

| Yêu cầu từ phần điều tra | Task |
|---|---|
| Google login đánh rơi `?next=` | 1, 2, 3 |
| Cổng chọn vai trò đánh rơi đích | 4 |
| `AuthGuard` đá về onboarding không mang đích | 4 |
| Người đã đăng nhập mất quyền của token ⇒ 404 | 5, 6, 7, 8, 14 |
| Không có đường tự ghi danh (route đòi lời mời email) | 7 |
| Vai `teacher` không ghi danh được ⇒ vẫn phải xem được | 6, 8 (luật L2) |
| 404 là câu trả lời sai cho link hỏng | 8, 11 |
| `GuestGate` hứa "đăng nhập để lưu tiến độ" mà không giữ được | 12, 13, 14 |
| Chép khung màn hình ba lần | 9 |
| Nguy cơ better-auth ném FORBIDDEN vì `callbackURL` | 1 (test riêng), 3 |
| i18n vi + en | 10 |
| Decision Log + memory | 16 |

**Rủi ro còn mở, đã nêu chứ không giấu:**

1. **Khoá DRAFT + link chia sẻ + người đã đăng nhập** ⇒ trang giải thích, không vào học được.
   Cố ý (L3). Muốn hỗ trợ thì phải thread token vào `getLessonGate` và 5-6 route — một đợt riêng.
2. **Roster của giáo viên phình theo mỗi lần link được chuyển tiếp.** Đó đúng là nghĩa của "Bất kỳ
   ai có link", và bước xác nhận làm người học biết mình đang vào danh sách. Nhưng giáo viên **không
   được báo**. Nếu owner muốn có thông báo cho giáo viên thì đó là việc thêm, chưa nằm trong plan này.
3. **`shareUrl()` ở `api/courses/[id]/share/route.ts:15` dựng URL từ `NEXT_PUBLIC_APP_URL`, còn
   `ShareCourseDialog.tsx:81` dựng từ `window.location.origin`.** Hai nguồn khác nhau ⇒ trong bối
   cảnh nhiều thương hiệu có thể sinh link sai tên miền. **Chưa xác minh** biến này trên máy
   production. Là lỗi riêng, không thuộc đợt này — nêu ra để owner quyết.
4. **`?share=` nằm trong URL nên vào lịch sử trình duyệt và Referer.** Đã đúng như vậy từ D-233;
   đợt này không làm nó tệ hơn, nhưng cũng không sửa.
5. **Chuyển tiến độ khách chỉ ghi `LessonProgress`, KHÔNG tạo `QuizAttempt`.** Nghĩa là thẻ
   "xem lại bài quiz đã làm" (D-220) sẽ trống với các bài chuyển sang. Cố ý: `QuizAttempt.answers`
   cần bản đồ đáp án theo `questionKey` mà tiến độ khách không lưu, nên dựng ra sẽ là dữ liệu bịa.
   Điểm phần trăm vẫn hiện đúng trên thanh tiến độ.
