# Header: Khám phá · Bảng giá · Trợ giúp — Implementation Plan (Pha 1/6 của D-354)

> **For agentic workers:** REQUIRED SUB-SKILL: `superpowers:executing-plans` (**Inline Execution
> — KHÔNG dùng subagent**, theo CLAUDE.md). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cho người mới vào một đường đi: mega-menu "Khám phá" dựng từ bảng `Category` thật, nút
"Bảng giá", và popover "?" trong cụm tiện ích phải — cộng một drawer gộp cả hai ở màn hình hẹp.

**Architecture:** Danh mục được query ở **root layout (server)** rồi truyền xuống qua props
`layout.tsx → Providers → Header` — đúng đường `initialLocale`/`entitlements`/`brandId`/
`themePreference` đang đi; **không** có API client-side nào được thêm. Header (client) giữ state
mở/đóng của mega-menu để vừa điều phối "không mở đồng thời" vừa bật chrome kính mờ khi panel bung.
Nhãn `LocalizedString` được truyền **thô** xuống client và giải bằng `resolveLocale(field, locale)`
tại chỗ render, để đổi ngôn ngữ không cần tải lại trang.

**Tech Stack:** Next.js 16 App Router (RSC) · React 19 · MUI 9 + Emotion · Prisma 7 · Vitest +
Testing Library.

**Nhánh:** `feat/header-explore-menu` (cắt từ `master`).

---

## Global Constraints

Áp cho **mọi** task bên dưới. Vi phạm một dòng ở đây là lý do đủ để từ chối task.

- **KHÔNG BỊA CODE.** Mọi khẳng định về hành vi phải dựa trên thứ vừa đọc tận mắt trong repo hoặc
  `node_modules`. Chưa chắc ⇒ grep/đọc trước hoặc nói thẳng là chưa chắc.
- **Không hardcode màu/kích thước.** Lấy qua `theme.palette.*` / `theme.typography.*` /
  `var(--lh-*)` / `radius` từ `src/styles/brand.config.ts`. Tier-1 ramp (`src/brands/*.ts`) là
  vùng cấm với component.
- **Không đổi `HEADER_HEIGHT` (= 64, `src/components/Header/visibility.ts:7`); không đụng
  `isHeaderHidden`.**
- **Không thêm dark mode** (D-157) — không `theme.applyStyles("dark", …)`, không
  `[data-color-scheme]`.
- **Không thêm API ghi, không thêm route handler nào.** Pha 1 chỉ đọc, và chỉ đọc ở server layout.
- **i18n đủ vi + en** cho mọi chữ người dùng thấy. `en` bắt buộc khớp shape của `vi` (compile-time —
  `src/i18n/index.ts:10-11`), nên thêm key ở `vi.ts` mà quên `en.ts` sẽ **đỏ lúc build**.
- **`LocalizedString` phải qua `resolveLocale`** (`src/utils/resolve-locale.ts:8`) — cấm index thẳng
  `name.vi`.
- **Test bắt buộc:** file mới trong `src/lib/` ⇒ `.test.ts` cùng thư mục; component mới có logic ⇒
  `.test.tsx`. Ngưỡng **~70% coverage trên code mới** (D-234). **Tuyệt đối không hạ
  `coverage-baseline.json` hay floor trong `vitest.config.ts`.**
- **Đủ 5 vai ở mọi đơn vị rẽ nhánh** (D-213 + spec §10.1): `khách chưa đăng nhập` · `student` ·
  `teacher (owner)` · `co-teacher ACCEPTED` · `admin`. Bề mặt này là marketing ⇒ **khách là vai
  đông nhất**, không được coi là nhánh phụ.
- **Prettier chỉ chạy trên file vừa sửa**: `npx prettier --write <file…>`. **KHÔNG
  `npm run format`** (churn ~873 file vì CRLF).
- **Commit** dưới tên `lcdkhoa <lcdkhoa@hotmail.com>`, **không** thêm trailer `Co-Authored-By:`.

### NGOÀI phạm vi pha này — không kéo vào

Landing (pha 5) · bảng giá cột dính (pha 2) · tách gate `customize_appearance` + 3 skin mới
(pha 3) · hoa văn nền (pha 4) · **bộ icon theo môn (pha 6 — mega-menu pha 1 KHÔNG có icon cạnh tên
môn, dù mockup vẽ chấm màu)**.

---

## Quyết định đã chốt (không mở lại khi thi hành)

| #   | Câu hỏi                                                                                                    | Chốt                                                                                                                                                                                    | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Mega-menu lấy **tất cả** `Category` hay chỉ môn **có khoá học**?                                           | **Chỉ môn có ≥1 khoá học mà NGƯỜI ĐANG XEM được thấy.**                                                                                                                                 | (a) Trùng đúng cách `/courses` dựng facet (`src/app/courses/page.tsx:69-80` lọc theo `usedCategoryIds`) ⇒ menu và trang lọc không bao giờ nói khác nhau; (b) quyền riêng tư **suy ra từ `courseListWhere(user)`** (`src/utils/get-course.ts:29-42`) chứ không phải một luật tự viết lần hai — khách chỉ thấy môn có khoá `PUBLIC`, nên khoá `DRAFT`/`PRIVATE` không thể lộ qua danh sách môn; (c) link dẫn tới "0 kết quả" dạy người dùng mất tin vào menu. |
| 2   | Môn có **0 khoá học** hiện hay ẩn?                                                                         | **Ẩn** — hệ quả trực tiếp của #1.                                                                                                                                                       | Cùng lý do (c).                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 3   | DB chưa seed `Category` / chưa có khoá nào công khai ⇒ panel rỗng?                                         | **Không.** Panel hiện một dòng chữ + link "Xem tất cả khoá học".                                                                                                                        | Panel trắng đọc như lỗi tải.                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 4   | Dùng `ModernEmptyState` cho trạng thái trống đó?                                                           | **Không.**                                                                                                                                                                              | Nó là **thẻ Paper cấp trang** (elevation 1, icon 76px, `py: 4` — `src/components/ModernEmptyState/index.tsx:31-52`); nhét vào panel là thẻ lồng trong thẻ. Đây là "không phù hợp", không phải "fork bản gần giống".                                                                                                                                                                                                                                         |
| 5   | Rãnh cấp học gồm mấy giá trị?                                                                              | **Đủ 6** `COURSE_LEVELS` (kể cả `MOI_CAP`), lấy từ `src/lib/validation.ts:92` — **không chép tay**.                                                                                     | Mockup liệt kê đủ 6 (`…mockup.html:731-736`) và mockup thắng về nội dung/bố cục. Nhãn qua `t("courses.index.levels.<LEVEL>")` (đã tồn tại — `vi.ts:1090`).                                                                                                                                                                                                                                                                                                  |
| 6   | Đếm số khoá học cạnh tên môn?                                                                              | **Không** ở pha 1.                                                                                                                                                                      | Con số đúng phải theo từng vai (khách/GV/admin thấy khác nhau) ⇒ thêm một `groupBy` mỗi request để đổi lấy trang trí. Panel giữ yên tĩnh.                                                                                                                                                                                                                                                                                                                   |
| 7   | Mở mega-menu bằng **hover** hay **click**?                                                                 | **Click** (nút `aria-expanded`).                                                                                                                                                        | Mockup dùng click (`…mockup.html:698`); hover không dùng được trên cảm ứng và bật/tắt bất ngờ khi rê chuột ngang header.                                                                                                                                                                                                                                                                                                                                    |
| 8   | Mega-menu có **focus trap** không?                                                                         | **KHÔNG.** Đây là disclosure (`aria-expanded`/`aria-controls`), không phải dialog: Tab đi tiếp theo thứ tự DOM vào panel, `Escape` đóng và **trả focus về nút**, click ra ngoài đóng.   | Trap focus trong menu điều hướng là cái bẫy a11y — người dùng bàn phím không thoát ra được cụm tiện ích.                                                                                                                                                                                                                                                                                                                                                    |
| 9   | Đồng hồ header?                                                                                            | **Gỡ `HeaderClockWidget` khỏi global header** (owner chốt phiên 2026-08-09: _"xóa đồng hồ luôn, tôi không thấy nó còn có ích nữa"_).                                                    | Trả ~85px cho nav. **Giữ nguyên component + hai chỗ dùng còn lại**: `PlayerShell.tsx:356` (widget của player, có công tắc `hideWidgets`) và prop `weather` của `UtilityControls`. Gỡ khỏi player là phạm vi khác, owner chưa yêu cầu.                                                                                                                                                                                                                       |
| 10  | "?" đặt ở đâu?                                                                                             | **Thêm prop `help` vào `UtilityControls`, mặc định `false`**; chỉ global Header bật. (Owner duyệt phiên 2026-08-09.)                                                                    | Landing Nhà Nhỏ (`Landing/index.tsx:113`), Landing Học Vui (`HocVuiLanding.tsx:97`) và `GuestGate` (`GuestGate.tsx:116`) **không đổi hình dạng**.                                                                                                                                                                                                                                                                                                           |
| 11  | "Nhắn cho đội hỗ trợ" trỏ đâu?                                                                             | **Messenger — nhưng URL để sau** (owner). Pha 1 dựng sẵn mối nối `support?: { messengerUrl: string }` trong `BrandConfig`, **cả hai brand đều chưa khai** ⇒ mục thứ 3 **không render**. | Bật sau = thêm một dòng vào `nha-nho.ts`. Không bịa đích, không để mục chết trong menu.                                                                                                                                                                                                                                                                                                                                                                     |
| 12  | Rãnh cấp học dùng `ModernChip`?                                                                            | **Không** — dùng `Box component={Link}` bo tròn pill.                                                                                                                                   | `ModernChipProps extends Omit<ChipProps, …>` mà `ChipProps` mặc định root `'div'` (`node_modules/@mui/material/Chip/Chip.d.ts:120-139`) ⇒ **`href` không có trong kiểu**; muốn dùng phải sửa typing của component chung, mà CLAUDE.md bắt hỏi owner trước. Đây là **link**, không phải chip trạng thái.                                                                                                                                                     |
| 13  | Ngưỡng gộp drawer?                                                                                         | **`md` = 900px** theo spec §3.5, thi hành bằng **breakpoint CSS** (`display: { xs: …, md: … }`), **không** dùng `useDevice()`.                                                          | `useMediaQuery` trả `false` ở lần render đầu ⇒ nav desktop nhấp nháy rồi mới đổi trên máy hẹp. CSS không có nhấp nháy. Đo lại ở Task 8; van xả đã được owner cấp phép chính là quyết định #9.                                                                                                                                                                                                                                                               |
| 14  | Ở jsdom, breakpoint CSS không chạy ⇒ cả nav desktop lẫn hamburger cùng có trong DOM. Xử lý sao trong test? | Nút mở có **tên khả truy cập khác nhau** (`Khám phá` vs `Mở menu`), và **nội dung** (panel/drawer) chỉ render khi mở (`Drawer` **không** `keepMounted`).                                | Không có truy vấn nào mơ hồ; không cần mock media query.                                                                                                                                                                                                                                                                                                                                                                                                    |

---

## File Structure

**Tạo mới**

| File                                                          | Trách nhiệm                                                                                                                                    |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/nav-categories.ts`                                   | (server-only) Đọc `Category` đã lọc theo tầm nhìn của người xem + gom nhóm. Export kiểu `NavCategoryGroup` cho client dùng bằng `import type`. |
| `src/lib/nav-categories.test.ts`                              | Test bắt buộc cho file `src/lib/` mới.                                                                                                         |
| `src/components/Header/components/HeaderExploreMenu.tsx`      | Nút "Khám phá ▾" + panel mega-menu (controlled bởi Header).                                                                                    |
| `src/components/Header/components/HeaderExploreMenu.test.tsx` |                                                                                                                                                |
| `src/components/Header/components/HeaderPricingLink.tsx`      | Nút "Bảng giá" + luật `flags.billing`.                                                                                                         |
| `src/components/Header/components/HeaderPricingLink.test.tsx` |                                                                                                                                                |
| `src/components/Header/components/HeaderHelpMenu.tsx`         | Nút "?" + popover 2–3 mục.                                                                                                                     |
| `src/components/Header/components/HeaderHelpMenu.test.tsx`    |                                                                                                                                                |
| `src/components/Header/components/HeaderMobileNav.tsx`        | Hamburger + Drawer gộp Khám phá + Bảng giá cho `< md`.                                                                                         |
| `src/components/Header/components/HeaderMobileNav.test.tsx`   |                                                                                                                                                |

**Sửa**

| File                                                        | Thay đổi                                                                                                                     |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `src/app/layout.tsx:68-90`                                  | `await getNavCategories(user)` → prop `navCategories` cho `Providers`.                                                       |
| `src/app/Providers.tsx:26-58`                               | Nhận `navCategories`, chuyển thẳng cho `<Header />`.                                                                         |
| `src/app/Providers.test.tsx`                                | Truyền prop mới.                                                                                                             |
| `src/components/Header/index.tsx`                           | Nhận `navCategories`; **gỡ `HeaderClockWidget`**; thêm Explore + Pricing + MobileNav; giữ state `exploreOpen` để bật chrome. |
| `src/components/Header/index.test.tsx`                      | Cập nhật theo prop mới + clock đã gỡ.                                                                                        |
| `src/components/Header/components/UtilityControls.tsx`      | Thêm prop `help?: boolean` (mặc định `false`).                                                                               |
| `src/components/Header/components/UtilityControls.test.tsx` | Test mặc định tắt / bật khi truyền.                                                                                          |
| `src/brands/types.ts`                                       | Thêm `support?: { messengerUrl: string }` (optional, chưa brand nào khai).                                                   |
| `src/i18n/messages/vi.ts` + `en.ts`                         | Khối `header.*` mới.                                                                                                         |

---

## Task 1: Nguồn dữ liệu `nav-categories` (server)

**Files:**

- Create: `src/lib/nav-categories.ts`
- Test: `src/lib/nav-categories.test.ts`

**Interfaces:**

- Consumes: `prisma` (`src/lib/prisma.ts`), `courseListWhere` (`src/utils/get-course.ts:29`),
  `LocalizedString` (`src/utils/resolve-locale.ts:2`).
- Produces — các task sau dựa vào **đúng** những tên này:

  ```ts
  export type NavCategory = { slug: string; name: LocalizedString | string };
  export type NavCategoryGroup = {
    group: string;
    groupName: LocalizedString | string;
    items: NavCategory[];
  };
  export function groupNavCategories(rows: NavCategoryRow[]): NavCategoryGroup[];
  export function getNavCategories(user: NavViewer): Promise<NavCategoryGroup[]>;
  ```

- [ ] **Step 1: Tạo nhánh**

```bash
git checkout master && git pull --ff-only
git checkout -b feat/header-explore-menu
```

- [ ] **Step 2: Viết test ĐỎ trước**

Tạo `src/lib/nav-categories.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { getNavCategories, groupNavCategories } from "./nav-categories";

const row = (slug: string, group: string, vi_: string) => ({
  slug,
  name: { en: slug, vi: vi_ },
  group,
  groupName: { en: group, vi: group },
});

beforeEach(resetPrismaMock);

describe("groupNavCategories", () => {
  it("gom theo group và giữ nguyên thứ tự hàng trả về", () => {
    const out = groupNavCategories([
      row("toan", "khtn-cong-nghe", "Toán học"),
      row("vat-ly", "khtn-cong-nghe", "Vật lý"),
      row("ngu-van", "khxh-nhan-van", "Ngữ văn"),
    ]);
    expect(out.map((g) => g.group)).toEqual(["khtn-cong-nghe", "khxh-nhan-van"]);
    expect(out[0].items.map((i) => i.slug)).toEqual(["toan", "vat-ly"]);
    expect(out[1].items).toHaveLength(1);
  });

  it("không có hàng nào ⇒ mảng rỗng (DB chưa seed Category)", () => {
    expect(groupNavCategories([])).toEqual([]);
  });

  it("giữ nguyên LocalizedString thô, không tự giải ngôn ngữ", () => {
    const [g] = groupNavCategories([row("toan", "khtn-cong-nghe", "Toán học")]);
    expect(g.items[0].name).toEqual({ en: "toan", vi: "Toán học" });
  });
});

describe("getNavCategories — tầm nhìn theo vai", () => {
  it("khách chưa đăng nhập: chỉ môn có khoá PUBLIC", async () => {
    prismaMock.category.findMany.mockResolvedValue([]);
    await getNavCategories(null);
    expect(prismaMock.category.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { courses: { some: { visibility: "PUBLIC" } } } }),
    );
  });

  it("admin: không lọc tầm nhìn, chỉ cần môn có khoá học", async () => {
    prismaMock.category.findMany.mockResolvedValue([]);
    await getNavCategories({ id: "u1", email: "a@b.c", role: "admin" });
    expect(prismaMock.category.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { courses: { some: {} } } }),
    );
  });

  it("student/teacher/co-teacher: luật tầm nhìn ủy quyền cho courseListWhere, không tự viết lại", async () => {
    prismaMock.category.findMany.mockResolvedValue([]);
    const viewer = { id: "u2", email: "t@b.c", role: "teacher" };
    await getNavCategories(viewer);
    const where = prismaMock.category.findMany.mock.calls[0][0].where;
    expect(where.courses.some.OR).toEqual([
      { visibility: "PUBLIC" },
      { ownerId: "u2" },
      { visibility: { not: "DRAFT" }, enrollments: { some: { userId: "u2" } } },
      { visibility: "PRIVATE", invites: { some: { email: "t@b.c" } } },
    ]);
  });

  it("sắp xếp theo group rồi sortOrder", async () => {
    prismaMock.category.findMany.mockResolvedValue([]);
    await getNavCategories(null);
    expect(prismaMock.category.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ group: "asc" }, { sortOrder: "asc" }] }),
    );
  });

  it("trả về đã gom nhóm", async () => {
    prismaMock.category.findMany.mockResolvedValue([row("toan", "khtn-cong-nghe", "Toán học")]);
    await expect(getNavCategories(null)).resolves.toEqual([
      {
        group: "khtn-cong-nghe",
        groupName: { en: "khtn-cong-nghe", vi: "khtn-cong-nghe" },
        items: [{ slug: "toan", name: { en: "toan", vi: "Toán học" } }],
      },
    ]);
  });
});
```

> **Ghi chú về kỷ luật D-213** ("assert hành vi, không assert mock"): với một hàm truy cập dữ
> liệu, **câu truy vấn CHÍNH LÀ đầu ra quan sát được** — không có bề mặt nào khác để soi. Ba test
> vai ở trên tồn tại để chặn đúng một lỗi: ai đó thay `courseListWhere` bằng luật tự viết
> (`{ visibility: "PUBLIC" }` cứng), làm giáo viên mất môn của chính mình khỏi menu, hoặc tệ hơn,
> làm khoá `PRIVATE` lộ qua danh sách môn.

- [ ] **Step 3: Chạy để thấy ĐỎ**

```bash
npx vitest run src/lib/nav-categories.test.ts
```

Kỳ vọng: FAIL — `Failed to resolve import "./nav-categories"`.

- [ ] **Step 4: Viết implementation tối thiểu**

Tạo `src/lib/nav-categories.ts`:

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import { courseListWhere } from "@/utils/get-course";
import type { LocalizedString } from "@/utils/resolve-locale";

/** Một môn trong mega-menu. `name` giữ NGUYÊN dạng LocalizedString: locale là
 *  lựa chọn phía client (LocaleContext), đổi ngôn ngữ không được cần tải lại trang. */
export type NavCategory = { slug: string; name: LocalizedString | string };

/** Một cột trong mega-menu = một `Category.group`. */
export type NavCategoryGroup = {
  group: string;
  groupName: LocalizedString | string;
  items: NavCategory[];
};

/** Hàng thô từ Prisma (`name`/`groupName` là cột Json). */
export type NavCategoryRow = {
  slug: string;
  name: unknown;
  group: string;
  groupName: unknown;
};

type NavViewer = Parameters<typeof courseListWhere>[0];

/** Gom hàng đã sắp xếp thành cột, GIỮ NGUYÊN thứ tự DB trả về (group asc,
 *  sortOrder asc) — không sắp xếp lại, không sắp theo nhãn đã dịch (thứ tự sẽ
 *  nhảy khi đổi ngôn ngữ). */
export function groupNavCategories(rows: NavCategoryRow[]): NavCategoryGroup[] {
  const out: NavCategoryGroup[] = [];
  const byGroup = new Map<string, NavCategoryGroup>();
  for (const row of rows) {
    let column = byGroup.get(row.group);
    if (!column) {
      column = {
        group: row.group,
        groupName: row.groupName as LocalizedString | string,
        items: [],
      };
      byGroup.set(row.group, column);
      out.push(column);
    }
    column.items.push({ slug: row.slug, name: row.name as LocalizedString | string });
  }
  return out;
}

/**
 * Các môn đáng hiện trong mega-menu: **chỉ những môn có ít nhất một khoá học mà
 * NGƯỜI ĐANG XEM được phép thấy**.
 *
 * Tầm nhìn ủy quyền hoàn toàn cho `courseListWhere` (`src/utils/get-course.ts:29`)
 * — cùng vị từ mà `/courses` dùng — nên menu không bao giờ dẫn tới một trang lọc
 * rỗng, và khoá `DRAFT`/`PRIVATE` không thể lộ ra qua danh sách môn cho khách.
 * Đừng viết lại luật này bằng tay.
 */
export async function getNavCategories(user: NavViewer): Promise<NavCategoryGroup[]> {
  const rows = await prisma.category.findMany({
    where: { courses: { some: courseListWhere(user) } },
    select: { slug: true, name: true, group: true, groupName: true },
    orderBy: [{ group: "asc" }, { sortOrder: "asc" }],
  });
  return groupNavCategories(rows);
}
```

- [ ] **Step 5: Chạy để thấy XANH**

```bash
npx vitest run src/lib/nav-categories.test.ts
```

Kỳ vọng: PASS, 8/8.

- [ ] **Step 6: Tự soi QA trước khi commit**

Đọc lại code đi tìm lỗi, không tìm sự đồng thuận. Ghi vào commit body **rủi ro đã thấy dù không
sửa**. Ít nhất phải trả lời được:

- `courses: { some: {} }` (nhánh admin) nghĩa là "có ≥1 khoá bất kỳ" — đúng ý, không phải "mọi
  môn". Môn chưa ai dùng vẫn ẩn với admin. Chấp nhận (quyết định #2).
- Một `findMany` mỗi request, **kể cả trên route header bị ẩn** (`/login`, `/courses/x/learn`) vì
  root layout chạy ở mọi route. Bảng 20 dòng + `EXISTS` trên `categoryId` có index
  (`@@index([group])` là index khác — cột FK `categoryId` của `Course` do Prisma tạo index). **Rủi
  ro mở, phải đo ở Task 8** (spec §12.5).

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/lib/nav-categories.ts src/lib/nav-categories.test.ts
git add src/lib/nav-categories.ts src/lib/nav-categories.test.ts
git commit -m "feat(header): nguồn dữ liệu mega-menu đọc Category theo tầm nhìn người xem"
```

---

## Task 2: Nối dữ liệu layout → Providers → Header

**Files:**

- Modify: `src/app/layout.tsx:68-90`, `src/app/Providers.tsx:26-58`,
  `src/components/Header/index.tsx:33-58`
- Test: `src/app/Providers.test.tsx`, `src/components/Header/index.test.tsx`

**Interfaces:**

- Consumes: `getNavCategories`, `NavCategoryGroup` (Task 1).
- Produces: `Header` nhận prop **bắt buộc** `navCategories: NavCategoryGroup[]`.

> **Vì sao bắt buộc chứ không có default `[]`:** default che mất lỗi nối dây — quên truyền ở
> `Providers` thì menu im lặng rỗng ở production mà không đỏ chỗ nào. Bắt buộc ⇒ TypeScript đỏ ngay.

- [ ] **Step 1: Sửa test Header cho prop mới (ĐỎ trước)**

Trong `src/components/Header/index.test.tsx`: thêm fixture + truyền prop vào **cả 6** lời gọi
`renderWithProviders(<Header … />)`, và thêm test chốt việc **gỡ đồng hồ** (Task 3 sẽ làm nó xanh —
đây là test đỏ có chủ ý, giữ nguyên qua Task 3):

```tsx
import type { NavCategoryGroup } from "@/lib/nav-categories";

const NAV: NavCategoryGroup[] = [
  {
    group: "khtn-cong-nghe",
    groupName: { en: "Natural Sciences", vi: "Khoa học tự nhiên" },
    items: [{ slug: "toan", name: { en: "Mathematics", vi: "Toán học" } }],
  },
];

// …mọi lời gọi đổi thành:
renderWithProviders(<Header navCategories={NAV} />, { locale: "en" });
```

```tsx
it("không còn hiển thị đồng hồ trong global header (owner gỡ 2026-08-09)", () => {
  renderWithProviders(<Header navCategories={NAV} />, { locale: "en" });
  expect(screen.queryByTestId("clock")).not.toBeInTheDocument();
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/components/Header/index.test.tsx
```

Kỳ vọng: FAIL — test đồng hồ đỏ (clock vẫn còn), và TypeScript kêu prop `navCategories` không tồn
tại.

- [ ] **Step 3: Nhận prop ở Header**

`src/components/Header/index.tsx` — đổi chữ ký (phần gỡ đồng hồ + thêm nav nằm ở Task 3/4):

```tsx
import type { NavCategoryGroup } from "@/lib/nav-categories";

const Header = ({ navCategories }: { navCategories: NavCategoryGroup[] }) => {
```

> `nav-categories.ts` có `import "server-only"`, nhưng đây là **`import type`** — TypeScript xoá
> hẳn khi biên dịch nên không có module server nào lọt vào bundle client. Tiền lệ y hệt:
> `Providers.tsx:17` đang `import type { ThemePreference } from "@/themes/server"` mà
> `src/themes/server.ts:1` là `import "server-only"`.

- [ ] **Step 4: Truyền qua Providers**

`src/app/Providers.tsx`:

```tsx
import type { NavCategoryGroup } from "@/lib/nav-categories";

export default function Providers({
  children,
  initialLocale,
  entitlements,
  brandId,
  themePreference,
  navCategories,
}: {
  // …các prop cũ giữ nguyên…
  /** Môn học cho mega-menu "Khám phá", query server-side ở root layout (D-355). */
  navCategories: NavCategoryGroup[];
}) {
```

và `<Header navCategories={navCategories} />` tại dòng 58.

- [ ] **Step 5: Query ở root layout**

`src/app/layout.tsx` — thêm import và một `await` sau `getCurrentUser()`:

```tsx
import { getNavCategories } from "@/lib/nav-categories";
// …
const user = await getCurrentUser();
const entitlements = await getEntitlementSnapshot(user);
const themePreference = await getThemePreference(user);
// Mega-menu "Khám phá" đọc Category ở server rồi truyền xuống (D-355): client
// KHÔNG gọi API mỗi lần mở menu. `getCurrentUser` được React `cache()` bọc
// (auth.ts:257) nên không phát sinh vòng session thứ hai.
const navCategories = await getNavCategories(user);
```

và thêm `navCategories={navCategories}` vào `<Providers …>`.

- [ ] **Step 6: Cập nhật `Providers.test.tsx`**

Thêm `navCategories={[]}` vào lời gọi render trong test đó (Header đã bị mock ở dòng 13 nên nội
dung không đổi).

- [ ] **Step 7: Chạy test + typecheck**

```bash
npx vitest run src/components/Header src/app/Providers.test.tsx
npm run build
```

Kỳ vọng: test PASS **trừ** test "không còn hiển thị đồng hồ" (vẫn ĐỎ — Task 3 sẽ đóng); build xanh.

- [ ] **Step 8: Commit** (chưa xanh hết là có chủ ý, ghi rõ trong message)

```bash
npx prettier --write src/app/layout.tsx src/app/Providers.tsx src/app/Providers.test.tsx src/components/Header/index.tsx src/components/Header/index.test.tsx
git add -A
git commit -m "feat(header): nối navCategories từ root layout xuống Header qua Providers"
```

---

## Task 3: Gỡ đồng hồ khỏi global header

**Files:**

- Modify: `src/components/Header/index.tsx:9,134-136,25-26`
- Test: `src/components/Header/index.test.tsx` (test đỏ đã viết ở Task 2)

> Owner chốt phiên 2026-08-09: _"xóa đồng hồ luôn, tôi không thấy nó còn có ích nữa"_ — trong ngữ
> cảnh header chật. **Chỉ gỡ khỏi global header.** `HeaderClockWidget` và hai chỗ dùng còn lại
> (`PlayerShell.tsx:356`, prop `weather` của `UtilityControls`) **giữ nguyên** — gỡ khỏi player là
> phạm vi khác, chưa được yêu cầu.

- [ ] **Step 1: Xác nhận test đang ĐỎ**

```bash
npx vitest run src/components/Header/index.test.tsx -t "không còn hiển thị đồng hồ"
```

Kỳ vọng: FAIL.

- [ ] **Step 2: Gỡ**

Trong `src/components/Header/index.tsx`: xoá import `HeaderClockWidget` (dòng 9) và khối

```tsx
<Box sx={{ display: "flex", alignItems: "center" }}>
  <HeaderClockWidget />
</Box>
```

Sửa comment đầu file (dòng 25-26) cho khớp bố cục mới:

```
 * Layout: logo + điều hướng (Khám phá · Bảng giá) bên trái; ô tìm kiếm ở giữa;
 * trợ giúp · ngôn ngữ · thông báo · tài khoản bên phải qua UtilityControls.
```

- [ ] **Step 3: Chạy để thấy XANH**

```bash
npx vitest run src/components/Header/index.test.tsx
```

Kỳ vọng: PASS toàn bộ file.

- [ ] **Step 4: Kiểm chỗ dùng còn lại không vỡ**

```bash
npx vitest run src/app/courses/components src/components/Landing
grep -rn "HeaderClockWidget" src/
```

Kỳ vọng: test xanh; `grep` chỉ còn `PlayerShell.tsx`, `UtilityControls.tsx` và các file test của
chính widget đó.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/components/Header/index.tsx
git add -A
git commit -m "feat(header): gỡ đồng hồ khỏi global header, nhường chỗ cho điều hướng"
```

---

## Task 4: `HeaderExploreMenu` — nút + mega-menu

**Files:**

- Create: `src/components/Header/components/HeaderExploreMenu.tsx`
- Test: `src/components/Header/components/HeaderExploreMenu.test.tsx`
- Modify: `src/i18n/messages/vi.ts` (khối `header`), `src/i18n/messages/en.ts` (khối `header`),
  `src/components/Header/index.tsx`

**Interfaces:**

- Consumes: `NavCategoryGroup` (Task 1), `resolveLocale`, `useTranslation` (cho cả `t` **và**
  `locale`), `COURSE_LEVELS` (`src/lib/validation.ts:92`), `HEADER_HEIGHT`, `radius`
  (`src/styles/brand.config.ts`).
- Produces:

  ```ts
  export default function HeaderExploreMenu(props: {
    groups: NavCategoryGroup[];
    open: boolean;
    onOpenChange: (open: boolean) => void;
  }): JSX.Element;
  ```

  (**controlled** — Header sở hữu state để bật chrome kính mờ khi panel bung.)

- [ ] **Step 1: Thêm key i18n (vi trước, en bắt buộc theo)**

`src/i18n/messages/vi.ts`, trong khối `header` (dòng ~499):

```ts
    explore: "Khám phá",
    exploreEmpty: "Chưa có môn học nào để khám phá.",
    exploreEmptyCta: "Xem tất cả khóa học",
    byLevel: "Theo cấp học",
    pricing: "Bảng giá",
```

`src/i18n/messages/en.ts`, cùng vị trí:

```ts
    explore: "Explore",
    exploreEmpty: "No subjects to explore yet.",
    exploreEmptyCta: "Browse all courses",
    byLevel: "By level",
    pricing: "Pricing",
```

- [ ] **Step 2: Viết test ĐỎ trước**

Tạo `src/components/Header/components/HeaderExploreMenu.test.tsx`:

```tsx
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent, within } from "../../../../test/render";
import type { NavCategoryGroup } from "@/lib/nav-categories";
import HeaderExploreMenu from "./HeaderExploreMenu";

const GROUPS: NavCategoryGroup[] = [
  {
    group: "khtn-cong-nghe",
    groupName: { en: "Natural Sciences & Technology", vi: "Khoa học tự nhiên & Công nghệ" },
    items: [
      { slug: "toan", name: { en: "Mathematics", vi: "Toán học" } },
      { slug: "vat-ly", name: { en: "Physics", vi: "Vật lý" } },
    ],
  },
  {
    group: "khxh-nhan-van",
    groupName: { en: "Social Sciences & Humanities", vi: "Khoa học xã hội & Nhân văn" },
    items: [
      { slug: "gdkt-pl", name: { en: "Economics & Law", vi: "Giáo dục kinh tế & pháp luật" } },
    ],
  },
];

/** Bọc controlled component thành uncontrolled cho tiện test tương tác.
 *  (Cần `import { useState } from "react";` ở đầu file test.) */
function Harness({ groups = GROUPS }: { groups?: NavCategoryGroup[] }) {
  const [open, setOpen] = useState(false);
  return <HeaderExploreMenu groups={groups} open={open} onOpenChange={setOpen} />;
}

describe("HeaderExploreMenu", () => {
  it("đóng mặc định: nút có aria-expanded=false và panel không tồn tại", () => {
    renderWithProviders(<Harness />, { locale: "vi" });
    const btn = screen.getByRole("button", { name: "Khám phá" });
    expect(btn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("navigation", { name: "Khám phá" })).not.toBeInTheDocument();
  });

  it("bấm mở panel: 2 cột, tiêu đề nhóm và môn đúng tiếng Việt", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Khám phá" }));

    const panel = screen.getByRole("navigation", { name: "Khám phá" });
    expect(within(panel).getByText("Khoa học tự nhiên & Công nghệ")).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "Toán học" })).toHaveAttribute(
      "href",
      "/courses?category=toan",
    );
    expect(
      within(panel).getByRole("link", { name: "Giáo dục kinh tế & pháp luật" }),
    ).toHaveAttribute("href", "/courses?category=gdkt-pl");
    expect(screen.getByRole("button", { name: "Khám phá" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("đổi locale sang en đổi nhãn mà KHÔNG đổi slug trong link", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, { locale: "en" });
    await user.click(screen.getByRole("button", { name: "Explore" }));
    const panel = screen.getByRole("navigation", { name: "Explore" });
    expect(within(panel).getByRole("link", { name: "Mathematics" })).toHaveAttribute(
      "href",
      "/courses?category=toan",
    );
  });

  it("rãnh cấp học tách riêng, đủ 6 giá trị, link ?level= chứ không phải ?category=", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Khám phá" }));
    const panel = screen.getByRole("navigation", { name: "Khám phá" });

    expect(within(panel).getByText("Theo cấp học")).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "Tiểu học" })).toHaveAttribute(
      "href",
      "/courses?level=TIEU_HOC",
    );
    expect(within(panel).getByRole("link", { name: "Mọi cấp" })).toHaveAttribute(
      "href",
      "/courses?level=MOI_CAP",
    );
    // Đếm bằng href chứ KHÔNG bằng regex tên: "Toán học" cũng khớp /học/, đếm
    // theo tên sẽ gộp nhầm link môn vào và test không bao giờ đỏ được.
    expect(panel.querySelectorAll('a[href^="/courses?level="]')).toHaveLength(6);
    // Và không có link cấp học nào lẫn sang trục môn (hai trục phải tách).
    expect(panel.querySelectorAll('a[href^="/courses?category="]')).toHaveLength(3);
  });

  it("DB chưa seed Category ⇒ trạng thái trống tử tế, không phải panel trắng", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness groups={[]} />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Khám phá" }));
    const panel = screen.getByRole("navigation", { name: "Khám phá" });
    expect(within(panel).getByText("Chưa có môn học nào để khám phá.")).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "Xem tất cả khóa học" })).toHaveAttribute(
      "href",
      "/courses",
    );
    // Rãnh cấp học vẫn có ích khi chưa có môn nào.
    expect(within(panel).getByRole("link", { name: "Tiểu học" })).toBeInTheDocument();
  });

  it("Escape đóng panel và TRẢ FOCUS về nút", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, { locale: "vi" });
    const btn = screen.getByRole("button", { name: "Khám phá" });
    await user.click(btn);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("navigation", { name: "Khám phá" })).not.toBeInTheDocument();
    expect(btn).toHaveFocus();
  });

  it("bấm ra ngoài đóng panel", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <div>
        <Harness />
        <button type="button">ngoài</button>
      </div>,
      { locale: "vi" },
    );
    await user.click(screen.getByRole("button", { name: "Khám phá" }));
    await user.click(screen.getByRole("button", { name: "ngoài" }));
    expect(screen.queryByRole("navigation", { name: "Khám phá" })).not.toBeInTheDocument();
  });

  it("bấm một môn thì panel đóng (không để menu dính lại sau điều hướng)", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Khám phá" }));
    await user.click(screen.getByRole("link", { name: "Toán học" }));
    expect(screen.queryByRole("navigation", { name: "Khám phá" })).not.toBeInTheDocument();
  });

  it("aria-controls trỏ đúng id của panel", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />, { locale: "vi" });
    const btn = screen.getByRole("button", { name: "Khám phá" });
    await user.click(btn);
    const panel = screen.getByRole("navigation", { name: "Khám phá" });
    expect(btn.getAttribute("aria-controls")).toBe(panel.id);
  });
});
```

Test cuối cùng đếm `3` link `?category=` vì fixture `GROUPS` có 3 môn (2 + 1) — sửa fixture thì sửa
cả con số.

- [ ] **Step 3: Chạy để thấy ĐỎ**

```bash
npx vitest run src/components/Header/components/HeaderExploreMenu.test.tsx
```

Kỳ vọng: FAIL — không resolve được `./HeaderExploreMenu`.

- [ ] **Step 4: Viết component**

Tạo `src/components/Header/components/HeaderExploreMenu.tsx`:

```tsx
"use client";

import { Box, Button, ClickAwayListener, Typography } from "@mui/material";
import Link from "next/link";
import { useEffect, useId, useRef } from "react";
import { ChevronIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import type { NavCategoryGroup } from "@/lib/nav-categories";
import { COURSE_LEVELS } from "@/lib/validation";
import { radius } from "@/styles/brand.config";
import { resolveLocale } from "@/utils/resolve-locale";
import { HEADER_HEIGHT } from "../visibility";

/**
 * "Khám phá ▾" + mega-menu (D-355, pha 1 của D-354).
 *
 * Đây là DISCLOSURE, không phải dialog: `aria-expanded`/`aria-controls`, Tab đi
 * tiếp theo thứ tự DOM vào panel, Escape đóng và trả focus về nút, bấm ra ngoài
 * đóng. CỐ Ý không trap focus — trap trong menu điều hướng làm người dùng bàn
 * phím không thoát ra được cụm tiện ích.
 *
 * Hai trục TÁCH RIÊNG: cột = `Category` (môn), rãnh cuối = `CourseLevel` (cấp
 * học). `prisma/schema.prisma:431` nói rõ chúng trực giao; gộp một danh sách là
 * phản schema.
 *
 * Controlled: Header sở hữu `open` để bật chrome kính mờ khi panel bung.
 */
export default function HeaderExploreMenu({
  groups,
  open,
  onOpenChange,
}: {
  groups: NavCategoryGroup[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, locale } = useTranslation();
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Escape đóng ở BẤT KỲ đâu trong panel (kể cả khi focus đang ở một link) và
  // trả focus về nút, nếu không người dùng bàn phím rơi vào khoảng không.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      onOpenChange(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  const label = t("header.explore");

  return (
    <ClickAwayListener onClickAway={() => open && onOpenChange(false)}>
      <Box sx={{ display: { xs: "none", md: "block" } }}>
        <Button
          ref={buttonRef}
          size="small"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() => onOpenChange(!open)}
          endIcon={
            // `IconProps` KHÔNG có prop `style` (`src/components/icons/types.ts:5-17`)
            // — chỉ `size`/`title`/`animate`/`className`/`sx`/`data-testid`.
            // Xoay bằng `sx`, `style` sẽ đỏ kiểu.
            <ChevronIcon
              size={16}
              sx={{
                transform: open ? "rotate(180deg)" : undefined,
                transition: "transform 200ms cubic-bezier(0.2,0.8,0.2,1)",
              }}
            />
          }
          sx={{
            color: open ? "primary.main" : "text.primary",
            fontWeight: 600,
            textTransform: "none",
            "&:hover": { color: "primary.main", backgroundColor: "action.hover" },
          }}
        >
          {label}
        </Button>

        {open ? (
          <Box
            component="nav"
            id={panelId}
            aria-label={label}
            sx={{
              position: "fixed",
              top: HEADER_HEIGHT,
              left: 0,
              right: 0,
              maxHeight: `calc(100dvh - ${HEADER_HEIGHT}px)`,
              overflowY: "auto",
              px: { xs: 2, sm: 3 },
              py: 3,
              backgroundColor: "background.paper",
              borderBottom: "1px solid",
              borderColor: "divider",
              boxShadow: "0 26px 44px -28px rgba(var(--lh-shadow-rgb),0.45)",
            }}
          >
            {groups.length === 0 ? (
              <Box sx={{ py: 1 }}>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {t("header.exploreEmpty")}
                </Typography>
                <Box
                  component={Link}
                  href="/courses"
                  onClick={() => onOpenChange(false)}
                  sx={{ color: "primary.main", fontWeight: 600, fontSize: "0.875rem" }}
                >
                  {t("header.exploreEmptyCta")}
                </Box>
              </Box>
            ) : (
              <Box
                sx={{
                  display: "grid",
                  gap: { xs: 2, md: "22px 26px" },
                  // auto-fit chứ không phải "5 cột cứng": tên môn tiếng Việt dài
                  // ("Giáo dục kinh tế & pháp luật") cần cột co giãn, và số nhóm
                  // là dữ liệu chứ không phải hằng số.
                  gridTemplateColumns: "repeat(auto-fit, minmax(178px, 1fr))",
                }}
              >
                {groups.map((group) => (
                  <Box key={group.group}>
                    <Typography
                      component="div"
                      sx={{
                        fontFamily: "var(--font-mono)",
                        fontSize: "0.63rem",
                        letterSpacing: "0.1em",
                        textTransform: "uppercase",
                        color: "text.secondary",
                        mb: 1.25,
                        pb: 0.875,
                        borderBottom: "1px solid",
                        borderColor: "divider",
                      }}
                    >
                      {resolveLocale(group.groupName, locale)}
                    </Typography>
                    <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
                      {group.items.map((item) => (
                        <Box component="li" key={item.slug}>
                          <Box
                            component={Link}
                            href={`/courses?category=${item.slug}`}
                            onClick={() => onOpenChange(false)}
                            sx={{
                              display: "block",
                              px: 0.875,
                              ml: "-7px",
                              py: 0.625,
                              borderRadius: `${radius.xs}px`,
                              fontSize: "0.855rem",
                              color: "text.primary",
                              textDecoration: "none",
                              "&:hover": { backgroundColor: "action.hover", color: "primary.main" },
                            }}
                          >
                            {resolveLocale(item.name, locale)}
                          </Box>
                        </Box>
                      ))}
                    </Box>
                  </Box>
                ))}
              </Box>
            )}

            {/* Rãnh cấp học — trục thứ hai, KHÔNG trộn vào các cột môn. */}
            <Box
              sx={{
                mt: 2.5,
                pt: 1.875,
                borderTop: "1px solid",
                borderColor: "divider",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 1.125,
              }}
            >
              <Typography
                component="span"
                sx={{
                  fontFamily: "var(--font-mono)",
                  fontSize: "0.72rem",
                  color: "text.secondary",
                }}
              >
                {t("header.byLevel")}
              </Typography>
              {COURSE_LEVELS.map((level) => (
                <Box
                  key={level}
                  component={Link}
                  href={`/courses?level=${level}`}
                  onClick={() => onOpenChange(false)}
                  sx={{
                    fontSize: "0.78rem",
                    fontWeight: 600,
                    px: 1.625,
                    py: 0.75,
                    borderRadius: `${radius.pill}px`,
                    border: "1px solid",
                    borderColor: "divider",
                    color: "text.primary",
                    textDecoration: "none",
                    "&:hover": {
                      borderColor: "primary.main",
                      color: "primary.main",
                      backgroundColor: "action.hover",
                    },
                  }}
                >
                  {t(`courses.index.levels.${level}`)}
                </Box>
              ))}
            </Box>
          </Box>
        ) : null}
      </Box>
    </ClickAwayListener>
  );
}
```

**Đã xác minh khi viết plan, dùng thẳng:** `radius.xs = 8` và `radius.pill = 9999`
(`src/styles/brand.config.ts:27-34`) · `COURSE_LEVELS` đúng 6 giá trị theo thứ tự
TIEU_HOC→MOI_CAP (`src/lib/validation.ts:91-98`) · `ChevronIcon` là `IconBase` với
`viewBox="0 0 24 24"` và **chỉ** nhận `size`/`title`/`animate`/`className`/`sx`/`data-testid`
(`src/components/icons/types.ts:5-17`) · `--lh-shadow-rgb` đang được dùng thật ở
`src/components/Header/index.tsx:82`.

- [ ] **Step 5: Chạy để thấy XANH**

```bash
npx vitest run src/components/Header/components/HeaderExploreMenu.test.tsx
```

Kỳ vọng: PASS 9/9.

- [ ] **Step 6: Gắn vào Header**

`src/components/Header/index.tsx` — thêm state + render trong cụm trái, và cho panel bật chrome:

```tsx
const [exploreOpen, setExploreOpen] = useState(false);
// …
backgroundColor: isScrolled || exploreOpen ? "background.header" : "transparent",
backdropFilter: isScrolled || exploreOpen ? "blur(12px)" : "none",
borderColor: isScrolled || exploreOpen ? "divider" : "transparent",
```

```tsx
<HeaderMyLearningLink />
<HeaderExploreMenu groups={navCategories} open={exploreOpen} onOpenChange={setExploreOpen} />
```

Lý do bật chrome: header vốn **trong suốt** khi chưa cuộn (index.tsx:78) — panel mờ đục bung ra
dưới một dải trong suốt trông như hai mặt phẳng rời nhau.

- [ ] **Step 7: Test tích hợp ở Header**

Thêm vào `src/components/Header/index.test.tsx` (bỏ mock cho `HeaderExploreMenu` — ta muốn hàng
thật):

```tsx
it("mega-menu dựng từ navCategories được truyền vào", async () => {
  const user = userEvent.setup();
  renderWithProviders(<Header navCategories={NAV} />, { locale: "vi" });
  await user.click(screen.getByRole("button", { name: "Khám phá" }));
  expect(screen.getByRole("link", { name: "Toán học" })).toHaveAttribute(
    "href",
    "/courses?category=toan",
  );
});

it("navCategories rỗng vẫn mở được menu và hiện trạng thái trống", async () => {
  const user = userEvent.setup();
  renderWithProviders(<Header navCategories={[]} />, { locale: "vi" });
  await user.click(screen.getByRole("button", { name: "Khám phá" }));
  expect(screen.getByText("Chưa có môn học nào để khám phá.")).toBeInTheDocument();
});
```

- [ ] **Step 8: Chạy cả họ file + tự soi QA**

```bash
npx vitest run src/components/Header
```

Tự soi (ghi rủi ro vào commit body dù không sửa): panel `position: fixed` nằm **bên trong** header
có `pointerEvents: "none"` — nó thừa hưởng `pointerEvents: "auto"` từ cụm trái, **hãy xác nhận
bằng mắt ở Task 8**, đây đúng là loại lỗi jsdom không bao giờ bắt được.

- [ ] **Step 9: Commit**

```bash
npx prettier --write src/components/Header/components/HeaderExploreMenu.tsx src/components/Header/components/HeaderExploreMenu.test.tsx src/components/Header/index.tsx src/components/Header/index.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add -A
git commit -m "feat(header): mega-menu Khám phá dựng từ Category, rãnh cấp học tách riêng"
```

---

## Task 5: `HeaderPricingLink` — nút "Bảng giá" + luật brand

**Files:**

- Create: `src/components/Header/components/HeaderPricingLink.tsx`
- Test: `src/components/Header/components/HeaderPricingLink.test.tsx`
- Modify: `src/components/Header/index.tsx`

**Interfaces:**

- Consumes: `useBrand()` (`src/brands/BrandContext.tsx:29`), `useTranslation`, key `header.pricing`
  (đã thêm ở Task 4).
- Produces: `export default function HeaderPricingLink(): JSX.Element | null;`

- [ ] **Step 1: Viết test ĐỎ trước**

```tsx
import { describe, expect, it } from "vitest";
import { BrandProvider } from "@/brands/BrandContext";
import { renderWithProviders, screen } from "../../../../test/render";
import HeaderPricingLink from "./HeaderPricingLink";

describe("HeaderPricingLink", () => {
  it("brand mặc định (Nhà Nhỏ, flags.billing=true): hiện link tới /pricing", () => {
    renderWithProviders(
      <BrandProvider brandId="nha-nho">
        <HeaderPricingLink />
      </BrandProvider>,
      { locale: "vi" },
    );
    expect(screen.getByRole("link", { name: "Bảng giá" })).toHaveAttribute("href", "/pricing");
  });

  it("brand flags.billing=false (Học Vui): KHÔNG render gì cả", () => {
    const { container } = renderWithProviders(
      <BrandProvider brandId="hoc-vui">
        <HeaderPricingLink />
      </BrandProvider>,
      { locale: "vi" },
    );
    expect(screen.queryByRole("link", { name: "Bảng giá" })).not.toBeInTheDocument();
    expect(container).toBeEmptyDOMElement();
  });

  it("nhãn theo locale en", () => {
    renderWithProviders(
      <BrandProvider brandId="nha-nho">
        <HeaderPricingLink />
      </BrandProvider>,
      { locale: "en" },
    );
    expect(screen.getByRole("link", { name: "Pricing" })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

```bash
npx vitest run src/components/Header/components/HeaderPricingLink.test.tsx
```

- [ ] **Step 3: Viết component**

```tsx
"use client";

import { Button } from "@mui/material";
import Link from "next/link";
import { useBrand } from "@/brands/BrandContext";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Nút "Bảng giá" trong header.
 *
 * Brand có `flags.billing: false` (Học Vui — `src/brands/hoc-vui.ts:215`) thì
 * KHÔNG render. Đây là **vệ sinh thương hiệu, không phải ranh giới bảo mật** —
 * RBAC/billing phía server vẫn brand-agnostic (`src/brands/types.ts:116-118`).
 *
 * Ẩn dưới `md`: ở màn hình hẹp mục này nằm trong drawer (HeaderMobileNav).
 */
export default function HeaderPricingLink() {
  const { t } = useTranslation();
  const brand = useBrand();

  if (!brand.flags.billing) return null;

  return (
    <Button
      component={Link}
      href="/pricing"
      size="small"
      sx={{
        display: { xs: "none", md: "inline-flex" },
        color: "text.primary",
        fontWeight: 600,
        textTransform: "none",
        "&:hover": { color: "primary.main", backgroundColor: "action.hover" },
      }}
    >
      {t("header.pricing")}
    </Button>
  );
}
```

- [ ] **Step 4: Chạy để thấy XANH**

```bash
npx vitest run src/components/Header/components/HeaderPricingLink.test.tsx
```

- [ ] **Step 5: Gắn vào Header + test tích hợp**

Trong `src/components/Header/index.tsx`, ngay sau `<HeaderExploreMenu … />`:

```tsx
<HeaderPricingLink />
```

Thêm vào `src/components/Header/index.test.tsx` — **`useBrand` đang bị mock ở dòng 9-14 của file
đó**, phải mở rộng mock để có `flags`, nếu không component sẽ nổ khi đọc `brand.flags.billing`:

```tsx
vi.mock("@/brands/BrandContext", () => ({
  useBrand: () => ({
    siteName: "Nhà Nhỏ",
    assets: { logo: "/logo.png", favicon: "/icon.ico" },
    flags: { billing: true, socialLogin: true },
  }),
}));
```

> Giữ **mock phẳng** như file đang có (dòng 9-14), chỉ thêm `flags` — file test này không dùng
> `BrandProvider` nên **không cần `importActual`**, và `importActual` là bẫy đã biết (memory
> `test-mocking-gotchas-nextnav-and-stubs`: nó phá mock toàn cục ở `test/setup.ts`).
> Thiếu `flags` thì `HeaderPricingLink` nổ `Cannot read properties of undefined (reading 'billing')`
> — nhớ rằng mock này che **toàn bộ** module, không chỉ phần đang dùng.

- [ ] **Step 6: Chạy + commit**

```bash
npx vitest run src/components/Header
npx prettier --write src/components/Header/components/HeaderPricingLink.tsx src/components/Header/components/HeaderPricingLink.test.tsx src/components/Header/index.tsx src/components/Header/index.test.tsx
git add -A
git commit -m "feat(header): nút Bảng giá, ẩn với brand tắt billing"
```

---

## 🔍 CHECKPOINT 1 — owner xem bản desktop

Dừng lại. Chạy `npm run dev`, mở `/courses` ở **1440px, 1280px và 1024px**, chụp màn hình:
header + mega-menu mở. Owner xác nhận bố cục trước khi làm mobile. Câu cần trả lời bằng ảnh:

1. Header có tràn/chồng chữ ở 1024px sau khi đã gỡ đồng hồ không?
2. Panel có bung đúng full-bleed dưới header, bấm được (pointer-events) không?
3. Tên môn dài nhất ("Giáo dục kinh tế & pháp luật") có tràn cột không?

---

## Task 6: `HeaderHelpMenu` + prop `help` của `UtilityControls`

**Files:**

- Create: `src/components/Header/components/HeaderHelpMenu.tsx`,
  `src/components/Header/components/HeaderHelpMenu.test.tsx`
- Modify: `src/components/Header/components/UtilityControls.tsx`,
  `src/components/Header/components/UtilityControls.test.tsx`, `src/brands/types.ts`,
  `src/i18n/messages/vi.ts` + `en.ts`, `src/components/Header/index.tsx`

**Interfaces:**

- Consumes: `useBrand()`, `useTranslation`.
- Produces: `export default function HeaderHelpMenu(): JSX.Element;` và
  `UtilityControls` nhận thêm `help?: boolean` (**mặc định `false`**).

- [ ] **Step 1: Thêm mối nối `support` vào brand types (chưa brand nào khai)**

`src/brands/types.ts`, cạnh khối `email` (dòng ~112):

```ts
  /** Kênh nhắn tin hỗ trợ hiện trong popover "?" của header. CHƯA brand nào khai
   *  (owner chốt 2026-08-09: dùng Messenger, URL để sau) ⇒ mục đó không render.
   *  Bật = thêm một dòng ở brand tương ứng, không sửa component. */
  support?: { messengerUrl: string };
```

- [ ] **Step 2: Thêm key i18n**

`vi.ts` khối `header`:

```ts
    helpTitle: "Cần giúp gì?",
    helpCenter: "Trung tâm hướng dẫn",
    quickStart: "Bắt đầu nhanh",
    contactSupport: "Nhắn cho đội hỗ trợ",
```

`en.ts` khối `header`:

```ts
    helpTitle: "Need a hand?",
    helpCenter: "Help center",
    quickStart: "Quick start",
    contactSupport: "Message our support team",
```

(`header.help` = "Hướng dẫn"/"Help guide" **đã có sẵn** — dùng làm `aria-label` của nút "?".)

- [ ] **Step 3: Viết test ĐỎ trước**

```tsx
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../../test/render";
import HeaderHelpMenu from "./HeaderHelpMenu";

const mockBrand = vi.fn();
vi.mock("@/brands/BrandContext", () => ({ useBrand: () => mockBrand() }));

describe("HeaderHelpMenu", () => {
  it("brand chưa khai kênh hỗ trợ ⇒ đúng 2 mục, KHÔNG có mục nhắn tin chết", async () => {
    mockBrand.mockReturnValue({ flags: { billing: true } });
    const user = userEvent.setup();
    renderWithProviders(<HeaderHelpMenu />, { locale: "vi" });

    await user.click(screen.getByRole("button", { name: "Hướng dẫn" }));
    expect(screen.getByRole("menuitem", { name: "Trung tâm hướng dẫn" })).toHaveAttribute(
      "href",
      "/help",
    );
    expect(screen.getByRole("menuitem", { name: "Bắt đầu nhanh" })).toHaveAttribute(
      "href",
      "/help/getStarted",
    );
    expect(screen.queryByRole("menuitem", { name: "Nhắn cho đội hỗ trợ" })).not.toBeInTheDocument();
  });

  it("brand có support.messengerUrl ⇒ mục thứ 3 mở tab mới, có rel chống tabnabbing", async () => {
    mockBrand.mockReturnValue({
      flags: { billing: true },
      support: { messengerUrl: "https://m.me/nhanho" },
    });
    const user = userEvent.setup();
    renderWithProviders(<HeaderHelpMenu />, { locale: "vi" });

    await user.click(screen.getByRole("button", { name: "Hướng dẫn" }));
    const item = screen.getByRole("menuitem", { name: "Nhắn cho đội hỗ trợ" });
    expect(item).toHaveAttribute("href", "https://m.me/nhanho");
    expect(item).toHaveAttribute("target", "_blank");
    expect(item).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("aria-expanded phản ánh trạng thái mở", async () => {
    mockBrand.mockReturnValue({ flags: { billing: true } });
    const user = userEvent.setup();
    renderWithProviders(<HeaderHelpMenu />, { locale: "vi" });
    const btn = screen.getByRole("button", { name: "Hướng dẫn" });
    expect(btn).toHaveAttribute("aria-expanded", "false");
    await user.click(btn);
    expect(btn).toHaveAttribute("aria-expanded", "true");
  });

  it("Escape đóng popover", async () => {
    mockBrand.mockReturnValue({ flags: { billing: true } });
    const user = userEvent.setup();
    renderWithProviders(<HeaderHelpMenu />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Hướng dẫn" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menuitem", { name: "Trung tâm hướng dẫn" })).not.toBeInTheDocument();
  });
});
```

Và trong `UtilityControls.test.tsx`:

```tsx
it("mặc định KHÔNG có nút trợ giúp — landing/GuestGate giữ nguyên hình dạng", () => {
  renderWithProviders(<UtilityControls />, { locale: "vi" });
  expect(screen.queryByRole("button", { name: "Hướng dẫn" })).not.toBeInTheDocument();
});

it("help ⇒ hiện nút trợ giúp", () => {
  renderWithProviders(<UtilityControls help />, { locale: "vi" });
  expect(screen.getByRole("button", { name: "Hướng dẫn" })).toBeInTheDocument();
});
```

- [ ] **Step 4: Chạy để thấy ĐỎ**

```bash
npx vitest run src/components/Header/components/HeaderHelpMenu.test.tsx src/components/Header/components/UtilityControls.test.tsx
```

- [ ] **Step 5: Viết component**

```tsx
"use client";

import {
  IconButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Menu,
  MenuItem,
  Tooltip,
} from "@mui/material";
import Link from "next/link";
import { useState } from "react";
import { useBrand } from "@/brands/BrandContext";
import { BookOpenIcon, ChatIcon, HelpIcon, PublishIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Popover "?" trong cụm tiện ích phải (spec §3.4 — giống Coursera, không chiếm
 * chỗ nav). Ba mục trỏ tới thứ ĐÃ tồn tại: `/help`, nhóm `getStarted`
 * (`src/app/help/content/getStarted.mdx`), và kênh nhắn tin của brand.
 *
 * Mục thứ ba chỉ render khi brand khai `support.messengerUrl` — owner chốt
 * 2026-08-09 dùng Messenger nhưng URL để sau, nên không brand nào khai và mục
 * này hiện đang ẩn. Menu không được chứa mục dẫn tới hư không.
 *
 * Dùng MUI `Menu` (không phải panel tự dựng như mega-menu): nó đã lo Escape,
 * click-ra-ngoài và focus. Vì `Menu` là modal, mở popover này trong lúc mega-menu
 * đang mở sẽ đóng mega trước — hai thứ không bao giờ mở cùng lúc.
 */
export default function HeaderHelpMenu() {
  const { t } = useTranslation();
  const brand = useBrand();
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const close = () => setAnchor(null);
  const messengerUrl = brand.support?.messengerUrl;

  return (
    <>
      <Tooltip title={t("header.help")}>
        <IconButton
          size="small"
          aria-label={t("header.help")}
          aria-expanded={Boolean(anchor)}
          onClick={(e) => setAnchor(e.currentTarget)}
          sx={{ color: "text.secondary", "&:hover": { color: "primary.main" } }}
        >
          <HelpIcon size={20} />
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={close}>
        <ListSubheader disableSticky sx={{ bgcolor: "transparent", lineHeight: 2.2 }}>
          {t("header.helpTitle")}
        </ListSubheader>
        <MenuItem component={Link} href="/help" onClick={close}>
          <ListItemIcon>
            <BookOpenIcon size={18} />
          </ListItemIcon>
          <ListItemText>{t("header.helpCenter")}</ListItemText>
        </MenuItem>
        <MenuItem component={Link} href="/help/getStarted" onClick={close}>
          <ListItemIcon>
            <PublishIcon size={18} />
          </ListItemIcon>
          <ListItemText>{t("header.quickStart")}</ListItemText>
        </MenuItem>
        {messengerUrl ? (
          <MenuItem
            component="a"
            href={messengerUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={close}
          >
            <ListItemIcon>
              <ChatIcon size={18} />
            </ListItemIcon>
            <ListItemText>{t("header.contactSupport")}</ListItemText>
          </MenuItem>
        ) : null}
      </Menu>
    </>
  );
}
```

**Kiểm trước:** `ChatIcon` và `PublishIcon` có thật trong `src/components/icons/index.ts` không
(`GROUP_ICONS` ở `src/components/HelpGuide/groupIcons.ts:19-27` đang dùng cả hai ⇒ có). Nếu
`MenuItem component={Link}` không cho ra `role="menuitem"` có `href` trong jsdom, đọc
`node_modules/@mui/material/MenuItem/MenuItem.js` rồi sửa **test** cho khớp hành vi thật —
**không** đổi component để chiều test.

- [ ] **Step 6: Thêm prop `help` vào `UtilityControls`**

```tsx
  /** Show the "?" help popover (D-355). Default OFF: the landings and GuestGate
   *  keep their current shape; only the global header opts in. */
  help?: boolean;
```

```tsx
export default function UtilityControls({
  weather = true,
  language = true,
  notifications = true,
  account = true,
  help = false,
  frosted = false,
  sx,
}: UtilityControlsProps) {
```

Render **trước** language (thứ tự spec §3.1: `[?] [🌐] [🔔] [avatar]`):

```tsx
{
  help ? <HeaderHelpMenu /> : null;
}
{
  language ? <HeaderLanguageToggle /> : null;
}
```

Và ở `src/components/Header/index.tsx` đổi thành:

```tsx
<UtilityControls weather={false} help account sx={{ pointerEvents: "auto" }} />
```

- [ ] **Step 7: Chạy để thấy XANH + kiểm 3 bề mặt không đổi**

```bash
npx vitest run src/components/Header src/components/Landing src/app/courses/components/GuestGate.test.tsx
```

Kỳ vọng: xanh hết. Nếu `GuestGate.test.tsx` không tồn tại thì bỏ khỏi lệnh (kiểm bằng `ls` trước,
đừng đoán).

- [ ] **Step 8: Commit**

```bash
npx prettier --write src/components/Header/components/HeaderHelpMenu.tsx src/components/Header/components/HeaderHelpMenu.test.tsx src/components/Header/components/UtilityControls.tsx src/components/Header/components/UtilityControls.test.tsx src/brands/types.ts src/i18n/messages/vi.ts src/i18n/messages/en.ts src/components/Header/index.tsx
git add -A
git commit -m "feat(header): popover trợ giúp trong cụm tiện ích, mối nối kênh hỗ trợ theo brand"
```

---

## Task 7: `HeaderMobileNav` — hamburger + drawer cho `< md`

**Files:**

- Create: `src/components/Header/components/HeaderMobileNav.tsx`,
  `src/components/Header/components/HeaderMobileNav.test.tsx`
- Modify: `src/components/Header/index.tsx`, `src/i18n/messages/vi.ts` + `en.ts`

**Interfaces:**

- Consumes: `NavCategoryGroup`, `useBrand()`, `COURSE_LEVELS`, `resolveLocale`.
- Produces: `export default function HeaderMobileNav(props: { groups: NavCategoryGroup[] }): JSX.Element;`

- [ ] **Step 1: Thêm key i18n**

`vi.ts` / `en.ts` khối `header`: `openMenu: "Mở menu"` / `"Open menu"`.

- [ ] **Step 2: Viết test ĐỎ trước**

```tsx
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent, within } from "../../../../test/render";
import type { NavCategoryGroup } from "@/lib/nav-categories";
import HeaderMobileNav from "./HeaderMobileNav";

const mockBrand = vi.fn();
vi.mock("@/brands/BrandContext", () => ({ useBrand: () => mockBrand() }));

const GROUPS: NavCategoryGroup[] = [
  {
    group: "khtn-cong-nghe",
    groupName: { en: "Natural Sciences", vi: "Khoa học tự nhiên" },
    items: [{ slug: "toan", name: { en: "Mathematics", vi: "Toán học" } }],
  },
];

describe("HeaderMobileNav", () => {
  it("đóng mặc định: không có nội dung drawer trong DOM", () => {
    mockBrand.mockReturnValue({ flags: { billing: true } });
    renderWithProviders(<HeaderMobileNav groups={GROUPS} />, { locale: "vi" });
    expect(screen.getByRole("button", { name: "Mở menu" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Toán học" })).not.toBeInTheDocument();
  });

  it("mở drawer: có môn, có cấp học, có Bảng giá", async () => {
    mockBrand.mockReturnValue({ flags: { billing: true } });
    const user = userEvent.setup();
    renderWithProviders(<HeaderMobileNav groups={GROUPS} />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Mở menu" }));

    const drawer = screen.getByRole("presentation");
    expect(within(drawer).getByRole("link", { name: "Toán học" })).toHaveAttribute(
      "href",
      "/courses?category=toan",
    );
    expect(within(drawer).getByRole("link", { name: "Tiểu học" })).toHaveAttribute(
      "href",
      "/courses?level=TIEU_HOC",
    );
    expect(within(drawer).getByRole("link", { name: "Bảng giá" })).toHaveAttribute(
      "href",
      "/pricing",
    );
  });

  it("brand tắt billing: drawer KHÔNG có Bảng giá (cùng luật với desktop)", async () => {
    mockBrand.mockReturnValue({ flags: { billing: false } });
    const user = userEvent.setup();
    renderWithProviders(<HeaderMobileNav groups={GROUPS} />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Mở menu" }));
    expect(screen.queryByRole("link", { name: "Bảng giá" })).not.toBeInTheDocument();
  });

  it("chưa có môn nào: drawer vẫn dùng được, có trạng thái trống + cấp học", async () => {
    mockBrand.mockReturnValue({ flags: { billing: true } });
    const user = userEvent.setup();
    renderWithProviders(<HeaderMobileNav groups={[]} />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Mở menu" }));
    expect(screen.getByText("Chưa có môn học nào để khám phá.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tiểu học" })).toBeInTheDocument();
  });

  it("bấm một link thì drawer đóng", async () => {
    mockBrand.mockReturnValue({ flags: { billing: true } });
    const user = userEvent.setup();
    renderWithProviders(<HeaderMobileNav groups={GROUPS} />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Mở menu" }));
    await user.click(screen.getByRole("link", { name: "Toán học" }));
    expect(screen.queryByRole("link", { name: "Toán học" })).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Chạy để thấy ĐỎ**

```bash
npx vitest run src/components/Header/components/HeaderMobileNav.test.tsx
```

- [ ] **Step 4: Viết component**

```tsx
"use client";

import { Box, Divider, Drawer, IconButton, Typography } from "@mui/material";
import Link from "next/link";
import { useState } from "react";
import { useBrand } from "@/brands/BrandContext";
import { MenuIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import type { NavCategoryGroup } from "@/lib/nav-categories";
import { COURSE_LEVELS } from "@/lib/validation";
import { radius } from "@/styles/brand.config";
import { resolveLocale } from "@/utils/resolve-locale";

/**
 * Điều hướng cho `< md` (spec §3.5): "Khám phá" gộp vào nút menu, "Bảng giá"
 * xuống drawer. Ẩn/hiện bằng breakpoint CSS chứ không bằng `useDevice()` —
 * `useMediaQuery` trả false ở render đầu nên nav desktop sẽ nhấp nháy trên máy hẹp.
 *
 * `Drawer` KHÔNG `keepMounted`: nội dung chỉ tồn tại khi mở, nên ở jsdom (nơi
 * media query không chạy) không có link nào trùng tên với mega-menu desktop.
 *
 * Luật `flags.billing` phải KHỚP với HeaderPricingLink — hai bề mặt, một luật.
 */
export default function HeaderMobileNav({ groups }: { groups: NavCategoryGroup[] }) {
  const { t, locale } = useTranslation();
  const brand = useBrand();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  const linkSx = {
    display: "block",
    py: 0.75,
    fontSize: "0.9rem",
    color: "text.primary",
    textDecoration: "none",
    "&:hover": { color: "primary.main" },
  } as const;

  return (
    <Box sx={{ display: { xs: "inline-flex", md: "none" } }}>
      <IconButton
        size="small"
        aria-label={t("header.openMenu")}
        aria-expanded={open}
        onClick={() => setOpen(true)}
        sx={{ color: "text.primary" }}
      >
        <MenuIcon size={22} />
      </IconButton>

      <Drawer anchor="left" open={open} onClose={close}>
        <Box sx={{ width: 280, p: 2 }} role="none">
          <Typography sx={{ fontWeight: 700, mb: 1 }}>{t("header.explore")}</Typography>

          {groups.length === 0 ? (
            <Typography variant="body2" sx={{ color: "text.secondary", mb: 1 }}>
              {t("header.exploreEmpty")}
            </Typography>
          ) : (
            groups.map((group) => (
              <Box key={group.group} sx={{ mb: 1.5 }}>
                <Typography
                  component="div"
                  sx={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "0.63rem",
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    color: "text.secondary",
                    mb: 0.5,
                  }}
                >
                  {resolveLocale(group.groupName, locale)}
                </Typography>
                {group.items.map((item) => (
                  <Box
                    key={item.slug}
                    component={Link}
                    href={`/courses?category=${item.slug}`}
                    onClick={close}
                    sx={linkSx}
                  >
                    {resolveLocale(item.name, locale)}
                  </Box>
                ))}
              </Box>
            ))
          )}

          <Divider sx={{ my: 1.5 }} />
          <Typography sx={{ fontWeight: 700, mb: 1 }}>{t("header.byLevel")}</Typography>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
            {COURSE_LEVELS.map((level) => (
              <Box
                key={level}
                component={Link}
                href={`/courses?level=${level}`}
                onClick={close}
                sx={{
                  fontSize: "0.78rem",
                  fontWeight: 600,
                  px: 1.5,
                  py: 0.625,
                  borderRadius: `${radius.pill}px`,
                  border: "1px solid",
                  borderColor: "divider",
                  color: "text.primary",
                  textDecoration: "none",
                }}
              >
                {t(`courses.index.levels.${level}`)}
              </Box>
            ))}
          </Box>

          {brand.flags.billing ? (
            <>
              <Divider sx={{ my: 1.5 }} />
              <Box
                component={Link}
                href="/pricing"
                onClick={close}
                sx={{ ...linkSx, fontWeight: 700 }}
              >
                {t("header.pricing")}
              </Box>
            </>
          ) : null}
        </Box>
      </Drawer>
    </Box>
  );
}
```

**Kiểm trước:** `role="presentation"` là role MUI `Drawer` gắn cho `Modal` root — xác minh trong
`node_modules/@mui/material/Drawer/Drawer.js` / `Modal`; nếu khác, sửa **test** cho khớp hành vi
thật, đừng nhét role giả vào component.

- [ ] **Step 5: Chạy để thấy XANH**

```bash
npx vitest run src/components/Header/components/HeaderMobileNav.test.tsx
```

- [ ] **Step 6: Gắn vào Header + test tích hợp**

Trong cụm trái của `src/components/Header/index.tsx`, **trước** logo (thói quen hamburger bên trái)
hoặc ngay sau — chọn một, rồi chốt bằng ảnh ở Checkpoint 2:

```tsx
<HeaderMobileNav groups={navCategories} />
```

Thêm vào `src/components/Header/index.test.tsx`:

```tsx
it("có cả lối vào desktop và lối vào mobile, tên khả truy cập khác nhau", () => {
  renderWithProviders(<Header navCategories={NAV} />, { locale: "vi" });
  expect(screen.getByRole("button", { name: "Khám phá" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Mở menu" })).toBeInTheDocument();
});
```

- [ ] **Step 7: Commit**

```bash
npx vitest run src/components/Header
npx prettier --write src/components/Header/components/HeaderMobileNav.tsx src/components/Header/components/HeaderMobileNav.test.tsx src/components/Header/index.tsx src/components/Header/index.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add -A
git commit -m "feat(header): drawer điều hướng cho màn hình hẹp"
```

---

## 🔍 CHECKPOINT 2 — owner xem bản mobile

Chụp `/courses` ở **900px, 768px và 375px**: hamburger, drawer mở, cụm tiện ích phải có "?".
Owner xác nhận vị trí hamburger (trái logo hay phải logo) và ngưỡng 900px.

---

## Task 8: Kiểm chứng thật, QA 5 vai, và đóng phiên

**Files:** không tạo file nguồn mới. Sửa `docs/changelogs.html` (append) + memory ngoài repo.

- [ ] **Step 1: Toàn bộ suite + build + lint**

```bash
npm run test:run 2>&1 | tail -30
npm run lint
npm run build
```

Kỳ vọng: **0 test đỏ** (mốc gần nhất 649 file / 7312 test xanh — D-353; mọi đỏ là của nhánh này).
`lint` còn 9 lỗi cũ ở `src/components/icons/*.js` — **nợ có sẵn trên master, nhánh này không đụng**;
đừng "sửa cho xanh". `build` phải xanh: nó bắt được lỗi kiểu mà vitest bỏ lọt (D-353).

- [ ] **Step 2: Coverage phần code mới**

```bash
npx vitest run --coverage src/lib/nav-categories.ts src/components/Header
```

Ngưỡng: **≥70% branches trên code mới** (D-234). Thiếu thì thêm test, **không** hạ
`coverage-baseline.json` hay floor.

- [ ] **Step 3: Rà tay 5 vai trên `npm run dev`** — ghi kết quả vào commit body

| Vai                      | Phải thấy                                                                               | Bẫy đang soi                                                                                                                                                                                                                                                                                                                           |
| ------------------------ | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Khách chưa đăng nhập** | Chỉ những môn có khoá `PUBLIC`                                                          | Khoá `DRAFT`/`PRIVATE` **không được** làm một môn xuất hiện. Kiểm bằng cách đặt một khoá DRAFT vào một môn không có khoá public nào khác ⇒ môn đó phải **vắng mặt** với khách.                                                                                                                                                         |
| **student**              | Thêm môn của khoá đã ghi danh / được mời                                                |                                                                                                                                                                                                                                                                                                                                        |
| **teacher (owner)**      | Thêm môn của khoá **mình sở hữu**, kể cả DRAFT                                          | Đây là nhánh dễ mất nhất nếu ai đó thay `courseListWhere` bằng `visibility: "PUBLIC"` cứng.                                                                                                                                                                                                                                            |
| **co-teacher ACCEPTED**  | Giống student — **`courseListWhere` KHÔNG có nhánh co-teacher** (`get-course.ts:34-41`) | **Rủi ro đã thấy, cố ý không sửa ở pha này:** co-teacher của một khoá `DRAFT` mà không ghi danh sẽ **không** thấy môn đó trong menu. Đúng với hành vi hiện tại của `/courses`, nên menu và trang lọc vẫn khớp nhau. Nếu owner muốn đổi thì phải sửa `courseListWhere` — ảnh hưởng cả catalog, là việc riêng. **Ghi vào Decision Log.** |
| **admin**                | Mọi môn có ≥1 khoá học                                                                  |                                                                                                                                                                                                                                                                                                                                        |

Cộng thêm, với **brand Học Vui** (đổi host hoặc ép `brandId`): "Bảng giá" **biến mất** ở cả header
lẫn drawer.

- [ ] **Step 4: Rà a11y + tương tác bằng trình duyệt thật**

- `Tab` từ nút "Khám phá" đi vào panel theo thứ tự DOM; `Escape` đóng và focus quay về nút.
- Mở "?" trong lúc mega-menu đang mở ⇒ mega đóng, **không bao giờ mở đồng thời cả hai**.
- Bấm vào khoảng trống giữa header (vùng `pointerEvents: none`) vẫn xuyên xuống nội dung.
- Panel cuộn được khi cửa sổ thấp (~600px chiều cao).
- Double-click nhanh vào "Khám phá" không kẹt trạng thái.

- [ ] **Step 5: Đo chi phí truy vấn (rủi ro mở spec §12.5)**

Bật log truy vấn hoặc đo thời gian TTFB của `/courses` trước/sau. Ghi con số thật vào Decision Log.
Nếu chi phí đáng kể, **đừng tự thêm cache** — báo owner, đó là quyết định riêng.

- [ ] **Step 6: Decision Log**

`Edit` phần đuôi `];` của `DECISIONS[]` trong `docs/changelogs.html` (**không đọc cả file**), thêm
`D-355` với: quyết định #1/#2 (chỉ môn có khoá học nhìn thấy được) và lý do; gỡ đồng hồ khỏi header;
`help` mặc định tắt ở `UtilityControls`; mối nối `support.messengerUrl` chưa brand nào khai; lỗ
co-teacher trong `courseListWhere` (đã thấy, cố ý không sửa); số đo test/coverage/chi phí truy vấn.

- [ ] **Step 7: Memory ngoài repo**

Cập nhật `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\landing-header-pricing-theme-epic.md`
(pha 1 xong, còn 5 pha) + một dòng chỉ mục trong `MEMORY.md` nếu tạo file mới.

- [ ] **Step 8: Kết thúc nhánh**

Dùng `superpowers:finishing-a-development-branch`. Kiểm bằng `git log master..` /
`git reflog show master` trước khi tuyên bố đã merge — môi trường này tự merge+push (memory
`media-trash-epic-phase-a`).

---

## Rủi ro đã thấy — nêu ra dù không sửa ở pha này

1. **`courseListWhere` không có nhánh co-teacher** (`src/utils/get-course.ts:34-41`). Co-teacher
   ACCEPTED của một khoá `DRAFT` không thấy môn đó trong menu. Nhất quán với `/courses` hiện tại nên
   **không sửa** ở pha 1; sửa là đụng catalog.
2. **Một truy vấn `Category` mỗi request, kể cả nơi header bị ẩn** (`/login`, `/courses/x/learn`) vì
   root layout chạy mọi route. Đo ở Task 8 Step 5.
3. **Prop `weather` của `UtilityControls` trở thành mã chết** sau khi gỡ đồng hồ: cả 3 chỗ dùng
   (`Landing/index.tsx:113`, `HocVuiLanding.tsx:97`, `GuestGate.tsx:116`) đều truyền `weather={false}`,
   và Header cũng vậy. Dọn nó là **sửa component chung** ⇒ phải hỏi owner. Không tự làm.
4. **Mega-menu không có icon theo môn** dù mockup vẽ chấm màu — đó là pha 6. Cột sẽ trông thưa hơn
   mockup; đây là chủ ý, không phải thiếu sót.
5. **Panel nằm trong header `pointerEvents: "none"`.** Chỉ trình duyệt thật chứng minh được nó bấm
   được; jsdom luôn nói "có".
