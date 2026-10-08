# Classroom UX Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Inline Execution — CLAUDE.md bans subagents here) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gom `/teach/classroom` thành: bảng khóa lên đầu + một hộp thư "Việc cần làm"; thanh chọn lớp một hàng với menu `⋯`; tab Học sinh có dialog "Thêm học sinh"; mọi con số tóm tắt dẫn tới danh sách đã lọc.

**Architecture:** Chỉ đổi bố cục client/server component trong `src/app/teach/classroom/**`. Dữ liệu, API, RBAC, gate tier giữ nguyên. Thêm đúng hai thứ ở tầng lib: tùy chọn `status` cho `getGradingQueue` và một module thuần `classroom-filters.ts` (ngưỡng "tụt lại" + parser tham số `?filter=`).

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9, Vitest + Testing Library (`renderWithProviders` từ `test/render`).

**Spec:** `docs/superpowers/specs/2026-10-08-classroom-ux-redesign-design.md` (đã duyệt 2026-10-08). Mockup: `docs/ux/classroom-redesign-proposal.html`.

## Global Constraints

- **Trước mỗi commit chạy `git branch --show-current`.** Không bao giờ commit lên `master` hoặc `deploy/*`. Nhánh việc: `feat/classroom-ux-redesign`, tạo từ `master` (Task 0).
- Commit bằng tác giả `lcdkhoa <lcdkhoa@hotmail.com>` và **KHÔNG** thêm trailer `Co-Authored-By` (CLAUDE.md ghi đè mặc định). Commit nhiều dòng dùng `git commit -F <file>`.
- Chạy `npx prettier --write` **chỉ trên file đã sửa**. Cấm `npm run format`.
- Mọi chuỗi người dùng thấy phải có cả `vi` (`src/i18n/messages/vi.ts`) và `en` (`src/i18n/messages/en.ts`). Không hardcode chữ.
- MUI 9: dùng `sx`, không dùng system props. Không hardcode màu; lấy từ `theme.palette`/`ModernChip tone`.
- Dùng component chung `Modern*` có sẵn (`ModernDialog`, `ModernTabs`, `ModernChip`, `ModernPanel`, `ModernButton`). Không tạo bản sao.
- **Không sửa** `PageHeader`, `ClassroomTabs`, `ModernFilter`, `ModernTable`, `StatStrip` (component dùng chung / ngoài phạm vi).
- Ngưỡng "tụt lại" là **một** hằng `BEHIND_PERCENT = 40` (Task 1) — mọi nơi dùng chung.
- Số "việc bắt buộc" = `chờ chấm + cảnh báo gian lận`. **Không** cộng "trả lại" và "quá hạn" (spec §3.2).
- Test theo hành vi, phủ nhánh vai/chế độ; sau khi viết test xanh, **đột biến** đoạn mã được test (đảo điều kiện) để thấy nó đỏ, rồi hoàn lại.
- Phiên thi hành chạy trên Sonnet mới nhất, effort medium (D-409). Không đúng ⇒ dừng, nhắc owner `/model sonnet` + `/effort medium`.
- Không đụng file chịu lực layout (`scripts/check-layout-guard.ts`); đã grep, không có file nào của plan này nằm trong danh sách.

## Review Focus

1. **Không có khóa nào / không có việc nào** ⇒ cả bảng khóa lẫn hộp thư hiện trạng thái rỗng, không vỡ (Task 8, 9).
2. **Tiêu đề hộp thư không cộng bài quá hạn / trả lại** ⇒ số về 0 khi chỉ còn bài quá hạn (Task 9).
3. **`?filter=` lạ** (`constructor`, `__proto__`, chuỗi rỗng, hoa/thường) ⇒ bị bỏ qua, không lỗi (Task 1).
4. **Chip "chờ chấm" trong dòng khóa là link lồng trong dòng bấm được** ⇒ bấm chip không được điều hướng thêm lần nữa vào khóa (Task 8).
5. **Hết chỗ trong dialog** (`FEATURE_LOCKED`) ⇒ vẫn thấy nút nâng cấp; gate resolve theo owner (code cũ giữ nguyên, Task 6 có test).
6. **Lớp OPEN / ENDED** ⇒ không có menu `⋯` ở `ClassBar` (Task 5); trang Học sinh không có nút thêm (Task 6, kiểm tay ở Task 12).
7. **`?course=` từ redirect cũ `/teach/students`** vẫn lọc hộp thư + tìm kiếm, và phải có chỗ nhìn thấy + gỡ bộ lọc (Task 10).

## Lệch spec đã quyết (ghi vào Decision Log ở Task 12)

- Spec §3.1 nói "vẫn đọc `?course=`" nhưng bỏ nút lọc ⇒ bộ lọc ẩn, không gỡ được. Plan **giữ** xử lý `?course=` phía server (vì `src/app/teach/students/page.tsx:30` redirect sang `/teach/classroom?course=…&q=…`) và thêm `HubScopeNotice` hiện "Đang lọc: <khóa> · Xem tất cả" (Task 10).
- Spec §3.2 "mặc định chip đầu tiên có số > 0" theo thứ tự hiển thị. Plan chọn mặc định theo **độ gấp**: Chờ chấm → Gian lận → Trả lại → Quá hạn; thứ tự **hiển thị** vẫn là Chờ chấm · Trả lại · Quá hạn · Gian lận.

## File Structure

| File | Việc | Task |
| ---- | ---- | ---- |
| `src/lib/classroom-filters.ts` (+test) | Create — `BEHIND_PERCENT`, `isBehind`, `rosterFilterFromQuery`, `lessonFilterFromQuery` | 1 |
| `src/lib/teacher-hub.ts` (+test) | Modify — `getGradingQueue` nhận `status` | 2 |
| `[courseId]/students/RosterTable.tsx` (+test) | Modify — bucket `behind`, `initialProgressFilter` | 3 |
| `[courseId]/lessons/LessonStatsTable.tsx` (+test) | Modify — `initialFilter` | 4 |
| `[courseId]/components/ClassBar.tsx` (+test) | Modify — hàng mỏng + menu `⋯` | 5 |
| `[courseId]/students/AddStudentsDialog.tsx` (+test) | Create | 6 |
| `…/OpenLearnersPanel.tsx`, `AdmitByEmailField.tsx`, `PendingInvitesList.tsx` (+test) | Modify — prop `embedded` | 6 |
| `[courseId]/students/page.tsx`, `[courseId]/lessons/page.tsx` | Modify — đọc `?filter=`, thay 3 panel bằng dialog | 3, 4, 6 |
| `components/QueueItemRow.tsx`, `components/AttentionItemRow.tsx` | Create — tách dòng khỏi 2 panel | 7 |
| `components/CourseTable.tsx` (+test) | Create | 8 |
| `components/WorkInbox.tsx` (+test) | Create | 9 |
| `components/HubScopeNotice.tsx`, `classroom/page.tsx` | Create / Modify | 10 |
| `components/TodayPanel.tsx` (+test), `[courseId]/page.tsx` | Create / Modify | 11 |
| xóa `CourseGrid`, `CourseFilter`, `AttentionPanel` + test cũ; `changelogs.html`; memory | Cleanup | 12 |

(Đường dẫn `…` = `src/app/teach/classroom/`.)

---

### Task 0: Nhánh việc

- [ ] **Step 1: Tạo nhánh từ master (file spec/plan/mockup chưa commit sẽ đi theo)**

```bash
git branch --show-current
git checkout -b feat/classroom-ux-redesign master
git status --short
```
Expected: đang ở `feat/classroom-ux-redesign`; `git status` liệt kê 3 file chưa theo dõi: `docs/ux/classroom-redesign-proposal.html`, spec, plan.

- [ ] **Step 2: Commit tài liệu**

```bash
git add docs/ux/classroom-redesign-proposal.html docs/superpowers/specs/2026-10-08-classroom-ux-redesign-design.md docs/superpowers/plans/2026-10-08-classroom-ux-redesign.md
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "docs(classroom): spec + plan + mockup thiết kế lại khu quản lý lớp"
```

---

### Task 1: `classroom-filters` — ngưỡng và parser `?filter=`

**Files:**
- Create: `src/lib/classroom-filters.ts`
- Test: `src/lib/classroom-filters.test.ts`
- Modify: `src/app/teach/classroom/[courseId]/page.tsx` (bỏ hằng cục bộ)

**Interfaces:**
- Produces: `BEHIND_PERCENT: 40`; `isBehind(percent: number): boolean`; `rosterFilterFromQuery(raw: string | undefined): "behind" | "hasMissing" | undefined`; `lessonFilterFromQuery(raw: string | undefined): "needGrading" | undefined`. Module này **không** `server-only` (client component dùng được).

- [ ] **Step 1: Viết test đỏ**

```ts
// src/lib/classroom-filters.test.ts
import { describe, expect, it } from "vitest";
import {
  BEHIND_PERCENT,
  isBehind,
  lessonFilterFromQuery,
  rosterFilterFromQuery,
} from "./classroom-filters";

describe("isBehind", () => {
  it("is true strictly below the threshold", () => {
    expect(BEHIND_PERCENT).toBe(40);
    expect(isBehind(39)).toBe(true);
    expect(isBehind(0)).toBe(true);
  });
  it("is false at and above the threshold", () => {
    expect(isBehind(40)).toBe(false);
    expect(isBehind(100)).toBe(false);
  });
});

describe("rosterFilterFromQuery", () => {
  it("maps the two known values", () => {
    expect(rosterFilterFromQuery("behind")).toBe("behind");
    expect(rosterFilterFromQuery("missing")).toBe("hasMissing");
  });
  it("ignores unknown, empty, differently-cased and prototype keys", () => {
    for (const raw of [undefined, "", "BEHIND", "nope", "constructor", "__proto__", "toString"]) {
      expect(rosterFilterFromQuery(raw)).toBeUndefined();
    }
  });
});

describe("lessonFilterFromQuery", () => {
  it("maps need-grading and ignores everything else", () => {
    expect(lessonFilterFromQuery("need-grading")).toBe("needGrading");
    for (const raw of [undefined, "", "needGrading", "constructor", "__proto__"]) {
      expect(lessonFilterFromQuery(raw)).toBeUndefined();
    }
  });
});
```

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run src/lib/classroom-filters.test.ts`
Expected: FAIL (module chưa có).

- [ ] **Step 3: Viết module**

```ts
// src/lib/classroom-filters.ts
/**
 * Hằng và parser dùng chung cho khu quản lý lớp. Không `server-only`: cả
 * `RosterTable` (client) và các page (server) đều import.
 */

/** Dưới ngưỡng này (% bài đã hoàn thành) thì coi học sinh là đang tụt lại so với lớp. */
export const BEHIND_PERCENT = 40;

export function isBehind(percent: number): boolean {
  return percent < BEHIND_PERCENT;
}

const ROSTER_FILTERS = { behind: "behind", missing: "hasMissing" } as const;
const LESSON_FILTERS = { "need-grading": "needGrading" } as const;

/** `?filter=` của tab Học sinh → khóa bucket tiến độ của `RosterTable`. Giá trị lạ → undefined. */
export function rosterFilterFromQuery(raw: string | undefined): "behind" | "hasMissing" | undefined {
  return raw && Object.hasOwn(ROSTER_FILTERS, raw)
    ? ROSTER_FILTERS[raw as keyof typeof ROSTER_FILTERS]
    : undefined;
}

/** `?filter=` của tab Bài học → chế độ lọc ban đầu của `LessonStatsTable`. Giá trị lạ → undefined. */
export function lessonFilterFromQuery(raw: string | undefined): "needGrading" | undefined {
  return raw && Object.hasOwn(LESSON_FILTERS, raw)
    ? LESSON_FILTERS[raw as keyof typeof LESSON_FILTERS]
    : undefined;
}
```

- [ ] **Step 4: Chạy, thấy xanh; đột biến `Object.hasOwn` → `raw in ROSTER_FILTERS` thấy test `constructor` đỏ; hoàn lại**

Run: `npx vitest run src/lib/classroom-filters.test.ts`
Expected: PASS (và đỏ khi đột biến).

- [ ] **Step 5: Dùng hằng chung ở Tổng quan**

Trong `src/app/teach/classroom/[courseId]/page.tsx`: xóa hai dòng
```ts
/** Dưới ngưỡng này thì coi là đang tụt lại so với lớp. */
const BEHIND_PERCENT = 40;
```
thêm `import { isBehind } from "@/lib/classroom-filters";` và đổi `.filter((u) => u.percent < BEHIND_PERCENT)` thành `.filter((u) => isBehind(u.percent))`.
Trong `students/RosterTable.tsx` đổi `color={r.percent < 40 ? "warning" : "success"}` thành `color={isBehind(r.percent) ? "warning" : "success"}` (import như trên).

- [ ] **Step 6: Kiểm kiểu + commit**

```bash
npx prettier --write src/lib/classroom-filters.ts src/lib/classroom-filters.test.ts "src/app/teach/classroom/[courseId]/page.tsx" "src/app/teach/classroom/[courseId]/students/RosterTable.tsx"
npm run typecheck
npx vitest run "src/app/teach/classroom/[courseId]/students/RosterTable.test.tsx"
git branch --show-current
git add src/lib/classroom-filters.ts src/lib/classroom-filters.test.ts "src/app/teach/classroom/[courseId]/page.tsx" "src/app/teach/classroom/[courseId]/students/RosterTable.tsx"
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(classroom): hằng BEHIND_PERCENT dùng chung + parser ?filter="
```
Expected: typecheck sạch, RosterTable test xanh như cũ.

---

### Task 2: `getGradingQueue` nhận `status`

**Files:**
- Modify: `src/lib/teacher-hub.ts:79-94`
- Test: `src/lib/teacher-hub.test.ts` (trong `describe("getGradingQueue")`)

**Interfaces:**
- Produces: `getGradingQueue(user, opts: { courseId?: string; take?: number; skip?: number; status?: "SUBMITTED" | "RETURNED" })`. Không truyền `status` ⇒ hành vi cũ (`PENDING_STATUSES`).

- [ ] **Step 1: Viết test đỏ** (thêm ngay sau test đầu tiên trong `describe("getGradingQueue")`)

```ts
  it("restricts to one status when asked, and keeps SUBMITTED+RETURNED by default", async () => {
    prismaMock.submission.findMany.mockResolvedValue([]);

    await getGradingQueue(teacher, { status: "RETURNED" });
    expect(prismaMock.submission.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ status: "RETURNED" }) }),
    );

    await getGradingQueue(teacher);
    expect(prismaMock.submission.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: { in: ["SUBMITTED", "RETURNED"] } }),
      }),
    );
  });
```

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run src/lib/teacher-hub.test.ts -t "restricts to one status"`
Expected: FAIL (`status` vẫn là `{in:[…]}`).

- [ ] **Step 3: Sửa** — đổi chữ ký và `where`:

```ts
export async function getGradingQueue(
  user: HubUser,
  opts: {
    courseId?: string;
    take?: number;
    skip?: number;
    /** Bỏ trống = cả SUBMITTED lẫn RETURNED. */
    status?: "SUBMITTED" | "RETURNED";
  } = {},
): Promise<QueueItem[]> {
```
và trong `where`: `status: opts.status ?? PENDING_STATUSES,`.

- [ ] **Step 4: Xanh + đột biến** (đổi `opts.status ??` thành `PENDING_STATUSES ??` thấy đỏ; hoàn lại)

Run: `npx vitest run src/lib/teacher-hub.test.ts`
Expected: PASS toàn file.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/teacher-hub.ts src/lib/teacher-hub.test.ts
git branch --show-current
git add src/lib/teacher-hub.ts src/lib/teacher-hub.test.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(teacher-hub): getGradingQueue lọc theo status"
```

---

### Task 3: Tab Học sinh — bucket `behind` + mở sẵn bằng `?filter=`

**Files:**
- Modify: `src/app/teach/classroom/[courseId]/students/RosterTable.tsx`
- Modify: `src/app/teach/classroom/[courseId]/students/page.tsx`
- Modify: `src/i18n/messages/en.ts`, `vi.ts` (`teach.hub.roster.progress.behind`)
- Test: `…/students/RosterTable.test.tsx`

**Interfaces:**
- Consumes: `isBehind`, `rosterFilterFromQuery` (Task 1).
- Produces: `RosterTable` nhận `initialProgressFilter?: "behind" | "hasMissing"`.

- [ ] **Step 1: Viết test đỏ** (thêm vào `describe("RosterTable")`, dùng `ROWS`/`renderRoster` có sẵn; `ROWS` có An 0%, Bình 50%, Chi 100%)

```tsx
  it("opens pre-filtered to learners falling behind when initialProgressFilter=behind", () => {
    renderRoster(
      <RosterTable
        courseId="c1"
        courseTitle="Course"
        rows={[
          ...ROWS,
          row({ userId: "4", name: "Dũng", email: "dung@x.com", completed: 3, percent: 39 }),
          row({ userId: "5", name: "Em", email: "em@x.com", completed: 4, percent: 40 }),
        ]}
        classId="cls-m"
        classKind="MANAGED"
        classStatus="ACTIVE"
        initialProgressFilter="behind"
      />,
    );
    expect(screen.getByText("An")).toBeInTheDocument(); // 0%
    expect(screen.getByText("Dũng")).toBeInTheDocument(); // 39%
    expect(screen.queryByText("Em")).not.toBeInTheDocument(); // 40% = đúng ngưỡng, KHÔNG tụt
    expect(screen.queryByText("Bình")).not.toBeInTheDocument();
    expect(screen.queryByText("Chi")).not.toBeInTheDocument();
  });

  it("shows every learner when no initial filter is given", () => {
    renderRoster(
      <RosterTable
        courseId="c1"
        courseTitle="Course"
        rows={ROWS}
        classId="cls-m"
        classKind="MANAGED"
        classStatus="ACTIVE"
      />,
    );
    expect(screen.getByText("An")).toBeInTheDocument();
    expect(screen.getByText("Bình")).toBeInTheDocument();
    expect(screen.getByText("Chi")).toBeInTheDocument();
  });

  it("opens pre-filtered to missing work when initialProgressFilter=hasMissing", () => {
    renderRoster(
      <RosterTable
        courseId="c1"
        courseTitle="Course"
        rows={ROWS}
        classId="cls-m"
        classKind="MANAGED"
        classStatus="ACTIVE"
        initialProgressFilter="hasMissing"
      />,
    );
    expect(screen.getByText("Bình")).toBeInTheDocument(); // missing 2
    expect(screen.queryByText("An")).not.toBeInTheDocument();
  });
```

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run "src/app/teach/classroom/[courseId]/students/RosterTable.test.tsx" -t "pre-filtered"`
Expected: FAIL (prop chưa có / lọc chưa chạy).

- [ ] **Step 3: Sửa `RosterTable.tsx`**

1. Thêm vào `PROGRESS_PREDICATES`: `behind: (r) => isBehind(r.percent),`
2. Thêm vào prop type và destructuring: `initialProgressFilter?: "behind" | "hasMissing"`.
3. Đổi `const [filters, setFilters] = useState<FilterValues>({});` thành
```ts
  const [filters, setFilters] = useState<FilterValues>(
    initialProgressFilter ? { progress: [initialProgressFilter] } : {},
  );
```
4. Thêm option vào `filterConfig` (sau `completed`, trước `hasMissing`):
```ts
        { value: "behind", label: t("teach.hub.roster.progress.behind") },
```

- [ ] **Step 4: i18n**

`en.ts` trong `hub.roster.progress`: `behind: "Falling behind",`
`vi.ts` cùng vị trí: `behind: "Đang tụt lại",`

- [ ] **Step 5: Nối page** — `students/page.tsx`:

```ts
import { rosterFilterFromQuery } from "@/lib/classroom-filters";
```
đổi kiểu `searchParams: Promise<{ class?: string; filter?: string }>`, đọc `const { class: requestedClassId, filter } = await searchParams;` và truyền `initialProgressFilter={rosterFilterFromQuery(filter)}` cho `<RosterTable … />`.

- [ ] **Step 6: Xanh + đột biến** (đổi `isBehind(r.percent)` thành `r.percent <= 40`: test "Em 40%" phải đỏ; hoàn lại)

Run: `npx vitest run "src/app/teach/classroom/[courseId]/students/RosterTable.test.tsx"` và `npm run typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
npx prettier --write "src/app/teach/classroom/[courseId]/students/RosterTable.tsx" "src/app/teach/classroom/[courseId]/students/RosterTable.test.tsx" "src/app/teach/classroom/[courseId]/students/page.tsx" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git branch --show-current
git add "src/app/teach/classroom/[courseId]/students" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(classroom): lọc 'đang tụt lại' + mở sẵn bằng ?filter= ở tab Học sinh"
```

---

### Task 4: Tab Bài học — mở sẵn bộ lọc "Chờ chấm"

**Files:**
- Modify: `src/app/teach/classroom/[courseId]/lessons/LessonStatsTable.tsx`
- Modify: `src/app/teach/classroom/[courseId]/lessons/page.tsx`
- Modify: `src/i18n/messages/en.ts`, `vi.ts` (`teach.hub.lessons.onlyGrading`)
- Test: `…/lessons/LessonStatsTable.test.tsx`

**Interfaces:**
- Consumes: `lessonFilterFromQuery` (Task 1).
- Produces: `LessonStatsTable` nhận `initialFilter?: "needGrading"`.

- [ ] **Step 1: Viết test đỏ** (thêm vào `describe("LessonStatsTable")`, dùng `base` có sẵn)

```tsx
  it("needGrading opens with only items that have ungraded work, and its chip toggles off", () => {
    renderWithProviders(
      <LessonStatsTable
        courseId="c1"
        initialFilter="needGrading"
        rows={[
          base({ lessonId: "g", title: "Needs grading", ungraded: 2 }),
          base({ lessonId: "r", title: "Risk only", type: "QUIZ", ungraded: 0, highRisk: 3 }),
          base({ lessonId: "m", title: "Missing only", ungraded: 0, missing: 4 }),
        ]}
      />,
      { locale: "en" },
    );
    expect(screen.getByText("Needs grading")).toBeInTheDocument();
    expect(screen.queryByText("Risk only")).not.toBeInTheDocument();
    expect(screen.queryByText("Missing only")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Waiting to be graded"));
    expect(screen.getByText("Risk only")).toBeInTheDocument();
    expect(screen.getByText("Missing only")).toBeInTheDocument();
  });

  it("shows every item by default (no hidden filter)", () => {
    renderWithProviders(
      <LessonStatsTable
        courseId="c1"
        rows={[
          base({ lessonId: "a", title: "A", ungraded: 0 }),
          base({ lessonId: "b", title: "B", ungraded: 1 }),
        ]}
      />,
      { locale: "en" },
    );
    expect(screen.getByText("A")).toBeInTheDocument();
    expect(screen.getByText("B")).toBeInTheDocument();
  });
```

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run "src/app/teach/classroom/[courseId]/lessons/LessonStatsTable.test.tsx" -t "needGrading"`
Expected: FAIL.

- [ ] **Step 3: Sửa `LessonStatsTable.tsx`**

Chữ ký:
```tsx
export default function LessonStatsTable({
  courseId,
  rows,
  initialFilter,
}: {
  courseId: string;
  rows: LessonStatRow[];
  /** Mở sẵn bộ lọc từ link `?filter=need-grading`. Không truyền = hiện tất cả. */
  initialFilter?: "needGrading";
}) {
```
State và lọc:
```tsx
  const [onlyPending, setOnlyPending] = useState(false);
  const [onlyGrading, setOnlyGrading] = useState(initialFilter === "needGrading");

  const data = rows.filter(
    (r) =>
      (!onlyGrading || r.ungraded > 0) &&
      (!onlyPending || r.ungraded > 0 || (r.missing ?? 0) > 0 || r.highRisk > 0),
  );
```
Trong `action={<Stack …>}` thêm chip **trước** chip `onlyPending`:
```tsx
          <ModernChip
            size="small"
            tone={onlyGrading ? "warning" : "neutral"}
            label={t("teach.hub.lessons.onlyGrading")}
            onClick={() => setOnlyGrading((v) => !v)}
            sx={{ cursor: "pointer" }}
          />
```

- [ ] **Step 4: i18n** — `hub.lessons`: en `onlyGrading: "Waiting to be graded",` · vi `onlyGrading: "Chờ chấm",`

- [ ] **Step 5: Nối page** — `lessons/page.tsx`: thêm `filter?: string` vào kiểu searchParams, đọc `const { class: classId, filter } = await searchParams;`, import `lessonFilterFromQuery`, truyền `initialFilter={lessonFilterFromQuery(filter)}`.

- [ ] **Step 6: Xanh + đột biến** (bỏ `(!onlyGrading || …)` thấy đỏ; hoàn lại)

Run: `npx vitest run "src/app/teach/classroom/[courseId]/lessons/LessonStatsTable.test.tsx"` và `npm run typecheck`
Expected: PASS. Test `onlyPending` cũ vẫn xanh.

- [ ] **Step 7: Commit**

```bash
npx prettier --write "src/app/teach/classroom/[courseId]/lessons" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git branch --show-current
git add "src/app/teach/classroom/[courseId]/lessons" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(classroom): tab Bài học mở sẵn bộ lọc Chờ chấm qua ?filter=need-grading"
```

---

### Task 5: `ClassBar` — một hàng mỏng + menu `⋯`

**Files:**
- Modify: `src/app/teach/classroom/[courseId]/components/ClassBar.tsx` (phần `return` đầu, dòng ~280-355; imports)
- Modify: `src/i18n/messages/en.ts`, `vi.ts` (`teach.class.learnerCount`, `teach.class.menu`)
- Test: `…/components/ClassBar.test.tsx` (cập nhật các test bấm nút trực tiếp)

**Interfaces:** Props của `ClassBar` **không đổi** (`courseId`, `classes`, `canManage`). 4 dialog + handler giữ nguyên.

- [ ] **Step 1: Viết test đỏ mới + sửa test cũ**

Thêm helper dưới `renderBar`:
```tsx
/** Mở menu `⋯` của ClassBar rồi chọn một mục. */
async function pickFromMenu(user: ReturnType<typeof userEvent.setup>, name: RegExp) {
  await user.click(screen.getByRole("button", { name: /Class actions/i }));
  await user.click(await screen.findByRole("menuitem", { name }));
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
}
```
Thêm test mới:
```tsx
  it("puts Edit / End / Delete in the ⋯ menu, not on the bar", async () => {
    const user = userEvent.setup();
    renderBar([{ ...managedActive, seatCount: 0 }, open], "class=cls-m");
    expect(screen.queryByRole("button", { name: /^Edit class$/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Class actions/i }));
    expect(await screen.findByRole("menuitem", { name: /^Edit class$/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /^End class$/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /^Delete class$/i })).toBeInTheDocument();
  });

  it("omits Delete from the menu while the class still has learners", async () => {
    const user = userEvent.setup();
    renderBar([managedActive, open], "class=cls-m"); // seatCount 3
    await user.click(screen.getByRole("button", { name: /Class actions/i }));
    expect(await screen.findByRole("menuitem", { name: /^End class$/i })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /^Delete class$/i })).not.toBeInTheDocument();
  });

  it("has no ⋯ menu for the OPEN class, an ENDED class, or when canManage is false", () => {
    renderBar([managedActive, open], "class=cls-o");
    expect(screen.queryByRole("button", { name: /Class actions/i })).not.toBeInTheDocument();
  });

  it("has no ⋯ menu for an ENDED managed class", () => {
    renderBar([{ ...managedActive, status: "ENDED" }, open], "class=cls-m");
    expect(screen.queryByRole("button", { name: /Class actions/i })).not.toBeInTheDocument();
  });

  it("has no ⋯ menu and no Create when canManage is false", () => {
    searchParamsRef.current = new URLSearchParams("class=cls-m");
    renderWithProviders(
      <SnackbarProvider>
        <ClassBar courseId="c1" classes={[managedActive, open]} canManage={false} />
      </SnackbarProvider>,
      { locale: "en" },
    );
    expect(screen.queryByRole("button", { name: /Class actions/i })).not.toBeInTheDocument();
  });

  it("shows the learner count of the selected class next to the picker", () => {
    renderBar([managedActive, open], "class=cls-m");
    expect(screen.getByText("3 learners")).toBeInTheDocument();
  });
```
Sửa các test cũ (mỗi chỗ thay lệnh bấm nút trực tiếp bằng `pickFromMenu`):
- `defaults EndClassDialog to review mode`: `await user.click(screen.getByRole("button", { name: /^End class$/i }));` → `await pickFromMenu(user, /^End class$/i);`
- `edit dialog seeds note…`: `Edit class` → `await pickFromMenu(user, /^Edit class$/i);`
- `maps CLASS_HAS_HISTORY…` và `shows a spinner on the delete-confirm button…`: `Delete class` → `await pickFromMenu(user, /^Delete class$/i);` (dòng `findAllByRole("button", {name: /^Delete class$/i})` giữ nguyên: lúc này chỉ còn nút xác nhận trong dialog).
- `shows a spinner on the save-confirm…`: `Edit class` → `pickFromMenu`.
- `shows a spinner on the end-confirm…`: `End class` → `pickFromMenu`.
- `hides Edit / End / Delete for the OPEN class` giữ nguyên (vẫn đúng, test mới ở trên bổ sung).

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run "src/app/teach/classroom/[courseId]/components/ClassBar.test.tsx"`
Expected: FAIL ở các test dùng `Class actions` / `learners`.

- [ ] **Step 3: Sửa `ClassBar.tsx`**

Imports: bỏ `ModernPanel`; thêm `IconButton`, `Menu` vào import `@mui/material`; thêm
```ts
import ModernChip from "@/components/ModernChip";
import { MoreVertIcon } from "@/components/icons";
```
State: thêm `const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);` và
```ts
  const showMenu = canManage && isManagedActive;
  const closeMenu = () => setMenuAnchor(null);
```
Thay toàn bộ khối `<ModernPanel …>…</ModernPanel>` (từ `<ModernPanel` đến `</ModernPanel>`) bằng:
```tsx
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 1.5,
          mb: 2,
        }}
      >
        <Typography
          component="span"
          variant="body2"
          sx={{ color: "text.secondary", fontWeight: 600 }}
        >
          {t("teach.class.selectLabel")}
        </Typography>
        <FormControl size="small" sx={{ minWidth: 220 }}>
          {/* FormControl bọc ngoài KHÔNG có InputLabel nên combobox vô danh.
              `aria-label` đi thẳng vào Select là được — đo được là với Select
              thì cả aria-label / inputProps / slotProps.input đều tới combobox
              (khác SwitchBase, nơi inputProps bị bỏ qua). */}
          <Select
            aria-label={t("teach.class.pickClass")}
            value={active?.id ?? ""}
            displayEmpty
            onChange={(e) => selectClass(String(e.target.value))}
            renderValue={() => {
              if (!active) return "";
              return (
                <Box component="span">
                  {classLabel(active)}
                  {active.status === "ENDED" ? ` · ${t("teach.class.ended")}` : ""}
                </Box>
              );
            }}
          >
            {classes.map((c) => (
              <MenuItem key={c.id} value={c.id}>
                <Stack spacing={0.25}>
                  <Typography variant="body2">
                    {classLabel(c)}
                    {c.status === "ENDED" ? ` · ${t("teach.class.ended")}` : ""}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {t("teach.class.learnerCount", { count: c.seatCount })}
                  </Typography>
                </Stack>
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        {active ? (
          <ModernChip
            size="small"
            tone="neutral"
            label={t("teach.class.learnerCount", { count: active.seatCount })}
          />
        ) : null}
        {showMenu ? (
          <IconButton
            size="small"
            aria-label={t("teach.class.menu")}
            onClick={(e) => setMenuAnchor(e.currentTarget)}
          >
            <MoreVertIcon size={20} />
          </IconButton>
        ) : null}
        {canManage && !hasManagedActive ? (
          <ModernButton size="small" onClick={openCreate}>
            {t("teach.class.create")}
          </ModernButton>
        ) : null}
      </Box>

      <Menu
        open={!!menuAnchor}
        anchorEl={menuAnchor}
        onClose={closeMenu}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
      >
        <MenuItem
          onClick={() => {
            closeMenu();
            openEdit();
          }}
        >
          {t("teach.class.edit")}
        </MenuItem>
        <MenuItem
          onClick={() => {
            closeMenu();
            openEnd();
          }}
        >
          {t("teach.class.end")}
        </MenuItem>
        {canDeleteEmpty ? (
          <MenuItem
            onClick={() => {
              closeMenu();
              setDialog("delete");
            }}
            sx={{ color: "error.main" }}
          >
            {t("teach.class.delete")}
          </MenuItem>
        ) : null}
      </Menu>
```
Lưu ý: MUI `Menu` không nhận children `null` kèm `Fragment`; `{canDeleteEmpty ? … : null}` là hợp lệ. Chạy lint để xóa import dùng thừa (`FormControlLabel`, `RadioGroup`, `Radio` vẫn dùng trong dialog End; kiểm bằng eslint).

- [ ] **Step 4: i18n**

`en.ts` trong `class`: `learnerCount: "{count} learners",` · `menu: "Class actions",`
`vi.ts`: `learnerCount: "{count} học sinh",` · `menu: "Thao tác với lớp",`
(`seatCount` giữ — kiểm `grep -rn "teach.class.seatCount" src` : nếu hết dùng, xóa ở Task 12.)

- [ ] **Step 5: Xanh + đột biến** (đổi `showMenu` thành `canManage` : test OPEN/ENDED phải đỏ; hoàn lại)

Run: `npx vitest run "src/app/teach/classroom/[courseId]/components/ClassBar.test.tsx"` ; `npm run lint -- "src/app/teach/classroom/[courseId]/components/ClassBar.tsx"` ; `npm run typecheck`
Expected: PASS; lint sạch. Test spinner trong CLAUDE.md "flaky save-flow" chỉ áp cho QuizEditor/CourseEditor, không phải đây.

- [ ] **Step 6: Commit**

```bash
npx prettier --write "src/app/teach/classroom/[courseId]/components/ClassBar.tsx" "src/app/teach/classroom/[courseId]/components/ClassBar.test.tsx" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git branch --show-current
git add "src/app/teach/classroom/[courseId]/components" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(classroom): ClassBar thành một hàng mỏng, Sửa/Kết thúc/Xóa vào menu ⋯"
```

---

### Task 6: `AddStudentsDialog` + prop `embedded` cho 3 panel

**Files:**
- Create: `src/app/teach/classroom/[courseId]/students/AddStudentsDialog.tsx`, `AddStudentsDialog.test.tsx`
- Modify: `OpenLearnersPanel.tsx`, `AdmitByEmailField.tsx`, `PendingInvitesList.tsx` (+ test của từng file)
- Modify: `students/page.tsx`
- Modify: `en.ts`, `vi.ts`

**Interfaces:**
- Produces: `<OpenLearnersPanel embedded? />`, `<AdmitByEmailField embedded? />`, `<PendingInvitesList embedded? />` (`embedded?: boolean`, mặc định `false` = hành vi cũ, vẫn bọc `ModernPanel`).
- Produces: `AddStudentsDialog({ classId: string; learners: OpenLearner[]; seatsRemaining: number })` — tự chứa nút mở + dialog.

- [ ] **Step 1: i18n trước (test dùng thật)**

`en.ts` trong `class`:
```ts
      addStudents: "Add learners",
      addStudentsTitle: "Add learners to this class",
      addStudentsTabs: "Ways to add learners",
      tabOpen: "From self-paced",
      tabEmail: "Invite by email",
      tabInvites: "Pending invites",
```
`vi.ts`:
```ts
      addStudents: "Thêm học sinh",
      addStudentsTitle: "Thêm học sinh vào lớp",
      addStudentsTabs: "Cách thêm học sinh",
      tabOpen: "Từ học tự do",
      tabEmail: "Mời bằng email",
      tabInvites: "Lời mời đang chờ",
```
Xác nhận `common.close` có trong cả hai: `grep -n "close:" src/i18n/messages/vi.ts | head -3` (nếu `common.close` thiếu ở vi → dùng `common.cancel`).

- [ ] **Step 2: Viết test đỏ cho `embedded`**

Trong `OpenLearnersPanel.test.tsx` thêm:
```tsx
  it("embedded drops the panel frame but keeps admit working", async () => {
    const user = userEvent.setup();
    renderPanel({ embedded: true });
    expect(screen.queryByText(/Self-paced learners \(2\)/)).not.toBeInTheDocument();
    await user.click(screen.getAllByRole("checkbox")[0]!); // "select all"
    await user.click(screen.getByRole("button", { name: /Admit to class \(2\)/i }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
  });

  it("not embedded still shows the framed title", () => {
    renderPanel();
    expect(screen.getByText(/Self-paced learners \(2\)/)).toBeInTheDocument();
  });
```
Trong `AdmitByEmailField.test.tsx` và `PendingInvitesList.test.tsx` thêm test tương tự: render với `embedded` và assert tiêu đề panel (`Invite / admit by email`, `Pending invites`) **không** có trong DOM, còn không truyền `embedded` thì có. (Mở hai file test để khớp mock `fetch`/router sẵn có; mẫu cùng kiểu `renderWithProviders(<SnackbarProvider>…)` như OpenLearnersPanel.test.tsx.)

Run: `npx vitest run "src/app/teach/classroom/[courseId]/students" -t "embedded"`
Expected: FAIL.

- [ ] **Step 3: Cài `embedded`**

`OpenLearnersPanel.tsx`: thêm `embedded = false` vào props (`embedded?: boolean`). Thay hai `return` panel:

Khối rỗng (`learners.length === 0`):
```tsx
  if (learners.length === 0) {
    const empty = (
      <ModernEmptyState
        icon={<UsersIcon size={32} />}
        description={t("teach.class.openLearnersEmpty")}
      />
    );
    return embedded ? (
      empty
    ) : (
      <ModernPanel title={t("teach.class.openLearnersTitle", { count: 0 })} sx={{ mb: 3 }}>
        {empty}
      </ModernPanel>
    );
  }
```
Khối danh sách: đổi phần mở đầu `return (<ModernPanel …><Stack spacing={1.5}>` thành
```tsx
  const admitButton = (
    <ModernButton size="small" disabled={n === 0} loading={pending} onClick={admit}>
      {t("teach.class.admitSelected", { count: n })}
    </ModernButton>
  );

  const body = (
    <Stack spacing={1.5}>
      {embedded ? (
        <Box sx={{ display: "flex", justifyContent: "flex-end" }}>{admitButton}</Box>
      ) : null}
```
(phần nội dung `{overSeats ? …}` … `</Stack>` giữ nguyên) và kết thúc:
```tsx
    </Stack>
  );

  return embedded ? (
    body
  ) : (
    <ModernPanel
      title={t("teach.class.openLearnersTitle", { count: learners.length })}
      description={t("teach.class.seatsRemaining", { count: seatsRemaining })}
      sx={{ mb: 3 }}
      action={admitButton}
    >
      {body}
    </ModernPanel>
  );
}
```
`AdmitByEmailField.tsx`: thêm `embedded = false`; đổi `return (<ModernPanel …><Stack …>…</Stack></ModernPanel>)` thành
```tsx
  const body = (
    <Stack spacing={1.5}> …giữ nguyên nội dung… </Stack>
  );
  return embedded ? (
    body
  ) : (
    <ModernPanel title={t("teach.class.admitByEmailTitle")} sx={{ mb: 3 }}>
      {body}
    </ModernPanel>
  );
```
`PendingInvitesList.tsx`: như trên, `body` gồm khối `{formError ? … : null}` và phần `rows == null ? … : …`; `<ModernPanel title={t("teach.class.pendingInvitesTitle")} sx={{ mb: 3 }}>{body}</ModernPanel>`. **Dùng biến `body` (một element), không định nghĩa component lồng trong render** — component lồng làm remount và mất chữ đang gõ (gotcha đã ghi trong memory).

- [ ] **Step 4: Viết test cho dialog**

```tsx
// AddStudentsDialog.test.tsx
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import AddStudentsDialog from "./AddStudentsDialog";

const openUpgrade = vi.fn();
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade }),
}));
vi.mock("next/navigation", async () => {
  const actual = await vi.importActual<typeof import("next/navigation")>("next/navigation");
  return { ...actual, useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }) };
});

const fetchMock = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => {
    if (url.endsWith("/invites")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: [{ id: "i1", email: "new@x.com", status: "PENDING", createdAt: "2026-10-01" }],
        }),
      };
    }
    if (init?.method === "POST") {
      return {
        ok: false,
        status: 403,
        json: async () => ({ success: false, code: "FEATURE_LOCKED", limit: 30, current: 30 }),
      };
    }
    return { ok: true, status: 200, json: async () => ({ success: true, data: {} }) };
  });
  vi.stubGlobal("fetch", fetchMock);
});

const learners = [
  { id: "u1", name: "Ann", email: "a@x.com", image: null },
  { id: "u2", name: "Bob", email: "b@x.com", image: null },
];

function renderDialog(seatsRemaining = 5) {
  return renderWithProviders(
    <SnackbarProvider>
      <AddStudentsDialog classId="cls-m" learners={learners} seatsRemaining={seatsRemaining} />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

describe("AddStudentsDialog", () => {
  it("is closed until the button is pressed, then shows seats left and the self-paced list", async () => {
    const user = userEvent.setup();
    renderDialog(5);
    expect(screen.queryByText("5 seats left")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add learners" }));
    expect(await screen.findByText("5 seats left")).toBeInTheDocument();
    expect(screen.getByText("Ann")).toBeInTheDocument();
  });

  it("switches to the email form and to the pending invites (fetched on open of that tab)", async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.click(screen.getByRole("button", { name: "Add learners" }));
    await user.click(await screen.findByRole("button", { name: "Invite by email" }));
    expect(screen.getByLabelText("email@example.com")).toBeInTheDocument();
    expect(screen.queryByText("Ann")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Pending invites" }));
    expect(await screen.findByText("new@x.com")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/classes/cls-m/invites");
  });

  it("when the plan is out of seats the upgrade action is still reachable inside the dialog", async () => {
    const user = userEvent.setup();
    renderDialog(5);
    await user.click(screen.getByRole("button", { name: "Add learners" }));
    await user.click(await screen.findByRole("checkbox", { name: /Select all/i }));
    await user.click(screen.getByRole("button", { name: /Admit to class \(2\)/i }));
    await user.click(await screen.findByRole("button", { name: "Upgrade" }));
    expect(openUpgrade).toHaveBeenCalled();
  });

  it("closes with the Close button", async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.click(screen.getByRole("button", { name: "Add learners" }));
    await user.click(await screen.findByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByText("5 seats left")).not.toBeInTheDocument());
  });
});
```
(Nếu `getByLabelText("email@example.com")` không khớp vì label là `admitByEmailPlaceholder`, dùng `screen.getByRole("textbox")`; nếu tên checkbox "Select all" nằm trong `FormControlLabel`, `findByLabelText(/Select all/i)` — chọn đúng theo DOM thật khi chạy, giữ nguyên ý định assertion.)

Run: `npx vitest run "src/app/teach/classroom/[courseId]/students/AddStudentsDialog.test.tsx"`
Expected: FAIL (file chưa có).

- [ ] **Step 5: Tạo `AddStudentsDialog.tsx`**

```tsx
"use client";

import { Stack, Typography } from "@mui/material";
import { useState } from "react";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernTabs from "@/components/ModernTabs";
import { useTranslation } from "@/contexts/LocaleContext";
import AdmitByEmailField from "./AdmitByEmailField";
import OpenLearnersPanel, { type OpenLearner } from "./OpenLearnersPanel";
import PendingInvitesList from "./PendingInvitesList";

type Tab = "open" | "email" | "invites";

/**
 * Nút "Thêm học sinh" + dialog gom ba cách thêm người vào một lớp MANAGED ACTIVE:
 * từ nhóm học tự do, mời bằng email, và danh sách lời mời đang chờ. Chỉ mount phần
 * của tab đang mở ⇒ lời mời chỉ được tải khi giáo viên mở tab đó.
 *
 * Mọi gate (hết chỗ, FEATURE_LOCKED → nâng cấp theo tier của owner) nằm sẵn trong ba
 * panel con — dialog không thêm gate nào.
 */
export default function AddStudentsDialog({
  classId,
  learners,
  seatsRemaining,
}: {
  classId: string;
  learners: OpenLearner[];
  seatsRemaining: number;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("open");

  return (
    <>
      <ModernButton onClick={() => setOpen(true)}>{t("teach.class.addStudents")}</ModernButton>
      <ModernDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t("teach.class.addStudentsTitle")}
        maxWidth="sm"
        footer={
          <ModernButton buttonVariant="ghost" onClick={() => setOpen(false)}>
            {t("common.close")}
          </ModernButton>
        }
      >
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            {t("teach.class.seatsRemaining", { count: seatsRemaining })}
          </Typography>
          <ModernTabs<Tab>
            ariaLabel={t("teach.class.addStudentsTabs")}
            value={tab}
            onChange={setTab}
            fullWidth
            items={[
              { value: "open", label: t("teach.class.tabOpen") },
              { value: "email", label: t("teach.class.tabEmail") },
              { value: "invites", label: t("teach.class.tabInvites") },
            ]}
          />
          {tab === "open" ? (
            <OpenLearnersPanel
              embedded
              classId={classId}
              learners={learners}
              seatsRemaining={seatsRemaining}
            />
          ) : null}
          {tab === "email" ? <AdmitByEmailField embedded classId={classId} /> : null}
          {tab === "invites" ? <PendingInvitesList embedded classId={classId} /> : null}
        </Stack>
      </ModernDialog>
    </>
  );
}
```

- [ ] **Step 6: Nối `students/page.tsx`**

Xóa import `OpenLearnersPanel`, `AdmitByEmailField`, `PendingInvitesList`; thêm `import AddStudentsDialog from "./AddStudentsDialog";` và `import { Box } from "@mui/material";`. Thay ba panel cũ trong JSX bằng:
```tsx
      {managedActive ? (
        <Box sx={{ display: "flex", justifyContent: "flex-end", mb: 2 }}>
          <AddStudentsDialog
            classId={managedActive.id}
            learners={openLearners.map((l) => ({
              id: l.id,
              name: l.name,
              email: l.email,
              image: l.image,
            }))}
            seatsRemaining={seatsRemaining}
          />
        </Box>
      ) : null}
      <RosterTable … />   {/* giữ nguyên props, gồm initialProgressFilter từ Task 3 */}
```
Lớp OPEN/ENDED ⇒ `managedActive` là null ⇒ không có nút (đúng điều kiện cũ: ba panel tự `return null` khi `classId == null`).

- [ ] **Step 7: Xanh + đột biến**

Run: `npx vitest run "src/app/teach/classroom/[courseId]/students"` ; `npm run typecheck`
Đột biến: trong `AddStudentsDialog` đổi `tab === "email"` thành `tab !== "email"` ⇒ test chuyển tab phải đỏ; hoàn lại.
Expected: PASS toàn thư mục (test cũ của 3 panel vẫn xanh vì `embedded` mặc định false).

- [ ] **Step 8: Commit**

```bash
npx prettier --write "src/app/teach/classroom/[courseId]/students" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git branch --show-current
git add "src/app/teach/classroom/[courseId]/students" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(classroom): dialog Thêm học sinh thay 3 panel nằm sẵn trên tab Học sinh"
```

---

### Task 7: Tách dòng hàng đợi / cần chú ý khỏi hai panel

**Files:**
- Create: `components/QueueItemRow.tsx`, `components/AttentionItemRow.tsx`
- Modify: `components/GradingQueue.tsx`, `components/AttentionPanel.tsx`
- Test: giữ nguyên `HubPanels.test.tsx` (chứng minh refactor không đổi hành vi)

**Interfaces:**
- Produces: `QueueItemRow({ row: QueueRow })`, `export interface QueueRow`; `AttentionItemRow({ row: AttentionRow })`, `export interface AttentionRow`. `GradingQueue` vẫn `export type { QueueRow }`, `AttentionPanel` vẫn `export type { AttentionRow }`.

- [ ] **Step 1: Tạo `QueueItemRow.tsx`** (chuyển nguyên logic từ `GradingQueue.tsx:17-28, 51-55, 71-129`)

```tsx
"use client";

import { Avatar, Typography } from "@mui/material";
import { formatDistanceToNow } from "date-fns";
import { vi as viLocale } from "date-fns/locale";
import { useRouter } from "nextjs-toploader/app";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import { useTranslation } from "@/contexts/LocaleContext";
import HubRow, { MetaDot } from "./HubRow";

/** Bản đã tuần tự hoá của `QueueItem` (Date → ISO) để qua được ranh giới server/client. */
export interface QueueRow {
  submissionId: string;
  status: "SUBMITTED" | "RETURNED";
  submittedAt: string;
  student: { id: string; name: string; image: string | null };
  lessonId: string;
  lessonTitle: string;
  courseId: string;
  courseTitle: string;
  questionCount: number;
  attachmentCount: number;
}

/** Một dòng bài nộp: bấm dòng hoặc nút để mở màn chấm. */
export default function QueueItemRow({ row }: { row: QueueRow }) {
  const router = useRouter();
  const { t, locale } = useTranslation();

  const open = () =>
    router.push(
      `/teach/classroom/${row.courseId}/lessons/${row.lessonId}?submission=${row.submissionId}`,
    );

  return (
    <HubRow
      tone={row.status === "RETURNED" ? "warning" : "info"}
      onOpen={open}
      avatar={
        <Avatar src={row.student.image ?? undefined} sx={{ width: 32, height: 32 }}>
          {row.student.name[0]?.toUpperCase()}
        </Avatar>
      }
      title={`${row.student.name} — ${row.lessonTitle}`}
      meta={
        <>
          <span>{row.courseTitle}</span>
          {row.questionCount > 0 ? (
            <>
              <MetaDot />
              <span>{t("teach.hub.queue.questions", { count: row.questionCount })}</span>
            </>
          ) : null}
          {row.attachmentCount > 0 ? (
            <>
              <MetaDot />
              <span>{t("teach.hub.queue.attachments", { count: row.attachmentCount })}</span>
            </>
          ) : null}
          <MetaDot />
          <ModernChip
            size="small"
            tone={row.status === "RETURNED" ? "warning" : "info"}
            label={t(`teach.hub.queue.status${row.status}`)}
          />
        </>
      }
      side={
        <>
          <Typography variant="caption" color="text.disabled" sx={{ whiteSpace: "nowrap" }}>
            {formatDistanceToNow(new Date(row.submittedAt), {
              addSuffix: true,
              locale: locale === "vi" ? viLocale : undefined,
            })}
          </Typography>
          <ModernButton
            size="small"
            buttonVariant={row.status === "RETURNED" ? "secondary" : "primary"}
            onClick={(e) => {
              // Dòng cha cũng bắt click — nếu không chặn thì điều hướng hai lần.
              e.stopPropagation();
              open();
            }}
          >
            {row.status === "RETURNED" ? t("teach.hub.queue.view") : t("teach.hub.queue.grade")}
          </ModernButton>
        </>
      }
    />
  );
}
```

- [ ] **Step 2: Sửa `GradingQueue.tsx`** — bỏ `interface QueueRow`, `const router`, hàm `open`, và thay `items.map(...)` bằng:

```tsx
          {items.map((row) => (
            <QueueItemRow key={row.submissionId} row={row} />
          ))}
```
Thêm `import QueueItemRow, { type QueueRow } from "./QueueItemRow";` và `export type { QueueRow };`. Xóa các import mà ESLint báo thừa (`Avatar`, `formatDistanceToNow`, `viLocale`, `useRouter`, `HubRow`, `MetaDot`, `ModernButton`, `Typography`; `locale` trong `useTranslation`).

- [ ] **Step 3: Tạo `AttentionItemRow.tsx`** (chuyển `KindBadge` + thân `items.map` từ `AttentionPanel.tsx:14-45, 75-159`)

```tsx
"use client";

import { Box, Typography } from "@mui/material";
import { differenceInCalendarDays } from "date-fns";
import { useRouter } from "nextjs-toploader/app";
import { AlertIcon, ClockIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import { useTranslation } from "@/contexts/LocaleContext";
import HubRow, { MetaDot } from "./HubRow";

export interface AttentionRow {
  kind: "INTEGRITY" | "OVERDUE";
  courseId: string;
  courseTitle: string;
  lessonId: string;
  lessonTitle: string;
  count: number;
  totalStudents?: number;
  /** ISO; chỉ có với OVERDUE. */
  dueAt?: string | null;
  awayCount?: number;
  copyCount?: number;
}

/** Ô tròn thay avatar cho các dòng không gắn với một học sinh cụ thể. */
function KindBadge({ tone, children }: { tone: "error" | "warning"; children: React.ReactNode }) {
  return (
    <Box
      sx={(theme) => ({
        width: 32,
        height: 32,
        borderRadius: "50%",
        display: "grid",
        placeItems: "center",
        backgroundColor: `rgba(${(theme.vars || theme).palette[tone].mainChannel} / 0.14)`,
        color: `${tone}.dark`,
      })}
    >
      {children}
    </Box>
  );
}

/** Một dòng "cần chú ý": INTEGRITY → sổ điểm; OVERDUE → trang bài học. */
export default function AttentionItemRow({ row }: { row: AttentionRow }) {
  const router = useRouter();
  const { t } = useTranslation();
  const integrity = row.kind === "INTEGRITY";
  const days = row.dueAt ? differenceInCalendarDays(new Date(), new Date(row.dueAt)) : null;
  const href = integrity
    ? `/teach/classroom/${row.courseId}/gradebook`
    : `/teach/classroom/${row.courseId}/lessons/${row.lessonId}`;

  return (
    <HubRow
      tone={integrity ? "error" : "warning"}
      onOpen={() => router.push(href)}
      avatar={
        <KindBadge tone={integrity ? "error" : "warning"}>
          {integrity ? <AlertIcon size={17} /> : <ClockIcon size={17} />}
        </KindBadge>
      }
      title={
        integrity
          ? t("teach.hub.attention.integrityTitle", { count: row.count })
          : t("teach.hub.attention.overdueTitle", {
              lesson: row.lessonTitle,
              count: row.count,
              total: row.totalStudents ?? 0,
            })
      }
      meta={
        <>
          <span>{integrity ? `${row.courseTitle} — ${row.lessonTitle}` : row.courseTitle}</span>
          <MetaDot />
          {integrity ? (
            <span>
              {t("teach.hub.attention.integrityBody", {
                away: row.awayCount ?? 0,
                copy: row.copyCount ?? 0,
              })}
            </span>
          ) : (
            <Typography
              component="span"
              variant="caption"
              color="error.main"
              sx={{ fontWeight: 600 }}
            >
              {t("teach.hub.attention.overdueDays", { days: days ?? 0 })}
            </Typography>
          )}
        </>
      }
      side={
        integrity ? (
          <>
            <ModernChip size="small" tone="error" label={t("teach.hub.attention.riskHigh")} />
            <ModernButton
              size="small"
              buttonVariant="secondary"
              onClick={(e) => {
                e.stopPropagation();
                router.push(href);
              }}
            >
              {t("teach.hub.queue.view")}
            </ModernButton>
          </>
        ) : (
          <ModernButton
            size="small"
            buttonVariant="secondary"
            onClick={(e) => {
              e.stopPropagation();
              router.push(href);
            }}
          >
            {t("teach.hub.attention.seeMissing")}
          </ModernButton>
        )
      }
    />
  );
}
```

- [ ] **Step 4: Sửa `AttentionPanel.tsx`** — bỏ `AttentionRow`, `KindBadge`; thân `items.map` thành
```tsx
        items.map((row) => <AttentionItemRow key={`${row.kind}-${row.lessonId}`} row={row} />)
```
với `import AttentionItemRow, { type AttentionRow } from "./AttentionItemRow";` và `export type { AttentionRow };`. Xóa import thừa theo ESLint.

- [ ] **Step 5: Kiểm hành vi không đổi**

Run: `npx vitest run src/app/teach/classroom/components/HubPanels.test.tsx` ; `npm run typecheck` ; `npm run lint -- src/app/teach/classroom/components`
Expected: PASS như trước refactor (không sửa assertion nào).

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/app/teach/classroom/components/QueueItemRow.tsx src/app/teach/classroom/components/AttentionItemRow.tsx src/app/teach/classroom/components/GradingQueue.tsx src/app/teach/classroom/components/AttentionPanel.tsx
git branch --show-current
git add src/app/teach/classroom/components
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "refactor(classroom): tách QueueItemRow và AttentionItemRow khỏi hai panel"
```

---

### Task 8: `CourseTable` (thay `CourseGrid`)

**Files:**
- Create: `src/app/teach/classroom/components/CourseTable.tsx`, `CourseTable.test.tsx`
- Modify: `en.ts`, `vi.ts` (`teach.hub.courses.colCourse`, `colStudents`, `colProgress`, `colStatus`)

**Interfaces:**
- Produces: `export interface CourseCardRow { id: string; title: string; isOwner: boolean; students: number; avgPercent: number; pending: number; alerts: number }` (cùng hình dạng `CourseGrid`) và default `CourseTable({ courses: CourseCardRow[] })`.

- [ ] **Step 1: i18n**

`en.ts` `hub.courses`: `colCourse: "Class", colStudents: "Students", colProgress: "Avg progress", colStatus: "Needs action",`
`vi.ts`: `colCourse: "Lớp", colStudents: "Học sinh", colProgress: "Tiến độ TB", colStatus: "Cần xử lý",`
(Giữ `students`, `pendingChip`, `alertChip`, `clear`, `coTeacher`, `empty`, `title` có sẵn.)

- [ ] **Step 2: Viết test đỏ**

```tsx
// CourseTable.test.tsx
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../../../test/render";
import CourseTable, { type CourseCardRow } from "./CourseTable";

const push = vi.fn();
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push }) }));

beforeEach(() => push.mockClear());

const course = (over: Partial<CourseCardRow> = {}): CourseCardRow => ({
  id: "c1",
  title: "English A2",
  isOwner: true,
  students: 28,
  avgPercent: 64,
  pending: 0,
  alerts: 0,
  ...over,
});

describe("CourseTable", () => {
  it("shows an empty state when the teacher teaches no class", () => {
    renderWithProviders(<CourseTable courses={[]} />, { locale: "en" });
    expect(screen.getByText(/not teaching any class/i)).toBeInTheDocument();
  });

  it("links each row to its class and shows students and progress", () => {
    renderWithProviders(<CourseTable courses={[course()]} />, { locale: "en" });
    expect(screen.getByRole("link", { name: "English A2" })).toHaveAttribute(
      "href",
      "/teach/classroom/c1",
    );
    expect(screen.getByText("28")).toBeInTheDocument();
    expect(screen.getByText("64%")).toBeInTheDocument();
  });

  it("clicking anywhere on the row opens the class", () => {
    renderWithProviders(<CourseTable courses={[course()]} />, { locale: "en" });
    fireEvent.click(screen.getByText("28"));
    expect(push).toHaveBeenCalledWith("/teach/classroom/c1");
  });

  it("status chips: pending is a link to the filtered lessons tab, alert is red, clear is shown when idle", () => {
    renderWithProviders(
      <CourseTable
        courses={[
          course({ id: "a", title: "Busy", pending: 3, alerts: 1 }),
          course({ id: "b", title: "Idle" }),
        ]}
      />,
      { locale: "en" },
    );
    expect(screen.getByRole("link", { name: /3 to grade/i })).toHaveAttribute(
      "href",
      "/teach/classroom/a/lessons?filter=need-grading",
    );
    expect(screen.getByText(/1 alerts/i)).toBeInTheDocument();
    expect(screen.getByText(/Nothing pending/i)).toBeInTheDocument();
  });

  it("clicking the pending chip does not also open the class (no double navigation)", () => {
    renderWithProviders(<CourseTable courses={[course({ pending: 2 })]} />, { locale: "en" });
    fireEvent.click(screen.getByRole("link", { name: /2 to grade/i }));
    expect(push).not.toHaveBeenCalled();
  });

  it("marks a class I only co-teach", () => {
    renderWithProviders(<CourseTable courses={[course({ isOwner: false })]} />, { locale: "en" });
    expect(screen.getByText(/Co-teaching/i)).toBeInTheDocument();
  });

  it("owner rows carry no co-teaching badge", () => {
    renderWithProviders(<CourseTable courses={[course()]} />, { locale: "en" });
    expect(screen.queryByText(/Co-teaching/i)).not.toBeInTheDocument();
  });
});
```

Run: `npx vitest run src/app/teach/classroom/components/CourseTable.test.tsx`
Expected: FAIL (file chưa có).

- [ ] **Step 3: Viết `CourseTable.tsx`**

```tsx
"use client";

import { Box, LinearProgress, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { BookIcon } from "@/components/icons";
import ModernChip from "@/components/ModernChip";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";

export interface CourseCardRow {
  id: string;
  title: string;
  /** false = tôi là co-teacher chứ không phải chủ khóa. */
  isOwner: boolean;
  students: number;
  avgPercent: number;
  pending: number;
  alerts: number;
}

const COLUMNS = { xs: "1fr", md: "minmax(0, 1fr) 90px 150px 260px" } as const;

/**
 * Bảng "Các lớp đang dạy" — cửa vào tầng 2, một dòng/khóa (thay lưới thẻ).
 *
 * Dòng bấm được cho tiện chuột; link thật (cho bàn phím / trình đọc màn hình) là tên
 * khóa. Chip "chờ chấm" là một link riêng ⇒ phải chặn nổi bọt, nếu không bấm chip sẽ
 * điều hướng hai lần (vào khóa rồi mới sang tab Bài học).
 */
export default function CourseTable({ courses }: { courses: CourseCardRow[] }) {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <ModernPanel
      title={t("teach.hub.courses.title")}
      count={courses.length || undefined}
      bodyPadding={courses.length === 0}
    >
      {courses.length === 0 ? (
        <ModernEmptyState
          icon={<BookIcon size={32} />}
          description={t("teach.hub.courses.empty")}
        />
      ) : (
        <>
          <Box
            sx={{
              display: { xs: "none", md: "grid" },
              gridTemplateColumns: COLUMNS,
              gap: 2,
              px: 2.5,
              py: 1,
              borderBottom: "1px solid",
              borderColor: "divider",
              color: "text.secondary",
              fontSize: "0.75rem",
              fontWeight: 600,
            }}
          >
            <span>{t("teach.hub.courses.colCourse")}</span>
            <span>{t("teach.hub.courses.colStudents")}</span>
            <span>{t("teach.hub.courses.colProgress")}</span>
            <span>{t("teach.hub.courses.colStatus")}</span>
          </Box>
          {courses.map((c) => (
            <Box
              key={c.id}
              onClick={() => router.push(`/teach/classroom/${c.id}`)}
              sx={{
                display: "grid",
                gridTemplateColumns: COLUMNS,
                alignItems: "center",
                gap: { xs: 1, md: 2 },
                px: { xs: 2, sm: 2.5 },
                py: 1.5,
                cursor: "pointer",
                borderBottom: "1px solid",
                borderColor: "divider",
                "&:last-of-type": { borderBottom: 0 },
                "&:hover": { backgroundColor: "action.hover" },
                "&:focus-within": { backgroundColor: "action.hover" },
              }}
            >
              <Box
                component={Link}
                href={`/teach/classroom/${c.id}`}
                sx={{
                  minWidth: 0,
                  color: "text.primary",
                  textDecoration: "none",
                  fontFamily: "var(--font-display)",
                  fontWeight: 700,
                  fontSize: "0.98rem",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main" },
                }}
              >
                {c.title}
              </Box>
              <Typography variant="body2" sx={{ fontVariantNumeric: "tabular-nums" }}>
                {c.students}
              </Typography>
              <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
                <LinearProgress
                  variant="determinate"
                  value={c.avgPercent}
                  sx={{ flex: 1, height: 6, borderRadius: `${tokens.radius.pill}px` }}
                />
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ minWidth: 34, fontVariantNumeric: "tabular-nums" }}
                >
                  {c.avgPercent}%
                </Typography>
              </Stack>
              <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap", alignItems: "center" }}>
                {c.pending > 0 ? (
                  <Box
                    component={Link}
                    href={`/teach/classroom/${c.id}/lessons?filter=need-grading`}
                    onClick={(e: React.MouseEvent) => e.stopPropagation()}
                    sx={{ textDecoration: "none" }}
                  >
                    <ModernChip
                      size="small"
                      tone="info"
                      label={t("teach.hub.courses.pendingChip", { count: c.pending })}
                    />
                  </Box>
                ) : null}
                {c.alerts > 0 ? (
                  <ModernChip
                    size="small"
                    tone="error"
                    label={t("teach.hub.courses.alertChip", { count: c.alerts })}
                  />
                ) : null}
                {c.pending === 0 && c.alerts === 0 ? (
                  <ModernChip size="small" tone="success" label={t("teach.hub.courses.clear")} />
                ) : null}
                {!c.isOwner ? (
                  <ModernChip
                    size="small"
                    tone="neutral"
                    label={t("teach.hub.courses.coTeacher")}
                  />
                ) : null}
              </Stack>
            </Box>
          ))}
        </>
      )}
    </ModernPanel>
  );
}
```

- [ ] **Step 4: Xanh + đột biến** (bỏ `e.stopPropagation()` ⇒ test "no double navigation" đỏ; hoàn lại)

Run: `npx vitest run src/app/teach/classroom/components/CourseTable.test.tsx` ; `npm run typecheck`
Expected: PASS. Nếu `getByText("28")` khớp nhiều phần tử, thu hẹp bằng `within` — giữ ý định assertion.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/teach/classroom/components/CourseTable.tsx src/app/teach/classroom/components/CourseTable.test.tsx src/i18n/messages/en.ts src/i18n/messages/vi.ts
git branch --show-current
git add src/app/teach/classroom/components/CourseTable.tsx src/app/teach/classroom/components/CourseTable.test.tsx src/i18n/messages/en.ts src/i18n/messages/vi.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(classroom): CourseTable — bảng khóa một dòng/khóa thay lưới thẻ"
```

---

### Task 9: `WorkInbox` — hộp thư "Việc cần làm"

**Files:**
- Create: `src/app/teach/classroom/components/WorkInbox.tsx`, `WorkInbox.test.tsx`
- Modify: `en.ts`, `vi.ts` (`teach.hub.inbox.*`)

**Interfaces:**
- Consumes: `QueueItemRow`/`QueueRow` (Task 7), `AttentionItemRow`/`AttentionRow` (Task 7).
- Produces:
```ts
export type InboxFilter = "toGrade" | "returned" | "overdue" | "integrity";
export interface WorkInboxProps {
  toGrade: { rows: QueueRow[]; total: number };
  returned: { rows: QueueRow[]; total: number };
  attention: AttentionRow[];
}
export function requiredWorkCount(toGradeTotal: number, integrity: number): number; // = toGradeTotal + integrity
export default function WorkInbox(props: WorkInboxProps): JSX.Element;
```

- [ ] **Step 1: i18n**

`en.ts` thêm `inbox` trong `hub`:
```ts
      inbox: {
        title: "To do",
        chip: "{label} · {count}",
        empty: "Nothing to do right now.",
        emptyFiltered: "Nothing in this list.",
      },
```
`vi.ts`:
```ts
      inbox: {
        title: "Việc cần làm",
        chip: "{label} · {count}",
        empty: "Hiện không có việc nào cần làm.",
        emptyFiltered: "Danh sách này đang trống.",
      },
```

- [ ] **Step 2: Viết test đỏ**

```tsx
// WorkInbox.test.tsx
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen } from "../../../../../test/render";
import type { AttentionRow } from "./AttentionItemRow";
import type { QueueRow } from "./QueueItemRow";
import WorkInbox, { requiredWorkCount } from "./WorkInbox";

const push = vi.fn();
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push }) }));
beforeEach(() => push.mockClear());

const q = (over: Partial<QueueRow> = {}): QueueRow => ({
  submissionId: "s1",
  status: "SUBMITTED",
  submittedAt: "2026-10-01T00:00:00.000Z",
  student: { id: "u1", name: "Lan Anh", image: null },
  lessonId: "l1",
  lessonTitle: "Essay",
  courseId: "c1",
  courseTitle: "English",
  questionCount: 0,
  attachmentCount: 0,
  ...over,
});
const integrity: AttentionRow = {
  kind: "INTEGRITY",
  courseId: "c1",
  courseTitle: "English",
  lessonId: "l2",
  lessonTitle: "Midterm",
  count: 2,
  awayCount: 3,
  copyCount: 1,
};
const overdue: AttentionRow = {
  kind: "OVERDUE",
  courseId: "c2",
  courseTitle: "Math",
  lessonId: "l3",
  lessonTitle: "Lab",
  count: 5,
  totalStudents: 18,
  dueAt: "2020-01-01T00:00:00.000Z",
};
const empty = { rows: [], total: 0 };

describe("requiredWorkCount", () => {
  it("counts to-grade plus integrity only", () => {
    expect(requiredWorkCount(4, 2)).toBe(6);
    expect(requiredWorkCount(0, 0)).toBe(0);
  });
});

describe("WorkInbox", () => {
  it("panel badge is to-grade + integrity; returned and overdue never inflate it", () => {
    renderWithProviders(
      <WorkInbox
        toGrade={{ rows: [q()], total: 4 }}
        returned={{ rows: [q({ submissionId: "r", status: "RETURNED" })], total: 9 }}
        attention={[integrity, overdue]}
      />,
      { locale: "en" },
    );
    // 4 to grade + 2 integrity = 6 (NOT 4+9+2+5)
    expect(screen.getByLabelText("6")).toBeInTheDocument();
  });

  it("badge reaches zero (no badge) when only returned and overdue remain", () => {
    renderWithProviders(
      <WorkInbox
        toGrade={empty}
        returned={{ rows: [q({ status: "RETURNED" })], total: 3 }}
        attention={[overdue]}
      />,
      { locale: "en" },
    );
    expect(screen.queryByLabelText(/^\d+$/)).not.toBeInTheDocument();
  });

  it("opens on 'to grade' when it has work, and lists those rows", () => {
    renderWithProviders(
      <WorkInbox toGrade={{ rows: [q()], total: 1 }} returned={empty} attention={[integrity]} />,
      { locale: "en" },
    );
    expect(screen.getByText(/Lan Anh — Essay/)).toBeInTheDocument();
    expect(screen.queryByText(/attempts look irregular/i)).not.toBeInTheDocument();
  });

  it("with nothing to grade, opens on integrity before returned/overdue", () => {
    renderWithProviders(
      <WorkInbox
        toGrade={empty}
        returned={{ rows: [q({ status: "RETURNED" })], total: 1 }}
        attention={[integrity, overdue]}
      />,
      { locale: "en" },
    );
    expect(screen.getByText(/2 attempts look irregular/i)).toBeInTheDocument();
  });

  it("chips switch the list and report which one is active", () => {
    renderWithProviders(
      <WorkInbox
        toGrade={{ rows: [q()], total: 1 }}
        returned={{ rows: [q({ submissionId: "r", status: "RETURNED", student: { id: "u9", name: "Bob", image: null } })], total: 1 }}
        attention={[overdue]}
      />,
      { locale: "en" },
    );
    const overdueChip = screen.getByRole("button", { name: /Overdue, not submitted · 5/ });
    expect(overdueChip).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(overdueChip);
    expect(overdueChip).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/Lab — 5\/18 have not submitted|Lab/)).toBeInTheDocument();
    expect(screen.queryByText(/Lan Anh — Essay/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Awaiting resubmission · 1/ }));
    expect(screen.getByText(/Bob — Essay/)).toBeInTheDocument();
  });

  it("integrity row opens the gradebook; overdue row opens the lesson; queue row opens the submission", () => {
    renderWithProviders(
      <WorkInbox toGrade={{ rows: [q()], total: 1 }} returned={empty} attention={[integrity, overdue]} />,
      { locale: "en" },
    );
    fireEvent.click(screen.getByRole("button", { name: /Grade/ }));
    expect(push).toHaveBeenCalledWith("/teach/classroom/c1/lessons/l1?submission=s1");

    fireEvent.click(screen.getByRole("button", { name: /Integrity alerts · 2/ }));
    fireEvent.click(screen.getByRole("button", { name: /^View$/ }));
    expect(push).toHaveBeenCalledWith("/teach/classroom/c1/gradebook");

    fireEvent.click(screen.getByRole("button", { name: /Overdue, not submitted · 5/ }));
    fireEvent.click(screen.getByRole("button", { name: /See who is missing/ }));
    expect(push).toHaveBeenCalledWith("/teach/classroom/c2/lessons/l3");
  });

  it("shows the 'showing N of M' note only when the list is longer than what was loaded", () => {
    renderWithProviders(
      <WorkInbox toGrade={{ rows: [q()], total: 7 }} returned={empty} attention={[]} />,
      { locale: "en" },
    );
    expect(screen.getByText(/Showing the 1 oldest of 7 items/)).toBeInTheDocument();
  });

  it("shows one calm empty state when there is nothing at all", () => {
    renderWithProviders(<WorkInbox toGrade={empty} returned={empty} attention={[]} />, {
      locale: "en",
    });
    expect(screen.getByText("Nothing to do right now.")).toBeInTheDocument();
  });
});
```
Ghi chú: `getByLabelText("6")` giả định `ModernPanel` đặt `count` kèm `aria-label`. **Mở `src/components/ModernPanel/index.tsx` (dòng 70+) xem `count` render thế nào** và đổi truy vấn cho khớp (vd. `getByText("6")`) — giữ nguyên ý định: số = 6; và test thứ hai: không có số nào khi 0 (`count={required || undefined}`).

Run: `npx vitest run src/app/teach/classroom/components/WorkInbox.test.tsx`
Expected: FAIL (file chưa có).

- [ ] **Step 3: Viết `WorkInbox.tsx`**

```tsx
"use client";

import { Box, Stack } from "@mui/material";
import { useState } from "react";
import { CheckCircleIcon } from "@/components/icons";
import ModernChip from "@/components/ModernChip";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
import AttentionItemRow, { type AttentionRow } from "./AttentionItemRow";
import QueueItemRow, { type QueueRow } from "./QueueItemRow";

export type InboxFilter = "toGrade" | "returned" | "overdue" | "integrity";

export interface WorkInboxProps {
  toGrade: { rows: QueueRow[]; total: number };
  returned: { rows: QueueRow[]; total: number };
  attention: AttentionRow[];
}

/**
 * Số việc BẮT BUỘC = bài chờ chấm + cảnh báo liêm chính.
 *
 * Cố ý KHÔNG cộng "trả lại" (đang đợi học sinh nộp lại) và "quá hạn chưa nộp": mục
 * quá hạn không bao giờ tự biến mất (`Submission` không có "đã bỏ qua"), cộng vào thì
 * con số này không bao giờ về 0 và giáo viên thôi tin nó (xem ghi chú ở AttentionPanel cũ).
 */
export function requiredWorkCount(toGradeTotal: number, integrity: number): number {
  return toGradeTotal + integrity;
}

const sumCount = (items: AttentionRow[]) => items.reduce((s, i) => s + i.count, 0);

/** Thứ tự HIỂN THỊ chip. */
const CHIP_ORDER: InboxFilter[] = ["toGrade", "returned", "overdue", "integrity"];
/** Thứ tự chọn mặc định: gấp nhất trước. */
const DEFAULT_ORDER: InboxFilter[] = ["toGrade", "integrity", "returned", "overdue"];

const CHIP_LABEL_KEY: Record<InboxFilter, string> = {
  toGrade: "teach.hub.stats.toGrade",
  returned: "teach.hub.stats.returned",
  overdue: "teach.hub.stats.overdue",
  integrity: "teach.hub.stats.integrity",
};

const CHIP_TONE: Record<InboxFilter, "info" | "warning" | "error"> = {
  toGrade: "info",
  returned: "warning",
  overdue: "warning",
  integrity: "error",
};

/**
 * Hộp thư "Việc cần làm" của trang tổng: một danh sách duy nhất thay cho hai panel
 * "Cần chấm" + "Cần chú ý". Chip lọc theo loại việc; màu đỏ chỉ dành cho liêm chính.
 */
export default function WorkInbox({ toGrade, returned, attention }: WorkInboxProps) {
  const { t } = useTranslation();

  const integrityRows = attention.filter((a) => a.kind === "INTEGRITY");
  const overdueRows = attention.filter((a) => a.kind === "OVERDUE");
  const counts: Record<InboxFilter, number> = {
    toGrade: toGrade.total,
    returned: returned.total,
    overdue: sumCount(overdueRows),
    integrity: sumCount(integrityRows),
  };

  const [filter, setFilter] = useState<InboxFilter>(
    () => DEFAULT_ORDER.find((k) => counts[k] > 0) ?? "toGrade",
  );

  const required = requiredWorkCount(counts.toGrade, counts.integrity);
  const allEmpty = CHIP_ORDER.every((k) => counts[k] === 0);

  const queue = filter === "toGrade" ? toGrade : filter === "returned" ? returned : null;
  const rows =
    queue != null
      ? queue.rows.map((r) => <QueueItemRow key={r.submissionId} row={r} />)
      : (filter === "integrity" ? integrityRows : overdueRows).map((r) => (
          <AttentionItemRow key={`${r.kind}-${r.lessonId}`} row={r} />
        ));

  return (
    <ModernPanel
      title={t("teach.hub.inbox.title")}
      count={required || undefined}
      toolbar={
        <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap" }}>
          {CHIP_ORDER.map((k) => (
            <ModernChip
              key={k}
              size="small"
              tone={filter === k ? CHIP_TONE[k] : "neutral"}
              label={t("teach.hub.inbox.chip", { label: t(CHIP_LABEL_KEY[k]), count: counts[k] })}
              aria-pressed={filter === k}
              onClick={() => setFilter(k)}
              sx={{ cursor: "pointer" }}
            />
          ))}
        </Stack>
      }
      action={
        filter === "overdue" ? (
          <ModernChip tone="neutral" size="small" label={t("teach.hub.attention.notRequired")} />
        ) : undefined
      }
      bodyPadding={allEmpty || rows.length === 0}
    >
      {allEmpty ? (
        <ModernEmptyState
          icon={<CheckCircleIcon size={32} />}
          description={t("teach.hub.inbox.empty")}
        />
      ) : rows.length === 0 ? (
        <ModernEmptyState
          icon={<CheckCircleIcon size={32} />}
          description={t("teach.hub.inbox.emptyFiltered")}
        />
      ) : (
        <>
          {rows}
          {queue && queue.total > queue.rows.length ? (
            <Box
              sx={{
                display: "flex",
                justifyContent: "flex-end",
                px: { xs: 2, sm: 2.5 },
                py: 1.25,
                borderTop: "1px solid",
                borderColor: "divider",
                fontSize: "0.8125rem",
                color: "text.secondary",
              }}
            >
              {t("teach.hub.queue.viewAll", { shown: queue.rows.length, count: queue.total })}
            </Box>
          ) : null}
        </>
      )}
    </ModernPanel>
  );
}
```
Lưu ý: nếu `ModernChip` không chuyển tiếp `aria-pressed` xuống phần tử gốc, mở `src/components/ModernChip` và thêm chuyển tiếp `...rest` tối thiểu (hỏi owner trước vì là component dùng chung); nếu không thể, bỏ `aria-pressed` và đổi assertion sang kiểm màu qua `data-`… **Ưu tiên kiểm `ModernChip` trước khi viết** (`Read src/components/ModernChip/index.tsx`).

- [ ] **Step 4: Xanh + đột biến**

Đột biến 1: đổi `requiredWorkCount` thành `toGradeTotal + integrity + overdue` ⇒ test "badge reaches zero" đỏ. Đột biến 2: đổi `DEFAULT_ORDER` thành `["toGrade","returned","integrity","overdue"]` ⇒ test "opens on integrity" đỏ. Hoàn lại cả hai.
Run: `npx vitest run src/app/teach/classroom/components/WorkInbox.test.tsx` ; `npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/teach/classroom/components/WorkInbox.tsx src/app/teach/classroom/components/WorkInbox.test.tsx src/i18n/messages/en.ts src/i18n/messages/vi.ts
git branch --show-current
git add src/app/teach/classroom/components/WorkInbox.tsx src/app/teach/classroom/components/WorkInbox.test.tsx src/i18n/messages/en.ts src/i18n/messages/vi.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(classroom): WorkInbox gộp chờ chấm + cần chú ý; số bắt buộc không cộng quá hạn"
```

---

### Task 10: Trang tổng dùng `CourseTable` + `WorkInbox` + `HubScopeNotice`

**Files:**
- Create: `src/app/teach/classroom/components/HubScopeNotice.tsx` (+ `.test.tsx`)
- Modify: `src/app/teach/classroom/page.tsx`
- Modify: `en.ts`, `vi.ts` (`teach.hub.scope.*`)

**Interfaces:**
- Consumes: `CourseTable` (Task 8), `WorkInbox` (Task 9), `getGradingQueue({status})` (Task 2).
- Produces: `HubScopeNotice({ courseTitle: string })`.

- [ ] **Step 1: i18n**

`en.ts` `hub`: `scope: { filtered: "Showing only: {course}", clear: "Show all classes" },`
`vi.ts`: `scope: { filtered: "Đang lọc theo: {course}", clear: "Xem tất cả lớp" },`

- [ ] **Step 2: Test đỏ cho `HubScopeNotice`**

```tsx
// HubScopeNotice.test.tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../../../test/render";
import HubScopeNotice from "./HubScopeNotice";

describe("HubScopeNotice", () => {
  it("names the filtered class and links back to the unfiltered hub", () => {
    renderWithProviders(<HubScopeNotice courseTitle="English A2" />, { locale: "en" });
    expect(screen.getByText("Showing only: English A2")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Show all classes" })).toHaveAttribute(
      "href",
      "/teach/classroom",
    );
  });
});
```
Run: expected FAIL. Tạo:

```tsx
"use client";

import { Stack, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import HubLinkButton from "./HubLinkButton";

/**
 * Hiện khi hub đang lọc theo `?course=` (link cũ từ redirect `/teach/students`). Bộ chọn
 * khóa đã bỏ khỏi UI, nên phải có chỗ NHÌN THẤY bộ lọc và gỡ nó — nếu không giáo viên bị
 * kẹt trong một view đã lọc mà không biết.
 */
export default function HubScopeNotice({ courseTitle }: { courseTitle: string }) {
  const { t } = useTranslation();
  return (
    <Stack direction="row" sx={{ alignItems: "center", gap: 1.5, flexWrap: "wrap", mb: 2 }}>
      <Typography variant="body2" color="text.secondary">
        {t("teach.hub.scope.filtered", { course: courseTitle })}
      </Typography>
      <HubLinkButton href="/teach/classroom" buttonVariant="ghost" size="small">
        {t("teach.hub.scope.clear")}
      </HubLinkButton>
    </Stack>
  );
}
```
Run: `npx vitest run src/app/teach/classroom/components/HubScopeNotice.test.tsx` → PASS.

- [ ] **Step 3: Viết lại `classroom/page.tsx`** (giữ nguyên `runtime`, `dynamic`, `generateMetadata`, doc comment đầu hàm; thay phần import và thân)

Imports còn lại: `Metadata`, `Stack`, `getCurrentUser`, `getCoursesProgressSummary`, `getAttentionItems/getGradingQueue/getGradingQueueCounts/getPendingCountByCourse/searchStudents/teacherCourseScope`, `getT`, `pageTitleFromKey`, `prisma`, `PageContainer`, `PageHeader`, `CourseTable`, `HubScopeNotice`, `StudentResults`, `StudentSearch`, `WorkInbox`, và `type QueueRow`. **Bỏ**: `StatStrip`, icons, `AttentionPanel`, `CourseFilter`, `CourseGrid`, `GradingQueue`.

Thân hàm từ `const [queue, counts, …]` trở xuống:

```tsx
  const [toGrade, returned, counts, allAttention, progress, pendingByCourse, students] =
    await Promise.all([
      getGradingQueue(user, { courseId, take: QUEUE_PREVIEW, status: "SUBMITTED" }),
      getGradingQueue(user, { courseId, take: QUEUE_PREVIEW, status: "RETURNED" }),
      getGradingQueueCounts(user, courseId),
      // Lấy KHÔNG lọc rồi lọc ở JS: bảng khóa vẫn cần cảnh báo của mọi khóa để gắn
      // chip, còn hộp thư chỉ hiện phần thuộc khóa đang lọc. Một lần quét.
      getAttentionItems(user),
      getCoursesProgressSummary(courseIds),
      getPendingCountByCourse(user),
      // Không gõ gì thì hàm trả mảng rỗng ngay, không chạm DB.
      searchStudents(user, { q: query, courseId }),
    ]);

  const attention = courseId ? allAttention.filter((a) => a.courseId === courseId) : allAttention;

  const alertsByCourse = new Map<string, number>();
  for (const a of allAttention) {
    if (a.kind !== "INTEGRITY") continue;
    alertsByCourse.set(a.courseId, (alertsByCourse.get(a.courseId) ?? 0) + a.count);
  }

  const totalStudents = [...progress.values()].reduce((s, p) => s + p.students, 0);
  const scopedTitle = courseId ? courses.find((c) => c.id === courseId)?.title : undefined;

  const toQueueRow = (q: (typeof toGrade)[number]): QueueRow => ({
    submissionId: q.submissionId,
    status: q.status,
    submittedAt: q.submittedAt.toISOString(),
    student: { id: q.student.id, name: q.student.name, image: q.student.image },
    lessonId: q.lessonId,
    lessonTitle: q.lessonTitle,
    courseId: q.courseId,
    courseTitle: q.courseTitle,
    questionCount: q.questionCount,
    attachmentCount: q.attachmentCount,
  });

  return (
    <PageContainer tier="wide">
      <PageHeader
        eyebrow={t("teach.hub.eyebrow")}
        title={t("teach.hub.title")}
        subtitle={t("teach.hub.subtitle", { courses: courses.length, students: totalStudents })}
        action={<StudentSearch initialQuery={query} courseId={courseId} />}
      />

      {scopedTitle ? <HubScopeNotice courseTitle={scopedTitle} /> : null}

      <Stack spacing={2.5}>
        {/* Đang tra cứu thì kết quả lên đầu — đó là thứ giáo viên vừa hỏi. */}
        {query ? <StudentResults rows={students} query={query} /> : null}

        <CourseTable
          courses={courses.map((c) => ({
            id: c.id,
            title: c.title,
            isOwner: c.ownerId === user.id,
            students: progress.get(c.id)?.students ?? 0,
            avgPercent: progress.get(c.id)?.avgPercent ?? 0,
            pending: pendingByCourse.get(c.id) ?? 0,
            alerts: alertsByCourse.get(c.id) ?? 0,
          }))}
        />

        <WorkInbox
          toGrade={{ rows: toGrade.map(toQueueRow), total: counts.submitted }}
          returned={{ rows: returned.map(toQueueRow), total: counts.returned }}
          attention={attention.map((a) => ({
            kind: a.kind,
            courseId: a.courseId,
            courseTitle: a.courseTitle,
            lessonId: a.lessonId,
            lessonTitle: a.lessonTitle,
            count: a.count,
            totalStudents: a.totalStudents,
            dueAt: a.dueAt ? a.dueAt.toISOString() : null,
            awayCount: a.awayCount,
            copyCount: a.copyCount,
          }))}
        />
      </Stack>
    </PageContainer>
  );
```
(Xóa các biến `sum`, `StatStrip`… không còn dùng.)

- [ ] **Step 4: Kiểm tra**

Run: `npm run typecheck` ; `npm run lint -- src/app/teach/classroom/page.tsx` ; `npx vitest run src/app/teach/classroom`
Expected: sạch; test cũ `CourseGrid`/`CourseFilter` trong `HubPanels.test.tsx` vẫn xanh (file còn tồn tại, xóa ở Task 12).

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/teach/classroom/page.tsx src/app/teach/classroom/components/HubScopeNotice.tsx src/app/teach/classroom/components/HubScopeNotice.test.tsx src/i18n/messages/en.ts src/i18n/messages/vi.ts
git branch --show-current
git add src/app/teach/classroom/page.tsx src/app/teach/classroom/components/HubScopeNotice.tsx src/app/teach/classroom/components/HubScopeNotice.test.tsx src/i18n/messages/en.ts src/i18n/messages/vi.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(classroom): trang tổng — bảng khóa lên đầu, hộp thư Việc cần làm, thông báo lọc ?course="
```

---

### Task 11: Tổng quan khóa — "Hôm nay ở lớp này" + "Chỉ số lớp"

**Files:**
- Create: `src/app/teach/classroom/[courseId]/components/TodayPanel.tsx` (+ `.test.tsx`)
- Modify: `src/app/teach/classroom/[courseId]/page.tsx`
- Modify: `en.ts`, `vi.ts` (`teach.hub.overview.*`)

**Interfaces:**
- Produces:
```ts
TodayPanel({ toGrade: number; behind: number; gradeHref: string; behindHref: string })
ClassMetricsPanel({ avgProgress: number; avgScore: number | null })  // cùng file
```

- [ ] **Step 1: i18n**

`en.ts` `hub.overview`:
```ts
        today: "Today in this class",
        todayGrade: "{count} submissions are waiting to be graded",
        todayGradeCta: "Grade now",
        todayBehind: "{count} learners are falling behind",
        todayBehindCta: "See learners",
        todayClear: "Nothing is pending in this class.",
        metrics: "Class numbers",
```
`vi.ts`:
```ts
        today: "Hôm nay ở lớp này",
        todayGrade: "{count} bài đang chờ chấm",
        todayGradeCta: "Chấm ngay",
        todayBehind: "{count} học sinh đang tụt lại",
        todayBehindCta: "Xem danh sách",
        todayClear: "Lớp này không có việc tồn đọng.",
        metrics: "Chỉ số lớp",
```

- [ ] **Step 2: Test đỏ**

```tsx
// TodayPanel.test.tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../../../../test/render";
import TodayPanel, { ClassMetricsPanel } from "./TodayPanel";

describe("TodayPanel", () => {
  it("shows a row with a link for each kind of work that exists", () => {
    renderWithProviders(
      <TodayPanel toGrade={3} behind={4} gradeHref="/g?filter=need-grading" behindHref="/s?filter=behind" />,
      { locale: "en" },
    );
    expect(screen.getByText("3 submissions are waiting to be graded")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Grade now" })).toHaveAttribute("href", "/g?filter=need-grading");
    expect(screen.getByText("4 learners are falling behind")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See learners" })).toHaveAttribute("href", "/s?filter=behind");
  });

  it("hides a row whose count is zero", () => {
    renderWithProviders(<TodayPanel toGrade={0} behind={2} gradeHref="/g" behindHref="/s" />, {
      locale: "en",
    });
    expect(screen.queryByText(/waiting to be graded/)).not.toBeInTheDocument();
    expect(screen.getByText("2 learners are falling behind")).toBeInTheDocument();
  });

  it("says so when there is nothing to do", () => {
    renderWithProviders(<TodayPanel toGrade={0} behind={0} gradeHref="/g" behindHref="/s" />, {
      locale: "en",
    });
    expect(screen.getByText("Nothing is pending in this class.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("ClassMetricsPanel", () => {
  it("shows an em dash when no score exists yet", () => {
    renderWithProviders(<ClassMetricsPanel avgProgress={64} avgScore={null} />, { locale: "en" });
    expect(screen.getByText("64%")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
  });
  it("shows the average score as a percent", () => {
    renderWithProviders(<ClassMetricsPanel avgProgress={10} avgScore={78} />, { locale: "en" });
    expect(screen.getByText("78%")).toBeInTheDocument();
  });
});
```
Run: expected FAIL.

- [ ] **Step 3: Tạo `TodayPanel.tsx`**

```tsx
"use client";

import { Box, Stack, Typography } from "@mui/material";
import { CheckCircleIcon } from "@/components/icons";
import ModernPanel from "@/components/ModernPanel";
import { useTranslation } from "@/contexts/LocaleContext";
import HubLinkButton from "../../components/HubLinkButton";

/**
 * "Hôm nay ở lớp này": tối đa hai dòng việc, mỗi dòng đúng một nút đi tới danh sách
 * đã lọc. Thay 4 ô số liệu tô màu — "chờ chấm" là việc thường ngày, không phải lỗi.
 */
export default function TodayPanel({
  toGrade,
  behind,
  gradeHref,
  behindHref,
}: {
  toGrade: number;
  behind: number;
  gradeHref: string;
  behindHref: string;
}) {
  const { t } = useTranslation();
  const rows = [
    toGrade > 0
      ? {
          key: "grade",
          text: t("teach.hub.overview.todayGrade", { count: toGrade }),
          cta: t("teach.hub.overview.todayGradeCta"),
          href: gradeHref,
          primary: true,
        }
      : null,
    behind > 0
      ? {
          key: "behind",
          text: t("teach.hub.overview.todayBehind", { count: behind }),
          cta: t("teach.hub.overview.todayBehindCta"),
          href: behindHref,
          primary: false,
        }
      : null,
  ].filter((r): r is NonNullable<typeof r> => r != null);

  return (
    <ModernPanel title={t("teach.hub.overview.today")} bodyPadding={rows.length === 0} sx={{ mb: 2 }}>
      {rows.length === 0 ? (
        <Stack direction="row" sx={{ alignItems: "center", gap: 1.25, color: "text.secondary" }}>
          <CheckCircleIcon size={20} />
          <Typography variant="body2">{t("teach.hub.overview.todayClear")}</Typography>
        </Stack>
      ) : (
        rows.map((r) => (
          <Box
            key={r.key}
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 2,
              px: { xs: 2, sm: 2.5 },
              py: 1.5,
              borderBottom: "1px solid",
              borderColor: "divider",
              "&:last-of-type": { borderBottom: 0 },
            }}
          >
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {r.text}
            </Typography>
            <HubLinkButton href={r.href} buttonVariant={r.primary ? "primary" : "secondary"} size="small">
              {r.cta}
            </HubLinkButton>
          </Box>
        ))
      )}
    </ModernPanel>
  );
}

/** "Chỉ số lớp": hai con số nền trung tính, không icon màu. */
export function ClassMetricsPanel({
  avgProgress,
  avgScore,
}: {
  avgProgress: number;
  avgScore: number | null;
}) {
  const { t } = useTranslation();
  const items = [
    { label: t("teach.hub.overview.avgProgress"), value: `${avgProgress}%` },
    { label: t("teach.hub.overview.avgScore"), value: avgScore != null ? `${avgScore}%` : "—" },
  ];
  return (
    <ModernPanel title={t("teach.hub.overview.metrics")}>
      <Stack spacing={1}>
        {items.map((i) => (
          <Stack key={i.label} direction="row" sx={{ justifyContent: "space-between" }}>
            <Typography variant="body2" color="text.secondary">
              {i.label}
            </Typography>
            <Typography variant="body2" sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
              {i.value}
            </Typography>
          </Stack>
        ))}
      </Stack>
    </ModernPanel>
  );
}
```

- [ ] **Step 4: Nối `[courseId]/page.tsx`**

Bỏ import `StatStrip, { Stat }` và bốn icon (`ChartBarIcon`, `ClipboardCheckIcon`, `GradeIcon`, `SproutIcon`); thêm `import TodayPanel, { ClassMetricsPanel } from "./components/TodayPanel";`. Trước `return`, thêm:
```ts
  const tabLink = (tab: "lessons" | "students", filter: string) => {
    const p = new URLSearchParams({ filter });
    if (activeClass) p.set("class", activeClass.id);
    return `/teach/classroom/${courseId}/${tab}?${p.toString()}`;
  };
```
Thay khối `<StatStrip>…</StatStrip>` bằng
```tsx
      <TodayPanel
        toGrade={counts.total}
        behind={behind.length}
        gradeHref={tabLink("lessons", "need-grading")}
        behindHref={tabLink("students", "behind")}
      />
```
và trong cột phải (`<Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>`), thêm **đầu tiên**: `<ClassMetricsPanel avgProgress={avgProgress} avgScore={avgScore} />`.
Lưu ý (rủi ro đã thấy, giữ nguyên hành vi cũ): `counts.total` là số **toàn khóa** (`getGradingQueueCounts(user, courseId)` không nhận `classId`), giống ô "Cần chấm" cũ; không sửa trong plan này.

- [ ] **Step 5: Xanh + đột biến** (đổi `toGrade > 0` thành `toGrade >= 0` ⇒ test "hides a row" đỏ; hoàn lại)

Run: `npx vitest run "src/app/teach/classroom/[courseId]/components/TodayPanel.test.tsx"` ; `npm run typecheck` ; `npm run lint -- "src/app/teach/classroom/[courseId]/page.tsx"`
Expected: PASS, lint sạch (`avgProgress`/`avgScore` vẫn được dùng).

- [ ] **Step 6: Commit**

```bash
npx prettier --write "src/app/teach/classroom/[courseId]/page.tsx" "src/app/teach/classroom/[courseId]/components/TodayPanel.tsx" "src/app/teach/classroom/[courseId]/components/TodayPanel.test.tsx" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git branch --show-current
git add "src/app/teach/classroom/[courseId]/page.tsx" "src/app/teach/classroom/[courseId]/components/TodayPanel.tsx" "src/app/teach/classroom/[courseId]/components/TodayPanel.test.tsx" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(classroom): Tổng quan khóa — 'Hôm nay ở lớp này' + 'Chỉ số lớp', bỏ 4 ô tô màu"
```

---

### Task 12: Dọn mã chết, Decision Log, kiểm toàn bộ, kiểm tay

**Files:**
- Delete: `components/CourseGrid.tsx`, `components/CourseFilter.tsx`, `components/AttentionPanel.tsx`
- Modify: `components/HubPanels.test.tsx` (bỏ các `describe` của ba component bị xóa)
- Modify: `en.ts`, `vi.ts` (xóa khóa mồ côi)
- Modify: `docs/changelogs.html` (thêm `D-417`)
- Memory: ghi cuối phiên

- [ ] **Step 1: Xác nhận không còn nơi nào dùng**

Run: `grep -rn "CourseGrid\|CourseFilter\|AttentionPanel" src --include=*.ts --include=*.tsx` (dùng công cụ Grep)
Expected: chỉ còn chính các file định nghĩa và `HubPanels.test.tsx`. Nếu có nơi khác ⇒ dừng, đánh giá lại (không xóa).

- [ ] **Step 2: Xóa file và test cũ**

Xóa 3 file. Trong `HubPanels.test.tsx` bỏ import `AttentionPanel`, `CourseFilter`, `CourseGrid` và ba khối `describe("AttentionPanel")`, `describe("CourseFilter")`, `describe("CourseGrid")`. (Hành vi điều hướng INTEGRITY/OVERDUE đã được `WorkInbox.test.tsx` phủ; chip/empty/co-teacher đã được `CourseTable.test.tsx` phủ — **không** có hành vi nào mất bảo vệ.) Giữ `HubRow`, `GradingQueue`, `HubLinkButton`.

- [ ] **Step 3: Xóa khóa i18n mồ côi**

Với mỗi khóa dưới đây chạy Grep trong `src` (bỏ `en.ts`/`vi.ts`); chỉ xóa ở **cả hai** file khi không còn nơi dùng: `teach.hub.filterByCourse`, `teach.hub.allCourses`, `teach.hub.attention.title`, `teach.hub.attention.empty`, `teach.hub.courses.classProgress`, `teach.class.seatCount`.

- [ ] **Step 4: Cổng đầy đủ**

```bash
npx prettier --check src/app/teach/classroom src/lib/classroom-filters.ts src/lib/classroom-filters.test.ts src/lib/teacher-hub.ts src/i18n/messages/en.ts src/i18n/messages/vi.ts
npm run lint
npm run typecheck
npx vitest run src/app/teach src/lib/classroom-filters.test.ts src/lib/teacher-hub.test.ts
npm run test:new-files
npm run test:input-labels
npm run build
```
Expected: tất cả xanh. `prettier --check` có thể báo CRLF cũ — chỉ quan tâm file mình sửa (đã `--write`). Nếu `npm run build` lỗi do route cũ, xóa `.next` rồi build lại (CLAUDE.md).

- [ ] **Step 5: Kiểm tay bằng trình duyệt thật (skill `verify`)**

Chạy skill `verify`: đăng nhập giáo viên và đo trên app thật:
1. `/teach/classroom`: bảng khóa nằm trên cùng; chụp màn hình; đo `getBoundingClientRect().top` của bảng khóa và của hộp thư (bảng khóa < hộp thư); đếm số khóa nhìn thấy không cần cuộn ở 1080p (≥ 4 nếu có đủ khóa).
2. Bấm chip "chờ chấm" trên một dòng ⇒ URL `…/lessons?filter=need-grading`, bảng chỉ còn bài có chờ chấm.
3. Vào một khóa: thanh lớp một hàng; `⋯` có Sửa/Kết thúc (+ Xóa khi lớp rỗng); chuyển sang lớp OPEN ⇒ không có `⋯`.
4. Tab Học sinh: bảng ở trên cùng; "Thêm học sinh" mở dialog 3 phân đoạn; lớp OPEN ⇒ không có nút.
5. Tổng quan: bấm "Xem danh sách" ⇒ `…/students?filter=behind` và bảng đã lọc "Đang tụt lại".
6. `/teach/classroom?course=<id>` ⇒ thấy "Đang lọc theo: …" và nút "Xem tất cả lớp".
Dán SỐ ĐO thật vào Decision Log (không viết "đã kiểm, ổn"). Nếu không có dữ liệu đủ (0 bài chờ chấm…), nói rõ phần nào chưa kiểm được. Không cần `test:layout` (không đụng file chịu lực).

- [ ] **Step 6: Decision Log `D-417`**

Đọc ~20 dòng cuối `docs/changelogs.html` để lấy ID kế tiếp (kỳ vọng D-416 là cuối), rồi `Edit` đuôi `];` thêm:
```js
,{ "id":"D-417", "date":"2026-10-08", "decision":"**Thiết kế lại UX khu Quản lý lớp học.** Trang tổng: bảng khóa (`CourseTable`) lên đầu, hộp thư `WorkInbox` gộp Chờ chấm + Cần chú ý, bỏ `StatStrip` 4 ô tô màu. Khóa: `ClassBar` thành một hàng mỏng, Sửa/Kết thúc/Xóa vào menu ⋯. Tab Học sinh: ba panel thêm người gộp vào `AddStudentsDialog`. Mọi con số dẫn tới danh sách đã lọc qua `?filter=`.", "notes":"**Quy tắc đếm:** số việc bắt buộc = chờ chấm + cảnh báo gian lận; KHÔNG cộng 'trả lại' và 'quá hạn' (mục quá hạn không bao giờ tự hết). **Lệch spec đã quyết:** giữ `?course=` phía server (redirect `/teach/students` còn dùng) + `HubScopeNotice` để bộ lọc không bị ẩn; chip mặc định của hộp thư chọn theo độ gấp (Chờ chấm → Gian lận → Trả lại → Quá hạn). `getGradingQueue` nhận `status`; `BEHIND_PERCENT` gom về `src/lib/classroom-filters.ts`. **Còn nợ:** số 'chờ chấm' ở Tổng quan là toàn khóa (`getGradingQueueCounts` không nhận classId). Số đo kiểm tay: <DÁN SỐ ĐO Ở BƯỚC 5>. Spec: `docs/superpowers/specs/2026-10-08-classroom-ux-redesign-design.md`.", "tags":["UX","Teacher","Classroom"] }
```
Sau khi thêm, **eval lại mảng** theo ghi chú memory (append xong phải `eval` lại `DECISIONS[]` để chắc cú pháp): mở file bằng `node -e` đọc đoạn mảng và `eval` thử, hoặc `Read` 5 dòng cuối kiểm dấu phẩy/ngoặc.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/app/teach/classroom/components/HubPanels.test.tsx
git branch --show-current
git add -A src/app/teach/classroom src/i18n/messages/en.ts src/i18n/messages/vi.ts docs/changelogs.html
git status --short
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "chore(classroom): dọn CourseGrid/CourseFilter/AttentionPanel, ghi D-417"
```
Kiểm `git status --short` trống trước khi báo xong.

- [ ] **Step 8: Memory cuối phiên** (CLAUDE.md "Session close-out")

Ghi một file memory dự án (thư mục memory của repo) tóm tắt: nhánh `feat/classroom-ux-redesign`, D-417, chưa merge/chưa tag; nợ "toàn khóa vs theo lớp"; bẫy: `Menu`/component lồng trong render làm remount (đã tránh bằng biến `body`). Thêm một dòng vào `MEMORY.md`. Nếu không ghi được ngoài repo ⇒ nói thẳng trong tin nhắn cuối kèm nội dung.

- [ ] **Step 9: Review (owner chuyển model)**

Báo owner: thi hành xong, nhờ chuyển sang Opus (`/model opus`) để review `git diff master...HEAD` với 4 vai (Tech Lead/SA, PM, BA, QA) theo D-409. Không tự merge.

---

## Self-Review (đã chạy)

**Spec coverage:** §3.1 bảng khóa → T8, T10 · §3.2 hộp thư + quy tắc đếm → T2, T9, T10 · §4.1 Tổng quan → T11 · §4.2 ClassBar → T5 · §5 Học sinh (dialog, `embedded`, `behind`, `BEHIND_PERCENT` chung) → T1, T3, T6 · §6 bản đồ liên kết → T3, T4, T8, T11 · §7 vai (co-teacher chip T8; gate owner-tier giữ code cũ, T6 test FEATURE_LOCKED; OPEN/ENDED T5, T12.5) · §8 test/i18n/Decision Log → mỗi task + T12 · §9 mockup lệch → không cần code · §10 thứ tự → T1…T12. Hai chỗ lệch spec đã nêu ở đầu plan và sẽ vào D-417.

**Placeholder scan:** hai chỗ có "giữ nguyên ý định assertion / khớp DOM thật" (T6 Step 4 nhãn email/checkbox; T9 `getByLabelText("6")`; T8 `getByText("28")`) — đây là điều chỉnh truy vấn theo DOM thật, kèm chỉ dẫn mở file nào; không phải TODO về hành vi. Ô `<DÁN SỐ ĐO Ở BƯỚC 5>` trong D-417 là chỗ điền bắt buộc sau bước đo.

**Type consistency:** `QueueRow`/`AttentionRow` định nghĩa ở T7, import ở T9/T10; `CourseCardRow` ở T8, dùng T10; `initialProgressFilter` (T3) ↔ `rosterFilterFromQuery` (T1); `initialFilter` (T4) ↔ `lessonFilterFromQuery` (T1); `getGradingQueue({status})` (T2) ↔ T10; `AddStudentsDialog` props (T6) khớp page; `TodayPanel` props (T11) khớp page.
