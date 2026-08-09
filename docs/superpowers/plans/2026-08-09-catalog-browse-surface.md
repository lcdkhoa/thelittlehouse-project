# Bề mặt khám phá catalog — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (repo rule: Inline
> Execution, KHÔNG subagent). Steps dùng checkbox `- [ ]`.

**Goal:** Mega-menu "Khám phá" hiện **toàn bộ** taxonomy (kể cả môn rỗng), mỗi môn và mỗi cấp học có
**trang riêng** (`/courses/category/[slug]`, `/courses/level/[level]`), `/courses` trở thành trang
duyệt thuần không còn bộ lọc, và cụm tiện ích header thẳng hàng.

**Architecture:** Toàn bộ logic **hình thành/đọc URL duyệt** gom vào một module thuần
`src/lib/browse-routes.ts` (client lẫn server dùng chung). Hai route mới chia sẻ **một** helper
server (`src/lib/browse-collection.ts` — nơi duy nhất áp `courseListWhere`) và **một** shell client
(`BrowseCollectionClient`), nên chúng không thành hai bản sao của `courses/page.tsx`. `CourseCard`
được tách khỏi `CoursesIndexClient` (1113 dòng) để cả ba bề mặt dùng chung một thẻ.

**Tech Stack:** Next.js 16 App Router · React 19 · MUI 9 · Prisma 7 · Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-08-09-catalog-browse-surface-design.md`

## Global Constraints

- Không hạ `coverage-baseline.json` / floor `vitest.config.ts`. Ngưỡng feature ~70% code mới (D-234).
- Không dark mode (D-157). Không hardcode màu — chỉ `theme.palette.*` / `var(--lh-*)`.
- Mọi chữ người dùng thấy phải có **cả vi và en** (D-200).
- Reuse component sẵn có; không fork bản gần-giống (CLAUDE.md).
- Test theo **hành vi**, phủ **đủ vai** student / teacher-owner / co-teacher ACCEPTED / admin (D-213).
- Commit tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, **không** `Co-Authored-By`.
- `npx prettier --write` chỉ trên file đã sửa. **Không** `npm run format`.
- `npm test` (repo không có `test:run`). Build đỏ ở `.next/dev/types` ⇒ `rm -rf .next` rồi build lại.

## Dữ kiện đã ĐO trên DB thật (2026-08-09) — đừng đo lại

Chạy bằng script tạm rồi xoá; kết quả:

| Câu hỏi                                    | Kết quả đo được                                                                   |
| ------------------------------------------ | --------------------------------------------------------------------------------- |
| Khoá học nào mang slug `category`/`level`? | **Không có** (`[]`) — rào chắn ở Task 1 là **phòng ngừa**, không phải dọn dẹp     |
| Tổng số `Category`                         | **20**                                                                            |
| Số `Category` đang có ≥1 khoá học          | **7** (`vat-ly, khtn, lich-su, gdkt-pl, lien-mon, tieng-anh, toan`)               |
| Thứ tự nhóm theo `sortOrder`               | `khtn-cong-nghe, khxh-nhan-van, ngoai-ngu, nghe-thuat-the-chat, ky-nang-tich-hop` |
| Thứ tự nhóm theo `group asc` (hiện tại)    | `khtn-cong-nghe, khxh-nhan-van, ky-nang-tich-hop, nghe-thuat-the-chat, ngoai-ngu` |

**Hệ quả cần biết trước:** menu đi từ **7 mục / 4 cột** lên **20 mục / 5 cột** — gấp gần ba. Đây là
thay đổi thị giác lớn nhất của cả đợt; xem lại bằng mắt ở màn hẹp là bắt buộc (Task 12).

## Ranh giới — quyết định trước, không phát hiện lại giữa chừng

1. **Hai route mới bọc `<AuthGuard>`**, y như `/courses` (`courses/page.tsx:222` — "listing stays
   login-only"). Spec §3 bất biến 2 có câu "khách ẩn danh chỉ thấy PUBLIC"; đó là mô tả
   `courseListWhere`, **không** có nghĩa route mở cho khách. Khách bấm vào menu → `AuthGuard` đưa về
   đăng nhập, đúng như bấm bất cứ thứ gì dẫn tới `/courses` hôm nay.
2. **Không có component Breadcrumb riêng** — spec §5.2 nói "dùng lại component breadcrumb (D-148)"
   là **sai**, đã kiểm: thứ tồn tại là `PageHeader` (`src/components/PageHeader/index.tsx`) với prop
   `breadcrumbs?: Crumb[]`, bên trong dùng `ModernBreadcrumb`. Dùng `PageHeader`.
3. **Không dùng `PageContainer`** cho hai route mới. Catalog có shell riêng 1600px (ngoại lệ được
   owner duyệt, `CoursesIndexClient.tsx:236-238`); trang môn/cấp học là bề mặt catalog nên phải khớp
   bề rộng lưới thẻ với `/courses`, không khớp với trang tài liệu.
4. **Không có tiền lệ test async server component** trong repo (đã tìm: 7 file `page.test.tsx`, tất
   cả đều là client page). Vì vậy giá trị test dồn vào **lib thuần** (`browse-routes`,
   `browse-collection`) và **shell client** (`BrowseCollectionClient`); ba file `page.tsx` mới/sửa
   chỉ là dây nối mỏng, **không** viết test riêng cho chúng. Đừng dựng harness mới cho việc này.
5. **Logic redirect tương thích ngược tách thành hàm thuần** `resolveLegacyBrowseRedirect` để test
   được; `page.tsx` chỉ gọi `redirect()` khi hàm trả khác `null`.
6. **Icon môn** trên trang môn đi qua đúng cổng đang dùng ở catalog: `useFeature(FEATURES.SUBJECT_ICON_PACK)`
   giải trên tier **người đang xem** (không có chủ khoá học ở bề mặt này — `CoursesIndexClient.tsx:153-155`,
   `HeaderExploreMenu.tsx:40-42`). Không phát minh cổng mới.

---

## Task 1: Rào chắn slug trùng segment tĩnh

**Files:**

- Modify: `src/lib/validation.ts:92-95`
- Test: `src/lib/validation.test.ts` (đã tồn tại — thêm case)

**Interfaces:**

- Produces: `RESERVED_COURSE_SLUGS` (exported `readonly string[]`) — Task 7/8 không dùng, nhưng test
  và người đọc sau cần tên này.

Đo rồi: hiện **không** có khoá học nào mang hai slug ấy, nên đây là rào phòng ngừa thuần. `slug` ở
`validation.ts:92` chỉ được dùng bởi `courseCreateShape:111` (đã grep), nên thêm refine tại chỗ là
an toàn, không đụng slug của entity khác.

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/lib/validation.test.ts`:

```ts
import { courseCreateSchema, RESERVED_COURSE_SLUGS } from "./validation";

describe("course slug — segment tĩnh bị chiếm", () => {
  it.each(RESERVED_COURSE_SLUGS)(
    "từ chối slug %s vì /courses/<slug> sẽ bị route tĩnh che mất",
    (reserved) => {
      const result = courseCreateSchema.safeParse({
        slug: reserved,
        title: "T",
        excerpt: "E",
      });
      expect(result.success).toBe(false);
    },
  );

  it("vẫn nhận slug thường có chứa từ bị cấm như một phần", () => {
    const result = courseCreateSchema.safeParse({
      slug: "category-theory",
      title: "T",
      excerpt: "E",
    });
    expect(result.success).toBe(true);
  });
});
```

Nếu `courseCreateSchema` không phải tên export thật, mở `src/lib/validation.ts` đọc tên đúng và sửa
import — **không** đoán.

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/lib/validation.test.ts`
Expected: FAIL — `RESERVED_COURSE_SLUGS` chưa tồn tại.

- [ ] **Step 3: Thi hành**

`src/lib/validation.ts`, thay khối `:92-95`:

```ts
/**
 * Slug khoá học KHÔNG được trùng segment tĩnh dưới `/courses/*`: Next.js ưu tiên
 * segment tĩnh hơn `[slug]`, nên một khoá học tên `category` sẽ vĩnh viễn không
 * mở được. Thêm route tĩnh mới dưới /courses ⇒ thêm tên vào đây.
 */
export const RESERVED_COURSE_SLUGS = ["category", "level"] as const;

const slug = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug must be lowercase, hyphen-separated")
  .refine((v) => !(RESERVED_COURSE_SLUGS as readonly string[]).includes(v), {
    message: "errors.course.slugReserved",
  });
```

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run src/lib/validation.test.ts`
Expected: PASS

- [ ] **Step 5: Thêm key i18n lỗi**

`src/i18n/messages/vi.ts` — trong nhánh `errors.course` (nếu chưa có nhánh, đặt cạnh các key lỗi
course sẵn có; grep `errors.course` để tìm chỗ đúng):

```ts
slugReserved: "Đường dẫn này đã được hệ thống giữ chỗ. Hãy chọn đường dẫn khác.",
```

`src/i18n/messages/en.ts` cùng vị trí:

```ts
slugReserved: "This URL is reserved by the system. Please choose another.",
```

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/lib/validation.ts src/lib/validation.test.ts src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/lib/validation.ts src/lib/validation.test.ts src/i18n/messages/vi.ts src/i18n/messages/en.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(courses): reserve category/level as course slugs"
```

---

## Task 2: Module `browse-routes` — slug cấp học, href, redirect cũ

**Files:**

- Create: `src/lib/browse-routes.ts`
- Test: `src/lib/browse-routes.test.ts`

**Interfaces:**

- Consumes: `COURSE_LEVELS` từ `src/lib/validation.ts:101-108`.
- Produces (mọi task sau dùng đúng những tên này):
  - `type CourseLevel = (typeof COURSE_LEVELS)[number]`
  - `levelToSlug(level: CourseLevel): string` — `"TIEU_HOC"` → `"tieu-hoc"`
  - `slugToLevel(slug: string): CourseLevel | null` — `"tieu-hoc"` → `"TIEU_HOC"`, rác → `null`
  - `categoryBrowseHref(slug: string): string` — `"/courses/category/<slug>"`
  - `levelBrowseHref(level: CourseLevel): string` — `"/courses/level/<slug>"`
  - `resolveLegacyBrowseRedirect(p: { category?: string; level?: string }): string | null`

Module **thuần**, không `server-only` — mega-menu (client) và route (server) đều import.

- [ ] **Step 1: Viết test đỏ**

Tạo `src/lib/browse-routes.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { COURSE_LEVELS } from "./validation";
import {
  categoryBrowseHref,
  levelBrowseHref,
  levelToSlug,
  resolveLegacyBrowseRedirect,
  slugToLevel,
} from "./browse-routes";

describe("slug cấp học", () => {
  it.each(COURSE_LEVELS)("khứ hồi %s không mất mát", (level) => {
    expect(slugToLevel(levelToSlug(level))).toBe(level);
  });

  it("sinh slug chữ thường, gạch nối", () => {
    expect(levelToSlug("TIEU_HOC")).toBe("tieu-hoc");
    expect(levelToSlug("NGUOI_DI_LAM")).toBe("nguoi-di-lam");
  });

  it("slug lạ ⇒ null, KHÔNG ném và KHÔNG đoán bừa", () => {
    expect(slugToLevel("khong-co-that")).toBeNull();
    expect(slugToLevel("")).toBeNull();
    expect(slugToLevel("TIEU_HOC")).toBeNull();
  });
});

describe("href duyệt", () => {
  it("môn và cấp học đi hai không gian URL khác nhau", () => {
    expect(categoryBrowseHref("vat-ly")).toBe("/courses/category/vat-ly");
    expect(levelBrowseHref("THPT")).toBe("/courses/level/thpt");
  });
});

describe("chuyển hướng liên kết cũ", () => {
  it("?category= đi tới trang môn", () => {
    expect(resolveLegacyBrowseRedirect({ category: "toan" })).toBe("/courses/category/toan");
  });

  it("?level= đi tới trang cấp học", () => {
    expect(resolveLegacyBrowseRedirect({ level: "THCS" })).toBe("/courses/level/thcs");
  });

  it("có cả hai ⇒ ưu tiên môn (một URL chỉ về được một chỗ)", () => {
    expect(resolveLegacyBrowseRedirect({ category: "toan", level: "THCS" })).toBe(
      "/courses/category/toan",
    );
  });

  it('giá trị "all" của chip cũ KHÔNG phải bộ lọc ⇒ không chuyển hướng', () => {
    expect(resolveLegacyBrowseRedirect({ category: "all" })).toBeNull();
    expect(resolveLegacyBrowseRedirect({ level: "all" })).toBeNull();
  });

  it("cấp học rác ⇒ không chuyển hướng (thà ở /courses còn hơn ném 404)", () => {
    expect(resolveLegacyBrowseRedirect({ level: "KHONG_CO_THAT" })).toBeNull();
  });

  it("không có tham số nào ⇒ null", () => {
    expect(resolveLegacyBrowseRedirect({})).toBeNull();
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/lib/browse-routes.test.ts`
Expected: FAIL — không tìm thấy module.

- [ ] **Step 3: Thi hành**

Tạo `src/lib/browse-routes.ts`:

```ts
import { COURSE_LEVELS } from "./validation";

/**
 * Cách hình thành và đọc URL duyệt catalog — MỘT chỗ duy nhất, dùng chung cho
 * client (mega-menu) lẫn server (route + redirect tương thích ngược).
 *
 * Hai trục TÁCH RIÊNG (đúng như schema): môn (`Category`) và cấp học
 * (`CourseLevel`) đi hai không gian URL khác nhau, không trộn.
 */

export type CourseLevel = (typeof COURSE_LEVELS)[number];

/** `TIEU_HOC` → `tieu-hoc`. Enum là hằng số biên dịch, không cần chuẩn hoá gì thêm. */
export function levelToSlug(level: CourseLevel): string {
  return level.toLowerCase().replace(/_/g, "-");
}

/** Nghịch đảo của `levelToSlug`; slug không thuộc `COURSE_LEVELS` ⇒ `null`. */
export function slugToLevel(slug: string): CourseLevel | null {
  return COURSE_LEVELS.find((level) => levelToSlug(level) === slug) ?? null;
}

export function categoryBrowseHref(slug: string): string {
  return `/courses/category/${slug}`;
}

export function levelBrowseHref(level: CourseLevel): string {
  return `/courses/level/${levelToSlug(level)}`;
}

/**
 * `/courses?category=…` / `?level=…` là hình dạng cũ (trước khi môn có trang
 * riêng). Trả về đích cần `redirect()`, hoặc `null` nếu không có gì phải chuyển.
 *
 * `"all"` là giá trị "bỏ lọc" của hàng chip cũ, KHÔNG phải một bộ lọc — nó không
 * được dẫn đi đâu cả. Cấp học không hợp lệ cũng trả `null`: người dùng ở lại
 * `/courses` còn hơn nhận 404 từ một liên kết cũ.
 */
export function resolveLegacyBrowseRedirect(p: {
  category?: string;
  level?: string;
}): string | null {
  if (p.category && p.category !== "all") return categoryBrowseHref(p.category);
  if (p.level && p.level !== "all") {
    const level = slugToLevel(levelToSlug(p.level as CourseLevel));
    return level ? levelBrowseHref(level) : null;
  }
  return null;
}
```

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run src/lib/browse-routes.test.ts`
Expected: PASS (tất cả)

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/browse-routes.ts src/lib/browse-routes.test.ts
git add src/lib/browse-routes.ts src/lib/browse-routes.test.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(courses): add browse-routes url module"
```

---

## Task 3: Mega-menu hiện toàn bộ taxonomy + sửa thứ tự nhóm

**Files:**

- Modify: `src/lib/nav-categories.ts:59-75`
- Modify: `src/lib/nav-categories.test.ts:39-108` (thay cả khối `describe`)
- Modify: `src/app/layout.tsx:94`
- Modify: `src/app/courses/page.tsx:79` (chỉ `orderBy` — phần gỡ lọc để Task 10)

**Interfaces:**

- Produces: `getNavCategories(): Promise<NavCategoryGroup[]>` — **không còn tham số**. Task nào gọi
  nó phải bỏ đối số.

- [ ] **Step 1: Viết test đỏ**

Trong `src/lib/nav-categories.test.ts`, **thay toàn bộ** `describe("getNavCategories — tầm nhìn theo vai")`
(dòng 39 đến hết file) bằng:

```ts
describe("getNavCategories — taxonomy đầy đủ", () => {
  it("KHÔNG lọc theo khoá học: môn chưa có khoá nào vẫn phải hiện", async () => {
    prismaMock.category.findMany.mockResolvedValue([]);
    await getNavCategories();
    const args = prismaMock.category.findMany.mock.calls[0][0];
    expect(args.where).toBeUndefined();
  });

  it("mọi vai đều thấy CÙNG một taxonomy — menu không còn phụ thuộc người xem", async () => {
    const rows = [row("toan", "khtn-cong-nghe", "Toán học")];
    prismaMock.category.findMany.mockResolvedValue(rows);
    const first = await getNavCategories();
    prismaMock.category.findMany.mockResolvedValue(rows);
    const second = await getNavCategories();
    expect(first).toEqual(second);
    expect(getNavCategories.length).toBe(0);
  });

  it("sắp theo sortOrder một mình — `group asc` sẽ ĐÈ mất thứ tự nhóm của seed", async () => {
    prismaMock.category.findMany.mockResolvedValue([]);
    await getNavCategories();
    expect(prismaMock.category.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ sortOrder: "asc" }] }),
    );
  });

  it("giữ thứ tự nhóm của seed (Ngoại ngữ TRƯỚC Nghệ thuật TRƯỚC Kỹ năng)", async () => {
    prismaMock.category.findMany.mockResolvedValue([
      row("toan", "khtn-cong-nghe", "Toán học"),
      row("tieng-anh", "ngoai-ngu", "Tiếng Anh"),
      row("am-nhac", "nghe-thuat-the-chat", "Âm nhạc"),
      row("lien-mon", "ky-nang-tich-hop", "Chuyên đề liên môn"),
    ]);
    const out = await getNavCategories();
    expect(out.map((g) => g.group)).toEqual([
      "khtn-cong-nghe",
      "ngoai-ngu",
      "nghe-thuat-the-chat",
      "ky-nang-tich-hop",
    ]);
  });

  it("trả về đã gom nhóm", async () => {
    prismaMock.category.findMany.mockResolvedValue([row("toan", "khtn-cong-nghe", "Toán học")]);
    await expect(getNavCategories()).resolves.toEqual([
      {
        group: "khtn-cong-nghe",
        groupName: { en: "khtn-cong-nghe", vi: "khtn-cong-nghe" },
        items: [{ slug: "toan", name: { en: "toan", vi: "Toán học" }, icon: null }],
      },
    ]);
  });

  it("mang khoá icon của môn xuống client (D-362)", async () => {
    prismaMock.category.findMany.mockResolvedValue([
      { ...row("hoa-hoc", "khtn-cong-nghe", "Hoá học"), icon: "flask" },
    ]);
    const out = await getNavCategories();
    expect(out[0].items[0].icon).toBe("flask");
  });

  it("cột icon còn trống ⇒ null, không phải undefined chui xuống component", async () => {
    prismaMock.category.findMany.mockResolvedValue([row("toan", "khtn-cong-nghe", "Toán học")]);
    const out = await getNavCategories();
    expect(out[0].items[0].icon).toBeNull();
  });

  it("query CÓ chọn cột icon — thiếu nó thì icon luôn null mà không ai báo lỗi", async () => {
    prismaMock.category.findMany.mockResolvedValue([]);
    await getNavCategories();
    const args = prismaMock.category.findMany.mock.calls[0][0];
    expect(args.select).toHaveProperty("icon", true);
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/lib/nav-categories.test.ts`
Expected: FAIL — `args.where` vẫn có, `orderBy` vẫn hai khoá.

- [ ] **Step 3: Thi hành `nav-categories.ts`**

Thay khối `:59-75` (cả doc comment — nó đang phát biểu đúng bất biến vừa bị đảo):

```ts
/**
 * TOÀN BỘ taxonomy môn học cho mega-menu — **không lọc theo người xem**.
 *
 * Trước 2026-08-09 hàm này lọc `courses: { some: courseListWhere(user) }` để menu
 * không dẫn tới trang lọc rỗng. Môn học giờ có TRANG RIÊNG với empty state gọi
 * đúng tên môn, nên "rỗng" là một đích hợp lệ, và menu là **tuyên bố về phạm vi**
 * của nền tảng chứ không phải bản kiểm kê tồn kho.
 *
 * Hệ quả kèm theo: kết quả độc lập với người xem ⇒ cache được (chưa làm, cố ý).
 * Và nó rò ÍT hơn bản cũ: taxonomy là seed cố định, không nói gì về khoá học nào
 * tồn tại — trong khi bản lọc cũ có tiết lộ "tồn tại một khoá X xem được".
 *
 * `orderBy` CHỈ theo `sortOrder`: seed gán `sortOrder = gi * 100 + ii`
 * (`prisma/seed-content/categories.ts:88`), tức đã mã hoá sẵn thứ tự nhóm thành
 * các khối liền nhau. Thêm `{ group: "asc" }` vào là ĐÈ thứ tự ấy bằng thứ tự
 * chữ cái của slug nhóm — chính là bug đẩy "Ngoại ngữ" xuống sau "Kỹ năng".
 */
export async function getNavCategories(): Promise<NavCategoryGroup[]> {
  const rows = await prisma.category.findMany({
    select: { slug: true, name: true, group: true, groupName: true, icon: true },
    orderBy: [{ sortOrder: "asc" }],
  });
  return groupNavCategories(rows);
}
```

Xoá import `courseListWhere` (dòng 3) và type `NavViewer` (dòng 31) — cả hai hết chỗ dùng. Chạy
`npx tsc --noEmit` hoặc để lint bắt nếu còn sót.

- [ ] **Step 4: Sửa hai nơi gọi**

`src/app/layout.tsx:94` — `getNavCategories(user)` → `getNavCategories()`.
Sửa luôn câu chữ comment `:83-90` chỗ nói ba thứ "chỉ phụ thuộc `user`" (giờ chỉ còn hai).

`src/app/courses/page.tsx:79` — `orderBy: [{ group: "asc" }, { sortOrder: "asc" }]` →
`orderBy: [{ sortOrder: "asc" }]`, để rail nhóm ở `/courses` không lệch thứ tự với menu.

- [ ] **Step 5: Chạy để thấy XANH**

Run: `npx vitest run src/lib/nav-categories.test.ts src/components/Header src/app/courses/components/CoursesIndexClient.test.tsx`
Expected: PASS. Nếu `Header/index.test.tsx` đỏ vì truyền `user` vào `getNavCategories`, sửa theo.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/lib/nav-categories.ts src/lib/nav-categories.test.ts src/app/layout.tsx src/app/courses/page.tsx
git add src/lib/nav-categories.ts src/lib/nav-categories.test.ts src/app/layout.tsx src/app/courses/page.tsx
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(nav): show the full subject taxonomy in the explore menu"
```

---

## Task 4: Tách `CourseCard` ra khỏi `CoursesIndexClient`

**Files:**

- Create: `src/app/courses/components/CourseCard.tsx`
- Modify: `src/app/courses/components/CoursesIndexClient.tsx` (xoá `:729`→hết định nghĩa `CourseCard`,
  xoá các `interface Client*` đã chuyển đi, thêm import)

**Interfaces:**

- Produces:
  - `export default function CourseCard(props: CourseCardProps)`
  - `export interface CourseCardProps { course: ClientCourse; progress: { total: number; completed: number; percent: number }; levelLabel: (lvl: string) => string; favorited?: boolean; canFavorite?: boolean }`
  - `export type { ClientCourse, ClientCategory, ClientModule, ClientCourseOwner, ClientEnrollment, ClientCourseCategory }`

Đây là **di chuyển thuần, không đổi hành vi**. `CoursesIndexClient` đang 1113 dòng; ba bề mặt cần
cùng một thẻ nên nó phải ra ngoài.

- [ ] **Step 1: Di chuyển**

Cắt từ `CoursesIndexClient.tsx` sang file mới `CourseCard.tsx`:

- các `interface ClientModule / ClientCourseOwner / ClientEnrollment / ClientCourseCategory / ClientCategory / ClientCourse` (`:39-94`) — **export** tất cả;
- toàn bộ `function CourseCard(...)` từ `:729` tới hết định nghĩa của nó (đọc tới dấu đóng, khoảng `:1113`) — đổi thành `export default function CourseCard`;
- mọi import mà riêng `CourseCard` cần (`ModernChip`, `ModernFavoriteButton`, `resolveLocale`, `useLocale`, `useTranslation`, icon…). File mới mở đầu bằng `"use client";`.

`CoursesIndexClient.tsx` thêm:

```ts
import CourseCard, { type ClientCategory, type ClientCourse } from "./CourseCard";
```

(và các type khác nếu còn dùng tới — `ClientActiveCourse`/`ClientActiveEnrollment` **ở lại**
`CoursesIndexClient` vì chỉ hero dùng; nhưng `ClientActiveCourse` tham chiếu `ClientModule` và
`ClientCourseCategory` nên phải import chúng về.)

- [ ] **Step 2: Chạy test hiện có để chứng minh KHÔNG đổi hành vi**

Run: `npx vitest run src/app/courses/components/CoursesIndexClient.test.tsx`
Expected: PASS y như trước khi tách. Đỏ ở đây = tách sai, không phải test sai.

- [ ] **Step 3: Kiểm kiểu**

Run: `npx tsc --noEmit`
Expected: không lỗi mới. (Nếu output nhiễu vì `.next/dev/types` cũ — D-200 — chạy `rm -rf .next` rồi lặp lại.)

- [ ] **Step 4: Commit**

```bash
npx prettier --write src/app/courses/components/CourseCard.tsx src/app/courses/components/CoursesIndexClient.tsx
git add src/app/courses/components/CourseCard.tsx src/app/courses/components/CoursesIndexClient.tsx
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "refactor(courses): extract CourseCard into its own module"
```

---

## Task 5: Helper server `getBrowseCollection`

**Files:**

- Create: `src/lib/browse-collection.ts`
- Test: `src/lib/browse-collection.test.ts`

**Interfaces:**

- Consumes: `courseListWhere` (`src/utils/get-course.ts:29`).
- Produces:
  - `type BrowseViewer = { id: string; email: string; role: string } | null`
  - `type BrowseCollection = { courses: unknown[]; completedLessonIds: string[]; favoritedCourseIds: string[] }`
  - `async function getBrowseCollection(user: BrowseViewer, extraWhere: Prisma.CourseWhereInput): Promise<BrowseCollection>`

**Đây là chỗ chịu trách nhiệm bảo mật của cả đợt** (spec §3 bất biến 2). Test phủ đủ 4 vai ở đây,
không phủ ở `page.tsx`.

- [ ] **Step 1: Viết test đỏ**

Tạo `src/lib/browse-collection.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { getBrowseCollection } from "./browse-collection";

const STUDENT = { id: "s1", email: "s@x.vn", role: "student" };
const TEACHER = { id: "t1", email: "t@x.vn", role: "teacher" };
const COTEACHER = { id: "c1", email: "c@x.vn", role: "teacher" };
const ADMIN = { id: "a1", email: "a@x.vn", role: "admin" };

/** `AND` mà route truyền xuống Prisma ở lần gọi course.findMany đầu tiên. */
function whereAnd() {
  return prismaMock.course.findMany.mock.calls[0][0].where.AND;
}

beforeEach(() => {
  resetPrismaMock();
  prismaMock.course.findMany.mockResolvedValue([]);
  prismaMock.lessonProgress.findMany.mockResolvedValue([]);
  prismaMock.courseFavorite.findMany.mockResolvedValue([]);
});

describe("getBrowseCollection — tầm nhìn theo vai", () => {
  it("khách chưa đăng nhập: chỉ PUBLIC", async () => {
    await getBrowseCollection(null, { category: { slug: "toan" } });
    expect(whereAnd()).toContainEqual({ visibility: "PUBLIC" });
  });

  it.each([
    ["student", STUDENT],
    ["teacher-owner", TEACHER],
    ["co-teacher", COTEACHER],
  ])("%s: ủy quyền luật tầm nhìn cho courseListWhere, không viết lại tay", async (_n, viewer) => {
    await getBrowseCollection(viewer, { category: { slug: "toan" } });
    expect(whereAnd()[0].OR).toEqual([
      { visibility: "PUBLIC" },
      { ownerId: viewer.id },
      { visibility: { not: "DRAFT" }, enrollments: { some: { userId: viewer.id } } },
      { visibility: "PRIVATE", invites: { some: { email: viewer.email } } },
    ]);
  });

  it("admin: không bị thu hẹp tầm nhìn", async () => {
    await getBrowseCollection(ADMIN, { category: { slug: "toan" } });
    expect(whereAnd()[0]).toEqual({});
  });

  it("vị từ của trang LUÔN nằm cạnh vị từ tầm nhìn, không thay thế nó", async () => {
    await getBrowseCollection(STUDENT, { level: "THPT" });
    expect(whereAnd()).toHaveLength(2);
    expect(whereAnd()[1]).toEqual({ level: "THPT" });
  });
});

describe("getBrowseCollection — dữ liệu kèm theo", () => {
  it("khách chưa đăng nhập: không hỏi tiến độ và không hỏi yêu thích", async () => {
    await getBrowseCollection(null, {});
    expect(prismaMock.lessonProgress.findMany).not.toHaveBeenCalled();
    expect(prismaMock.courseFavorite.findMany).not.toHaveBeenCalled();
  });

  it("đã đăng nhập: trả id bài đã xong và id khoá đã thích", async () => {
    prismaMock.lessonProgress.findMany.mockResolvedValue([{ lessonId: "l1" }]);
    prismaMock.courseFavorite.findMany.mockResolvedValue([{ courseId: "c9" }]);
    const out = await getBrowseCollection(STUDENT, {});
    expect(out.completedLessonIds).toEqual(["l1"]);
    expect(out.favoritedCourseIds).toEqual(["c9"]);
  });

  it("chỉ đếm bài COMPLETED của CHÍNH người đang xem", async () => {
    await getBrowseCollection(STUDENT, {});
    expect(prismaMock.lessonProgress.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: "s1", status: "COMPLETED" } }),
    );
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/lib/browse-collection.test.ts`
Expected: FAIL — không tìm thấy module.

- [ ] **Step 3: Thi hành**

Tạo `src/lib/browse-collection.ts`:

```ts
import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { courseListWhere } from "@/utils/get-course";

/**
 * Dữ liệu cho một bề mặt duyệt catalog đã thu hẹp (trang môn, trang cấp học).
 *
 * `courseListWhere(user)` LUÔN là vị từ thứ nhất và `extraWhere` đứng CẠNH nó
 * trong `AND` — không bao giờ thay thế. Viết tay một `where` khác ở route là
 * đường rò `DRAFT`/`PRIVATE`; mọi bề mặt duyệt phải đi qua đây.
 *
 * Cột chọn khớp `/courses` (`courses/page.tsx:101-146`) vì cùng render `CourseCard`.
 */

export type BrowseViewer = { id: string; email: string; role: string } | null;

export type BrowseCollection = {
  courses: unknown[];
  completedLessonIds: string[];
  favoritedCourseIds: string[];
};

export async function getBrowseCollection(
  user: BrowseViewer,
  extraWhere: Prisma.CourseWhereInput,
): Promise<BrowseCollection> {
  const courses = await prisma.course.findMany({
    where: { AND: [courseListWhere(user), extraWhere] },
    select: {
      id: true,
      slug: true,
      title: true,
      excerpt: true,
      coverImage: true,
      coverPosition: true,
      category: { select: { slug: true, name: true } },
      level: true,
      tags: true,
      accentKey: true,
      visibility: true,
      sortOrder: true,
      createdAt: true,
      updatedAt: true,
      owner: { select: { name: true, image: true } },
      modules: {
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          lessons: {
            orderBy: { sortOrder: "asc" },
            select: { id: true, estimatedMinutes: true, optional: true },
          },
        },
      },
      enrollments: user
        ? { where: { userId: user.id }, select: { id: true, enrolledAt: true, lastLessonId: true } }
        : false,
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });

  const completedLessonIds = user
    ? (
        await prisma.lessonProgress.findMany({
          where: { userId: user.id, status: "COMPLETED" },
          select: { lessonId: true },
        })
      ).map((r) => r.lessonId)
    : [];

  const favoritedCourseIds = user
    ? (
        await prisma.courseFavorite.findMany({
          where: { userId: user.id },
          select: { courseId: true },
        })
      ).map((f) => f.courseId)
    : [];

  // Date → string cho ranh giới server→client, giống `/courses` (page.tsx:213).
  return {
    courses: JSON.parse(JSON.stringify(courses)),
    completedLessonIds,
    favoritedCourseIds,
  };
}
```

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run src/lib/browse-collection.test.ts`
Expected: PASS. Nếu `prismaMock` chưa có `courseFavorite`/`lessonProgress`, mở `test/prisma-mock.ts`
thêm model vào mock (đừng mock cục bộ trong file test).

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/browse-collection.ts src/lib/browse-collection.test.ts
git add src/lib/browse-collection.ts src/lib/browse-collection.test.ts test/prisma-mock.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(courses): add shared browse collection query"
```

---

## Task 6: Shell client `BrowseCollectionClient`

**Files:**

- Create: `src/app/courses/components/BrowseCollectionClient.tsx`
- Test: `src/app/courses/components/BrowseCollectionClient.test.tsx`
- Modify: `src/i18n/messages/vi.ts` + `en.ts` (nhánh `courses.browse`)

**Interfaces:**

- Consumes: `CourseCard` + `ClientCourse` (Task 4), `PageHeader` + `Crumb` (`src/components/PageHeader`).
- Produces:

```ts
export interface BrowseCollectionClientProps {
  eyebrow: string;
  title: string;
  emptyDescription: string;
  iconSlug?: string | null;
  iconKey?: string | null;
  courses: ClientCourse[];
  completedLessonIds: string[];
  favoritedCourseIds: string[];
  isSignedIn: boolean;
}
```

- [ ] **Step 1: Thêm key i18n**

`src/i18n/messages/vi.ts`, ngay sau nhánh `courses.index` (đóng ở `:1135`):

```ts
browse: {
  emptyCategory: "Chưa có khóa học nào trong lĩnh vực này. Hãy khám phá các lĩnh vực khác.",
  emptyLevel: "Chưa có khóa học nào cho cấp học này. Hãy khám phá các cấp học khác.",
  browseAll: "Xem tất cả khóa học",
},
```

`src/i18n/messages/en.ts`, cùng vị trí:

```ts
browse: {
  emptyCategory: "No courses in this subject yet. Explore the other subjects.",
  emptyLevel: "No courses for this level yet. Explore the other levels.",
  browseAll: "Browse all courses",
},
```

- [ ] **Step 2: Viết test đỏ**

Tạo `src/app/courses/components/BrowseCollectionClient.test.tsx`:

```tsx
import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import BrowseCollectionClient from "./BrowseCollectionClient";

vi.mock("@/contexts/EntitlementContext", () => ({
  useFeature: () => ({ allowed: false, requiredPlan: null }),
}));

vi.mock("@/components/ModernFavoriteButton", () => ({
  default: ({ courseId }: { courseId: string }) => (
    <button aria-label={`favorite-${courseId}`}>fav</button>
  ),
}));

function course(overrides: Record<string, unknown> = {}) {
  return {
    id: "c1",
    slug: "course-1",
    title: "Course One",
    excerpt: "An excerpt",
    coverImage: null,
    coverPosition: null,
    category: null,
    level: "MOI_CAP",
    tags: [],
    accentKey: null,
    visibility: "PUBLIC",
    sortOrder: 0,
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
    owner: null,
    modules: [{ id: "m1", lessons: [{ id: "l1", estimatedMinutes: 10 }] }],
    enrollments: [],
    ...overrides,
  };
}

const baseProps = {
  eyebrow: "Natural Sciences",
  title: "Physics",
  emptyDescription: "Nothing here yet.",
  courses: [course()],
  completedLessonIds: [],
  favoritedCourseIds: [],
  isSignedIn: false,
};

describe("BrowseCollectionClient", () => {
  it("hiện tiêu đề bộ sưu tập và số khoá học", () => {
    renderWithProviders(<BrowseCollectionClient {...baseProps} />);
    expect(screen.getByRole("heading", { name: "Physics" })).toBeInTheDocument();
    expect(screen.getByText("Course One")).toBeInTheDocument();
  });

  it("bộ sưu tập RỖNG vẫn dựng trang với tiêu đề — không phải màn hình trắng", () => {
    renderWithProviders(<BrowseCollectionClient {...baseProps} courses={[]} />);
    expect(screen.getByRole("heading", { name: "Physics" })).toBeInTheDocument();
    expect(screen.getByText("Nothing here yet.")).toBeInTheDocument();
  });

  it("rỗng ⇒ có lối thoát về danh mục, không để người dùng mắc kẹt", () => {
    renderWithProviders(<BrowseCollectionClient {...baseProps} courses={[]} />);
    const cta = screen.getByRole("link", { name: /browse all courses/i });
    expect(cta).toHaveAttribute("href", "/courses");
  });

  it("luôn có đường quay lại danh mục trên breadcrumb", () => {
    renderWithProviders(<BrowseCollectionClient {...baseProps} />);
    const crumbs = screen.getAllByRole("link").filter((a) => a.getAttribute("href") === "/courses");
    expect(crumbs.length).toBeGreaterThan(0);
  });

  it("khách chưa đăng nhập KHÔNG thấy nút yêu thích", () => {
    renderWithProviders(<BrowseCollectionClient {...baseProps} isSignedIn={false} />);
    expect(screen.queryByLabelText("favorite-c1")).not.toBeInTheDocument();
  });

  it("đã đăng nhập THÌ thấy nút yêu thích", () => {
    renderWithProviders(<BrowseCollectionClient {...baseProps} isSignedIn />);
    expect(screen.getByLabelText("favorite-c1")).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Chạy để thấy ĐỎ**

Run: `npx vitest run src/app/courses/components/BrowseCollectionClient.test.tsx`
Expected: FAIL — chưa có module.

- [ ] **Step 4: Thi hành**

Tạo `src/app/courses/components/BrowseCollectionClient.tsx`:

```tsx
"use client";

import { Box, Stack, Typography } from "@mui/material";
import Link from "next/link";
import * as React from "react";
import ModernButton from "@/components/ModernButton";
import ModernEmptyState from "@/components/ModernEmptyState";
import PageHeader, { type Crumb } from "@/components/PageHeader";
import { GraduationCapIcon } from "@/components/icons";
import { subjectIcon } from "@/components/icons/subjectIcons";
import { FEATURES } from "@/configs/features";
import { useFeature } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { computeCourseProgress } from "@/utils/course-progress";
import CourseCard, { type ClientCourse } from "./CourseCard";

/**
 * Shell dùng chung cho các bề mặt duyệt đã thu hẹp: trang môn và trang cấp học.
 *
 * Bộ sưu tập RỖNG vẫn dựng đủ trang (tiêu đề + empty state gọi đúng tên) chứ
 * không 404 — đó là toàn bộ lý do mega-menu được phép hiện môn chưa có khoá nào.
 *
 * Giữ shell 1600px của catalog (ngoại lệ owner duyệt, `CoursesIndexClient.tsx:236`)
 * để lưới thẻ khớp bề rộng với `/courses`, không dùng `PageContainer`.
 */
export interface BrowseCollectionClientProps {
  eyebrow: string;
  title: string;
  emptyDescription: string;
  iconSlug?: string | null;
  iconKey?: string | null;
  courses: ClientCourse[];
  completedLessonIds: string[];
  favoritedCourseIds: string[];
  isSignedIn: boolean;
}

export default function BrowseCollectionClient({
  eyebrow,
  title,
  emptyDescription,
  iconSlug = null,
  iconKey = null,
  courses,
  completedLessonIds,
  favoritedCourseIds,
  isSignedIn,
}: BrowseCollectionClientProps) {
  const { t } = useTranslation();
  // Bộ icon môn (D-362) là tính năng có phí. Bề mặt catalog không có chủ khoá học
  // nào để giải cổng ⇒ giải trên tier của CHÍNH người đang xem.
  const { allowed: showSubjectIcons } = useFeature(FEATURES.SUBJECT_ICON_PACK);

  const completedSet = React.useMemo(() => new Set(completedLessonIds), [completedLessonIds]);
  const favoritedSet = React.useMemo(() => new Set(favoritedCourseIds), [favoritedCourseIds]);
  const levelLabel = (lvl: string) => t(`courses.index.levels.${lvl}`);

  const crumbs: Crumb[] = [{ label: t("courses.index.title"), href: "/courses" }, { label: title }];

  const Icon = showSubjectIcons && iconSlug ? subjectIcon(iconSlug, iconKey) : null;

  return (
    <Box sx={{ maxWidth: 1600, mx: "auto", px: { xs: 2, md: 6 }, py: 4 }}>
      <PageHeader
        breadcrumbs={crumbs}
        eyebrow={eyebrow}
        title={title}
        subtitle={t("courses.index.groupCount", { n: courses.length })}
      />

      {Icon ? (
        <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 2, mt: -2 }}>
          <Icon size={20} sx={{ opacity: 0.75 }} />
          <Typography variant="caption" color="text.secondary">
            {title}
          </Typography>
        </Stack>
      ) : null}

      {courses.length === 0 ? (
        <ModernEmptyState
          icon={<GraduationCapIcon />}
          description={emptyDescription}
          action={
            <ModernButton component={Link} href="/courses" buttonVariant="secondary">
              {t("courses.browse.browseAll")}
            </ModernButton>
          }
        />
      ) : (
        <Box
          sx={{
            display: "grid",
            gap: 3.5,
            gridTemplateColumns: {
              xs: "1fr",
              sm: "1fr 1fr",
              md: "1fr 1fr 1fr",
              lg: "1fr 1fr 1fr 1fr",
            },
          }}
        >
          {courses.map((course) => (
            <Box key={course.id}>
              <CourseCard
                course={course}
                progress={computeCourseProgress(course.modules, completedSet)}
                levelLabel={levelLabel}
                favorited={favoritedSet.has(course.id)}
                canFavorite={isSignedIn}
              />
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
}
```

Nếu `ModernButton` / `GraduationCapIcon` / `subjectIcon` không nằm ở đúng đường dẫn trên, copy import
từ `CoursesIndexClient.tsx` (nó dùng cả ba) — **đừng đoán**.

- [ ] **Step 5: Chạy để thấy XANH**

Run: `npx vitest run src/app/courses/components/BrowseCollectionClient.test.tsx`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/app/courses/components/BrowseCollectionClient.tsx src/app/courses/components/BrowseCollectionClient.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/courses/components/BrowseCollectionClient.tsx src/app/courses/components/BrowseCollectionClient.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(courses): add shared browse collection shell"
```

---

## Task 7: Route `/courses/category/[slug]`

**Files:**

- Create: `src/app/courses/category/[slug]/page.tsx`

**Interfaces:**

- Consumes: `getBrowseCollection` (Task 5), `BrowseCollectionClient` (Task 6), `getLocale`
  (`src/i18n/server.ts:12`), `pageTitleFromLabel` (`src/lib/page-metadata.ts:17`).

Không có test riêng — xem Ranh giới #4. Hành vi đã được phủ ở Task 5 (tầm nhìn 4 vai) và Task 6
(rỗng / đầy / favorite).

- [ ] **Step 1: Thi hành**

```tsx
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AuthGuard from "@/components/AuthGuard";
import { getCurrentUser } from "@/lib/auth";
import { getBrowseCollection } from "@/lib/browse-collection";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import { getLocale } from "@/i18n/server";
import { getT } from "@/i18n/server";
import { resolveLocale } from "@/utils/resolve-locale";
import BrowseCollectionClient from "../../components/BrowseCollectionClient";
import type { ClientCourse } from "../../components/CourseCard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;

async function findCategory(slug: string) {
  return prisma.category.findUnique({
    where: { slug },
    select: { slug: true, name: true, groupName: true, icon: true },
  });
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const category = await findCategory(slug);
  if (!category) return pageTitleFromLabel("", "courses.index.title");
  return pageTitleFromLabel(resolveLocale(category.name, await getLocale()), "courses.index.title");
}

export default async function CategoryBrowsePage({ params }: { params: Params }) {
  const { slug } = await params;
  const category = await findCategory(slug);
  // Môn KHÔNG tồn tại ⇒ 404. Môn tồn tại nhưng rỗng ⇒ trang vẫn dựng (spec §3.1).
  if (!category) notFound();

  const [user, locale, t] = await Promise.all([getCurrentUser(), getLocale(), getT()]);
  const { courses, completedLessonIds, favoritedCourseIds } = await getBrowseCollection(user, {
    category: { slug },
  });

  return (
    <AuthGuard>
      <BrowseCollectionClient
        eyebrow={resolveLocale(category.groupName, locale)}
        title={resolveLocale(category.name, locale)}
        emptyDescription={t("courses.browse.emptyCategory")}
        iconSlug={category.slug}
        iconKey={category.icon}
        courses={courses as ClientCourse[]}
        completedLessonIds={completedLessonIds}
        favoritedCourseIds={favoritedCourseIds}
        isSignedIn={!!user}
      />
    </AuthGuard>
  );
}
```

Gộp hai import từ `@/i18n/server` thành một dòng khi prettier/lint kêu.

- [ ] **Step 2: Kiểm bằng build**

Run: `npx tsc --noEmit`
Expected: không lỗi mới.

- [ ] **Step 3: Kiểm tay trên dev server**

Chạy `npm run dev`, mở:

- `/courses/category/toan` → phải thấy khoá Toán (đo được: `toan` có khoá học);
- `/courses/category/hoa-hoc` → **rỗng nhưng vẫn có tiêu đề "Hóa học"** + CTA, KHÔNG 404;
- `/courses/category/khong-co-that` → 404.

- [ ] **Step 4: Commit**

```bash
npx prettier --write "src/app/courses/category/[slug]/page.tsx"
git add "src/app/courses/category/[slug]/page.tsx"
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(courses): add per-subject browse page"
```

---

## Task 8: Route `/courses/level/[level]`

**Files:**

- Create: `src/app/courses/level/[level]/page.tsx`

**Interfaces:**

- Consumes: `slugToLevel` (Task 2), `getBrowseCollection` (Task 5), `BrowseCollectionClient` (Task 6).

- [ ] **Step 1: Thi hành**

```tsx
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AuthGuard from "@/components/AuthGuard";
import { getT } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { getBrowseCollection } from "@/lib/browse-collection";
import { slugToLevel } from "@/lib/browse-routes";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import BrowseCollectionClient from "../../components/BrowseCollectionClient";
import type { ClientCourse } from "../../components/CourseCard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = Promise<{ level: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { level: raw } = await params;
  const level = slugToLevel(raw);
  if (!level) return pageTitleFromLabel("", "courses.index.title");
  const t = await getT();
  return pageTitleFromLabel(t(`courses.index.levels.${level}`), "courses.index.title");
}

export default async function LevelBrowsePage({ params }: { params: Params }) {
  const { level: raw } = await params;
  const level = slugToLevel(raw);
  // Cấp học là enum đóng: slug lạ KHÔNG có trang, khác hẳn môn rỗng (vẫn có trang).
  if (!level) notFound();

  const [user, t] = await Promise.all([getCurrentUser(), getT()]);
  const { courses, completedLessonIds, favoritedCourseIds } = await getBrowseCollection(user, {
    level,
  });

  return (
    <AuthGuard>
      <BrowseCollectionClient
        eyebrow={t("header.byLevel")}
        title={t(`courses.index.levels.${level}`)}
        emptyDescription={t("courses.browse.emptyLevel")}
        courses={courses as ClientCourse[]}
        completedLessonIds={completedLessonIds}
        favoritedCourseIds={favoritedCourseIds}
        isSignedIn={!!user}
      />
    </AuthGuard>
  );
}
```

`{ level }` truyền vào `getBrowseCollection` là enum `CourseLevel`; nếu Prisma kêu kiểu, ép
`level as Prisma.EnumCourseLevelFilter["equals"]` giống `courses/page.tsx:59` đang làm.

- [ ] **Step 2: Kiểm bằng build**

Run: `npx tsc --noEmit`
Expected: không lỗi mới.

- [ ] **Step 3: Kiểm tay**

- `/courses/level/thpt` → khoá THPT (đo được: có khoá ở THPT);
- `/courses/level/dai-hoc` → rỗng nhưng có tiêu đề;
- `/courses/level/khong-co-that` → 404.

- [ ] **Step 4: Commit**

```bash
npx prettier --write "src/app/courses/level/[level]/page.tsx"
git add "src/app/courses/level/[level]/page.tsx"
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(courses): add per-level browse page"
```

---

## Task 9: Trỏ mọi liên kết duyệt sang route mới

**Files:**

- Modify: `src/components/Header/components/HeaderExploreMenu.tsx:160,223`
- Modify: `src/components/Header/components/HeaderMobileNav.tsx:79,97`
- Modify: `src/app/courses/components/overview/CourseOverview.tsx`
- Modify: `src/app/courses/components/overview/SeriesCoursesTab.tsx`
- Modify: `src/app/instructor/components/InstructorProfileClient.tsx`
- Test: `src/components/Header/components/HeaderExploreMenu.test.tsx`, `HeaderMobileNav.test.tsx`

**Interfaces:**

- Consumes: `categoryBrowseHref`, `levelBrowseHref` (Task 2).

- [ ] **Step 1: Viết test đỏ**

Thêm vào `HeaderExploreMenu.test.tsx` (điều chỉnh helper render theo file sẵn có):

```tsx
it("môn trỏ tới TRANG môn, không phải /courses lọc theo query", () => {
  // …render menu ở trạng thái open với một group chứa item slug "vat-ly"…
  expect(screen.getByRole("link", { name: /vật lý|physics/i })).toHaveAttribute(
    "href",
    "/courses/category/vat-ly",
  );
});

it("chip cấp học trỏ tới TRANG cấp học", () => {
  expect(
    screen.getByRole("link", { name: /trung học phổ thông|upper secondary/i }),
  ).toHaveAttribute("href", "/courses/level/thpt");
});
```

Thêm test tương ứng vào `HeaderMobileNav.test.tsx`.

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/components/Header/components/HeaderExploreMenu.test.tsx src/components/Header/components/HeaderMobileNav.test.tsx`
Expected: FAIL — href vẫn là `/courses?category=…`.

- [ ] **Step 3: Thi hành**

`HeaderExploreMenu.tsx`: thêm `import { categoryBrowseHref, levelBrowseHref } from "@/lib/browse-routes";`

- `:160` `href={`/courses?category=${item.slug}`}` → `href={categoryBrowseHref(item.slug)}`
- `:223` `href={`/courses?level=${level}`}` → `href={levelBrowseHref(level)}`

`HeaderMobileNav.tsx`: cùng hai thay đổi ở `:79` và `:97`.

Ba file còn lại: grep `?category=` trong từng file và thay bằng `categoryBrowseHref(...)`. Nếu chỗ
nào ghép thêm tham số khác (ví dụ `?category=x&q=y`), **dừng lại và báo owner** — route mới không
mang `q`, và im lặng bỏ mất tham số là mất chức năng.

- [ ] **Step 4: Chạy để thấy XANH**

Run: `npx vitest run src/components/Header`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/components/Header/components/HeaderExploreMenu.tsx src/components/Header/components/HeaderMobileNav.tsx src/components/Header/components/HeaderExploreMenu.test.tsx src/components/Header/components/HeaderMobileNav.test.tsx src/app/courses/components/overview/CourseOverview.tsx src/app/courses/components/overview/SeriesCoursesTab.tsx src/app/instructor/components/InstructorProfileClient.tsx
git add -A
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(courses): point browse links at the new subject/level pages"
```

---

## Task 10: `/courses` thành trang duyệt thuần

**Files:**

- Modify: `src/app/courses/page.tsx` (redirect, bỏ where lọc, bỏ facet `levels`, bỏ props)
- Modify: `src/app/courses/components/CoursesIndexClient.tsx` (bỏ chip, bỏ props, bỏ input ẩn)
- Modify: `src/app/courses/components/CoursesIndexClient.test.tsx`

- [ ] **Step 1: Sửa test cho hành vi mới (ĐỎ trước)**

Trong `CoursesIndexClient.test.tsx`: bỏ `categoryFilter`/`levelFilter`/`levels` khỏi `baseProps`, xoá
các assert chip ở `:53, :164, :210, :268-269, :654` (đọc từng chỗ, đừng xoá theo số dòng mù). Thêm:

```tsx
it("KHÔNG còn hàng chip lọc lĩnh vực / cấp độ", () => {
  renderWithProviders(<CoursesIndexClient {...baseProps} categories={[cat("toan")]} />);
  expect(screen.queryByText("Tất cả")).not.toBeInTheDocument();
  expect(screen.queryByText(/^Cấp độ/)).not.toBeInTheDocument();
});

it("vẫn giữ chip Yêu thích cho người đã đăng nhập", () => {
  renderWithProviders(<CoursesIndexClient {...baseProps} isSignedIn />);
  expect(screen.getByText(/favorite|yêu thích/i)).toBeInTheDocument();
});

it("rail theo nhóm vẫn dựng — categories KHÔNG được xoá cùng đám chip", () => {
  // …hai nhóm, mỗi nhóm một khoá ⇒ thấy tiêu đề nhóm…
});

it("thẻ khoá học vẫn hiện huy hiệu cấp học — levelLabel KHÔNG phải code chết", () => {
  renderWithProviders(<CoursesIndexClient {...baseProps} />);
  expect(screen.getByText(/all levels|mọi cấp độ/i)).toBeInTheDocument();
});
```

(`cat()` là helper dựng `ClientCategory`; nếu file chưa có thì thêm, mẫu theo `course()` ở `:25`.)

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/app/courses/components/CoursesIndexClient.test.tsx`
Expected: FAIL

- [ ] **Step 3: Gỡ ở `CoursesIndexClient.tsx`**

- Xoá khối chip `:513-602` (giữ nguyên khối Yêu thích `:499-511`).
- Hạ điều kiện `:496` xuống `{isSignedIn && (`.
- Xoá memo `levelOptions` (`:192-195`).
- Trong `buildFilterLink` (`:165-175`) bỏ hai nhánh `category`/`level`, chỉ còn `q` + `fav`; đổi tên
  tham số cho khớp (`patch: { fav?: boolean }`).
- `hasFilters` (`:197`) → `!!(query || favFilter)`.
- Xoá 4 dòng `<input type="hidden" name="category"|"level">` ở `:361-364` và `:484-487`.
- Bỏ `categoryFilter`, `levelFilter`, `levels` khỏi `CoursesIndexClientProps` (`:119-124`) và khỏi
  destructure (`:136-150`).

**GIỮ NGUYÊN, đừng xoá lây:** `categories` prop, memo `categoryGroups` (`:181-189`), `groupBySlug`,
`courseSections` (`:209-222`), `levelLabel` (`:177`), `pillSx` (`:226-231`, chip Yêu thích còn dùng).

- [ ] **Step 4: Gỡ + redirect ở `page.tsx`**

Thêm import:

```ts
import { redirect } from "next/navigation";
import { resolveLegacyBrowseRedirect } from "@/lib/browse-routes";
```

Ngay sau `const sp = await searchParams;` (`:29`):

```ts
// Liên kết cũ `?category=`/`?level=` có trước khi môn/cấp học có trang riêng.
// Chuyển hướng thay vì im lặng bỏ qua — nếu không, link đã chia sẻ sẽ đổ về một
// trang duyệt không phân biệt mà người dùng tưởng là đã lọc.
const legacy = resolveLegacyBrowseRedirect({ category: sp.category, level: sp.level });
if (legacy) redirect(legacy);
```

Rồi xoá: `categoryFilter`/`levelFilter` (`:31-32`), hai khối `if` (`:53-60`), dòng `levels` (`:81`),
và ba prop `categoryFilter`/`levelFilter`/`levels` (`:226-227`, `:231`). Sửa `SearchParams` (`:14`)
— **giữ** `category`/`level` trong type vì redirect còn đọc chúng.

`usedFacets` (`:69-75`) vẫn cần cho `usedCategoryIds` → giữ, nhưng `.map((c) => c.level)` không còn
dùng ⇒ thu `select` xuống `{ categoryId: true }`.

- [ ] **Step 5: Chạy để thấy XANH**

Run: `npx vitest run src/app/courses`
Expected: PASS

- [ ] **Step 6: Kiểm tay**

`/courses?category=toan` phải **chuyển hướng** tới `/courses/category/toan`; `/courses` không còn
hàng chip nào ngoài Yêu thích.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/app/courses/page.tsx src/app/courses/components/CoursesIndexClient.tsx src/app/courses/components/CoursesIndexClient.test.tsx
git add src/app/courses
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(courses): drop filtering from the catalog index"
```

---

## Task 11: Header — thứ tự nav + hộp nút trợ giúp

**Files:**

- Modify: `src/components/Header/index.tsx:143-149`
- Modify: `src/components/Header/components/HeaderHelpMenu.tsx:41-49`
- Modify: `src/components/Header/components/UtilityControls.tsx` (thêm hằng số `sx` dùng chung)
- Modify: `src/components/Header/components/HeaderNotificationBell.tsx:166-175` (dùng hằng số ấy)
- Test: `src/components/Header/index.test.tsx`

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/components/Header/index.test.tsx`:

```tsx
it("Khám phá đứng TRƯỚC Góc học tập trên thanh điều hướng", () => {
  // …render Header đã đăng nhập vai student…
  const nav = screen.getByRole("banner");
  const text = nav.textContent ?? "";
  expect(text.indexOf("Khám phá")).toBeGreaterThan(-1);
  expect(text.indexOf("Khám phá")).toBeLessThan(text.indexOf("Góc học tập"));
});
```

Nếu `Header` không render `role="banner"`, dùng container mà file test sẵn có đang dùng — đọc file
trước, đừng đoán.

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/components/Header/index.test.tsx`
Expected: FAIL — thứ tự hiện tại ngược lại.

- [ ] **Step 3: Đổi thứ tự**

`src/components/Header/index.tsx`: chuyển `<HeaderMyLearningLink />` (`:143`) xuống **sau** khối
`<HeaderExploreMenu …/>` (`:144-148`). Thứ tự mới: Khám phá → Góc học tập → Bảng giá.

- [ ] **Step 4: Hộp nút trợ giúp**

Trong `UtilityControls.tsx` thêm và export:

```ts
/**
 * Hộp chuẩn của một control trong cụm tiện ích phải: 36×36, viền tóc, radius 10.
 * Chuông thông báo và nút trợ giúp dùng chung; toggle ngôn ngữ khớp chiều cao +
 * viền + radius nhưng rộng theo nội dung nên chỉ mượn ba giá trị ấy.
 */
export const utilityControlBoxSx = {
  width: 36,
  height: 36,
  borderRadius: "10px",
  border: "1px solid",
  borderColor: "divider",
  transition: "all 0.2s ease",
} as const;
```

`HeaderHelpMenu.tsx:41-49` — thay `sx` của `IconButton`:

```tsx
<IconButton
  size="small"
  aria-label={t("header.help")}
  aria-expanded={Boolean(anchor)}
  onClick={(e) => setAnchor(e.currentTarget)}
  sx={{
    ...utilityControlBoxSx,
    color: "text.secondary",
    "&:hover": { color: "primary.main", borderColor: "primary.main" },
  }}
>
  <HelpIcon size={20} />
</IconButton>
```

`HeaderNotificationBell.tsx:166-175` — thay 6 dòng trùng bằng `...utilityControlBoxSx` (giữ nguyên
`color` và `&:hover`).

- [ ] **Step 5: Chạy để thấy XANH**

Run: `npx vitest run src/components/Header`
Expected: PASS

- [ ] **Step 6: Kiểm tay**

Trên dev server, chụp cụm tiện ích: nút `?`, VI/EN, chuông phải **cùng chiều cao 36 và cùng bo góc**.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/components/Header/index.tsx src/components/Header/index.test.tsx src/components/Header/components/HeaderHelpMenu.tsx src/components/Header/components/UtilityControls.tsx src/components/Header/components/HeaderNotificationBell.tsx
git add src/components/Header
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(header): lead with Explore and align the help button box"
```

---

## Task 12: Dọn key i18n chết + xác minh toàn cục

**Files:**

- Modify: `src/i18n/messages/vi.ts:1107-1109`, `src/i18n/messages/en.ts` (cùng vị trí)

- [ ] **Step 1: Chứng minh key đã chết TRƯỚC khi xoá**

```bash
grep -rn "allCategories\|allLevels\|index.levelLabel" src/ --include=*.tsx --include=*.ts
```

Chỉ được còn khớp trong hai file messages. **Cảnh báo:** `levelLabel` cũng là tên **biến** còn sống
ở `CoursesIndexClient`/`BrowseCollectionClient` — đó là lý do grep ở trên tìm `index.levelLabel` chứ
không tìm `levelLabel` trần. Nếu còn khớp ở nơi khác, dừng và xử lý trước.

- [ ] **Step 2: Xoá 3 key ở cả vi và en**

Xoá `allCategories`, `allLevels`, `levelLabel` khỏi nhánh `courses.index` trong **cả hai** file.
**Giữ** `levels.*`, `clearFilters`, `noCoursesFound`, `noResultsHint`, `foundCount` (`/courses` còn
dùng cho tìm kiếm), `groupCount`, `browseByGroup`, `favFilter`.

- [ ] **Step 3: Chạy toàn bộ suite**

Run: `npm test`
Expected: xanh. Mốc so sánh: **638 file / 7122 test xanh** trước đợt này — mọi đỏ là của nhánh đang
làm, không phải nợ cũ.

- [ ] **Step 4: Lint + build**

```bash
npm run lint
rm -rf .next && npm run build
```

Expected: cả hai xanh.

- [ ] **Step 5: Kiểm tay 4 vai (bắt buộc — CLAUDE.md)**

Trên dev server, với mỗi vai **student / teacher-owner / co-teacher ACCEPTED / admin**:

1. Mở menu Khám phá → phải thấy **20 môn / 5 cột** ở mọi vai (taxonomy không đổi theo vai);
2. Vào `/courses/category/vat-ly` → số khoá học **khác nhau theo vai** (teacher thấy DRAFT của mình,
   student không); đây là điểm dễ sai nhất của cả đợt;
3. `/courses` không còn chip lọc, rail nhóm còn nguyên, thứ tự nhóm là KHTN → KHXH → **Ngoại ngữ** →
   Nghệ thuật → Kỹ năng.

- [ ] **Step 6: Kiểm mobile**

Màn hẹp (≤400px): drawer mobile giờ dài gấp ba — cuộn được, không tràn. Mega-menu desktop ở 1280px:
5 cột không vỡ.

- [ ] **Step 7: Commit + ghi Decision Log**

Thêm một entry vào cuối `DECISIONS[]` trong `docs/changelogs.html` (Edit phần đuôi `];`, **không**
đọc cả file):

```js
,{ "id":"D-363", "date":"2026-08-09", "decision":"**Môn học và cấp học có trang riêng; `/courses` bỏ hẳn bộ lọc.** Mega-menu Khám phá hiện **toàn bộ** taxonomy (20 môn / 5 nhóm) thay vì chỉ môn có khoá học; mỗi môn đi `/courses/category/[slug]`, mỗi cấp học đi `/courses/level/[level]`. `/courses` thành trang duyệt thuần (tìm kiếm + Yêu thích + rail nhóm), `?category=`/`?level=` chuyển hướng sang route mới. Header: Khám phá lên đầu; nút `?` lấy đúng hộp 36×36 của chuông thông báo.",
   "notes":"Đo trên DB: 20 Category nhưng chỉ 7 có khoá ⇒ menu gấp ~3. Sửa kèm một bug sẵn có: `orderBy: [{group:'asc'}]` ĐÈ mất `sortOrder` toàn cục của seed (`categories.ts:88`) nên Ngoại ngữ bị đẩy xuống sau Kỹ năng — bỏ khoá `group` là xong, không cần migration. Rào `category`/`level` khỏi slug khoá học (Next.js ưu tiên segment tĩnh); đã kiểm DB: chưa có khoá nào trùng. CỐ Ý chưa cache `getNavCategories` dù giờ đã độc lập người xem.",
   "tags":["Catalog","Navigation","UX"] }
```

```bash
npx prettier --write src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add -A
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "chore(i18n): drop filter chip keys and record D-363"
```

---

## Self-review — đối chiếu plan với spec

| Mục spec                            | Task phủ            |
| ----------------------------------- | ------------------- |
| §5.1 nav-categories bỏ lọc + layout | Task 3              |
| §3.4 thứ tự nhóm (cả 2 chỗ orderBy) | Task 3              |
| §5.2 route môn                      | Task 6, 7           |
| §5.3 route cấp học + module slug    | Task 2, 6, 8        |
| §5.4 gỡ lọc + redirect + 3 nơi gọi  | Task 9, 10          |
| §5.5 header thứ tự + hộp nút help   | Task 11             |
| §5.6 i18n thêm/bớt                  | Task 1, 6, 12       |
| §6.1 rào slug + kiểm DB             | Task 1 (**đã đo**)  |
| §6.2 không viết tay `where`         | Task 5 (test 4 vai) |
| §7 bảng test                        | Task 3, 5, 6, 9-11  |

**Lệch với spec, cố ý, đã ghi ở Ranh giới:** (1) hai route bọc `AuthGuard`; (2) không có component
Breadcrumb — dùng `PageHeader`; (3) không viết test cho ba `page.tsx` vì repo không có tiền lệ test
async server component; (4) `CourseCard` phải tách ra (spec không nhắc) để ba bề mặt dùng chung.
