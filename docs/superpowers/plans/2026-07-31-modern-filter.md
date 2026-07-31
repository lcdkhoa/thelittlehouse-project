# ModernFilter Implementation Plan

> **For agentic workers:** Thi hành tuần tự theo task. Mỗi step là một hành động 2-5 phút. Checkbox `- [ ]` để theo dõi. **Không nhảy cóc task, không gộp task.**

> **Trạng thái phiên (2026-07-31):** Pha 1 (Task 1–11) **đã thi hành + commit** trên `feat/modern-filter`. Checkpoint 1 xanh (lint/build + 579 file / 6088 test). Decision Log: D-300.
>
> **Đã qua rà QA (D-301):** vá 4 lỗi — nhóm ngày `["custom","",""]` bị đếm là đang lọc (badge nói dối + nhảy về trang 1 vô ích); Popover `width: 100vw` bị đẩy `left:-16px` trên mobile; lọc `tier=free` mù `NULL`; `?filter=overSeats,x` làm chip và server lệch nhau. Kèm **một lỗ hạ tầng test**: `src/app/admin/users/build-where.test.ts` không khớp project vitest nào nên **chưa từng chạy** (đã thêm `src/app/**/*.test.ts` vào project `unit`), và bổ sung `page.test.tsx` cho `/admin/orders` + `/admin/audits` — gồm test reset-về-trang-1 mà §6.7 của spec đã hứa. **Owner đã rà tay 3 trang và DUYỆT Checkpoint 1 (2026-07-31)** ⇒ **pha 2 (Task 12–17) được phép bắt đầu.**

**Goal:** Thay toàn bộ toolbar filter dạng hàng dropdown bằng một component popup dùng chung `ModernFilter`, hỗ trợ multi-select, áp dụng cho 10 bề mặt có tìm kiếm.

**Architecture:** `ModernFilter` là component **controlled thuần UI** — nhận `value` (giá trị đã áp dụng) và `onApply`, không fetch, không đụng URL, không biết Prisma. Nơi dùng tự dịch `FilterValues` thành query param (admin/teach) hoặc predicate client-side (roster). Ba module logic thuần (`date-range`, `filter-params`, `csvEnum`/`csvString`) tách khỏi JSX để test được.

**Tech Stack:** Next.js 16 App Router · React 19 · MUI 9 + Emotion · TypeScript · Prisma 7 (PostgreSQL) · Zod · Vitest + Testing Library

**Spec:** `docs/superpowers/specs/2026-07-31-modern-filter-design.md` — đọc trước khi bắt đầu.

---

## Global Constraints

Áp dụng cho **mọi** task. Vi phạm bất kỳ dòng nào là task chưa xong.

1. **KHÔNG BỊA CODE.** Mọi khẳng định về hành vi phải dựa trên thứ vừa đọc tận mắt trong repo hoặc `node_modules`. Chưa xác minh được thì `grep`/`Read` trước, hoặc dừng hỏi owner. Không đoán rồi viết như sự thật.
2. **i18n bắt buộc song ngữ.** Mọi chuỗi người dùng nhìn thấy phải có ở **cả** `src/i18n/messages/vi.ts` **và** `src/i18n/messages/en.ts`. Không hardcode chuỗi UI trong component.
3. **Không hardcode màu/kích thước.** Lấy từ `theme.palette.*` / `theme.typography.*`. Không có dark mode — **không** thêm `theme.applyStyles("dark", …)` hay selector `[data-color-scheme]`.
4. **Dùng lại component chung.** Công tắc on/off → `ModernToggle` (không import `Switch` của MUI). Ngày giờ → `ModernDateTimePicker` (không dùng `<input type="date">`). Chip → `ModernChip`. Ô nhập → `ModernTextField`.
5. **Prettier chỉ trên file đã sửa:** `npx prettier --write <file>`. **KHÔNG BAO GIỜ** chạy `npm run format` (nó reformat ~873 file vì CRLF và chôn mất diff thật).
6. **Commit tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, KHÔNG thêm trailer `Co-Authored-By:`** nào.
7. **Coverage ~70% trên code mới là đủ merge.** KHÔNG được hạ `coverage-baseline.json` hay floor trong `vitest.config.ts` để làm xanh.
8. **Test theo hành vi, đủ mọi vai** (student / teacher-owner / co-teacher ACCEPTED / admin) khi hành vi rẽ theo vai. Assert **hành vi quan sát được** (payload trả ra, thứ người dùng thấy), KHÔNG assert lời gọi mock hay chi tiết triển khai.
9. **Bug fix phải có test đỏ trước.** Viết test, chạy thấy ĐỎ, rồi mới sửa.
10. **`npm run lint` và `npm run build` phải xanh** trước khi kết thúc mỗi task.

### Hạ tầng test có sẵn (đã xác minh — dùng đúng cái này, đừng tạo mới)

| Thứ                | Đường dẫn             | Cách dùng                                                                                                     |
| ------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------- |
| Mock Prisma        | `test/prisma-mock.ts` | `import { prismaMock, resetPrismaMock }`; `vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))`           |
| Render có provider | `test/render.tsx`     | `import { renderWithProviders, screen, userEvent } from "../../test/render"` (đường dẫn tương đối tuỳ vị trí) |
| Chạy test          | —                     | `npx vitest run <path>`                                                                                       |

Mẫu test route API đã có sẵn tại `src/app/api/admin/orders/route.test.ts` — **đọc file đó trước khi viết test route đầu tiên**.

### Gotcha đã biết — đừng khám phá lại

- `QuizEditor.test.tsx` / `CourseEditor.test.tsx` có test save-flow **flaky sẵn từ trước**. Nếu đỏ ở đó mà bạn không đụng vào file liên quan, đó không phải lỗi của bạn.
- `npm run format:check` báo ~873 file do CRLF — bình thường, bỏ qua.
- `.next/dev/types` cũ có thể làm `tsc --noEmit` bỏ qua semantic check toàn repo. Nếu build lỗi type ở route đã xoá, **xoá `.next` rồi build lại**.

---

## File Structure

### Tạo mới

| File                                                   | Trách nhiệm                                        |
| ------------------------------------------------------ | -------------------------------------------------- |
| `src/lib/date-range.ts`                                | Dịch preset ngày → mốc ISO. Rút từ 2 bản copy.     |
| `src/lib/date-range.test.ts`                           | Test thuần logic.                                  |
| `src/lib/filter-params.ts`                             | `FilterValues` ↔ query param, đếm filter đang bật. |
| `src/lib/filter-params.test.ts`                        | Test thuần logic.                                  |
| `src/components/icons/FilterIcon.tsx`                  | Icon phễu/sliders cho nút trigger.                 |
| `src/components/ModernFilter/types.ts`                 | `FilterGroup`, `FilterOption`, `FilterValues`.     |
| `src/components/ModernFilter/FilterChipGroup.tsx`      | Một nhóm chip (multiselect / single).              |
| `src/components/ModernFilter/FilterChipGroup.test.tsx` |                                                    |
| `src/components/ModernFilter/FilterDateGroup.tsx`      | Nhóm dateRange: preset + khoảng tuỳ chỉnh.         |
| `src/components/ModernFilter/FilterDateGroup.test.tsx` |                                                    |
| `src/components/ModernFilter/index.tsx`                | Nút + badge + Popover + draft + Apply/Reset.       |
| `src/components/ModernFilter/index.test.tsx`           |                                                    |
| `src/app/admin/courses/CoursesToolbar.test.tsx`        | (đã tồn tại — mở rộng)                             |
| `src/app/teach/TeachCoursesToolbar.tsx`                | Client toolbar thay `<form method="GET">`.         |
| `src/app/teach/TeachCoursesToolbar.test.tsx`           |                                                    |

### Sửa

| File                                                                         | Sửa gì                                                                                                          |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `src/lib/validation.ts:1427-1449`                                            | Thêm `csvEnum` / `csvString`; đổi `adminOrdersQuerySchema`, `adminAuditLogsQuerySchema`, `bankListQuerySchema`. |
| `src/components/ModernChip/index.tsx`                                        | Thêm prop `selected`.                                                                                           |
| `src/components/icons/index.ts`                                              | Export `FilterIcon`.                                                                                            |
| `src/configs/admin-audit-actions.ts`                                         | Thêm `ADMIN_AUDIT_RESOURCES`.                                                                                   |
| `src/app/api/admin/orders/route.ts:24-26`                                    | `{ in: [] }` + `provider`.                                                                                      |
| `src/app/api/admin/audit-logs/route.ts:24-25`                                | `{ in: [] }` + `resource`.                                                                                      |
| `src/app/api/media/assets/route.ts`                                          | `from`/`to` + facet `courses`.                                                                                  |
| `src/app/api/bank/questions/route.ts:28-32`                                  | `hasSome` + facet `tags`.                                                                                       |
| `src/app/admin/orders/page.tsx:40-82, 356-434`                               | Xoá `computeDateRange`, thay toolbar.                                                                           |
| `src/app/admin/audits/page.tsx:19-61, 159-226`                               | Xoá `computeDateRange`, thay toolbar.                                                                           |
| `src/app/admin/users/page.tsx:30-60`                                         | `{ in: [] }` + `tier`.                                                                                          |
| `src/app/admin/users/UsersToolbar.tsx`                                       | Thay 3 select bằng `ModernFilter`.                                                                              |
| `src/app/admin/courses/page.tsx`                                             | Thêm filter + nạp options category/owner.                                                                       |
| `src/app/admin/courses/CoursesToolbar.tsx`                                   | Thêm `ModernFilter`.                                                                                            |
| `src/app/teach/page.tsx:55-60, 117-145`                                      | Thêm filter, thay form bằng toolbar client.                                                                     |
| `src/app/teach/multimedia/MediaManager.tsx:490-540`                          | Thay toolbar.                                                                                                   |
| `src/app/teach/components/BankManager.tsx:447-484`                           | Thay toolbar.                                                                                                   |
| `src/app/teach/components/BankPickerDialog.tsx:140-168`                      | Thay toolbar.                                                                                                   |
| `src/app/teach/classroom/[courseId]/students/RosterTable.tsx:74-79, 239-249` | Thêm filter tiến độ.                                                                                            |
| `src/components/Media/MediaLibraryPicker.tsx:40-100`                         | Thêm filter.                                                                                                    |
| `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`                         | Khoá mới `filter.*` + nhãn nhóm/giá trị.                                                                        |

### Xoá

| File                                                      | Vì sao                  |
| --------------------------------------------------------- | ----------------------- |
| `src/components/SearchAndFilter/SearchFilterBar.tsx`      | Code chết — 0 nơi dùng. |
| `src/components/SearchAndFilter/SearchFilterBar.test.tsx` | Test của code chết.     |

---

# PHA 1 — Nền tảng + ba trang admin

---

### Task 1: `src/lib/date-range.ts` — rút hàm bị copy hai bản

**Files:**

- Create: `src/lib/date-range.ts`
- Create: `src/lib/date-range.test.ts`

**Interfaces:**

- Produces: `computeDateRange(preset: string, startDate: string, endDate: string): { from?: string; to?: string }` và `DATE_PRESETS: readonly string[]`

**Bối cảnh:** hàm này đang tồn tại **hai bản y hệt** ở `src/app/admin/orders/page.tsx:40-82` và `src/app/admin/audits/page.tsx:19-61`. Task này tạo bản dùng chung; task 8 và 10 sẽ xoá hai bản cũ. **Giữ nguyên hành vi** — mốc theo ngày **địa phương**, không phải UTC.

- [ ] **Step 1: Viết test thất bại**

Tạo `src/lib/date-range.test.ts`:

```ts
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { computeDateRange } from "./date-range";

// Neo thời gian để test tất định. 2026-07-31 15:30 giờ địa phương.
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 6, 31, 15, 30, 0));
});
afterEach(() => vi.useRealTimers());

describe("computeDateRange", () => {
  it("preset không rõ / 'all' → không có mốc nào", () => {
    expect(computeDateRange("all", "", "")).toEqual({});
    expect(computeDateRange("khong-ton-tai", "", "")).toEqual({});
  });

  it("'today' → từ 00:00:00.000 đến 23:59:59.999 cùng ngày địa phương", () => {
    const { from, to } = computeDateRange("today", "", "");
    expect(new Date(from!).getHours()).toBe(0);
    expect(new Date(from!).getDate()).toBe(31);
    expect(new Date(to!).getMilliseconds()).toBe(999);
    expect(new Date(to!).getDate()).toBe(31);
  });

  it("'yesterday' → trọn ngày hôm trước", () => {
    const { from, to } = computeDateRange("yesterday", "", "");
    expect(new Date(from!).getDate()).toBe(30);
    expect(new Date(to!).getDate()).toBe(30);
  });

  it("'7days' → chỉ có mốc đầu, KHÔNG có mốc cuối", () => {
    const { from, to } = computeDateRange("7days", "", "");
    expect(new Date(from!).getDate()).toBe(24);
    expect(to).toBeUndefined();
  });

  it("'30days' → chỉ có mốc đầu", () => {
    const { from, to } = computeDateRange("30days", "", "");
    expect(from).toBeDefined();
    expect(to).toBeUndefined();
  });

  it("'custom' với cả hai ngày → trọn khoảng", () => {
    const { from, to } = computeDateRange("custom", "2026-07-01", "2026-07-15");
    expect(new Date(from!).getDate()).toBe(1);
    expect(new Date(to!).getDate()).toBe(15);
    expect(new Date(to!).getHours()).toBe(23);
  });

  it("'custom' thiếu một đầu → đầu đó là undefined, không phải Invalid Date", () => {
    expect(computeDateRange("custom", "2026-07-01", "").to).toBeUndefined();
    expect(computeDateRange("custom", "", "2026-07-15").from).toBeUndefined();
  });

  it("'custom' rỗng cả hai → không lọc gì", () => {
    expect(computeDateRange("custom", "", "")).toEqual({});
  });
});
```

- [ ] **Step 2: Chạy test để chắc chắn nó ĐỎ**

Chạy: `npx vitest run src/lib/date-range.test.ts`
Mong đợi: FAIL — không resolve được module `./date-range`.

- [ ] **Step 3: Viết implementation tối thiểu**

Tạo `src/lib/date-range.ts`:

```ts
/**
 * Dịch một preset ngày (+ khoảng tuỳ chỉnh) thành cặp mốc ISO.
 *
 * Mốc tính theo **ngày địa phương** của trình duyệt, không phải UTC — giữ đúng
 * hành vi của hai bản copy cũ trong /admin/orders và /admin/audits mà hàm này
 * thay thế. Đổi sang UTC sẽ làm lệch kết quả của người dùng ở múi giờ khác.
 *
 * Chỉ trả về khoá thực sự có mốc: "7days" cố ý KHÔNG có `to` (nghĩa là "từ 7
 * ngày trước tới bây giờ"), và "custom" thiếu một đầu thì đầu đó vắng mặt.
 */
export const DATE_PRESETS = ["all", "today", "yesterday", "7days", "30days", "custom"] as const;

export type DatePreset = (typeof DATE_PRESETS)[number];

const startOfDay = (d: Date) => {
  const r = new Date(d);
  r.setHours(0, 0, 0, 0);
  return r;
};

const endOfDay = (d: Date) => {
  const r = new Date(d);
  r.setHours(23, 59, 59, 999);
  return r;
};

export function computeDateRange(
  preset: string,
  startDate: string,
  endDate: string,
): { from?: string; to?: string } {
  const now = new Date();
  switch (preset) {
    case "today":
      return { from: startOfDay(now).toISOString(), to: endOfDay(now).toISOString() };
    case "yesterday": {
      const y = new Date(now);
      y.setDate(now.getDate() - 1);
      return { from: startOfDay(y).toISOString(), to: endOfDay(y).toISOString() };
    }
    case "7days": {
      const b = new Date(now);
      b.setDate(now.getDate() - 7);
      return { from: startOfDay(b).toISOString() };
    }
    case "30days": {
      const b = new Date(now);
      b.setDate(now.getDate() - 30);
      return { from: startOfDay(b).toISOString() };
    }
    case "custom":
      return {
        from: startDate ? startOfDay(new Date(startDate)).toISOString() : undefined,
        to: endDate ? endOfDay(new Date(endDate)).toISOString() : undefined,
      };
    default:
      return {};
  }
}

/**
 * Dạng lưu trong FilterValues cho nhóm dateRange:
 *   ["7days"]  hoặc  ["custom", "2026-07-01", "2026-07-31"]
 * Trả về cặp mốc ISO tương ứng. Mảng rỗng/undefined ⇒ không lọc.
 */
export function dateRangeFromValue(value: string[] | undefined): { from?: string; to?: string } {
  if (!value || value.length === 0) return {};
  const [preset, start = "", end = ""] = value;
  return computeDateRange(preset, start, end);
}
```

- [ ] **Step 4: Chạy test để chắc chắn nó XANH**

Chạy: `npx vitest run src/lib/date-range.test.ts`
Mong đợi: PASS, 8 test.

- [ ] **Step 5: Bổ sung test cho `dateRangeFromValue`**

Thêm vào cuối `src/lib/date-range.test.ts`:

```ts
import { dateRangeFromValue } from "./date-range";

describe("dateRangeFromValue", () => {
  it("undefined hoặc rỗng → không lọc", () => {
    expect(dateRangeFromValue(undefined)).toEqual({});
    expect(dateRangeFromValue([])).toEqual({});
  });

  it("chỉ preset → dùng preset đó", () => {
    expect(dateRangeFromValue(["today"]).from).toBeDefined();
  });

  it("custom kèm hai ngày → trọn khoảng", () => {
    const { from, to } = dateRangeFromValue(["custom", "2026-07-01", "2026-07-15"]);
    expect(new Date(from!).getDate()).toBe(1);
    expect(new Date(to!).getDate()).toBe(15);
  });
});
```

Chạy: `npx vitest run src/lib/date-range.test.ts` → PASS, 11 test.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/lib/date-range.ts src/lib/date-range.test.ts
git add src/lib/date-range.ts src/lib/date-range.test.ts
git commit -m "feat(lib): date-range dùng chung, rút từ hai bản copy trong admin"
```

---

### Task 2: `src/lib/filter-params.ts` — dịch FilterValues ↔ query param

**Files:**

- Create: `src/lib/filter-params.ts`
- Create: `src/lib/filter-params.test.ts`

**Interfaces:**

- Consumes: `FilterGroup` từ Task 5 — **nhưng để tránh phụ thuộc vòng, Task 2 định nghĩa kiểu tối thiểu tại chỗ** và Task 5 sẽ re-export. Xem code bên dưới.
- Produces: `serializeFilters`, `parseFilters`, `countActiveFilters`, `FilterValues`

**Điểm chí mạng (§6.1 của spec):** mảng rỗng **không bao giờ** được sinh ra khoá. `{ in: [] }` trong Prisma khớp **0 dòng**, không phải "không lọc" — đây là bug số 1 khi chuyển single→multi.

- [ ] **Step 1: Viết test thất bại**

Tạo `src/lib/filter-params.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  serializeFilters,
  parseFilters,
  countActiveFilters,
  type FilterValues,
} from "./filter-params";

const CONFIG = [
  { name: "status", type: "multiselect" as const },
  { name: "seat", type: "single" as const },
  { name: "created", type: "dateRange" as const },
];

describe("serializeFilters", () => {
  it("nối nhiều giá trị bằng dấu phẩy", () => {
    expect(serializeFilters({ status: ["PENDING", "PAID"] })).toEqual({
      status: "PENDING,PAID",
    });
  });

  it("BỎ HẲN nhóm rỗng — không sinh 'status=' (mảng rỗng ⇒ Prisma khớp 0 dòng)", () => {
    expect(serializeFilters({ status: [] })).toEqual({});
    expect(serializeFilters({ status: undefined })).toEqual({});
  });

  it("giữ nguyên thứ tự giá trị người dùng chọn", () => {
    expect(serializeFilters({ status: ["PAID", "PENDING"] }).status).toBe("PAID,PENDING");
  });
});

describe("parseFilters", () => {
  it("tách CSV thành mảng", () => {
    const out = parseFilters(new URLSearchParams("status=PENDING,PAID"), CONFIG);
    expect(out.status).toEqual(["PENDING", "PAID"]);
  });

  it("URL cũ một giá trị vẫn chạy — tương thích ngược", () => {
    const out = parseFilters(new URLSearchParams("status=PENDING"), CONFIG);
    expect(out.status).toEqual(["PENDING"]);
  });

  it("chuỗi rỗng ⇒ KHÔNG có khoá (không phải mảng rỗng)", () => {
    const out = parseFilters(new URLSearchParams("status="), CONFIG);
    expect("status" in out).toBe(false);
  });

  it("bỏ qua param không có trong config", () => {
    const out = parseFilters(new URLSearchParams("khongCoTrongConfig=x"), CONFIG);
    expect(out).toEqual({});
  });

  it("nhóm 'single' chỉ giữ giá trị đầu dù URL nhồi nhiều", () => {
    const out = parseFilters(new URLSearchParams("seat=overSeats,linhTinh"), CONFIG);
    expect(out.seat).toEqual(["overSeats"]);
  });

  it("cắt khoảng trắng thừa và bỏ phần tử rỗng", () => {
    const out = parseFilters(new URLSearchParams("status=PENDING, ,PAID"), CONFIG);
    expect(out.status).toEqual(["PENDING", "PAID"]);
  });

  it("nhận cả object phẳng (searchParams của server component)", () => {
    const out = parseFilters({ status: "PAID" }, CONFIG);
    expect(out.status).toEqual(["PAID"]);
  });

  it("round-trip: serialize rồi parse cho lại giá trị ban đầu", () => {
    const original: FilterValues = { status: ["PENDING", "PAID"], seat: ["overSeats"] };
    const round = parseFilters(new URLSearchParams(serializeFilters(original)), CONFIG);
    expect(round).toEqual(original);
  });
});

describe("countActiveFilters", () => {
  it("đếm số NHÓM đang lọc, không phải số giá trị", () => {
    expect(countActiveFilters({ status: ["A", "B", "C"], seat: ["x"] })).toBe(2);
  });

  it("nhóm rỗng hoặc undefined không được tính", () => {
    expect(countActiveFilters({ status: [], seat: undefined })).toBe(0);
  });

  it("không có nhóm nào → 0", () => {
    expect(countActiveFilters({})).toBe(0);
  });
});
```

- [ ] **Step 2: Chạy test để chắc chắn nó ĐỎ**

Chạy: `npx vitest run src/lib/filter-params.test.ts`
Mong đợi: FAIL — không resolve được `./filter-params`.

- [ ] **Step 3: Viết implementation**

Tạo `src/lib/filter-params.ts`:

```ts
/**
 * Dịch qua lại giữa `FilterValues` (thứ ModernFilter làm việc) và query param
 * (thứ URL/API làm việc). Thuần logic, không import React, không import Prisma.
 *
 * BẤT BIẾN QUAN TRỌNG: một nhóm không lọc thì KHÔNG CÓ KHOÁ — không bao giờ là
 * mảng rỗng. Prisma dịch `{ in: [] }` thành `WHERE x IN ()` tức khớp 0 dòng,
 * nên một mảng rỗng lọt xuống tầng dưới sẽ làm bảng trắng trơn thay vì bỏ lọc.
 */

/** Hình dạng tối thiểu mà module này cần biết về một nhóm filter. */
export interface FilterGroupShape {
  name: string;
  type: "multiselect" | "single" | "dateRange";
}

export type FilterValues = Record<string, string[] | undefined>;

type ParamSource = URLSearchParams | Record<string, string | undefined>;

function readParam(source: ParamSource, key: string): string | undefined {
  return source instanceof URLSearchParams ? (source.get(key) ?? undefined) : source[key];
}

/** FilterValues → cặp query param. Nhóm rỗng bị bỏ hẳn. */
export function serializeFilters(values: FilterValues): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, arr] of Object.entries(values)) {
    if (!arr || arr.length === 0) continue;
    out[key] = arr.join(",");
  }
  return out;
}

/** Query param → FilterValues. Chỉ giữ nhóm có khai báo trong config. */
export function parseFilters(source: ParamSource, config: FilterGroupShape[]): FilterValues {
  const out: FilterValues = {};
  for (const group of config) {
    const raw = readParam(source, group.name);
    if (!raw) continue;
    const parts = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) continue;
    // "single" chỉ mang đúng một giá trị — URL nhồi thêm thì bỏ phần thừa.
    out[group.name] = group.type === "single" ? parts.slice(0, 1) : parts;
  }
  return out;
}

/** Số NHÓM đang thực sự lọc — dùng cho badge trên nút. */
export function countActiveFilters(values: FilterValues): number {
  return Object.values(values).filter((arr) => arr !== undefined && arr.length > 0).length;
}
```

- [ ] **Step 4: Chạy test để chắc chắn nó XANH**

Chạy: `npx vitest run src/lib/filter-params.test.ts`
Mong đợi: PASS, 14 test.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/filter-params.ts src/lib/filter-params.test.ts
git add src/lib/filter-params.ts src/lib/filter-params.test.ts
git commit -m "feat(lib): filter-params — FilterValues <-> query param, nhóm rỗng bị bỏ hẳn"
```

---

### Task 3: `csvEnum` / `csvString` trong validation.ts

**Files:**

- Modify: `src/lib/validation.ts` (thêm cạnh `emptyToUndef` ở dòng 1427)
- Create: `src/lib/validation-csv.test.ts`

**Interfaces:**

- Produces: `csvEnum<T>(values: readonly [T, ...T[]])`, `csvString()` — cả hai trả zod schema cho `T[] | undefined`

**Điểm chí mạng (§6.2 của spec):** giá trị lạ bị **lọc bỏ**, KHÔNG throw. Một bookmark cũ hoặc link người khác gửi không được ném 400 vào mặt quản trị viên.

- [ ] **Step 1: Viết test thất bại**

Tạo `src/lib/validation-csv.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { csvEnum, csvString } from "./validation";

const status = csvEnum(["PENDING", "PAID", "CANCELED"] as const);

describe("csvEnum", () => {
  it("tách CSV thành mảng hợp lệ", () => {
    expect(status.parse("PENDING,PAID")).toEqual(["PENDING", "PAID"]);
  });

  it("một giá trị (URL cũ) vẫn ra mảng — tương thích ngược", () => {
    expect(status.parse("PAID")).toEqual(["PAID"]);
  });

  it("LỌC BỎ giá trị lạ thay vì throw (bookmark cũ không được ăn 400)", () => {
    expect(status.parse("DROP,PAID")).toEqual(["PAID"]);
  });

  it("toàn giá trị lạ → undefined, KHÔNG phải mảng rỗng", () => {
    expect(status.parse("DROP")).toBeUndefined();
  });

  it("chuỗi rỗng → undefined", () => {
    expect(status.parse("")).toBeUndefined();
  });

  it("thiếu hẳn param → undefined", () => {
    expect(status.parse(undefined)).toBeUndefined();
  });

  it("khoảng trắng thừa được cắt", () => {
    expect(status.parse(" PENDING , PAID ")).toEqual(["PENDING", "PAID"]);
  });

  it("không throw với kiểu dữ liệu lạ", () => {
    expect(status.parse(123)).toBeUndefined();
  });
});

describe("csvString", () => {
  const ids = csvString();

  it("giữ nguyên mọi chuỗi không rỗng", () => {
    expect(ids.parse("abc,def")).toEqual(["abc", "def"]);
  });

  it("bỏ phần tử rỗng", () => {
    expect(ids.parse("abc,,def")).toEqual(["abc", "def"]);
  });

  it("chuỗi rỗng → undefined", () => {
    expect(ids.parse("")).toBeUndefined();
  });
});
```

- [ ] **Step 2: Chạy test để chắc chắn nó ĐỎ**

Chạy: `npx vitest run src/lib/validation-csv.test.ts`
Mong đợi: FAIL — `csvEnum` không được export.

- [ ] **Step 3: Thêm hai helper**

Trong `src/lib/validation.ts`, chèn **ngay sau** dòng `const emptyToUndef = ...` (dòng 1427):

```ts
/**
 * Đọc một query param dạng CSV thành mảng — dùng cho filter multi-select.
 *
 * Hai quyết định cố ý:
 *  1. Giá trị không thuộc enum bị **lọc bỏ**, KHÔNG throw. Một bookmark cũ hay
 *     một link người khác gửi phải hiện được danh sách, không phải ăn 400.
 *  2. Không còn giá trị hợp lệ nào ⇒ `undefined`, KHÔNG phải `[]`. Prisma dịch
 *     `{ in: [] }` thành khớp 0 dòng, nên mảng rỗng sẽ làm bảng trắng trơn.
 */
export function csvEnum<T extends string>(values: readonly [T, ...T[]]) {
  const allowed = new Set<string>(values);
  return z.preprocess(
    (v) => {
      if (typeof v !== "string") return undefined;
      const picked = v
        .split(",")
        .map((s) => s.trim())
        .filter((s) => allowed.has(s));
      return picked.length > 0 ? picked : undefined;
    },
    z.array(z.enum(values)).optional(),
  );
}

/**
 * Như `csvEnum` nhưng cho tập giá trị không liệt kê được trước (id khoá học,
 * id chủ đề, thẻ do giáo viên tự đặt). Chỉ bỏ phần tử rỗng — không có enum để
 * đối chiếu. An toàn với Prisma vì `{ in: [...] }` là truy vấn tham số hoá.
 */
export function csvString() {
  return z.preprocess((v) => {
    if (typeof v !== "string") return undefined;
    const picked = v
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return picked.length > 0 ? picked : undefined;
  }, z.array(z.string()).optional());
}
```

- [ ] **Step 4: Chạy test để chắc chắn nó XANH**

Chạy: `npx vitest run src/lib/validation-csv.test.ts`
Mong đợi: PASS, 11 test.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/validation.ts src/lib/validation-csv.test.ts
git add src/lib/validation.ts src/lib/validation-csv.test.ts
git commit -m "feat(validation): csvEnum/csvString — CSV filter, lọc giá trị lạ thay vì throw"
```

---

### Task 4: `ModernChip` thêm prop `selected` + `FilterIcon`

**Files:**

- Modify: `src/components/ModernChip/index.tsx`
- Create: `src/components/icons/FilterIcon.tsx`
- Modify: `src/components/icons/index.ts`
- Modify: `src/components/ModernChip/index.test.tsx` (nếu chưa có thì tạo)

**Interfaces:**

- Produces: `ModernChipProps.selected?: boolean`; `FilterIcon` (nhận `IconProps` như mọi icon khác)

**Owner đã duyệt việc mở rộng `ModernChip`** — KHÔNG tạo chip riêng trong `ModernFilter` (đó là kiểu fork near-duplicate mà `CLAUDE.md` cấm).

- [ ] **Step 1: Viết test thất bại**

Thêm vào `src/components/ModernChip/index.test.tsx` (tạo file nếu chưa có, với import chuẩn ở đầu):

```tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import ModernChip from "./index";

describe("ModernChip — prop selected", () => {
  it("khi selected, chip mang thuộc tính aria-pressed=true để đọc màn hình biết", () => {
    renderWithProviders(<ModernChip label="Đã thanh toán" selected onClick={() => {}} />);
    expect(screen.getByRole("button", { name: "Đã thanh toán" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("khi không selected, aria-pressed=false", () => {
    renderWithProviders(<ModernChip label="Đã thanh toán" selected={false} onClick={() => {}} />);
    expect(screen.getByRole("button", { name: "Đã thanh toán" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("không truyền selected thì KHÔNG có aria-pressed (chip thường không phải nút bật/tắt)", () => {
    renderWithProviders(<ModernChip label="Đã thanh toán" />);
    expect(screen.getByText("Đã thanh toán").closest("[aria-pressed]")).toBeNull();
  });
});
```

- [ ] **Step 2: Chạy test để chắc chắn nó ĐỎ**

Chạy: `npx vitest run src/components/ModernChip/index.test.tsx`
Mong đợi: FAIL — `aria-pressed` không tồn tại.

- [ ] **Step 3: Thêm prop `selected`**

Trong `src/components/ModernChip/index.tsx`:

Sửa interface props:

```ts
export interface ModernChipProps extends Omit<ChipProps, "color" | "icon" | "variant"> {
  /** Semantic tone. Defaults to "neutral". `ultra` = straw + sparkle. */
  tone?: ChipTone;
  /** Optional leading icon (overrides the tone default). */
  icon?: ReactNode;
  /**
   * Trạng thái bật/tắt cho chip dùng làm bộ lọc (ModernFilter). Khi truyền, chip
   * nhận `aria-pressed` để trình đọc màn hình hiểu đây là nút hai trạng thái.
   * Bỏ trống ⇒ chip hiển thị bình thường, không có ngữ nghĩa bật/tắt.
   */
  selected?: boolean;
}
```

Trong thân component, nhận `selected` khỏi props và ghép style + aria:

```tsx
const selectedSx: SxProps<Theme> = (theme) => {
  const p = (theme.vars || theme).palette;
  return {
    backgroundColor: `rgba(${p.primary.mainChannel} / 0.09)`,
    color: p.primary.main,
    border: `1px solid ${p.primary.main}`,
    fontWeight: 700,
    "&:hover": { backgroundColor: `rgba(${p.primary.mainChannel} / 0.16)` },
  };
};
```

Khi render, nếu `selected === true` thì áp `selectedSx` **sau** `toneSx[tone]` (để nó thắng), và truyền `aria-pressed={selected}` khi `selected !== undefined`.

- [ ] **Step 4: Chạy test để chắc chắn nó XANH**

Chạy: `npx vitest run src/components/ModernChip/index.test.tsx`
Mong đợi: PASS.

- [ ] **Step 5: Tạo `FilterIcon`**

Tạo `src/components/icons/FilterIcon.tsx` (theo đúng khuôn `SearchIcon.tsx` — `IconBase`, viewBox 24, nét stroke):

```tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function FilterIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
      <circle cx="9" cy="7" r="2" />
      <circle cx="15" cy="12" r="2" />
      <circle cx="9" cy="17" r="2" />
    </IconBase>
  );
}
```

Thêm vào `src/components/icons/index.ts`, cạnh dòng export `SearchIcon`:

```ts
export { default as FilterIcon } from "./FilterIcon";
```

- [ ] **Step 6: Kiểm tra build + lint**

Chạy: `npm run lint`
Mong đợi: không có lỗi mới.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/components/ModernChip/index.tsx src/components/ModernChip/index.test.tsx src/components/icons/FilterIcon.tsx src/components/icons/index.ts
git add src/components/ModernChip src/components/icons/FilterIcon.tsx src/components/icons/index.ts
git commit -m "feat(ui): ModernChip nhận prop selected + thêm FilterIcon"
```

---

### Task 5: `ModernFilter/types.ts` + `FilterChipGroup`

**Files:**

- Create: `src/components/ModernFilter/types.ts`
- Create: `src/components/ModernFilter/FilterChipGroup.tsx`
- Create: `src/components/ModernFilter/FilterChipGroup.test.tsx`

**Interfaces:**

- Consumes: `ModernChip` (prop `selected` từ Task 4), `FilterValues` từ Task 2
- Produces: `FilterGroup`, `FilterOption`, `FilterValues` (re-export); `FilterChipGroup` với props `{ group, value, onChange }`

- [ ] **Step 1: Tạo types**

Tạo `src/components/ModernFilter/types.ts`:

```ts
import type { FilterValues } from "@/lib/filter-params";

export type { FilterValues };

export interface FilterOption {
  value: string;
  /** Nhãn ĐÃ dịch — caller tự gọi t() trước khi dựng config. */
  label: string;
}

export type FilterGroup =
  | {
      name: string;
      /** Nhãn ĐÃ dịch. */
      label: string;
      type: "multiselect";
      options: FilterOption[];
      /** Bật ô tìm trong nhóm khi danh sách dài (chủ đề, chủ sở hữu, thẻ). */
      searchable?: boolean;
    }
  | { name: string; label: string; type: "single"; options: FilterOption[] }
  | { name: string; label: string; type: "dateRange"; presets?: boolean };
```

- [ ] **Step 2: Viết test thất bại cho FilterChipGroup**

Tạo `src/components/ModernFilter/FilterChipGroup.test.tsx`:

```tsx
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import FilterChipGroup from "./FilterChipGroup";
import type { FilterGroup } from "./types";

const MULTI: FilterGroup = {
  name: "status",
  label: "Trạng thái",
  type: "multiselect",
  options: [
    { value: "PENDING", label: "Chờ" },
    { value: "PAID", label: "Đã trả" },
    { value: "FAILED", label: "Lỗi" },
  ],
};

const SINGLE: FilterGroup = {
  name: "seat",
  label: "Ghế",
  type: "single",
  options: [{ value: "overSeats", label: "Vượt ghế" }],
};

describe("FilterChipGroup — multiselect", () => {
  it("chọn thêm một giá trị thì giữ nguyên giá trị đang có", async () => {
    const onChange = vi.fn();
    renderWithProviders(<FilterChipGroup group={MULTI} value={["PENDING"]} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Đã trả" }));
    expect(onChange).toHaveBeenCalledWith(["PENDING", "PAID"]);
  });

  it("bấm lại chip đang chọn thì bỏ chọn nó", async () => {
    const onChange = vi.fn();
    renderWithProviders(
      <FilterChipGroup group={MULTI} value={["PENDING", "PAID"]} onChange={onChange} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Chờ" }));
    expect(onChange).toHaveBeenCalledWith(["PAID"]);
  });

  it("bỏ chọn giá trị cuối cùng trả về mảng rỗng (nơi gọi sẽ bỏ khoá đi)", async () => {
    const onChange = vi.fn();
    renderWithProviders(<FilterChipGroup group={MULTI} value={["PAID"]} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Đã trả" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it("chip đang chọn có aria-pressed=true, chip khác false", () => {
    renderWithProviders(<FilterChipGroup group={MULTI} value={["PAID"]} onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Đã trả" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Chờ" })).toHaveAttribute("aria-pressed", "false");
  });
});

describe("FilterChipGroup — single", () => {
  it("chọn một giá trị thì THAY THẾ giá trị cũ, không cộng dồn", async () => {
    const onChange = vi.fn();
    renderWithProviders(<FilterChipGroup group={SINGLE} value={[]} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Vượt ghế" }));
    expect(onChange).toHaveBeenCalledWith(["overSeats"]);
  });

  it("bấm lại giá trị đang chọn thì tắt nó", async () => {
    const onChange = vi.fn();
    renderWithProviders(
      <FilterChipGroup group={SINGLE} value={["overSeats"]} onChange={onChange} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Vượt ghế" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });
});

describe("FilterChipGroup — searchable", () => {
  const LONG: FilterGroup = {
    name: "category",
    label: "Chủ đề",
    type: "multiselect",
    searchable: true,
    options: [
      { value: "a", label: "Toán học" },
      { value: "b", label: "Vật lý" },
      { value: "c", label: "Ngữ văn" },
    ],
  };

  it("gõ vào ô tìm thì chỉ còn chip khớp", async () => {
    renderWithProviders(<FilterChipGroup group={LONG} value={[]} onChange={vi.fn()} />);
    await userEvent.type(screen.getByRole("textbox"), "lý");
    expect(screen.getByRole("button", { name: "Vật lý" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Toán học" })).toBeNull();
  });

  it("chip ĐANG CHỌN vẫn hiện dù không khớp từ khoá — nếu không sẽ không bỏ chọn được", async () => {
    renderWithProviders(<FilterChipGroup group={LONG} value={["a"]} onChange={vi.fn()} />);
    await userEvent.type(screen.getByRole("textbox"), "lý");
    expect(screen.getByRole("button", { name: "Toán học" })).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Chạy test để chắc chắn nó ĐỎ**

Chạy: `npx vitest run src/components/ModernFilter/FilterChipGroup.test.tsx`
Mong đợi: FAIL — không resolve được `./FilterChipGroup`.

- [ ] **Step 4: Viết implementation**

Tạo `src/components/ModernFilter/FilterChipGroup.tsx`:

```tsx
"use client";

import { Box, Typography } from "@mui/material";
import { useState } from "react";
import ModernChip from "@/components/ModernChip";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import type { FilterGroup } from "./types";

/**
 * Một nhóm chip trong popup lọc.
 *
 * `multiselect` cộng dồn/bỏ từng giá trị; `single` thay thế giá trị cũ và bấm
 * lại thì tắt. Cả hai đều trả mảng — mảng rỗng nghĩa là "nhóm này không lọc",
 * và ModernFilter sẽ bỏ hẳn khoá khi ghép giá trị cuối cùng.
 *
 * Khi `searchable`, ô tìm chỉ lọc DANH SÁCH HIỂN THỊ. Chip đang được chọn luôn
 * hiện kể cả khi không khớp từ khoá — nếu ẩn đi thì người dùng gõ một từ khoá
 * rồi không còn cách nào bỏ chọn thứ đã chọn.
 */
export default function FilterChipGroup({
  group,
  value,
  onChange,
}: {
  group: Extract<FilterGroup, { type: "multiselect" | "single" }>;
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const { t } = useTranslation();
  const [needle, setNeedle] = useState("");

  const searchable = group.type === "multiselect" && group.searchable === true;
  const trimmed = needle.trim().toLowerCase();

  const visible = !searchable
    ? group.options
    : group.options.filter(
        (o) => value.includes(o.value) || o.label.toLowerCase().includes(trimmed),
      );

  const toggle = (optionValue: string) => {
    const isOn = value.includes(optionValue);
    if (group.type === "single") {
      onChange(isOn ? [] : [optionValue]);
      return;
    }
    onChange(isOn ? value.filter((v) => v !== optionValue) : [...value, optionValue]);
  };

  return (
    <Box sx={{ mb: 2.5 }}>
      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1, color: "text.primary" }}>
        {group.label}
      </Typography>

      {searchable && (
        <ModernTextField
          kind="search"
          size="small"
          fullWidth
          placeholder={t("filter.searchInGroup")}
          value={needle}
          onChange={(e) => setNeedle(e.target.value)}
          onClear={() => setNeedle("")}
          sx={{ mb: 1 }}
        />
      )}

      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
        {visible.map((option) => (
          <ModernChip
            key={option.value}
            label={option.label}
            selected={value.includes(option.value)}
            onClick={() => toggle(option.value)}
            size="small"
            sx={{ cursor: "pointer" }}
          />
        ))}
        {visible.length === 0 && (
          <Typography variant="caption" color="text.secondary">
            {t("filter.noOption")}
          </Typography>
        )}
      </Box>
    </Box>
  );
}
```

- [ ] **Step 5: Thêm khoá i18n**

Trong `src/i18n/messages/vi.ts`, thêm khối `filter` ở cấp cao nhất (cùng cấp với `admin`, `common`):

```ts
filter: {
  button: "Bộ lọc",
  apply: "Áp dụng",
  reset: "Xoá lọc",
  searchInGroup: "Tìm trong nhóm…",
  noOption: "Không có lựa chọn nào khớp",
  activeCount: "{count} bộ lọc đang bật",
},
```

Trong `src/i18n/messages/en.ts`, cùng vị trí:

```ts
filter: {
  button: "Filters",
  apply: "Apply",
  reset: "Clear",
  searchInGroup: "Search in group…",
  noOption: "No matching option",
  activeCount: "{count} filters active",
},
```

- [ ] **Step 6: Chạy test để chắc chắn nó XANH**

Chạy: `npx vitest run src/components/ModernFilter/FilterChipGroup.test.tsx`
Mong đợi: PASS, 8 test.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/components/ModernFilter src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/components/ModernFilter src/i18n/messages
git commit -m "feat(ui): FilterChipGroup + types cho ModernFilter"
```

---

### Task 6: `FilterDateGroup` + `ModernFilter/index.tsx`

**Files:**

- Create: `src/components/ModernFilter/FilterDateGroup.tsx`
- Create: `src/components/ModernFilter/FilterDateGroup.test.tsx`
- Create: `src/components/ModernFilter/index.tsx`
- Create: `src/components/ModernFilter/index.test.tsx`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Interfaces:**

- Consumes: `FilterChipGroup` (Task 5), `countActiveFilters` (Task 2), `DATE_PRESETS` (Task 1), `FilterIcon` (Task 4)
- Produces: `ModernFilter` — `{ config: FilterGroup[]; value: FilterValues; onApply: (next: FilterValues) => void; label?: string }`

- [ ] **Step 1: Viết test thất bại cho FilterDateGroup**

Tạo `src/components/ModernFilter/FilterDateGroup.test.tsx`:

```tsx
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import FilterDateGroup from "./FilterDateGroup";
import type { FilterGroup } from "./types";

const GROUP: FilterGroup = { name: "created", label: "Thời gian", type: "dateRange" };

describe("FilterDateGroup", () => {
  it("chọn preset trả về mảng một phần tử", async () => {
    const onChange = vi.fn();
    renderWithProviders(<FilterDateGroup group={GROUP} value={[]} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Hôm nay" }));
    expect(onChange).toHaveBeenCalledWith(["today"]);
  });

  it("preset 'all' xoá hẳn nhóm (mảng rỗng), không lưu chuỗi 'all'", async () => {
    const onChange = vi.fn();
    renderWithProviders(<FilterDateGroup group={GROUP} value={["today"]} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Tất cả" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it("chỉ hiện ô chọn khoảng khi preset là 'custom'", () => {
    const { rerender } = renderWithProviders(
      <FilterDateGroup group={GROUP} value={["today"]} onChange={vi.fn()} />,
    );
    expect(screen.queryByLabelText(/khoảng|range/i)).toBeNull();
    rerender(<FilterDateGroup group={GROUP} value={["custom"]} onChange={vi.fn()} />);
    expect(screen.getByTestId("filter-date-range")).toBeInTheDocument();
  });

  it("bấm lại preset đang chọn thì tắt nó", async () => {
    const onChange = vi.fn();
    renderWithProviders(<FilterDateGroup group={GROUP} value={["today"]} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Hôm nay" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });
});
```

- [ ] **Step 2: Chạy test để chắc chắn nó ĐỎ**

Chạy: `npx vitest run src/components/ModernFilter/FilterDateGroup.test.tsx`
Mong đợi: FAIL — không resolve được module.

- [ ] **Step 3: Viết FilterDateGroup**

Tạo `src/components/ModernFilter/FilterDateGroup.tsx`:

```tsx
"use client";

import { Box, Typography } from "@mui/material";
import ModernChip from "@/components/ModernChip";
import ModernDateTimePicker, { type DateRange } from "@/components/ModernDateTimePicker";
import { useTranslation } from "@/contexts/LocaleContext";
import type { FilterGroup } from "./types";

/** Preset hiển thị; "all" cố ý KHÔNG lưu vào giá trị — nó nghĩa là "bỏ lọc". */
const PRESETS = ["all", "today", "yesterday", "7days", "30days", "custom"] as const;

const ymd = (d: Date | null) =>
  d
    ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate(),
      ).padStart(2, "0")}`
    : "";

/**
 * Nhóm lọc theo thời gian: một hàng chip preset, và khi chọn "Tuỳ chỉnh" thì
 * hiện thêm ô chọn khoảng ngày.
 *
 * Giá trị lưu dạng `["7days"]` hoặc `["custom", "2026-07-01", "2026-07-31"]`.
 * Chọn "Tất cả" (hoặc bấm lại preset đang bật) trả về `[]` — tức bỏ khoá này
 * hẳn, chứ không lưu chuỗi "all", để `countActiveFilters` không đếm nhầm là
 * đang lọc.
 */
export default function FilterDateGroup({
  group,
  value,
  onChange,
}: {
  group: Extract<FilterGroup, { type: "dateRange" }>;
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const { t } = useTranslation();
  const [preset = "", start = "", end = ""] = value;

  const pick = (next: string) => {
    if (next === "all" || next === preset) {
      onChange([]);
      return;
    }
    onChange(next === "custom" ? ["custom", start, end] : [next]);
  };

  return (
    <Box sx={{ mb: 2.5 }}>
      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
        {group.label}
      </Typography>

      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
        {PRESETS.map((p) => (
          <ModernChip
            key={p}
            label={t(`filter.datePresets.${p}`)}
            selected={p === "all" ? preset === "" : preset === p}
            onClick={() => pick(p)}
            size="small"
            sx={{ cursor: "pointer" }}
          />
        ))}
      </Box>

      {preset === "custom" && (
        <Box sx={{ mt: 1.5, maxWidth: 360 }} data-testid="filter-date-range">
          <ModernDateTimePicker
            mode="range"
            size="small"
            fullWidth
            value={[
              start ? new Date(`${start}T00:00:00`) : null,
              end ? new Date(`${end}T00:00:00`) : null,
            ]}
            onChange={(v) => {
              const [s, e] = v as DateRange;
              onChange(["custom", ymd(s), ymd(e)]);
            }}
          />
        </Box>
      )}
    </Box>
  );
}
```

- [ ] **Step 4: Thêm khoá i18n cho preset**

Trong `src/i18n/messages/vi.ts`, bổ sung vào khối `filter` đã tạo ở Task 5:

```ts
datePresets: {
  all: "Tất cả",
  today: "Hôm nay",
  yesterday: "Hôm qua",
  "7days": "7 ngày qua",
  "30days": "30 ngày qua",
  custom: "Tuỳ chỉnh",
},
```

Trong `src/i18n/messages/en.ts`:

```ts
datePresets: {
  all: "All time",
  today: "Today",
  yesterday: "Yesterday",
  "7days": "Last 7 days",
  "30days": "Last 30 days",
  custom: "Custom",
},
```

- [ ] **Step 5: Chạy test để chắc chắn nó XANH**

Chạy: `npx vitest run src/components/ModernFilter/FilterDateGroup.test.tsx`
Mong đợi: PASS, 4 test.

- [ ] **Step 6: Viết test thất bại cho ModernFilter**

Tạo `src/components/ModernFilter/index.test.tsx`:

```tsx
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import ModernFilter from "./index";
import type { FilterGroup } from "./types";

const CONFIG: FilterGroup[] = [
  {
    name: "status",
    label: "Trạng thái",
    type: "multiselect",
    options: [
      { value: "PENDING", label: "Chờ" },
      { value: "PAID", label: "Đã trả" },
    ],
  },
  { name: "created", label: "Thời gian", type: "dateRange" },
];

const openPopup = async () => {
  await userEvent.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
};

describe("ModernFilter", () => {
  it("Apply gửi đúng giá trị đã chọn", async () => {
    const onApply = vi.fn();
    renderWithProviders(<ModernFilter config={CONFIG} value={{}} onApply={onApply} />);
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "Đã trả" }));
    await userEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    expect(onApply).toHaveBeenCalledWith({ status: ["PAID"] });
  });

  it("nhóm bỏ chọn hết KHÔNG được gửi mảng rỗng — khoá phải biến mất", async () => {
    const onApply = vi.fn();
    renderWithProviders(
      <ModernFilter config={CONFIG} value={{ status: ["PAID"] }} onApply={onApply} />,
    );
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "Đã trả" }));
    await userEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    expect(onApply).toHaveBeenCalledWith({});
  });

  it("đóng popup mà KHÔNG bấm Apply thì onApply không được gọi", async () => {
    const onApply = vi.fn();
    renderWithProviders(<ModernFilter config={CONFIG} value={{}} onApply={onApply} />);
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "Đã trả" }));
    await userEvent.keyboard("{Escape}");
    expect(onApply).not.toHaveBeenCalled();
  });

  it("mở lại popup sau khi bỏ dở thì draft đã reset về giá trị đang áp dụng", async () => {
    renderWithProviders(
      <ModernFilter config={CONFIG} value={{ status: ["PENDING"] }} onApply={vi.fn()} />,
    );
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "Đã trả" }));
    await userEvent.keyboard("{Escape}");
    await openPopup();
    expect(screen.getByRole("button", { name: "Đã trả" })).toHaveAttribute("aria-pressed", "false");
  });

  it("Reset xoá hết VÀ áp dụng ngay (không bắt bấm thêm Apply)", async () => {
    const onApply = vi.fn();
    renderWithProviders(
      <ModernFilter config={CONFIG} value={{ status: ["PAID"] }} onApply={onApply} />,
    );
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "Xoá lọc" }));
    expect(onApply).toHaveBeenCalledWith({});
  });

  it("badge đếm theo giá trị ĐÃ áp dụng, không theo draft", async () => {
    renderWithProviders(
      <ModernFilter config={CONFIG} value={{ status: ["PAID"] }} onApply={vi.fn()} />,
    );
    expect(screen.getByText("1")).toBeInTheDocument();
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "Chờ" }));
    // Draft giờ có 1 nhóm/2 giá trị nhưng badge vẫn phản ánh cái đã áp dụng.
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("không có filter nào thì KHÔNG hiện badge", () => {
    renderWithProviders(<ModernFilter config={CONFIG} value={{}} onApply={vi.fn()} />);
    expect(screen.queryByText("0")).toBeNull();
  });

  it("Reset bị vô hiệu khi chưa có filter nào", async () => {
    renderWithProviders(<ModernFilter config={CONFIG} value={{}} onApply={vi.fn()} />);
    await openPopup();
    expect(screen.getByRole("button", { name: "Xoá lọc" })).toBeDisabled();
  });
});
```

- [ ] **Step 7: Chạy test để chắc chắn nó ĐỎ**

Chạy: `npx vitest run src/components/ModernFilter/index.test.tsx`
Mong đợi: FAIL — không resolve được `./index`.

- [ ] **Step 8: Viết ModernFilter**

Tạo `src/components/ModernFilter/index.tsx`:

```tsx
"use client";

import { Badge, Box, Divider, Popover, Stack } from "@mui/material";
import { useEffect, useState, type MouseEvent } from "react";
import ModernButton from "@/components/ModernButton";
import { FilterIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { countActiveFilters, type FilterValues } from "@/lib/filter-params";
import FilterChipGroup from "./FilterChipGroup";
import FilterDateGroup from "./FilterDateGroup";
import type { FilterGroup } from "./types";

export type { FilterGroup, FilterOption, FilterValues } from "./types";

/**
 * Bộ lọc dùng chung dạng popup. CONTROLLED HOÀN TOÀN — nó không fetch, không
 * đụng URL, không biết Prisma. Nơi gọi tự dịch `FilterValues` thành query param
 * (trang admin/teach) hoặc thành predicate lọc trên client (bảng roster).
 *
 * Vì sao controlled: ba nhóm bề mặt dùng ba cơ chế lưu trạng thái khác nhau
 * (URL param + server render / client state + fetch / mảng đã tải sẵn). Một
 * component tự ôm persistence sẽ vỡ ít nhất hai trong ba.
 *
 * Trạng thái trong popup là `draft`; chỉ Apply mới đẩy ra ngoài. Badge đếm theo
 * `value` (đã áp dụng) chứ KHÔNG theo `draft` — nếu đếm draft thì người dùng
 * chọn vài chip rồi đóng popup sẽ thấy badge nói dối.
 */
export default function ModernFilter({
  config,
  value,
  onApply,
  label,
}: {
  config: FilterGroup[];
  value: FilterValues;
  onApply: (next: FilterValues) => void;
  label?: string;
}) {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<HTMLButtonElement | null>(null);
  const [draft, setDraft] = useState<FilterValues>(value);

  // Popup đóng ⇒ vứt draft, lấy lại giá trị đang áp dụng. Nếu không, lần mở sau
  // sẽ hiện lại những lựa chọn mà người dùng đã cố ý bỏ dở.
  useEffect(() => {
    if (!anchorEl) setDraft(value);
  }, [anchorEl, value]);

  const activeCount = countActiveFilters(value);

  const setGroup = (name: string, next: string[]) => {
    setDraft((prev) => {
      const copy = { ...prev };
      // Mảng rỗng ⇒ XOÁ khoá. Không bao giờ để lọt `[]` xuống tầng dưới:
      // Prisma dịch `{ in: [] }` thành khớp 0 dòng, tức bảng trắng trơn.
      if (next.length === 0) delete copy[name];
      else copy[name] = next;
      return copy;
    });
  };

  const close = () => setAnchorEl(null);

  const apply = () => {
    onApply(draft);
    close();
  };

  const reset = () => {
    // Reset áp dụng LUÔN. Nếu chỉ xoá draft, người dùng bấm Xoá rồi đóng popup
    // sẽ tưởng đã xoá filter trong khi danh sách không đổi.
    onApply({});
    close();
  };

  return (
    <>
      <ModernButton
        buttonVariant="ghost"
        aria-label={label ?? t("filter.button")}
        onClick={(e: MouseEvent<HTMLButtonElement>) => setAnchorEl(e.currentTarget)}
        startIcon={
          activeCount > 0 ? (
            <Badge badgeContent={activeCount} color="primary">
              <FilterIcon size={18} />
            </Badge>
          ) : (
            <FilterIcon size={18} />
          )
        }
        sx={{ flexShrink: 0 }}
      >
        {label ?? t("filter.button")}
      </ModernButton>

      <Popover
        open={Boolean(anchorEl)}
        anchorEl={anchorEl}
        onClose={close}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{
          paper: {
            sx: {
              mt: 1,
              p: 2.5,
              borderRadius: 3,
              width: { xs: "100vw", sm: 420 },
              maxWidth: "100vw",
            },
          },
        }}
      >
        {config.map((group) =>
          group.type === "dateRange" ? (
            <FilterDateGroup
              key={group.name}
              group={group}
              value={draft[group.name] ?? []}
              onChange={(next) => setGroup(group.name, next)}
            />
          ) : (
            <FilterChipGroup
              key={group.name}
              group={group}
              value={draft[group.name] ?? []}
              onChange={(next) => setGroup(group.name, next)}
            />
          ),
        )}

        <Divider sx={{ my: 1.5 }} />

        <Stack direction="row" sx={{ justifyContent: "space-between" }}>
          <ModernButton buttonVariant="ghost" onClick={reset} disabled={activeCount === 0}>
            {t("filter.reset")}
          </ModernButton>
          <ModernButton buttonVariant="primary" onClick={apply}>
            {t("filter.apply")}
          </ModernButton>
        </Stack>
      </Popover>
    </>
  );
}
```

- [ ] **Step 9: Chạy test để chắc chắn nó XANH**

Chạy: `npx vitest run src/components/ModernFilter/`
Mong đợi: PASS, 20 test (8 + 4 + 8).

**Nếu test "đóng popup bằng Escape" đỏ:** kiểm tra `Popover` của MUI 9 có gọi `onClose` với Escape không — đọc `node_modules/@mui/material/Popover` chứ đừng đoán.

- [ ] **Step 10: Kiểm tra lint + build**

Chạy: `npm run lint && npm run build`
Mong đợi: cả hai xanh. Nếu build lỗi type ở route không liên quan, xoá `.next` rồi chạy lại.

- [ ] **Step 11: Commit**

```bash
npx prettier --write src/components/ModernFilter src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/components/ModernFilter src/i18n/messages
git commit -m "feat(ui): ModernFilter — popup lọc dùng chung, controlled, Apply/Reset"
```

---

### Task 7: Backend `/api/admin/orders` — multi-select + provider

**Files:**

- Modify: `src/lib/validation.ts:1428-1439` (`adminOrdersQuerySchema`)
- Modify: `src/app/api/admin/orders/route.ts:19-36`
- Modify: `src/app/api/admin/orders/route.test.ts`

**Interfaces:**

- Consumes: `csvEnum`, `csvString` (Task 3)
- Produces: API nhận `status`, `plan`, `provider` dạng CSV

**Đọc trước:** `src/app/api/admin/orders/route.test.ts` — đó là khuôn mẫu test route của repo này.

- [ ] **Step 1: Viết test ĐỎ cho ba hành vi chí mạng**

Thêm vào `src/app/api/admin/orders/route.test.ts`:

```ts
describe("GET /api/admin/orders — lọc nhiều giá trị", () => {
  beforeEach(() => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    prismaMock.order.findMany.mockResolvedValue([]);
    prismaMock.order.count.mockResolvedValue(0);
  });

  it("status CSV → { in: [...] }", async () => {
    await GET(makeReq("?status=PENDING,PAID"));
    const call = prismaMock.order.findMany.mock.calls[0][0];
    expect(call.where.status).toEqual({ in: ["PENDING", "PAID"] });
  });

  it("URL cũ một giá trị vẫn lọc đúng — tương thích ngược", async () => {
    await GET(makeReq("?status=PAID"));
    const call = prismaMock.order.findMany.mock.calls[0][0];
    expect(call.where.status).toEqual({ in: ["PAID"] });
  });

  it("status rỗng KHÔNG được sinh { in: [] } — nếu không bảng sẽ trắng trơn", async () => {
    await GET(makeReq("?status="));
    const call = prismaMock.order.findMany.mock.calls[0][0];
    expect(call.where.status).toBeUndefined();
    expect("status" in call.where).toBe(false);
  });

  it("giá trị lạ bị lọc bỏ, không trả 400", async () => {
    const res = await GET(makeReq("?status=KHONG_TON_TAI,PAID"));
    expect(res.status).toBe(200);
    const call = prismaMock.order.findMany.mock.calls[0][0];
    expect(call.where.status).toEqual({ in: ["PAID"] });
  });

  it("toàn giá trị lạ → bỏ lọc hẳn, vẫn 200", async () => {
    const res = await GET(makeReq("?status=KHONG_TON_TAI"));
    expect(res.status).toBe(200);
    expect("status" in prismaMock.order.findMany.mock.calls[0][0].where).toBe(false);
  });

  it("lọc theo phương thức thanh toán", async () => {
    await GET(makeReq("?provider=VIETQR,MOMO"));
    const call = prismaMock.order.findMany.mock.calls[0][0];
    expect(call.where.provider).toEqual({ in: ["VIETQR", "MOMO"] });
  });

  it("lọc theo nhiều gói", async () => {
    await GET(makeReq("?plan=PREMIUM,ULTRA"));
    const call = prismaMock.order.findMany.mock.calls[0][0];
    expect(call.where.planKey).toEqual({ in: ["PREMIUM", "ULTRA"], mode: "insensitive" });
  });

  it("findMany và count dùng CÙNG một where — nếu lệch thì phân trang sai", async () => {
    await GET(makeReq("?status=PAID&provider=VIETQR"));
    expect(prismaMock.order.count.mock.calls[0][0].where).toEqual(
      prismaMock.order.findMany.mock.calls[0][0].where,
    );
  });
});
```

- [ ] **Step 2: Chạy test để chắc chắn nó ĐỎ**

Chạy: `npx vitest run src/app/api/admin/orders/route.test.ts`
Mong đợi: các test mới FAIL (`where.status` đang là chuỗi `"PENDING,PAID"`, không phải `{ in: [...] }`).

- [ ] **Step 3: Sửa zod schema**

Trong `src/lib/validation.ts`, thay `adminOrdersQuerySchema`:

```ts
export const adminOrdersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  q: z.string().trim().optional(),
  status: csvEnum(["PENDING", "PAID", "CANCELED", "EXPIRED", "FAILED"] as const),
  plan: csvString(),
  provider: csvEnum(["MOMO", "VNPAY", "VIETQR"] as const),
  from: z.string().optional(),
  to: z.string().optional(),
});
```

- [ ] **Step 4: Sửa route**

Trong `src/app/api/admin/orders/route.ts`, thay khối dựng `where` (dòng 19-36):

```ts
const { page, pageSize, q, status, plan, provider, from, to } = adminOrdersQuerySchema.parse(
  Object.fromEntries(new URL(req.url).searchParams),
);

const where: Prisma.OrderWhereInput = {};
// `?.length` là bắt buộc: `{ in: [] }` khớp 0 dòng chứ không phải "bỏ lọc".
if (status?.length) where.status = { in: status };
if (plan?.length) where.planKey = { in: plan, mode: "insensitive" };
if (provider?.length) where.provider = { in: provider };
if (q) {
  where.OR = [
    { orderCode: { contains: q, mode: "insensitive" } },
    { user: { email: { contains: q, mode: "insensitive" } } },
  ];
}
if (from || to) {
  where.createdAt = {
    ...(from ? { gte: new Date(from) } : {}),
    ...(to ? { lte: new Date(to) } : {}),
  };
}
```

- [ ] **Step 5: Chạy test để chắc chắn nó XANH**

Chạy: `npx vitest run src/app/api/admin/orders/route.test.ts`
Mong đợi: PASS toàn bộ, gồm cả test cũ (test cũ `expect(call.where.status).toBe("PAID")` sẽ đỏ — **sửa nó thành `toEqual({ in: ["PAID"] })`**, đó là thay đổi hành vi có chủ đích, không phải bug).

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/lib/validation.ts src/app/api/admin/orders/route.ts src/app/api/admin/orders/route.test.ts
git add src/lib/validation.ts src/app/api/admin/orders
git commit -m "feat(api): /admin/orders lọc nhiều giá trị + thêm provider"
```

---

### Task 8: UI `/admin/orders` — thay toolbar bằng ModernFilter

**Files:**

- Modify: `src/app/admin/orders/page.tsx` (xoá dòng 40-82, thay 96-104, 165-226, 356-434)
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Interfaces:**

- Consumes: `ModernFilter` (Task 6), `serializeFilters` (Task 2), `dateRangeFromValue` (Task 1)

- [ ] **Step 1: Xoá hàm bị copy**

Trong `src/app/admin/orders/page.tsx`, **xoá hoàn toàn** hàm `computeDateRange` (dòng 40-82) và comment của nó. Thêm import:

```ts
import { dateRangeFromValue } from "@/lib/date-range";
import { serializeFilters, type FilterValues } from "@/lib/filter-params";
import ModernFilter, { type FilterGroup } from "@/components/ModernFilter";
```

- [ ] **Step 2: Gộp state filter**

Thay năm state rời (`statusFilter`, `planFilter`, `datePreset`, `startDate`, `endDate` — dòng 100-104) bằng một:

```ts
const [filters, setFilters] = useState<FilterValues>({});
```

Giữ nguyên `q` và `debouncedQ` (ô tìm kiếm nằm NGOÀI popup).

- [ ] **Step 3: Dựng config**

Thêm ngay trước phần `return` của `AdminOrdersInner`:

```ts
// Config tĩnh theo locale — nhãn đã dịch sẵn vì FilterGroup nhận chuỗi, không nhận khoá.
const filterConfig: FilterGroup[] = [
  {
    name: "status",
    label: t("admin.orders.statusFilter"),
    type: "multiselect",
    options: (["PENDING", "PAID", "CANCELED", "EXPIRED", "FAILED"] as const).map((s) => ({
      value: s,
      label: s,
    })),
  },
  {
    name: "plan",
    label: t("admin.orders.planFilter"),
    type: "multiselect",
    options: [
      { value: "PREMIUM", label: "PREMIUM" },
      { value: "ULTRA", label: "ULTRA" },
    ],
  },
  {
    name: "provider",
    label: t("admin.orders.providerFilter"),
    type: "multiselect",
    options: (["VIETQR", "MOMO", "VNPAY"] as const).map((p) => ({ value: p, label: p })),
  },
  { name: "created", label: t("admin.orders.dateFilter"), type: "dateRange" },
];
```

- [ ] **Step 4: Sửa effect fetch**

Thay khối dựng params (dòng 172-180) bằng:

```ts
const params = new URLSearchParams();
params.set("page", String(currentPage));
params.set("pageSize", String(pageSize));
if (debouncedQ) params.set("q", debouncedQ);
for (const [key, val] of Object.entries(serializeFilters(filters))) {
  if (key !== "created") params.set(key, val);
}
const range = dateRangeFromValue(filters.created);
if (range.from) params.set("from", range.from);
if (range.to) params.set("to", range.to);
```

Sửa mảng dependency của effect thành `[currentPage, pageSize, debouncedQ, filters, t]`.

Sửa `filterSig` (dòng 216) thành:

```ts
const filterSig = `${debouncedQ}|${JSON.stringify(filters)}`;
```

- [ ] **Step 5: Thay toolbar**

Thay toàn bộ prop `toolbar` của `ModernPanel` (dòng 355-435) bằng:

```tsx
toolbar={
  <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: "center" }}>
    <ModernTextField
      kind="search"
      placeholder={t("admin.orders.searchPlaceholder")}
      value={q}
      onChange={(e) => setQ(e.target.value)}
      onClear={() => setQ("")}
      size="small"
      sx={{ flex: 1, width: "100%" }}
    />
    <ModernFilter config={filterConfig} value={filters} onApply={setFilters} />
  </Stack>
}
```

Dọn import không còn dùng: `MenuItem`, `ModernDateTimePicker`, `DateRange`, `Box` (nếu không còn chỗ nào dùng — kiểm tra bằng `npm run lint`).

- [ ] **Step 6: Thêm khoá i18n `providerFilter`**

`vi.ts` trong khối `admin.orders`: `providerFilter: "Phương thức",`
`en.ts` cùng vị trí: `providerFilter: "Method",`

- [ ] **Step 7: Kiểm tra**

Chạy: `npx vitest run src/app/admin/orders && npm run lint && npm run build`
Mong đợi: xanh cả ba.

- [ ] **Step 8: Commit**

```bash
npx prettier --write src/app/admin/orders/page.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/admin/orders src/i18n/messages
git commit -m "refactor(admin): /admin/orders dùng ModernFilter, xoá computeDateRange trùng lặp"
```

---

### Task 9: Backend `/api/admin/audit-logs` — multi-select + resource

**Files:**

- Modify: `src/configs/admin-audit-actions.ts`
- Modify: `src/lib/validation.ts` (`adminAuditLogsQuerySchema`, dòng 1442-1449)
- Modify: `src/app/api/admin/audit-logs/route.ts:19-31`
- Modify/Create: `src/app/api/admin/audit-logs/route.test.ts`

**Interfaces:**

- Produces: `ADMIN_AUDIT_RESOURCES` — tuple readonly các giá trị `resource`

**Lưu ý:** `AdminAuditLog.resource` là `String` tự do trong Prisma, **không phải enum**. Giá trị đã dùng nằm trong comment của schema (`prisma/schema.prisma`, model `AdminAuditLog`): `user`, `plan`, `feature`, `discount`, `order`, `certificate`, `course_backup`. **Trước khi hardcode, chạy truy vấn thật để chắc không sót giá trị nào:**

```bash
npx tsx -e "import{PrismaClient}from'@prisma/client';const p=new PrismaClient();p.adminAuditLog.groupBy({by:['resource']}).then(r=>{console.log(r);return p.\$disconnect()})"
```

Nếu DB trả về giá trị ngoài danh sách trên, **thêm vào `ADMIN_AUDIT_RESOURCES`** — nếu không những dòng đó sẽ không lọc được.

- [ ] **Step 1: Chạy truy vấn kiểm tra giá trị resource thật**

Chạy lệnh ở trên. Ghi lại danh sách thực tế.

- [ ] **Step 2: Thêm hằng**

Trong `src/configs/admin-audit-actions.ts`, thêm ở cuối:

```ts
/**
 * Mọi giá trị `resource` từng ghi vào `AdminAuditLog`. Khác `ADMIN_AUDIT_ACTIONS`
 * ở chỗ cột này là `String` tự do trong Prisma chứ không có enum ràng buộc, nên
 * danh sách dưới đây phải đối chiếu với dữ liệu thật (`groupBy(['resource'])`)
 * mỗi khi thêm loại tài nguyên mới — thiếu một giá trị thì dòng đó không lọc được.
 */
export const ADMIN_AUDIT_RESOURCES = [
  "user",
  "plan",
  "feature",
  "discount",
  "order",
  "certificate",
  "course_backup",
] as const;

export type AdminAuditResource = (typeof ADMIN_AUDIT_RESOURCES)[number];
```

Bổ sung giá trị nếu Step 1 phát hiện thêm.

- [ ] **Step 3: Viết test ĐỎ**

Tạo/mở rộng `src/app/api/admin/audit-logs/route.test.ts` (khuôn giống `orders/route.test.ts` — mock `@/lib/prisma` + `@/lib/auth`, `makeReq` trỏ `http://x/api/admin/audit-logs`):

```ts
describe("GET /api/admin/audit-logs — lọc nhiều giá trị", () => {
  beforeEach(() => {
    mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
    prismaMock.adminAuditLog.findMany.mockResolvedValue([]);
    prismaMock.adminAuditLog.count.mockResolvedValue(0);
  });

  it("action CSV → { in: [...] }", async () => {
    await GET(makeReq("?action=order.activate,order.cancel"));
    expect(prismaMock.adminAuditLog.findMany.mock.calls[0][0].where.action).toEqual({
      in: ["order.activate", "order.cancel"],
    });
  });

  it("lọc theo resource — cột đã có index nhưng trước đây UI không dùng được", async () => {
    await GET(makeReq("?resource=user,order"));
    expect(prismaMock.adminAuditLog.findMany.mock.calls[0][0].where.resource).toEqual({
      in: ["user", "order"],
    });
  });

  it("action rỗng KHÔNG sinh { in: [] }", async () => {
    await GET(makeReq("?action="));
    expect("action" in prismaMock.adminAuditLog.findMany.mock.calls[0][0].where).toBe(false);
  });

  it("action lạ bị lọc bỏ, vẫn 200", async () => {
    const res = await GET(makeReq("?action=khong.ton.tai"));
    expect(res.status).toBe(200);
    expect("action" in prismaMock.adminAuditLog.findMany.mock.calls[0][0].where).toBe(false);
  });

  it("không phải admin thì bị chặn", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    expect((await GET(makeReq())).status).toBe(403);
  });
});
```

- [ ] **Step 4: Chạy test để chắc chắn nó ĐỎ**

Chạy: `npx vitest run src/app/api/admin/audit-logs/route.test.ts`
Mong đợi: FAIL.

- [ ] **Step 5: Sửa schema + route**

`src/lib/validation.ts`:

```ts
export const adminAuditLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  action: csvEnum(ADMIN_AUDIT_ACTIONS),
  resource: csvEnum(ADMIN_AUDIT_RESOURCES),
  actor: z.string().trim().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});
```

Thêm import `ADMIN_AUDIT_RESOURCES` cạnh import `ADMIN_AUDIT_ACTIONS` đã có.

`src/app/api/admin/audit-logs/route.ts`:

```ts
const { page, pageSize, action, resource, actor, from, to } = adminAuditLogsQuerySchema.parse(
  Object.fromEntries(new URL(req.url).searchParams),
);

const where: Prisma.AdminAuditLogWhereInput = {};
if (action?.length) where.action = { in: action };
if (resource?.length) where.resource = { in: resource };
if (actor) where.actorEmail = { contains: actor, mode: "insensitive" };
if (from || to) {
  where.createdAt = {
    ...(from ? { gte: new Date(from) } : {}),
    ...(to ? { lte: new Date(to) } : {}),
  };
}
```

- [ ] **Step 6: Chạy test để chắc chắn nó XANH**

Chạy: `npx vitest run src/app/api/admin/audit-logs/route.test.ts`
Mong đợi: PASS.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/configs/admin-audit-actions.ts src/lib/validation.ts src/app/api/admin/audit-logs
git add src/configs/admin-audit-actions.ts src/lib/validation.ts src/app/api/admin/audit-logs
git commit -m "feat(api): /admin/audit-logs lọc nhiều giá trị + mở filter theo resource"
```

---

### Task 10: UI `/admin/audits` — thay toolbar

**Files:**

- Modify: `src/app/admin/audits/page.tsx` (xoá dòng 19-61, thay 73-78, 88-138, 159-226)
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

- [ ] **Step 1: Xoá bản copy thứ hai của `computeDateRange`**

Xoá hoàn toàn dòng 19-61 của `src/app/admin/audits/page.tsx`. Thêm import y như Task 8:

```ts
import { dateRangeFromValue } from "@/lib/date-range";
import { serializeFilters, type FilterValues } from "@/lib/filter-params";
import ModernFilter, { type FilterGroup } from "@/components/ModernFilter";
import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_AUDIT_RESOURCES,
  actionLabelKey,
} from "@/configs/admin-audit-actions";
```

- [ ] **Step 2: Gộp state**

Thay `actionFilter`, `datePreset`, `startDate`, `endDate` (dòng 73, 76-78) bằng:

```ts
const [filters, setFilters] = useState<FilterValues>({});
```

Giữ `actor` và `debouncedActor`.

- [ ] **Step 3: Dựng config**

```ts
const filterConfig: FilterGroup[] = [
  {
    name: "action",
    label: t("admin.audits.actionFilter"),
    type: "multiselect",
    searchable: true,
    options: ADMIN_AUDIT_ACTIONS.map((a) => ({
      value: a,
      label: t(`admin.audits.actionLabels.${actionLabelKey(a)}`),
    })),
  },
  {
    name: "resource",
    label: t("admin.audits.resourceFilter"),
    type: "multiselect",
    options: ADMIN_AUDIT_RESOURCES.map((r) => ({
      value: r,
      label: t(`admin.audits.resourceLabels.${r}`),
    })),
  },
  { name: "created", label: t("admin.audits.dateFilter"), type: "dateRange" },
];
```

`action` bật `searchable` vì `ADMIN_AUDIT_ACTIONS` có hàng chục giá trị — không bật thì popup tràn chip.

- [ ] **Step 4: Sửa effect fetch + filterSig + tableParams**

Trong effect (dòng 95-102):

```ts
const params = new URLSearchParams();
params.set("page", String(currentPage));
params.set("pageSize", String(pageSize));
if (debouncedActor) params.set("actor", debouncedActor);
for (const [key, val] of Object.entries(serializeFilters(filters))) {
  if (key !== "created") params.set(key, val);
}
const range = dateRangeFromValue(filters.created);
if (range.from) params.set("from", range.from);
if (range.to) params.set("to", range.to);
```

Dependency: `[currentPage, pageSize, debouncedActor, filters, t]`.

`filterSig` (dòng 128): `` `${debouncedActor}|${JSON.stringify(filters)}` ``

`tableParams` (dòng 140-142):

```ts
const tableParams: Record<string, string> = { ...serializeFilters(filters) };
delete tableParams.created;
if (debouncedActor) tableParams.actor = debouncedActor;
```

- [ ] **Step 5: Thay toolbar**

```tsx
toolbar={
  <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: "center" }}>
    <ModernTextField
      kind="search"
      placeholder={t("admin.audits.actorPlaceholder")}
      value={actor}
      onChange={(e) => setActor(e.target.value)}
      onClear={() => setActor("")}
      size="small"
      sx={{ flex: 1, width: "100%" }}
    />
    <ModernFilter config={filterConfig} value={filters} onApply={setFilters} />
  </Stack>
}
```

Dọn import thừa: `MenuItem`, `ModernDateTimePicker`, `DateRange`, `Box` (kiểm tra bằng lint).

- [ ] **Step 6: Thêm i18n**

`vi.ts` trong khối `admin.audits`:

```ts
resourceFilter: "Đối tượng",
resourceLabels: {
  user: "Người dùng",
  plan: "Gói dịch vụ",
  feature: "Tính năng",
  discount: "Mã giảm giá",
  order: "Đơn hàng",
  certificate: "Chứng chỉ",
  course_backup: "Sao lưu khoá học",
},
```

`en.ts`:

```ts
resourceFilter: "Resource",
resourceLabels: {
  user: "User",
  plan: "Plan",
  feature: "Feature",
  discount: "Discount",
  order: "Order",
  certificate: "Certificate",
  course_backup: "Course backup",
},
```

Bổ sung khoá cho bất kỳ resource nào Step 1 của Task 9 phát hiện thêm.

- [ ] **Step 7: Kiểm tra**

Chạy: `npx vitest run src/app/admin/audits && npm run lint && npm run build`

- [ ] **Step 8: Commit**

```bash
npx prettier --write src/app/admin/audits/page.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/admin/audits src/i18n/messages
git commit -m "refactor(admin): /admin/audits dùng ModernFilter + lọc theo resource"
```

---

### Task 11: `/admin/users` — multi-select + lọc theo gói

**Files:**

- Modify: `src/app/admin/users/page.tsx:20-60`
- Modify: `src/app/admin/users/UsersToolbar.tsx`
- Modify: `src/app/admin/users/UsersToolbar.test.tsx`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Khác biệt so với Task 8/10:** trang này là **server component đọc URL param**, không phải client state. `UsersToolbar` đẩy URL, server render lại. Giữ nguyên cơ chế đó.

**Bẫy `overSeats` (§6.4):** nó KHÔNG phải cột — là tập tính bằng `listOverSeatOwnerIds()` và **phải chạy trước khi phân trang** (`page.tsx:41`, comment "§13.8 luật 5"). Khai báo `type: "single"`, giữ nguyên đường xử lý riêng. **Đừng cố nhét nó vào `{ in: [] }`.**

- [ ] **Step 1: Viết test ĐỎ cho toolbar**

Thêm vào `src/app/admin/users/UsersToolbar.test.tsx`:

```tsx
it("Apply đẩy filter nhiều giá trị lên URL dạng CSV", async () => {
  renderWithProviders(
    <UsersToolbar initialQuery="" initialRole="" initialStatus="" initialFilter="" />,
  );
  await userEvent.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
  await userEvent.click(screen.getByRole("button", { name: /giáo viên|teacher/i }));
  await userEvent.click(screen.getByRole("button", { name: /học sinh|student/i }));
  await userEvent.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
  expect(mockPush).toHaveBeenCalledWith(expect.stringContaining("role=teacher%2Cstudent"));
});

it("giữ nguyên từ khoá tìm kiếm khi đổi filter", async () => {
  renderWithProviders(
    <UsersToolbar initialQuery="an" initialRole="" initialStatus="" initialFilter="" />,
  );
  await userEvent.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
  await userEvent.click(screen.getByRole("button", { name: /giáo viên|teacher/i }));
  await userEvent.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
  expect(mockPush).toHaveBeenCalledWith(expect.stringContaining("q=an"));
});
```

Nếu file test chưa mock `useRouter`, xem `test/setup.ts` — `next/navigation` đã được mock toàn cục; `nextjs-toploader/app` thì phải mock riêng:

```tsx
const mockPush = vi.fn();
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push: mockPush }) }));
```

- [ ] **Step 2: Chạy test để chắc chắn nó ĐỎ**

Chạy: `npx vitest run src/app/admin/users/UsersToolbar.test.tsx`

- [ ] **Step 3: Viết lại UsersToolbar**

```tsx
"use client";

import { Stack } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernFilter, { type FilterGroup } from "@/components/ModernFilter";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { parseFilters, serializeFilters, type FilterValues } from "@/lib/filter-params";

/**
 * Tìm kiếm + bộ lọc cho danh sách người dùng. Đẩy trạng thái lên URL search
 * param (trang là server component, nó đọc param rồi render lại) — KHÔNG giữ
 * state danh sách ở client. Đổi bất kỳ thứ gì cũng nhảy về trang 1.
 *
 * `filter` (bộ lọc ghế) cố ý là nhóm "single": `overSeats` không phải một cột
 * mà là tập tính bằng `listOverSeatOwnerIds()` và phải chạy TRƯỚC khi phân
 * trang, nên nó đi đường xử lý riêng trong page.tsx.
 */
export default function UsersToolbar({
  initialQuery,
  initialRole,
  initialStatus,
  initialFilter = "",
}: {
  initialQuery: string;
  initialRole: string;
  initialStatus: string;
  initialFilter?: string;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const [q, setQ] = useState(initialQuery);

  const config: FilterGroup[] = [
    {
      name: "role",
      label: t("admin.users.roleFilter"),
      type: "multiselect",
      options: [
        { value: "admin", label: t("admin.roles.admin") },
        { value: "teacher", label: t("admin.roles.teacher") },
        { value: "student", label: t("admin.roles.student") },
      ],
    },
    {
      name: "status",
      label: t("admin.users.statusFilter"),
      type: "multiselect",
      options: [
        { value: "active", label: t("admin.users.active") },
        { value: "banned", label: t("admin.users.banned") },
      ],
    },
    {
      name: "tier",
      label: t("admin.users.tierFilter"),
      type: "multiselect",
      options: [
        { value: "free", label: t("admin.users.tiers.free") },
        { value: "premium", label: t("admin.users.tiers.premium") },
        { value: "ultra", label: t("admin.users.tiers.ultra") },
      ],
    },
    {
      name: "filter",
      label: t("admin.users.filterLabel"),
      type: "single",
      options: [{ value: "overSeats", label: t("admin.users.overSeats") }],
    },
  ];

  const applied = parseFilters(
    { role: initialRole, status: initialStatus, filter: initialFilter },
    config,
  );

  const push = (nextQuery: string, nextFilters: FilterValues) => {
    const params = new URLSearchParams();
    if (nextQuery.trim()) params.set("q", nextQuery.trim());
    for (const [key, val] of Object.entries(serializeFilters(nextFilters))) {
      params.set(key, val);
    }
    const qs = params.toString();
    router.push(qs ? `/admin/users?${qs}` : "/admin/users");
  };

  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: "center" }}>
      <ModernTextField
        kind="search"
        placeholder={t("admin.users.searchPlaceholder")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onClear={() => {
          setQ("");
          push("", applied);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") push(q, applied);
        }}
        size="small"
        sx={{ flex: 1, width: "100%" }}
      />
      <ModernFilter config={config} value={applied} onApply={(next) => push(q, next)} />
    </Stack>
  );
}
```

**Lưu ý:** props vẫn nhận `initialRole`/`initialStatus`/`initialFilter` dạng chuỗi CSV — không đổi chữ ký, `page.tsx` truyền nguyên chuỗi param xuống.

- [ ] **Step 4: Sửa server page**

Trong `src/app/admin/users/page.tsx`, thay khối dựng `where` (dòng 42-60):

```ts
const csv = (v: string) =>
  v
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

const roles = csv(role);
const statuses = csv(status);
const tiers = csv(sp.tier ?? "");

const where: Prisma.UserWhereInput = {
  ...(overSeatIds ? { id: overSeatIds.length > 0 ? { in: overSeatIds } : { in: [] } } : {}),
  ...(q
    ? {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
        ],
      }
    : {}),
  // `.length &&` là bắt buộc — `{ in: [] }` khớp 0 dòng, không phải "bỏ lọc".
  ...(roles.length ? { role: { in: roles } } : {}),
  ...(tiers.length ? { tier: { in: tiers } } : {}),
  ...(statuses.length === 1 && statuses[0] === "banned"
    ? { banned: true }
    : statuses.length === 1 && statuses[0] === "active"
      ? { OR: [{ banned: false }, { banned: null }] }
      : {}),
};
```

**Cảnh báo có chủ đích:** chọn cả `active` **và** `banned` cùng lúc = không lọc theo trạng thái (đúng về mặt logic — hai giá trị phủ hết tập). Đó là lý do chỉ xử lý khi `statuses.length === 1`.

**Cảnh báo thứ hai:** nếu `q` có mặt VÀ trạng thái là `active`, hai khoá `OR` sẽ **đè lên nhau** trong object literal. Phải gộp bằng `AND`:

```ts
const conditions: Prisma.UserWhereInput[] = [];
if (q)
  conditions.push({
    OR: [
      { name: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
    ],
  });
if (statuses.length === 1 && statuses[0] === "active")
  conditions.push({ OR: [{ banned: false }, { banned: null }] });
if (statuses.length === 1 && statuses[0] === "banned") conditions.push({ banned: true });

const where: Prisma.UserWhereInput = {
  ...(overSeatIds ? { id: overSeatIds.length > 0 ? { in: overSeatIds } : { in: [] } } : {}),
  ...(roles.length ? { role: { in: roles } } : {}),
  ...(tiers.length ? { tier: { in: tiers } } : {}),
  ...(conditions.length ? { AND: conditions } : {}),
};
```

**Dùng bản thứ hai.** Bản thứ nhất có bug đè khoá — nó ở đây để bạn thấy bug đó là gì.

Thêm `tier?: string` vào type `SearchParams` (dòng 21-28).

- [ ] **Step 5: Tách hàm dựng `where` ra file riêng để test được**

Server component không gọi trực tiếp trong Vitest được. Tách logic thuần ra `src/app/admin/users/build-where.ts`:

```ts
import type { Prisma } from "@prisma/client";

const csv = (v: string) =>
  v
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * Dựng `where` cho danh sách người dùng từ các tham số URL.
 *
 * Điều kiện `q` và điều kiện trạng thái ĐỀU sinh ra khoá `OR`. Nếu đặt cả hai
 * trực tiếp trong một object literal thì cái sau đè mất cái trước — một người
 * dùng vừa tìm kiếm vừa lọc "đang hoạt động" sẽ mất một trong hai điều kiện.
 * Vì vậy chúng được gộp qua `AND`.
 *
 * `overSeatIds` là tập tính sẵn (không phải cột), truyền từ ngoài vào.
 */
export function buildUsersWhere({
  q,
  role,
  status,
  tier,
  overSeatIds,
}: {
  q: string;
  role: string;
  status: string;
  tier: string;
  overSeatIds: string[] | null;
}): Prisma.UserWhereInput {
  const roles = csv(role);
  const tiers = csv(tier);
  const statuses = csv(status);

  const conditions: Prisma.UserWhereInput[] = [];
  if (q) {
    conditions.push({
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
      ],
    });
  }
  // Chọn CẢ "active" lẫn "banned" = không lọc theo trạng thái (hai giá trị phủ
  // hết tập), nên chỉ xử lý khi đúng một giá trị được chọn.
  if (statuses.length === 1 && statuses[0] === "active") {
    conditions.push({ OR: [{ banned: false }, { banned: null }] });
  }
  if (statuses.length === 1 && statuses[0] === "banned") {
    conditions.push({ banned: true });
  }

  return {
    ...(overSeatIds ? { id: { in: overSeatIds } } : {}),
    // `.length &&` bắt buộc — `{ in: [] }` khớp 0 dòng chứ không phải "bỏ lọc".
    ...(roles.length ? { role: { in: roles } } : {}),
    ...(tiers.length ? { tier: { in: tiers } } : {}),
    ...(conditions.length ? { AND: conditions } : {}),
  };
}
```

Trong `page.tsx`, thay toàn bộ khối dựng `where` bằng:

```ts
const where = buildUsersWhere({ q, role, status, tier: sp.tier ?? "", overSeatIds });
```

- [ ] **Step 6: Viết test cho hàm vừa tách**

Tạo `src/app/admin/users/build-where.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { buildUsersWhere } from "./build-where";

const base = { q: "", role: "", status: "", tier: "", overSeatIds: null };

describe("buildUsersWhere", () => {
  it("không tham số nào → không lọc gì", () => {
    expect(buildUsersWhere(base)).toEqual({});
  });

  it("vai trò CSV → { in: [...] }", () => {
    expect(buildUsersWhere({ ...base, role: "teacher,student" }).role).toEqual({
      in: ["teacher", "student"],
    });
  });

  it("vai trò rỗng KHÔNG sinh { in: [] } — nếu không bảng trắng trơn", () => {
    expect("role" in buildUsersWhere({ ...base, role: "" })).toBe(false);
  });

  it("lọc theo gói đăng ký", () => {
    expect(buildUsersWhere({ ...base, tier: "premium,ultra" }).tier).toEqual({
      in: ["premium", "ultra"],
    });
  });

  it("tìm kiếm + lọc 'đang hoạt động' cùng lúc: CẢ HAI phải còn, gộp trong AND", () => {
    const where = buildUsersWhere({ ...base, q: "an", status: "active" });
    expect(where.AND).toHaveLength(2);
    // Không được có khoá OR ở cấp cao nhất — đó là dấu hiệu một điều kiện bị đè.
    expect("OR" in where).toBe(false);
  });

  it("chọn cả active lẫn banned = không lọc trạng thái (hai giá trị phủ hết tập)", () => {
    const where = buildUsersWhere({ ...base, status: "active,banned" });
    expect(where.AND).toBeUndefined();
  });

  it("overSeats rỗng cho tập rỗng — chủ đích, nghĩa là 'không ai vượt ghế'", () => {
    expect(buildUsersWhere({ ...base, overSeatIds: [] }).id).toEqual({ in: [] });
  });

  it("overSeats không bật thì không đụng tới id", () => {
    expect("id" in buildUsersWhere(base)).toBe(false);
  });
});
```

**Lưu ý về test áp chót:** `{ in: [] }` ở đây là **đúng** — `overSeats` bật mà không ai vượt ghế thì phải trả 0 dòng. Đây là ngoại lệ duy nhất của quy tắc §6.1, và đó là lý do `overSeatIds` nhận `string[] | null` chứ không phải `string[]`: `null` = không bật lọc, `[]` = bật lọc và không ai khớp.

Chạy: `npx vitest run src/app/admin/users/build-where.test.ts` → PASS, 8 test.

- [ ] **Step 7: Thêm i18n**

`vi.ts` khối `admin.users`:

```ts
tierFilter: "Gói đăng ký",
tiers: { free: "Miễn phí", premium: "Cao cấp", ultra: "Ultra" },
```

`en.ts`:

```ts
tierFilter: "Plan",
tiers: { free: "Free", premium: "Premium", ultra: "Ultra" },
```

- [ ] **Step 8: Kiểm tra**

Chạy: `npx vitest run src/app/admin/users && npm run lint && npm run build`

- [ ] **Step 9: Commit**

```bash
npx prettier --write src/app/admin/users src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/admin/users src/i18n/messages
git commit -m "feat(admin): /admin/users dùng ModernFilter + mở lọc theo gói đăng ký"
```

---

## ⛳ CHECKPOINT 1 — dừng lại, báo owner

Trước khi sang Pha 2, chạy đủ và báo cáo kết quả **thật** (dán output, không mô tả):

```bash
npm run lint
npm run build
npx vitest run
```

Rồi mở trình duyệt kiểm tra tay **cả ba trang**:

| Trang           | Phải kiểm                                                                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `/admin/orders` | Chọn 2 trạng thái → Apply → danh sách đúng; badge hiện "1"; Reset xoá sạch; đổi filter thì về trang 1; bookmark `?status=PAID` cũ vẫn chạy |
| `/admin/audits` | Lọc theo `resource` (mới); ô tìm trong nhóm "Hành động" hoạt động                                                                          |
| `/admin/users`  | Lọc theo gói (mới); "Vượt ghế" vẫn đúng; tìm kiếm + lọc trạng thái cùng lúc không mất điều kiện                                            |

**Nhớ kiểm cả mobile** (thu nhỏ cửa sổ < 600px): popup không được tràn ngang.

**Báo owner và ĐỢI duyệt trước khi sang Task 12.**

---

# PHA 2 — Danh sách khoá học và teach

---

### Task 12: `/admin/courses` — thêm bốn nhóm filter

**Files:**

- Modify: `src/app/admin/courses/page.tsx`
- Modify: `src/app/admin/courses/CoursesToolbar.tsx`
- Modify: `src/app/admin/courses/CoursesToolbar.test.tsx`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

Trang này hiện **chỉ có ô tìm kiếm**, chưa filter nào.

- [ ] **Step 1: Nạp options ở server page**

Trong `src/app/admin/courses/page.tsx`, trước khi render, thêm:

```ts
const [categories, owners] = await Promise.all([
  prisma.category.findMany({ select: { id: true, name: true }, orderBy: { sortOrder: "asc" } }),
  prisma.user.findMany({
    where: { role: { in: ["teacher", "admin"] } },
    select: { id: true, name: true, email: true },
    orderBy: { name: "asc" },
  }),
]);
```

**Xác minh trước khi viết:** `Category` có cột `sortOrder` và `name` không? Chạy `grep -n "model Category" -A 15 prisma/schema.prisma`. `name` có thể là `LocalizedString` (JSON) — nếu vậy phải dùng `resolveLocale` từ `src/utils/resolve-locale.ts`, **không index trực tiếp**.

- [ ] **Step 2: Dựng `where` với multi-select**

```ts
const csv = (v: string) =>
  v
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
const visibilities = csv(sp.visibility ?? "");
const levels = csv(sp.level ?? "");
const categoryIds = csv(sp.category ?? "");
const ownerIds = csv(sp.owner ?? "");

const where: Prisma.CourseWhereInput = {
  ...(q
    ? {
        OR: [
          { title: { contains: q, mode: "insensitive" } },
          { slug: { contains: q, mode: "insensitive" } },
        ],
      }
    : {}),
  ...(visibilities.length ? { visibility: { in: visibilities as Visibility[] } } : {}),
  ...(levels.length ? { level: { in: levels as CourseLevel[] } } : {}),
  ...(categoryIds.length ? { categoryId: { in: categoryIds } } : {}),
  ...(ownerIds.length ? { ownerId: { in: ownerIds } } : {}),
};
```

Import `Visibility`, `CourseLevel` từ `@prisma/client`.

- [ ] **Step 3: Sửa CoursesToolbar**

Nhận thêm props `categories`, `owners`, `initialFilters` (chuỗi param), dựng config y khuôn `UsersToolbar` (Task 11, Step 3) với bốn nhóm; `category` và `owner` bật `searchable: true`.

```ts
const config: FilterGroup[] = [
  {
    name: "visibility",
    label: t("admin.courses.visibilityFilter"),
    type: "multiselect",
    options: (["DRAFT", "PRIVATE", "PUBLIC"] as const).map((v) => ({
      value: v,
      label: t(`admin.courses.visibilities.${v}`),
    })),
  },
  {
    name: "level",
    label: t("admin.courses.levelFilter"),
    type: "multiselect",
    options: (["TIEU_HOC", "THCS", "THPT", "DAI_HOC", "NGUOI_DI_LAM", "MOI_CAP"] as const).map(
      (l) => ({ value: l, label: t(`courses.index.levels.${l}`) }),
    ),
  },
  {
    name: "category",
    label: t("admin.courses.categoryFilter"),
    type: "multiselect",
    searchable: true,
    options: categories,
  },
  {
    name: "owner",
    label: t("admin.courses.ownerFilter"),
    type: "multiselect",
    searchable: true,
    options: owners,
  },
];
```

**Xác minh:** khoá `courses.index.levels.*` có tồn tại không? `grep -n "levels:" -A 8 src/i18n/messages/vi.ts`. Nếu chưa đủ 6 cấp thì bổ sung cả `vi` lẫn `en`.

- [ ] **Step 4: Test**

Thêm vào `CoursesToolbar.test.tsx` hai test theo khuôn Task 11 Step 1 (Apply đẩy CSV lên URL; giữ nguyên `q`).

- [ ] **Step 5: i18n**

Thêm `visibilityFilter`, `levelFilter`, `categoryFilter`, `ownerFilter`, và khối `visibilities: { DRAFT, PRIVATE, PUBLIC }` vào **cả** `vi.ts` và `en.ts`.

- [ ] **Step 6: Kiểm tra + commit**

```bash
npx vitest run src/app/admin/courses && npm run lint && npm run build
npx prettier --write src/app/admin/courses src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/admin/courses src/i18n/messages
git commit -m "feat(admin): /admin/courses thêm lọc theo hiển thị, cấp độ, chủ đề, chủ sở hữu"
```

---

### Task 13: `/teach` — chuyển GET form sang client toolbar + filter

**Files:**

- Create: `src/app/teach/TeachCoursesToolbar.tsx`
- Create: `src/app/teach/TeachCoursesToolbar.test.tsx`
- Modify: `src/app/teach/page.tsx:55-60, 117-145`

**Thay đổi kiến trúc thật:** toolbar hiện tại là `<form action="/teach" method="GET">` với `<input>` **thuần HTML** (`page.tsx:121-140`) — submit phía server, không có client state nào. Phải tách thành client component đẩy URL param, cùng khuôn `UsersToolbar`.

- [ ] **Step 1: Đọc kỹ phần đang có**

Chạy: `sed -n '110,160p' src/app/teach/page.tsx` — nắm chính xác markup của form trước khi thay, gồm cả style `tokens.radius.sm` và `--lh-overlay-faint`.

- [ ] **Step 2: Viết test ĐỎ**

Tạo `src/app/teach/TeachCoursesToolbar.test.tsx` theo khuôn Task 11 Step 1: Apply đẩy `visibility=DRAFT` lên URL; Enter trong ô tìm đẩy `q`; đổi filter giữ nguyên `q`.

- [ ] **Step 3: Viết component**

Tạo `src/app/teach/TeachCoursesToolbar.tsx`:

```tsx
"use client";

import { Stack } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernFilter, { type FilterGroup, type FilterOption } from "@/components/ModernFilter";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { parseFilters, serializeFilters, type FilterValues } from "@/lib/filter-params";

/**
 * Tìm kiếm + lọc cho danh sách khoá học của giáo viên.
 *
 * Thay cho `<form action="/teach" method="GET">` cũ: form thuần không gắn được
 * popup lọc (popup là client state), nên toolbar chuyển sang đẩy URL param —
 * trang vẫn là server component và vẫn đọc param như trước.
 *
 * KHÔNG có nhóm "chủ sở hữu": `where` phía server đã ràng buộc khoá của chính
 * giáo viên, thêm nhóm đó chỉ tổ gây hiểu nhầm là lọc được người khác.
 */
export default function TeachCoursesToolbar({
  initialQuery,
  initialVisibility,
  initialLevel,
  initialCategory,
  categories,
}: {
  initialQuery: string;
  initialVisibility: string;
  initialLevel: string;
  initialCategory: string;
  categories: FilterOption[];
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const [q, setQ] = useState(initialQuery);

  const config: FilterGroup[] = [
    {
      name: "visibility",
      label: t("admin.courses.visibilityFilter"),
      type: "multiselect",
      options: (["DRAFT", "PRIVATE", "PUBLIC"] as const).map((v) => ({
        value: v,
        label: t(`admin.courses.visibilities.${v}`),
      })),
    },
    {
      name: "level",
      label: t("admin.courses.levelFilter"),
      type: "multiselect",
      options: (["TIEU_HOC", "THCS", "THPT", "DAI_HOC", "NGUOI_DI_LAM", "MOI_CAP"] as const).map(
        (l) => ({ value: l, label: t(`courses.index.levels.${l}`) }),
      ),
    },
    {
      name: "category",
      label: t("admin.courses.categoryFilter"),
      type: "multiselect",
      searchable: true,
      options: categories,
    },
  ];

  const applied = parseFilters(
    { visibility: initialVisibility, level: initialLevel, category: initialCategory },
    config,
  );

  const push = (nextQuery: string, nextFilters: FilterValues) => {
    const params = new URLSearchParams();
    if (nextQuery.trim()) params.set("q", nextQuery.trim());
    for (const [key, val] of Object.entries(serializeFilters(nextFilters))) {
      params.set(key, val);
    }
    const qs = params.toString();
    // Cố ý KHÔNG mang `page` sang: đổi bộ lọc phải quay về trang 1, nếu không
    // kết quả có thể nằm ngoài phạm vi trang đang xem.
    router.push(qs ? `/teach?${qs}` : "/teach");
  };

  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: "center" }}>
      <ModernTextField
        kind="search"
        placeholder={t("teach.dashboard.searchPlaceholder")}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onClear={() => {
          setQ("");
          push("", applied);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") push(q, applied);
        }}
        size="small"
        sx={{ flex: 1, width: "100%", maxWidth: 420 }}
      />
      <ModernFilter config={config} value={applied} onApply={(next) => push(q, next)} />
    </Stack>
  );
}
```

**Xác minh trước khi chạy:** khoá `teach.dashboard.searchPlaceholder` có tồn tại không? `grep -n "searchPlaceholder" src/i18n/messages/vi.ts`. Form cũ dùng `<input>` thuần nên có thể chưa có khoá này — nếu thiếu, thêm vào cả `vi` lẫn `en` (lấy đúng chữ placeholder đang hiển thị trên form cũ).

- [ ] **Step 4: Thay form trong page.tsx**

Xoá khối `<Box component="form" …>` (dòng 117-145), thay bằng `<TeachCoursesToolbar … />`. Nạp `categories` như Task 12 Step 1. Dựng `where` thêm ba nhóm (không có `ownerId` filter — `where` đã có ràng buộc chủ sở hữu sẵn; **đọc dòng 45-60 để xác nhận trước khi sửa**).

- [ ] **Step 5: Kiểm tra + commit**

```bash
npx vitest run src/app/teach && npm run lint && npm run build
npx prettier --write src/app/teach/TeachCoursesToolbar.tsx src/app/teach/TeachCoursesToolbar.test.tsx src/app/teach/page.tsx
git add src/app/teach
git commit -m "feat(teach): /teach chuyển sang client toolbar + ModernFilter"
```

---

### Task 14: `/api/media/assets` — khoảng ngày + facet khoá học

**Files:**

- Modify: `src/app/api/media/assets/route.ts`
- Modify/Create: `src/app/api/media/assets/route.test.ts`

**Facet (§5.11 spec):** trả thêm `facets.courses` — danh sách khoá học **distinct trên toàn bộ tài sản người gọi được thấy**, KHÔNG phải trang hiện tại, và **tính trước khi áp filter của người dùng** (nếu tính sau, chọn một khoá sẽ làm các khoá khác biến mất khỏi popup, không bỏ chọn lại được).

- [ ] **Step 1: Viết test ĐỎ**

```ts
describe("GET /api/media/assets — facet khoá học", () => {
  it("facet KHÔNG co lại sau khi đã lọc — nếu co thì không bỏ chọn lại được", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 0 } });

    await GET(makeReq("?courseId=c1"));

    // Truy vấn dựng facet phải KHÔNG chứa courseId của người dùng.
    const facetCall = prismaMock.mediaAsset.findMany.mock.calls.find(
      (c) => c[0]?.distinct !== undefined || c[0]?.select?.course !== undefined,
    );
    expect(facetCall?.[0]?.where?.courseId).toBeUndefined();
  });

  it("giáo viên chỉ thấy facet từ tài sản của mình", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 0 } });

    await GET(makeReq());

    for (const call of prismaMock.mediaAsset.findMany.mock.calls) {
      expect(call[0].where.ownerId).toBe("t1");
    }
  });

  it("admin thấy facet của tất cả", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "a1", role: "admin" } as never);
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 0 } });

    await GET(makeReq());

    for (const call of prismaMock.mediaAsset.findMany.mock.calls) {
      expect(call[0].where.ownerId).toBeUndefined();
    }
  });

  it("học sinh bị chặn 403", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "s1", role: "student" } as never);
    expect((await GET(makeReq())).status).toBe(403);
  });

  it("lọc theo khoảng ngày tải lên", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.count.mockResolvedValue(0);
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 0 } });

    await GET(makeReq("?from=2026-07-01T00:00:00.000Z&to=2026-07-31T23:59:59.999Z"));

    expect(prismaMock.mediaAsset.count.mock.calls[0][0].where.createdAt).toEqual({
      gte: new Date("2026-07-01T00:00:00.000Z"),
      lte: new Date("2026-07-31T23:59:59.999Z"),
    });
  });
});
```

- [ ] **Step 2: Chạy test để chắc chắn nó ĐỎ**

- [ ] **Step 3: Sửa route**

Đọc `src/app/api/media/assets/route.ts` toàn bộ trước. Thêm:

```ts
const from = sp.get("from");
const to = sp.get("to");
const courseIds = sp
  .getAll("courseId")
  .flatMap((v) => v.split(","))
  .map((s) => s.trim())
  .filter(Boolean);

// Điều kiện quyền — dùng cho CẢ truy vấn chính lẫn facet.
const scope: Record<string, unknown> = {};
if (user.role !== "admin") scope.ownerId = user.id;

const where: Record<string, unknown> = { ...scope };
if (kind) where.kind = kind;
if (courseIds.length) where.courseId = { in: courseIds };
if (status) where.status = status;
if (from || to) {
  where.createdAt = {
    ...(from ? { gte: new Date(from) } : {}),
    ...(to ? { lte: new Date(to) } : {}),
  };
}
if (q) {
  /* giữ nguyên khối OR đang có */
}
```

Thêm truy vấn facet **dùng `scope`, không dùng `where`** vào `Promise.all`:

```ts
prisma.mediaAsset.findMany({
  where: scope,
  distinct: ["courseId"],
  select: { courseId: true, course: { select: { id: true, title: true } } },
}),
```

Trả về:

```ts
return jsonOk({
  assets: …,
  total,
  storageUsed: …,
  facets: {
    courses: facetRows
      .filter((r) => r.course)
      .map((r) => ({ id: r.course!.id, title: r.course!.title })),
  },
});
```

**Xác minh:** `Course.title` có phải `LocalizedString` không? `grep -n "title" prisma/schema.prisma | head`. Nếu là JSON thì client phải `resolveLocale`, đừng render thẳng.

- [ ] **Step 4: Chạy test XANH + commit**

```bash
npx vitest run src/app/api/media/assets
npx prettier --write src/app/api/media/assets
git add src/app/api/media/assets
git commit -m "feat(api): media assets thêm lọc khoảng ngày + facet khoá học"
```

---

### Task 15: `MediaManager` — thay toolbar

**Files:**

- Modify: `src/app/teach/multimedia/MediaManager.tsx:490-545`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

- [ ] **Step 1: Gộp state**

Thay `kind`, `unusedOnly` bằng `const [filters, setFilters] = useState<FilterValues>({})`. Giữ `q`.

- [ ] **Step 2: Dựng config**

Bốn nhóm: `kind` (multiselect, 3 giá trị), `courseId` (multiselect searchable, options từ `facets.courses` của response), `unusedOnly` (single, 1 giá trị), `created` (dateRange).

Lưu `facets` vào state khi fetch xong:

```ts
const [courseFacet, setCourseFacet] = useState<{ id: string; title: string }[]>([]);
```

- [ ] **Step 3: Sửa fetch**

Dịch `filters` sang query param bằng `serializeFilters` + `dateRangeFromValue` như Task 8 Step 4. `unusedOnly` gửi `"1"` khi có giá trị:

```ts
if (filters.unusedOnly?.length) params.set("unusedOnly", "1");
```

- [ ] **Step 4: Thay toolbar**

Bỏ `ModernTextField select` và `FormControlLabel`+`Checkbox` (dòng 512-538), thay bằng `<ModernFilter … />`. **Giữ nguyên** nút "Tải lên" và ô tìm.

- [ ] **Step 5: i18n + kiểm tra + commit**

```bash
npx vitest run src/app/teach/multimedia && npm run lint && npm run build
npx prettier --write src/app/teach/multimedia/MediaManager.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/teach/multimedia src/i18n/messages
git commit -m "refactor(teach): MediaManager dùng ModernFilter + lọc theo khoá học và ngày"
```

---

### Task 16: `/api/bank/questions` — multi type/tags + facet thẻ

**Files:**

- Modify: `src/lib/validation.ts` (`bankListQuerySchema`)
- Modify: `src/app/api/bank/questions/route.ts:24-40`
- Modify/Create: `src/app/api/bank/questions/route.test.ts`

- [ ] **Step 1: Viết test ĐỎ**

```ts
it("type CSV → { in: [...] }", async () => {
  await GET(makeReq("?type=MULTIPLE_CHOICE,FILL_BLANK"));
  expect(prismaMock.bankQuestion.findMany.mock.calls[0][0].where.type).toEqual({
    in: ["MULTIPLE_CHOICE", "FILL_BLANK"],
  });
});

it("nhiều thẻ → hasSome (khớp BẤT KỲ thẻ nào), không phải hasEvery", async () => {
  await GET(makeReq("?tag=aptis,writing"));
  expect(prismaMock.bankQuestion.findMany.mock.calls[0][0].where.tags).toEqual({
    hasSome: ["aptis", "writing"],
  });
});

it("thẻ rỗng không sinh { hasSome: [] }", async () => {
  await GET(makeReq("?tag="));
  expect("tags" in prismaMock.bankQuestion.findMany.mock.calls[0][0].where).toBe(false);
});

it("facet thẻ tính trên TOÀN BỘ bank của chủ sở hữu, không co theo filter", async () => {
  await GET(makeReq("?tag=aptis"));
  const facetCall = prismaMock.bankQuestion.findMany.mock.calls.find(
    (c) => c[0]?.select?.tags !== undefined,
  );
  expect(facetCall?.[0]?.where?.tags).toBeUndefined();
  expect(facetCall?.[0]?.where?.ownerId).toBeDefined();
});

it("bank là của riêng người tạo — người khác không thấy", async () => {
  mockedRequireAuth.mockResolvedValue({ id: "t2", role: "teacher" } as never);
  await GET(makeReq());
  for (const call of prismaMock.bankQuestion.findMany.mock.calls) {
    expect(call[0].where.ownerId).toBe("t2");
  }
});
```

- [ ] **Step 2: ĐỎ, rồi sửa schema + route**

`bankListQuerySchema`: `type: csvEnum(BANK_TYPES)`, `tag: csvString()`.

**Xác minh `BANK_TYPES`:** `grep -rn "BANK_TYPES" src/ | head -3` — dùng đúng hằng đang có, đừng tự liệt kê lại.

Route:

```ts
const scope: Prisma.BankQuestionWhereInput = { ownerId: user.id };

const where: Prisma.BankQuestionWhereInput = {
  ...scope,
  ...(type?.length ? { type: { in: type } } : {}),
  ...(tag?.length ? { tags: { hasSome: tag } } : {}),
  ...(q ? { prompt: { contains: q, mode: "insensitive" } } : {}),
};
```

Thêm vào `Promise.all` truy vấn facet dùng `scope`:

```ts
prisma.bankQuestion.findMany({ where: scope, select: { tags: true } }),
```

Rồi gộp: `const allTags = [...new Set(tagRows.flatMap((r) => r.tags))].sort();`

Trả `jsonOk({ items, total, page, pageSize, facets: { tags: allTags } })`.

- [ ] **Step 3: XANH + commit**

```bash
npx vitest run src/app/api/bank
npx prettier --write src/lib/validation.ts src/app/api/bank/questions
git add src/lib/validation.ts src/app/api/bank/questions
git commit -m "feat(api): bank questions lọc nhiều loại/thẻ + facet thẻ"
```

---

### Task 17: `BankManager` — thay toolbar

**Files:**

- Modify: `src/app/teach/components/BankManager.tsx:447-484`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

- [ ] **Step 1: Gộp state**

Thay `typeFilter` bằng:

```tsx
const [filters, setFilters] = useState<FilterValues>({});
const [tagFacet, setTagFacet] = useState<string[]>([]);
```

Giữ nguyên `q` và `page`.

- [ ] **Step 2: Dựng config + lưu facet khi fetch**

```tsx
const filterConfig: FilterGroup[] = [
  {
    name: "type",
    label: t("teach.bank.filterType"),
    type: "multiselect",
    searchable: true,
    options: BANK_TYPES.map((qt) => ({ value: qt, label: t(`teach.quiz.types.${qt}`) })),
  },
  {
    name: "tag",
    label: t("teach.bank.filterTag"),
    type: "multiselect",
    searchable: true,
    // Facet tính trên TOÀN BỘ bank, không phải trang hiện tại — thẻ chỉ xuất
    // hiện ở trang 2 vẫn phải lọc được.
    options: tagFacet.map((tag) => ({ value: tag, label: tag })),
  },
];
```

Trong effect fetch, sau khi có `json.data`:

```tsx
setTagFacet(json.data.facets?.tags ?? []);
```

Và dựng query param:

```tsx
const params = new URLSearchParams();
params.set("page", String(page));
if (q.trim()) params.set("q", q.trim());
for (const [key, val] of Object.entries(serializeFilters(filters))) params.set(key, val);
```

Đổi mảng dependency của effect: thay `typeFilter` bằng `filters`.

**Bẫy phân trang:** đổi filter phải đưa `page` về 1. Các `onChange` cũ gọi `setPage(1)` thủ công; giờ `onApply` cũng phải làm vậy:

```tsx
onApply={(next) => {
  setPage(1);
  setFilters(next);
}}
```

- [ ] **Step 3: Thay toolbar**

Thay khối `<ModernTextField select …>` (dòng ~464-482) bằng `<ModernFilter … />`. **Giữ nguyên** ô tìm và nút "Câu hỏi mới":

```tsx
toolbar={
  <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: "center" }}>
    <ModernTextField
      size="small"
      kind="search"
      placeholder={t("teach.bank.search")}
      value={q}
      onChange={(e) => {
        setPage(1);
        setQ(e.target.value);
      }}
      onClear={() => {
        setPage(1);
        setQ("");
      }}
      sx={{ flex: 1, width: "100%" }}
    />
    <ModernFilter
      config={filterConfig}
      value={filters}
      onApply={(next) => {
        setPage(1);
        setFilters(next);
      }}
    />
  </Stack>
}
```

- [ ] **Step 4: i18n**

`vi.ts` khối `teach.bank`: `filterTag: "Thẻ",` — `en.ts`: `filterTag: "Tags",`

- [ ] **Step 5: Kiểm tra + commit**

```bash
npx vitest run src/app/teach/components/BankManager.test.tsx && npm run lint && npm run build
npx prettier --write src/app/teach/components/BankManager.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/teach/components/BankManager.tsx src/i18n/messages
git commit -m "refactor(teach): BankManager dùng ModernFilter + mở lọc theo thẻ"
```

---

## ⛳ CHECKPOINT 2 — dừng lại, báo owner

```bash
npm run lint && npm run build && npx vitest run
```

Kiểm tay: `/admin/courses`, `/teach`, `/teach/multimedia`, ngân hàng câu hỏi. Đặc biệt kiểm **facet không co lại**: lọc theo một thẻ rồi mở lại popup — các thẻ khác phải còn nguyên.

**Báo owner và ĐỢI duyệt.**

---

# PHA 3 — Client-side và dialog

---

### Task 18: `RosterTable` — lọc theo tiến độ (predicate client-side)

**Files:**

- Modify: `src/app/teach/classroom/[courseId]/students/RosterTable.tsx:74-79, 239-249`
- Modify/Create: `src/app/teach/classroom/[courseId]/students/RosterTable.test.tsx`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

Không có cột DB nào để lọc — `RosterRow` là dữ liệu đã tính sẵn, render toàn bộ. Đây là filter **dẫn xuất**, tính bằng predicate.

- [ ] **Step 1: Viết test ĐỎ**

```tsx
const ROWS = [
  {
    userId: "1",
    name: "An",
    email: "an@x.com",
    image: null,
    currentLesson: null,
    completed: 0,
    total: 10,
    percent: 0,
    avgPercent: null,
    missing: 0,
  },
  {
    userId: "2",
    name: "Bình",
    email: "binh@x.com",
    image: null,
    currentLesson: null,
    completed: 5,
    total: 10,
    percent: 50,
    avgPercent: 60,
    missing: 2,
  },
  {
    userId: "3",
    name: "Chi",
    email: "chi@x.com",
    image: null,
    currentLesson: null,
    completed: 10,
    total: 10,
    percent: 100,
    avgPercent: 90,
    missing: 0,
  },
];

it("lọc 'chưa bắt đầu' chỉ còn học viên completed = 0", async () => {
  renderWithProviders(
    <RosterTable
      courseId="c1"
      courseTitle="X"
      rows={ROWS}
      classId="cl1"
      classKind="MANAGED"
      classStatus="ACTIVE"
    />,
  );
  await userEvent.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
  await userEvent.click(screen.getByRole("button", { name: /chưa bắt đầu|not started/i }));
  await userEvent.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
  expect(screen.getByText("An")).toBeInTheDocument();
  expect(screen.queryByText("Bình")).toBeNull();
  expect(screen.queryByText("Chi")).toBeNull();
});

it("chọn nhiều mốc thì HỢP lại bằng OR, không phải giao nhau", async () => {
  renderWithProviders(
    <RosterTable
      courseId="c1"
      courseTitle="X"
      rows={ROWS}
      classId="cl1"
      classKind="MANAGED"
      classStatus="ACTIVE"
    />,
  );
  await userEvent.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
  await userEvent.click(screen.getByRole("button", { name: /chưa bắt đầu|not started/i }));
  await userEvent.click(screen.getByRole("button", { name: /hoàn thành|completed/i }));
  await userEvent.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
  expect(screen.getByText("An")).toBeInTheDocument();
  expect(screen.getByText("Chi")).toBeInTheDocument();
  expect(screen.queryByText("Bình")).toBeNull();
});

it("lọc kết hợp với ô tìm kiếm — cả hai điều kiện cùng áp", async () => {
  renderWithProviders(
    <RosterTable
      courseId="c1"
      courseTitle="X"
      rows={ROWS}
      classId="cl1"
      classKind="MANAGED"
      classStatus="ACTIVE"
    />,
  );
  await userEvent.type(screen.getByPlaceholderText(/tìm|search/i), "chi");
  await userEvent.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
  await userEvent.click(screen.getByRole("button", { name: /chưa bắt đầu|not started/i }));
  await userEvent.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
  // Chi hoàn thành, không phải "chưa bắt đầu" → không dòng nào khớp cả hai.
  expect(screen.queryByText("Chi")).toBeNull();
});

it("lớp có total = 0 không được tính là 'hoàn thành'", async () => {
  const empty = [{ ...ROWS[0], userId: "9", name: "Rỗng", completed: 0, total: 0, percent: 0 }];
  renderWithProviders(
    <RosterTable
      courseId="c1"
      courseTitle="X"
      rows={empty}
      classId="cl1"
      classKind="MANAGED"
      classStatus="ACTIVE"
    />,
  );
  await userEvent.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
  await userEvent.click(screen.getByRole("button", { name: /hoàn thành|completed/i }));
  await userEvent.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
  expect(screen.queryByText("Rỗng")).toBeNull();
});
```

Test cuối là **edge case thật**: `completed === total` đúng cả khi cả hai bằng 0 — một lớp chưa có bài nào sẽ bị đánh dấu "hoàn thành" nếu không chặn `total > 0`.

- [ ] **Step 2: ĐỎ, rồi thêm predicate**

```tsx
const PROGRESS_PREDICATES: Record<string, (r: RosterRow) => boolean> = {
  notStarted: (r) => r.completed === 0,
  inProgress: (r) => r.completed > 0 && r.completed < r.total,
  // `total > 0` là bắt buộc: lớp chưa có bài nào (0/0) không phải "hoàn thành".
  completed: (r) => r.total > 0 && r.completed === r.total,
  hasMissing: (r) => r.missing > 0,
};

const progress = filters.progress ?? [];
const data = rows.filter((r) => {
  const matchText =
    !needle || r.name.toLowerCase().includes(needle) || r.email.toLowerCase().includes(needle);
  // Nhiều mốc hợp lại bằng OR — "chưa bắt đầu HOẶC hoàn thành".
  const matchProgress =
    progress.length === 0 || progress.some((key) => PROGRESS_PREDICATES[key]?.(r));
  return matchText && matchProgress;
});
```

- [ ] **Step 3: Thêm ModernFilter vào toolbar**

```tsx
const [filters, setFilters] = useState<FilterValues>({});

const filterConfig: FilterGroup[] = [
  {
    name: "progress",
    label: t("teach.hub.roster.progressFilter"),
    type: "multiselect",
    options: [
      { value: "notStarted", label: t("teach.hub.roster.progress.notStarted") },
      { value: "inProgress", label: t("teach.hub.roster.progress.inProgress") },
      { value: "completed", label: t("teach.hub.roster.progress.completed") },
      { value: "hasMissing", label: t("teach.hub.roster.progress.hasMissing") },
    ],
  },
];
```

Thay prop `toolbar` của `ModernPanel` (dòng ~239-249):

```tsx
toolbar={
  <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: "center" }}>
    <ModernTextField
      kind="search"
      placeholder={t("teach.hub.roster.search")}
      value={q}
      onChange={(e) => setQ(e.target.value)}
      onClear={() => setQ("")}
      size="small"
      sx={{ flex: 1, width: "100%", maxWidth: 360 }}
    />
    <ModernFilter config={filterConfig} value={filters} onApply={setFilters} />
  </Stack>
}
```

**Lưu ý:** `count={rows.length}` trên `ModernPanel` (dòng ~236) đang đếm **tổng**, không phải số dòng sau lọc — đổi thành `count={data.length}` để con số khớp với thứ người dùng nhìn thấy.

- [ ] **Step 4: i18n**

`vi.ts` khối `teach.hub.roster`:

```ts
progressFilter: "Tiến độ",
progress: {
  notStarted: "Chưa bắt đầu",
  inProgress: "Đang học",
  completed: "Hoàn thành",
  hasMissing: "Có bài thiếu",
},
```

`en.ts`:

```ts
progressFilter: "Progress",
progress: {
  notStarted: "Not started",
  inProgress: "In progress",
  completed: "Completed",
  hasMissing: "Has missing work",
},
```

- [ ] **Step 5: Kiểm tra + commit**

```bash
npx vitest run "src/app/teach/classroom" && npm run lint && npm run build
npx prettier --write "src/app/teach/classroom/[courseId]/students/RosterTable.tsx" src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add "src/app/teach/classroom" src/i18n/messages
git commit -m "feat(teach): roster lọc theo tiến độ học viên (predicate client-side)"
```

---

### Task 19: `BankPickerDialog` — thay toolbar

**Files:**

- Modify: `src/app/teach/components/BankPickerDialog.tsx:140-168`

Config **giống hệt** Task 17 (type + tag) để hai bề mặt cùng dữ liệu hành xử như nhau.

- [ ] **Step 1: Thay `ModernTextField select` bằng `ModernFilter`**

- [ ] **Step 2: Kiểm tra Popover lồng trong Dialog trên trình duyệt THẬT**

Mở một bài quiz → "Thêm từ ngân hàng" → bấm nút lọc. Kiểm:

- Popup có hiện **trên** dialog không (z-index)?
- Bấm chip có bị dialog nuốt sự kiện không (focus-trap)?
- Escape đóng popup hay đóng luôn dialog?

**Nếu Escape đóng cả dialog:** đó là hành vi MUI mặc định (sự kiện nổi bọt lên). Sửa bằng cách chặn nổi bọt trong `Popover.onKeyDown`. **Đọc `node_modules/@mui/material/Modal` trước khi sửa, đừng đoán.**

- [ ] **Step 3: Commit**

```bash
npx vitest run src/app/teach/components && npm run lint && npm run build
npx prettier --write src/app/teach/components/BankPickerDialog.tsx
git add src/app/teach/components/BankPickerDialog.tsx
git commit -m "refactor(teach): BankPickerDialog dùng ModernFilter"
```

---

### Task 20: `MediaLibraryPicker` — thêm ba nhóm filter mới

**Files:**

- Modify: `src/components/Media/MediaLibraryPicker.tsx:40-110, 130-145`
- Modify: `src/components/Media/MediaLibraryPicker.test.tsx`

`kind` **không** phải filter ở đây — nó là prop bị caller khoá cứng (dòng 41-44), và `status=READY` cũng ép cứng (dòng 78). Ba nhóm **mới**: `courseId` (từ facet Task 14), `unusedOnly`, `created`.

- [ ] **Step 1: Viết test ĐỎ**

```tsx
it("kind KHÔNG xuất hiện như một nhóm lọc — nó do nơi gọi quyết định", async () => {
  renderWithProviders(<MediaLibraryPicker kind="AUDIO" onPick={vi.fn()} />, { locale: "vi" });
  await userEvent.click(await screen.findByRole("button", { name: /bộ lọc/i }));
  expect(screen.queryByText(/^Loại$/)).toBeNull();
});

it("chọn khoá học thì gửi courseId lên API", async () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
    ok: true,
    json: async () => ({
      success: true,
      data: {
        assets: [],
        total: 0,
        facets: { courses: [{ id: "c1", title: "Khoá A" }] },
      },
    }),
  } as unknown as Response);

  renderWithProviders(<MediaLibraryPicker kind="AUDIO" onPick={vi.fn()} />, { locale: "vi" });

  await userEvent.click(await screen.findByRole("button", { name: /bộ lọc/i }));
  await userEvent.click(await screen.findByRole("button", { name: "Khoá A" }));
  await userEvent.click(screen.getByRole("button", { name: /áp dụng/i }));

  await waitFor(() => {
    const lastUrl = String(fetchSpy.mock.calls.at(-1)?.[0]);
    expect(lastUrl).toContain("courseId=c1");
  });
});

it("kind vẫn bị ép cứng theo prop kể cả khi đã lọc thứ khác", async () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
    ok: true,
    json: async () => ({
      success: true,
      data: { assets: [], total: 0, facets: { courses: [] } },
    }),
  } as unknown as Response);

  renderWithProviders(<MediaLibraryPicker kind="VIDEO" onPick={vi.fn()} />, { locale: "vi" });

  await waitFor(() => {
    expect(String(fetchSpy.mock.calls.at(-1)?.[0])).toContain("kind=VIDEO");
  });
});
```

Nhớ `import { waitFor } from "../../../test/render"` (file đã re-export toàn bộ Testing Library).

- [ ] **Step 2: ĐỎ, rồi sửa component**

Thêm state:

```tsx
const [filters, setFilters] = useState<FilterValues>({});
const [courseFacet, setCourseFacet] = useState<{ id: string; title: string }[]>([]);
```

Config **ba nhóm** — `kind` và `status` KHÔNG có mặt (chúng do nơi gọi quyết định, không phải người dùng):

```tsx
const filterConfig: FilterGroup[] = [
  {
    name: "courseId",
    label: t("editor.media.filterCourse"),
    type: "multiselect",
    searchable: true,
    options: courseFacet.map((c) => ({ value: c.id, label: c.title })),
  },
  {
    name: "unusedOnly",
    label: t("editor.media.filterUsage"),
    type: "single",
    options: [{ value: "1", label: t("teach.media.unusedOnly") }],
  },
  { name: "created", label: t("editor.media.filterUploaded"), type: "dateRange" },
];
```

Trong effect fetch (dòng ~70-97), ghép filter vào query **sau** hai giá trị ép cứng:

```tsx
const params = new URLSearchParams({ kind }); // ép cứng — prop, không phải filter
if (kind !== "AUDIO") params.set("status", "READY"); // ép cứng — giữ nguyên hành vi cũ
if (debouncedQ) params.set("q", debouncedQ);
for (const [key, val] of Object.entries(serializeFilters(filters))) {
  if (key !== "created") params.set(key, val);
}
const range = dateRangeFromValue(filters.created);
if (range.from) params.set("from", range.from);
if (range.to) params.set("to", range.to);
```

Sau khi parse response: `setCourseFacet(json.data.facets?.courses ?? []);`

Thêm `filters` vào mảng dependency của effect (hiện là `[kind, debouncedQ]`).

**Bẫy đã biết:** effect ở dòng 53-60 reset state mỗi khi `kind` đổi (dialog dùng lại một picker cho mỗi loại media). Phải reset **cả `filters`** ở đó — nếu không, mở picker ảnh rồi chuyển sang picker video sẽ mang theo bộ lọc khoá học của lượt trước.

Thêm khối `<ModernFilter … />` cạnh ô tìm (dòng ~133-138).

**i18n:** thêm `editor.media.filterCourse` / `filterUsage` / `filterUploaded` vào **cả** `vi.ts` và `en.ts`.

- [ ] **Step 3: XANH + commit**

```bash
npx vitest run src/components/Media && npm run lint && npm run build
npx prettier --write src/components/Media/MediaLibraryPicker.tsx src/components/Media/MediaLibraryPicker.test.tsx
git add src/components/Media
git commit -m "feat(media): MediaLibraryPicker thêm lọc theo khoá học, chưa dùng, ngày tải lên"
```

---

### Task 21: Dọn dẹp + Decision Log + memory

**Files:**

- Delete: `src/components/SearchAndFilter/SearchFilterBar.tsx`
- Delete: `src/components/SearchAndFilter/SearchFilterBar.test.tsx`
- Modify: `docs/changelogs.html`
- Modify: `docs/superpowers/specs/2026-07-31-modern-filter-design.md` (đổi trạng thái)

- [ ] **Step 1: Xác nhận code chết trước khi xoá**

Chạy: `grep -rn "SearchFilterBar\|SearchAndFilter" src/ --include=*.tsx --include=*.ts`
Mong đợi: chỉ còn hai file sắp xoá tự tham chiếu. **Nếu có kết quả khác, DỪNG và báo owner.**

- [ ] **Step 2: Xoá**

```bash
rm -r src/components/SearchAndFilter
```

- [ ] **Step 3: Chạy toàn bộ kiểm tra**

```bash
npm run lint && npm run build && npx vitest run
```

**Mốc đỏ hiện tại là 0** (573 file / 6002 test, chốt 2026-07-31). Mọi test đỏ đều là của việc này, **trừ** save-flow flaky đã biết trong `QuizEditor.test.tsx` / `CourseEditor.test.tsx`.

- [ ] **Step 4: Thêm entry Decision Log**

Trong `docs/changelogs.html`, **KHÔNG đọc cả file** (~100k token). Dùng `Edit` để chèn ngay trước đuôi `];` của mảng `DECISIONS[]` — trang tự sắp xếp mới-nhất-trước theo ID. Đọc ~20 dòng cuối để biết ID tiếp theo:

```bash
tail -20 docs/changelogs.html
```

Rồi thêm một object với ID kế tiếp, đại ý: _ModernFilter — bộ lọc popup dùng chung thay toàn bộ toolbar dropdown trên 10 bề mặt; chuyển single-select sang multi-select (`{ in: [...] }`); rút `computeDateRange` khỏi hai bản copy; mở lọc theo `resource`/`tier`/`tags` vốn có dữ liệu nhưng UI chưa dùng được; loại `/courses` catalog vì chip category ở đó là điều hướng chứ không phải thu hẹp._

- [ ] **Step 5: Cập nhật trạng thái spec**

Đổi dòng `**Trạng thái:**` trong spec thành `Đã thi hành xong (Pha 1-3)` kèm ngày.

- [ ] **Step 6: Commit**

```bash
npx prettier --write docs/superpowers/specs/2026-07-31-modern-filter-design.md
git add -A
git commit -m "chore: xoá SearchAndFilter chết + ghi Decision Log cho ModernFilter"
```

---

## ⛳ CHECKPOINT 3 — bàn giao

```bash
npm run lint && npm run build && npx vitest run
```

Dán output **thật** cho owner. Liệt kê rõ:

- Test nào đỏ (nếu có) và vì sao.
- Việc nào trong plan **không** làm được và vì sao.
- Rủi ro đã thấy nhưng cố ý không sửa.

Kiểm tay đủ 10 bề mặt, cả desktop lẫn mobile (< 600px).

---

## Nợ đã biết — cố ý KHÔNG xử lý trong plan này

1. **Thiếu index DB:** `Order.provider`, `Order.planKey`, `User.tier` chưa có index. Quy mô hiện tại (28 đơn / 23 người dùng) vô hại; `planKey` vốn đã bị lọc không index từ trước nên không phải hồi quy. Thêm index khi dữ liệu lớn.
2. **`/courses` catalog** giữ nguyên chip rails theo quyết định của owner.
3. **`/admin/discounts`, `/admin/certificates`, `/admin/notifications`** chưa có ô tìm kiếm — thêm search + filter ở đó là tính năng mới, ngoài phạm vi.
4. **Facet chạy thêm một truy vấn mỗi request** ở `/api/media/assets` và `/api/bank/questions`. Ở quy mô hiện tại chấp nhận được; nếu chậm thì cache theo `ownerId` với TTL ngắn.
