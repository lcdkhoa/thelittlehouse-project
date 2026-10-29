# Lớp học pha 3 — Đợt 2: Lịch + mật khẩu riêng theo lớp — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: `superpowers:executing-plans` (Inline Execution — repo
> CẤM subagent, xem `CLAUDE.md` › Conventions). Implement bằng **Sonnet mới nhất, effort medium**
> (D-409); review toàn nhánh bằng **Opus mới nhất, đủ 4 vai** trước khi merge. Steps dùng checkbox (`- [ ]`).

**Goal:** Mỗi lớp `MANAGED` đặt được ngày mở/đóng (chương, nhóm, bài), hạn nộp bài tập và mật khẩu riêng; mốc chưa đặt
riêng thì kế thừa khoá; có nút dời toàn bộ lịch N ngày.

**Architecture:** Bảng `ClassScheduleOverride` (một hàng / lớp / mục, cờ `*Set` ba trạng thái). Lõi thuần
`class-schedule-core.ts` áp ghi đè; `lessonLockTiers` **bắt buộc** nhận map ghi đè nên mọi chỗ tính khoá phải sửa mới
biên dịch được. Học sinh nhận ghi đè của lớp em đang ghi danh; nhân sự, khách, học sinh tự do nhận lịch khoá.

**Tech Stack:** Next.js 16 App Router, Prisma 7 (schema `littlehouse`), MUI 9, zod 4, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-10-29-class-phase3-multi-class-schedule-design.md` §4 (đợt 2), §5 (ma trận vai), §6.

## Global Constraints

- **Điều kiện bắt đầu:** đợt 1 (`2026-10-29-class-phase3-part1-multi-class.md`) đã merge vào `master`. Chưa merge ⇒ DỪNG.
- Nhánh mới: `git checkout -b feat/class-phase3-schedule master`. Trước mỗi commit chạy `git branch --show-current`; đứng
  trên `master` hoặc `deploy/*` ⇒ DỪNG.
- Commit: `git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit …`, **không** trailer `Co-Authored-By`.
- Comment trong code: **tiếng Anh**. Prettier **chỉ** file vừa sửa; **không** `npm run format`.
- i18n vi + en cho mọi key mới; `npm run test:i18n` xanh. Server trả **key i18n** trong lỗi zod (luật form 3 tầng).
- Test theo hành vi, đủ vai (D-213). ~70% coverage code mới. Không hạ `coverage-baseline.json` / floor.
- **Không sửa** `PlayerRail.tsx`, `LessonPane.tsx` (file chịu lực layout, D-393). Buộc phải sửa ⇒ `npm run test:layout` + dán số đo.
- Nhân sự (owner / co-teacher ACCEPTED / admin) **không bao giờ** nhận ghi đè; mô phỏng học sinh dùng lịch khoá.
- Cổng gói: chỉ **bật** khoá (đặt ngày/mật khẩu mới so với giá trị lớp đang thấy) mới gác `module_access_lock` trên
  tier **chủ khoá**; "Theo khoá" / "Bỏ" không bao giờ gác. Hạn nộp không gác.
- Migration viết tay, áp bằng `npm run db:migrate:deploy` **trước khi đánh tag** (D-412).
- Sau mỗi task: tự soi hành vi ẩn + edge case + đủ 4 vai, nói ra rủi ro trong tin nhắn checkpoint.

## File map

| File | Việc |
| ---- | ---- |
| `prisma/schema.prisma` + `prisma/migrations/20261029200000_class_schedule_override/` | bảng `class_schedule_overrides` |
| `src/lib/class-schedule-core.ts` (mới) | kiểu + hàm thuần: `collectOverrides`, `applyLockOverride`, `resolveDueAt`, `shiftDate`, `planShift` |
| `src/lib/class-schedule.ts` (mới) | nạp ghi đè cho người xem / cho lớp / cho một mục |
| `src/lib/class-schedule-write.ts` (mới) | `getClassScheduleTree`, `setClassOverride`, `shiftClassSchedule` |
| `src/lib/module-gating.ts` | `lessonLockTiers(input, overrides)` |
| `src/lib/course-access.ts` | `getLessonGate` nạp ghi đè lồng trong truy vấn; trả `lessonOverride` |
| `src/utils/get-course-player.ts`, `src/utils/get-course.ts` | áp ghi đè cho người xem |
| `src/app/api/modules/[id]/route.ts`, `src/app/api/courses/[id]/attachments/route.ts`, `src/app/api/courses/[id]/guest-progress/route.ts` | áp ghi đè |
| `src/lib/access-unlock.ts` | so mật khẩu của lớp |
| `src/app/api/lessons/[id]/submissions/route.ts`, `src/app/api/lessons/[id]/assignment/route.ts` | hạn nộp theo lớp |
| `src/lib/teacher-hub.ts` | thống kê / quá hạn / chi tiết học sinh theo lớp |
| `src/lib/owner-transfer.ts` | preflight đếm cả ghi đè |
| `src/lib/validation.ts` | `classOverrideSchema`, `classScheduleShiftSchema` |
| `src/app/api/classes/[id]/schedule/**` (mới) | GET cây, PUT ghi đè, POST dời |
| `src/app/teach/classroom/[courseId]/schedule/**` (mới) | trang + `ClassScheduleView` + `ClassOverrideDialog` |
| `src/app/teach/classroom/[courseId]/components/ClassroomTabs.tsx` | tab "Lịch lớp" |
| `src/i18n/messages/{vi,en}.ts` | key mới |

---

### Task 0: Mốc xuất phát

- [ ] **Step 1:** `git checkout master && git pull` (nếu có remote) rồi `git log --oneline -5` — xác nhận có commit
  "feat(class): cho phép nhiều lớp MANAGED ACTIVE…" của đợt 1. Không có ⇒ DỪNG.
- [ ] **Step 2:** `git checkout -b feat/class-phase3-schedule master` rồi `git branch --show-current`.
- [ ] **Step 3:** Mốc test:

```bash
npx vitest run src/lib/module-gating.test.ts src/lib/course-access.test.ts src/lib/access-unlock.test.ts src/lib/teacher-hub.test.ts src/lib/owner-transfer.test.ts src/utils/get-course-player.test.ts src/utils "src/app/api/modules" "src/app/api/courses/[id]/attachments" "src/app/api/courses/[id]/guest-progress" "src/app/api/lessons/[id]/submissions" "src/app/api/lessons/[id]/assignment" "src/app/teach/classroom/[courseId]"
```

Expected: PASS. Ghi số đo vào checkpoint.

---

### Task 1: Schema + migration `ClassScheduleOverride`

**Files:**
- Modify: `prisma/schema.prisma` (`Class`, `Module`, `Section`, `Lesson` + model mới)
- Create: `prisma/migrations/20261029200000_class_schedule_override/migration.sql`

- [ ] **Step 1: Model mới** — thêm ngay sau `model ClassInvite { … }`:

```prisma
/// Lịch / mật khẩu riêng của MỘT lớp cho MỘT chương / nhóm / bài (pha 3, P3-2).
/// Đúng một trong moduleId / sectionId / lessonId khác null (CHECK ở DB + kiểm ở app).
/// Mỗi nhóm trường có cờ *Set: false = theo khoá; true + giá trị = lớp đặt riêng;
/// true + null = lớp BỎ mốc / mật khẩu đó dù khoá có.
model ClassScheduleOverride {
  id             String    @id @default(cuid())
  classId        String
  class          Class     @relation(fields: [classId], references: [id], onDelete: Cascade)
  moduleId       String?
  module         Module?   @relation(fields: [moduleId], references: [id], onDelete: Cascade)
  sectionId      String?
  section        Section?  @relation(fields: [sectionId], references: [id], onDelete: Cascade)
  lessonId       String?
  lesson         Lesson?   @relation(fields: [lessonId], references: [id], onDelete: Cascade)
  windowSet      Boolean   @default(false)
  availableFrom  DateTime?
  availableUntil DateTime?
  // Chỉ có nghĩa ở hàng lessonId (Assignment 1-1 với Lesson).
  dueSet         Boolean   @default(false)
  dueAt          DateTime?
  passwordSet    Boolean   @default(false)
  passwordHash   String?
  updatedById    String?
  createdAt      DateTime  @default(now())
  updatedAt      DateTime  @updatedAt

  @@unique([classId, moduleId])
  @@unique([classId, sectionId])
  @@unique([classId, lessonId])
  @@index([moduleId])
  @@index([sectionId])
  @@index([lessonId])
  @@map("class_schedule_overrides")
  @@schema("littlehouse")
}
```

Thêm field ngược:
- `model Class`: `scheduleOverrides ClassScheduleOverride[]`
- `model Module`, `model Section`, `model Lesson`: `classOverrides ClassScheduleOverride[]`

- [ ] **Step 2: Migration** — tạo `prisma/migrations/20261029200000_class_schedule_override/migration.sql`:

```sql
-- Lớp học pha 3, đợt 2: lịch + mật khẩu riêng theo lớp. Thuần cộng thêm.

CREATE TABLE "littlehouse"."class_schedule_overrides" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "moduleId" TEXT,
    "sectionId" TEXT,
    "lessonId" TEXT,
    "windowSet" BOOLEAN NOT NULL DEFAULT false,
    "availableFrom" TIMESTAMP(3),
    "availableUntil" TIMESTAMP(3),
    "dueSet" BOOLEAN NOT NULL DEFAULT false,
    "dueAt" TIMESTAMP(3),
    "passwordSet" BOOLEAN NOT NULL DEFAULT false,
    "passwordHash" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "class_schedule_overrides_pkey" PRIMARY KEY ("id"),
    -- Exactly one target per row; Prisma cannot declare this, so the DB enforces it.
    CONSTRAINT "class_schedule_overrides_one_target" CHECK (num_nonnulls("moduleId", "sectionId", "lessonId") = 1)
);

CREATE UNIQUE INDEX "class_schedule_overrides_classId_moduleId_key" ON "littlehouse"."class_schedule_overrides"("classId", "moduleId");
CREATE UNIQUE INDEX "class_schedule_overrides_classId_sectionId_key" ON "littlehouse"."class_schedule_overrides"("classId", "sectionId");
CREATE UNIQUE INDEX "class_schedule_overrides_classId_lessonId_key" ON "littlehouse"."class_schedule_overrides"("classId", "lessonId");
CREATE INDEX "class_schedule_overrides_moduleId_idx" ON "littlehouse"."class_schedule_overrides"("moduleId");
CREATE INDEX "class_schedule_overrides_sectionId_idx" ON "littlehouse"."class_schedule_overrides"("sectionId");
CREATE INDEX "class_schedule_overrides_lessonId_idx" ON "littlehouse"."class_schedule_overrides"("lessonId");

ALTER TABLE "littlehouse"."class_schedule_overrides" ADD CONSTRAINT "class_schedule_overrides_classId_fkey" FOREIGN KEY ("classId") REFERENCES "littlehouse"."classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."class_schedule_overrides" ADD CONSTRAINT "class_schedule_overrides_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "littlehouse"."modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."class_schedule_overrides" ADD CONSTRAINT "class_schedule_overrides_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "littlehouse"."sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."class_schedule_overrides" ADD CONSTRAINT "class_schedule_overrides_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "littlehouse"."lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

- [ ] **Step 3:** `npx prisma validate` rồi `npm run db:generate` ⇒ thành công. **Không** áp lên DB (Task 16).

- [ ] **Step 4: Commit**

```bash
git branch --show-current
git add prisma/schema.prisma prisma/migrations/20261029200000_class_schedule_override
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(db): bảng class_schedule_overrides (lớp học pha 3, đợt 2)"
```

---

### Task 2: Lõi thuần `class-schedule-core.ts`

**Files:**
- Create: `src/lib/class-schedule-core.ts`, `src/lib/class-schedule-core.test.ts`

**Interfaces — Produces:**

```ts
export interface ClassOverride { windowSet: boolean; availableFrom: Date | null; availableUntil: Date | null; dueSet: boolean; dueAt: Date | null; passwordSet: boolean; passwordHash: string | null }
export interface ClassOverrideRow extends ClassOverride { moduleId: string | null; sectionId: string | null; lessonId: string | null }
export type ClassOverrideMap = ReadonlyMap<string, ClassOverride>
export const NO_OVERRIDES: ClassOverrideMap
export const CLASS_OVERRIDE_SELECT  // Prisma select for ClassOverrideRow
export function collectOverrides(...lists: (readonly ClassOverrideRow[] | null | undefined)[]): ClassOverrideMap
export function applyLockOverride<T extends Lockable>(row: T, overrides: ClassOverrideMap): T
export function resolveDueAt(base: Date | null, override: ClassOverride | null | undefined): Date | null
export function shiftDate(date: Date, days: number): Date
export interface ShiftTarget { scope: "module" | "section" | "lesson"; id: string; availableFrom: Date | null; availableUntil: Date | null; dueAt: Date | null; currentFrom: Date | null; currentUntil: Date | null }
export interface ShiftWrite { scope: ShiftTarget["scope"]; id: string; window?: { availableFrom: Date | null; availableUntil: Date | null }; due?: Date }
export function planShift(targets: readonly ShiftTarget[], days: number): { writes: ShiftWrite[]; enablesLock: boolean }
```

- [ ] **Step 1: Viết test đỏ** — tạo `src/lib/class-schedule-core.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  applyLockOverride,
  collectOverrides,
  NO_OVERRIDES,
  planShift,
  resolveDueAt,
  shiftDate,
  type ClassOverrideRow,
} from "./class-schedule-core";

const D = (iso: string) => new Date(iso);
const row = (over: Partial<ClassOverrideRow>): ClassOverrideRow => ({
  moduleId: null,
  sectionId: null,
  lessonId: null,
  windowSet: false,
  availableFrom: null,
  availableUntil: null,
  dueSet: false,
  dueAt: null,
  passwordSet: false,
  passwordHash: null,
  ...over,
});

describe("collectOverrides", () => {
  it("keys rows by whichever target id is set and skips missing lists", () => {
    const map = collectOverrides(
      [row({ moduleId: "m1", windowSet: true })],
      undefined,
      null,
      [row({ lessonId: "l1", dueSet: true })],
    );
    expect([...map.keys()].sort()).toEqual(["l1", "m1"]);
  });
});

describe("applyLockOverride", () => {
  const base = { id: "m1", passwordHash: "h", availableFrom: D("2026-09-01"), availableUntil: null };

  it("no override ⇒ the same row object", () => {
    expect(applyLockOverride(base, NO_OVERRIDES)).toBe(base);
  });

  it("windowSet replaces BOTH dates, even with nulls (class drops the window)", () => {
    const map = collectOverrides([row({ moduleId: "m1", windowSet: true })]);
    expect(applyLockOverride(base, map)).toMatchObject({ availableFrom: null, availableUntil: null, passwordHash: "h" });
  });

  it("passwordSet with null hash removes the password for this class only", () => {
    const map = collectOverrides([row({ moduleId: "m1", passwordSet: true, passwordHash: null })]);
    expect(applyLockOverride(base, map)).toMatchObject({ passwordHash: null, availableFrom: D("2026-09-01") });
  });

  it("dueSet alone does not touch the lock columns", () => {
    const map = collectOverrides([row({ moduleId: "m1", dueSet: true, dueAt: D("2026-10-01") })]);
    expect(applyLockOverride(base, map)).toBe(base);
  });
});

describe("resolveDueAt", () => {
  it.each([
    ["no override ⇒ course", null, D("2026-10-01"), D("2026-10-01")],
    ["dueSet=false ⇒ course", row({ dueSet: false, dueAt: D("2026-11-01") }), D("2026-10-01"), D("2026-10-01")],
    ["class date", row({ dueSet: true, dueAt: D("2026-11-01") }), D("2026-10-01"), D("2026-11-01")],
    ["class drops the due date", row({ dueSet: true, dueAt: null }), D("2026-10-01"), null],
    ["class adds a due date the course lacks", row({ dueSet: true, dueAt: D("2026-11-01") }), null, D("2026-11-01")],
  ])("%s", (_label, override, base, expected) => {
    expect(resolveDueAt(base, override)).toEqual(expected);
  });
});

describe("shiftDate", () => {
  it("adds whole days of 24 h (Vietnam has no DST)", () => {
    expect(shiftDate(D("2026-09-15T01:00:00.000Z"), 30)).toEqual(D("2026-10-15T01:00:00.000Z"));
    expect(shiftDate(D("2026-09-15T01:00:00.000Z"), -15)).toEqual(D("2026-08-31T01:00:00.000Z"));
  });
});

describe("planShift", () => {
  const t = (over: Partial<Parameters<typeof planShift>[0][number]>) => ({
    scope: "module" as const,
    id: "m1",
    availableFrom: null,
    availableUntil: null,
    dueAt: null,
    currentFrom: null,
    currentUntil: null,
    ...over,
  });

  it("skips targets with no course date at all", () => {
    expect(planShift([t({})], 30).writes).toEqual([]);
  });

  it("shifts course dates (not the class's current ones) — repeating the same N gives the same result", () => {
    const target = t({
      availableFrom: D("2026-09-01"),
      currentFrom: D("2026-12-01"),
      currentUntil: null,
    });
    const once = planShift([target], 30).writes;
    expect(once).toEqual([
      { scope: "module", id: "m1", window: { availableFrom: D("2026-10-01"), availableUntil: null } },
    ]);
    expect(planShift([target], 30).writes).toEqual(once);
  });

  it("a lesson with only a due date gets only `due`", () => {
    const w = planShift([t({ scope: "lesson", id: "l1", dueAt: D("2026-09-10") })], 7).writes;
    expect(w).toEqual([{ scope: "lesson", id: "l1", due: D("2026-09-17") }]);
  });

  it("enablesLock when a date lands where the class currently sees none", () => {
    const res = planShift([t({ availableFrom: D("2026-09-01"), currentFrom: null })], 30);
    expect(res.enablesLock).toBe(true);
  });

  it("does not enable a lock when the class already sees a date there", () => {
    const res = planShift(
      [t({ availableFrom: D("2026-09-01"), currentFrom: D("2026-09-01") })],
      30,
    );
    expect(res.enablesLock).toBe(false);
  });
});
```

- [ ] **Step 2:** `npx vitest run src/lib/class-schedule-core.test.ts` ⇒ FAIL (module chưa có).

- [ ] **Step 3: Tạo `src/lib/class-schedule-core.ts`**

```ts
/**
 * Per-class schedule overrides (class phase 3, P3-2 / P3-3). Pure: no Prisma client
 * and no `server-only`, so server code and tests share it.
 *
 * Each field group carries its own `*Set` flag: false = follow the course; true with a
 * value = the class's own value; true with null = the class drops it.
 */

export interface ClassOverride {
  windowSet: boolean;
  availableFrom: Date | null;
  availableUntil: Date | null;
  dueSet: boolean;
  dueAt: Date | null;
  passwordSet: boolean;
  passwordHash: string | null;
}

export interface ClassOverrideRow extends ClassOverride {
  moduleId: string | null;
  sectionId: string | null;
  lessonId: string | null;
}

/** Overrides of ONE class keyed by module / section / lesson id (cuids never collide across tables). */
export type ClassOverrideMap = ReadonlyMap<string, ClassOverride>;

export const NO_OVERRIDES: ClassOverrideMap = new Map();

export const CLASS_OVERRIDE_SELECT = {
  moduleId: true,
  sectionId: true,
  lessonId: true,
  windowSet: true,
  availableFrom: true,
  availableUntil: true,
  dueSet: true,
  dueAt: true,
  passwordSet: true,
  passwordHash: true,
} as const;

/**
 * Accepts several lists because a nested select yields one list per tier, and a lesson
 * outside any section has no section list at all.
 */
export function collectOverrides(
  ...lists: (readonly ClassOverrideRow[] | null | undefined)[]
): ClassOverrideMap {
  const map = new Map<string, ClassOverride>();
  for (const list of lists) {
    for (const r of list ?? []) {
      const key = r.moduleId ?? r.sectionId ?? r.lessonId;
      if (key) map.set(key, r);
    }
  }
  return map;
}

interface Lockable {
  id: string;
  passwordHash?: string | null;
  availableFrom?: Date | null;
  availableUntil?: Date | null;
}

/** The row as the class sees it: window and password replaced where the class set its own. */
export function applyLockOverride<T extends Lockable>(row: T, overrides: ClassOverrideMap): T {
  const o = overrides.get(row.id);
  if (!o || (!o.windowSet && !o.passwordSet)) return row;
  return {
    ...row,
    ...(o.windowSet ? { availableFrom: o.availableFrom, availableUntil: o.availableUntil } : {}),
    ...(o.passwordSet ? { passwordHash: o.passwordHash } : {}),
  };
}

export function resolveDueAt(
  base: Date | null,
  override: ClassOverride | null | undefined,
): Date | null {
  return override?.dueSet ? override.dueAt : base;
}

const DAY_MS = 86_400_000;

/** Vietnam has no DST, so one day is always 24 h. */
export function shiftDate(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

export interface ShiftTarget {
  scope: "module" | "section" | "lesson";
  id: string;
  /** Course values — the shift is always computed from these. */
  availableFrom: Date | null;
  availableUntil: Date | null;
  /** Course due date; only a lesson that carries an assignment has one. */
  dueAt: Date | null;
  /** Window the class sees now (its override if set, else the course) — decides the plan gate. */
  currentFrom: Date | null;
  currentUntil: Date | null;
}

export interface ShiftWrite {
  scope: ShiftTarget["scope"];
  id: string;
  window?: { availableFrom: Date | null; availableUntil: Date | null };
  due?: Date;
}

/**
 * Class dates = course dates + `days`, for every target that has a course date.
 * Passwords and class-only dates are never touched (spec §4.5).
 */
export function planShift(
  targets: readonly ShiftTarget[],
  days: number,
): { writes: ShiftWrite[]; enablesLock: boolean } {
  const writes: ShiftWrite[] = [];
  let enablesLock = false;
  for (const t of targets) {
    const hasWindow = t.availableFrom != null || t.availableUntil != null;
    if (!hasWindow && t.dueAt == null) continue;
    const write: ShiftWrite = { scope: t.scope, id: t.id };
    if (hasWindow) {
      const availableFrom = t.availableFrom ? shiftDate(t.availableFrom, days) : null;
      const availableUntil = t.availableUntil ? shiftDate(t.availableUntil, days) : null;
      write.window = { availableFrom, availableUntil };
      if ((availableFrom && !t.currentFrom) || (availableUntil && !t.currentUntil)) {
        enablesLock = true;
      }
    }
    if (t.dueAt) write.due = shiftDate(t.dueAt, days);
    writes.push(write);
  }
  return { writes, enablesLock };
}
```

- [ ] **Step 4:** `npx vitest run src/lib/class-schedule-core.test.ts` ⇒ PASS.

- [ ] **Step 5: Prettier + commit**

```bash
npx prettier --write src/lib/class-schedule-core.ts src/lib/class-schedule-core.test.ts
git branch --show-current
git add src/lib/class-schedule-core.ts src/lib/class-schedule-core.test.ts
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(class-schedule): lõi thuần áp ghi đè lịch/mật khẩu theo lớp"
```

---

### Task 3: `lessonLockTiers` bắt buộc nhận ghi đè (cưỡng chế bằng biên dịch)

Task này **chỉ đổi chữ ký** và truyền `NO_OVERRIDES` ở mọi chỗ gọi — hành vi không đổi. Các task sau thay `NO_OVERRIDES`
bằng ghi đè thật từng chỗ một.

**Files:**
- Modify: `src/lib/module-gating.ts:99-110`
- Modify (mỗi chỗ thêm tham số thứ hai `NO_OVERRIDES`): `src/lib/course-access.ts:408`, `src/utils/get-course-player.ts:293`,
  `src/utils/get-course.ts:118`, `src/app/api/modules/[id]/route.ts:65`, `src/app/api/courses/[id]/attachments/route.ts:160`,
  `src/app/api/courses/[id]/guest-progress/route.ts:76`
- Test: `src/lib/module-gating.test.ts:101,186`

- [ ] **Step 1: Test đỏ** — trong `module-gating.test.ts`, sửa hai lời gọi hiện có thêm tham số thứ hai `NO_OVERRIDES`
  (import từ `./class-schedule-core`), rồi thêm:

```ts
describe("lessonLockTiers + class overrides (P3-2)", () => {
  it("applies a class override to every tier before the lock is computed", () => {
    const overrides = collectOverrides([
      {
        moduleId: "m1", sectionId: null, lessonId: null,
        windowSet: true, availableFrom: null, availableUntil: null,
        dueSet: false, dueAt: null, passwordSet: true, passwordHash: null,
      },
    ]);
    const tiers = lessonLockTiers(
      {
        module: { id: "m1", passwordHash: "h", availableFrom: new Date("2999-01-01"), availableUntil: null },
        section: null,
        lesson: { id: "l1" },
      },
      overrides,
    );
    expect(computeAccessLock({ tiers, unlockedIds: new Set(), isOwnerOrAdmin: false }).locked).toBe(false);
  });
});
```

(Import thêm `collectOverrides, NO_OVERRIDES` từ `./class-schedule-core` và `computeAccessLock` nếu file chưa import.)

- [ ] **Step 2:** `npx vitest run src/lib/module-gating.test.ts` ⇒ FAIL (tham số thứ hai bị bỏ qua ⇒ vẫn khoá).

- [ ] **Step 3: Sửa `module-gating.ts`**

Import: `import { applyLockOverride, type ClassOverrideMap } from "./class-schedule-core";`

```ts
/**
 * Các tầng chứa một bài, theo thứ tự NGOÀI → TRONG. Bài không thuộc nhóm có hai tầng.
 * `overrides` is REQUIRED on purpose: every caller must decide which class schedule
 * applies (pass `NO_OVERRIDES` for staff, guests and self-paced learners).
 */
export function lessonLockTiers(
  input: {
    module: { id: string } & LockColumns;
    section: ({ id: string } & LockColumns) | null;
    lesson: { id: string } & LockColumns;
  },
  overrides: ClassOverrideMap,
): LockTier[] {
  return [
    toTier("module", applyLockOverride(input.module, overrides)),
    ...(input.section ? [toTier("section", applyLockOverride(input.section, overrides))] : []),
    toTier("lesson", applyLockOverride(input.lesson, overrides)),
  ];
}
```

- [ ] **Step 4:** `npm run typecheck` ⇒ báo lỗi đúng ở 6 chỗ gọi đã liệt kê. Thêm `NO_OVERRIDES` (import từ
  `@/lib/class-schedule-core`) làm tham số thứ hai ở cả 6 chỗ. Chạy lại `npm run typecheck` ⇒ sạch.

- [ ] **Step 5:** `npx vitest run src/lib/module-gating.test.ts src/lib/course-access.test.ts src/utils "src/app/api/modules" "src/app/api/courses/[id]/attachments" "src/app/api/courses/[id]/guest-progress"` ⇒ PASS.

- [ ] **Step 6: Prettier + commit**

```bash
npx prettier --write src/lib/module-gating.ts src/lib/module-gating.test.ts src/lib/course-access.ts src/utils/get-course-player.ts src/utils/get-course.ts "src/app/api/modules/[id]/route.ts" "src/app/api/courses/[id]/attachments/route.ts" "src/app/api/courses/[id]/guest-progress/route.ts"
git branch --show-current
git add -u src
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "refactor(gating): lessonLockTiers bắt buộc nhận ghi đè lịch lớp"
```

---

### Task 4: Bộ nạp ghi đè `class-schedule.ts`

**Files:**
- Create: `src/lib/class-schedule.ts`, `src/lib/class-schedule.test.ts`

**Interfaces — Produces:**

```ts
export function viewerOverrideWhere(userId: string | null): { class: { kind: "MANAGED"; enrollments: { some: { userId: string } } } }
export async function loadViewerOverrides(userId: string | null, courseId: string, opts: { isStaff: boolean }): Promise<ClassOverrideMap>
export async function loadClassOverrides(classId: string): Promise<ClassOverrideMap>
export async function loadViewerTargetOverride(userId: string, scope: LockScope, targetId: string): Promise<ClassOverride | null>
```

- [ ] **Step 1: Test đỏ** — tạo `src/lib/class-schedule.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import {
  loadClassOverrides,
  loadViewerOverrides,
  loadViewerTargetOverride,
} from "./class-schedule";

const ov = {
  moduleId: "m1", sectionId: null, lessonId: null,
  windowSet: true, availableFrom: null, availableUntil: null,
  dueSet: false, dueAt: null, passwordSet: false, passwordHash: null,
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("loadViewerOverrides", () => {
  it("HỌC SINH: đọc ghi đè của lớp MANAGED em đang ghi danh trong đúng khoá", async () => {
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([ov]);
    const map = await loadViewerOverrides("u1", "c1", { isStaff: false });
    expect(map.get("m1")?.windowSet).toBe(true);
    expect(prismaMock.classScheduleOverride.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { class: { courseId: "c1", kind: "MANAGED", enrollments: { some: { userId: "u1" } } } },
      }),
    );
  });

  it.each([
    ["NHÂN SỰ (owner / co-teacher / admin)", "t1", true],
    ["KHÁCH (không đăng nhập)", null, false],
  ])("%s ⇒ lịch khoá, không truy vấn", async (_l, userId, isStaff) => {
    const map = await loadViewerOverrides(userId, "c1", { isStaff });
    expect(map.size).toBe(0);
    expect(prismaMock.classScheduleOverride.findMany).not.toHaveBeenCalled();
  });
});

describe("loadClassOverrides", () => {
  it("đọc mọi ghi đè của một lớp", async () => {
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([ov]);
    expect((await loadClassOverrides("clsA")).has("m1")).toBe(true);
    expect(prismaMock.classScheduleOverride.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { classId: "clsA" } }),
    );
  });
});

describe("loadViewerTargetOverride", () => {
  it.each([
    ["module", { moduleId: "t1" }],
    ["section", { sectionId: "t1" }],
    ["lesson", { lessonId: "t1" }],
  ] as const)("%s ⇒ lọc đúng cột đích + lớp của người xem", async (scope, column) => {
    prismaMock.classScheduleOverride.findFirst.mockResolvedValue(null);
    await loadViewerTargetOverride("u1", scope, "t1");
    expect(prismaMock.classScheduleOverride.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ...column, class: { kind: "MANAGED", enrollments: { some: { userId: "u1" } } } },
      }),
    );
  });
});
```

- [ ] **Step 2:** `npx vitest run src/lib/class-schedule.test.ts` ⇒ FAIL.

- [ ] **Step 3: Tạo `src/lib/class-schedule.ts`**

```ts
import "server-only";
import {
  CLASS_OVERRIDE_SELECT,
  collectOverrides,
  NO_OVERRIDES,
  type ClassOverride,
  type ClassOverrideMap,
} from "@/lib/class-schedule-core";
import type { LockScope } from "@/lib/module-gating";
import { prisma } from "@/lib/prisma";

/**
 * Override rows of the MANAGED class `userId` is enrolled in. A learner is in at most
 * one class per course (`Enrollment @@unique([userId, courseId])`), so this matches at
 * most one class once the target narrows it to a course.
 */
export function viewerOverrideWhere(userId: string | null) {
  return {
    class: { kind: "MANAGED" as const, enrollments: { some: { userId: userId ?? "" } } },
  };
}

/** Staff and guests always see the course schedule (spec §4.2). */
export async function loadViewerOverrides(
  userId: string | null,
  courseId: string,
  opts: { isStaff: boolean },
): Promise<ClassOverrideMap> {
  if (!userId || opts.isStaff) return NO_OVERRIDES;
  const rows = await prisma.classScheduleOverride.findMany({
    where: { class: { courseId, kind: "MANAGED", enrollments: { some: { userId } } } },
    select: CLASS_OVERRIDE_SELECT,
  });
  return collectOverrides(rows);
}

export async function loadClassOverrides(classId: string): Promise<ClassOverrideMap> {
  const rows = await prisma.classScheduleOverride.findMany({
    where: { classId },
    select: CLASS_OVERRIDE_SELECT,
  });
  return collectOverrides(rows);
}

export async function loadViewerTargetOverride(
  userId: string,
  scope: LockScope,
  targetId: string,
): Promise<ClassOverride | null> {
  const column =
    scope === "module"
      ? { moduleId: targetId }
      : scope === "section"
        ? { sectionId: targetId }
        : { lessonId: targetId };
  return prisma.classScheduleOverride.findFirst({
    where: { ...column, ...viewerOverrideWhere(userId) },
    select: CLASS_OVERRIDE_SELECT,
  });
}
```

- [ ] **Step 4:** `npx vitest run src/lib/class-schedule.test.ts` ⇒ PASS.

- [ ] **Step 5: Prettier + commit**

```bash
npx prettier --write src/lib/class-schedule.ts src/lib/class-schedule.test.ts
git branch --show-current
git add src/lib/class-schedule.ts src/lib/class-schedule.test.ts
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(class-schedule): nạp ghi đè cho người xem / lớp / một mục"
```

---

### Task 5: `getLessonGate` áp ghi đè của lớp người xem

**Files:**
- Modify: `src/lib/course-access.ts:317-429`
- Test: `src/lib/course-access.test.ts` (trong `describe("getLessonGate")`)

**Interfaces — Produces:** kết quả `getLessonGate` thêm `lessonOverride: ClassOverride | null`.

- [ ] **Step 1: Test đỏ** — trong `describe("getLessonGate")` (dùng `lessonRow` và `future()` sẵn có), thêm:

```ts
  describe("ghi đè lịch / mật khẩu theo lớp (P3-2)", () => {
    const ov = (over: Record<string, unknown>) => ({
      moduleId: null, sectionId: null, lessonId: null,
      windowSet: false, availableFrom: null, availableUntil: null,
      dueSet: false, dueAt: null, passwordSet: false, passwordHash: null,
      ...over,
    });

    it("đọc ghi đè cùng truy vấn, lọc theo lớp MANAGED người xem đang ghi danh", async () => {
      prismaMock.lesson.findUnique.mockResolvedValue(lessonRow({ id: "m1" }));
      await getLessonGate("l1", stranger);
      const select = prismaMock.lesson.findUnique.mock.calls[0][0].select;
      const where = { class: { kind: "MANAGED", enrollments: { some: { userId: "s1" } } } };
      expect(select.classOverrides.where).toEqual(where);
      expect(select.section.select.classOverrides.where).toEqual(where);
      expect(select.module.select.classOverrides.where).toEqual(where);
    });

    it("HỌC SINH: lớp mở sớm chương mà khoá còn hẹn ⇒ KHÔNG khoá", async () => {
      prismaMock.lesson.findUnique.mockResolvedValue(
        lessonRow({ id: "m1", availableFrom: future(), classOverrides: [ov({ moduleId: "m1", windowSet: true })] }),
      );
      expect((await getLessonGate("l1", stranger))?.lock.locked).toBe(false);
    });

    it("HỌC SINH: lớp hẹn ngày cho bài mà khoá không hẹn ⇒ khoá schedule_before", async () => {
      prismaMock.lesson.findUnique.mockResolvedValue(
        lessonRow({ id: "m1" }, { classOverrides: [ov({ lessonId: "l1", windowSet: true, availableFrom: future() })] }),
      );
      const gate = await getLessonGate("l1", stranger);
      expect(gate?.lock.reasons).toContain("schedule_before");
    });

    it("HỌC SINH: lớp bỏ mật khẩu chương ⇒ không khoá dù khoá có mật khẩu", async () => {
      prismaMock.lesson.findUnique.mockResolvedValue(
        lessonRow({
          id: "m1",
          passwordHash: "salt:hash",
          classOverrides: [ov({ moduleId: "m1", passwordSet: true, passwordHash: null })],
        }),
      );
      expect((await getLessonGate("l1", stranger))?.lock.locked).toBe(false);
    });

    it("trả lessonOverride của bài cho route bài tập", async () => {
      const due = new Date("2026-12-01");
      prismaMock.lesson.findUnique.mockResolvedValue(
        lessonRow({ id: "m1" }, { classOverrides: [ov({ lessonId: "l1", dueSet: true, dueAt: due })] }),
      );
      expect((await getLessonGate("l1", stranger))?.lessonOverride?.dueAt).toEqual(due);
    });

    it.each([
      ["CHỦ KHOÁ", owner],
      ["ADMIN", admin],
    ])("%s đang MÔ PHỎNG ⇒ lịch KHOÁ, bỏ qua ghi đè lớp", async (_l, who) => {
      prismaMock.lesson.findUnique.mockResolvedValue(
        lessonRow({ id: "m1", availableFrom: future(), classOverrides: [ov({ moduleId: "m1", windowSet: true })] }),
      );
      const gate = await getLessonGate("l1", who, { simulate: true });
      expect(gate?.lock.locked).toBe(true);
      expect(gate?.lessonOverride).toBeNull();
    });
  });
```

- [ ] **Step 2:** `npx vitest run src/lib/course-access.test.ts` ⇒ FAIL ở các test mới.

- [ ] **Step 3: Sửa `getLessonGate`**

Import:

```ts
import {
  CLASS_OVERRIDE_SELECT,
  collectOverrides,
  NO_OVERRIDES,
  type ClassOverride,
} from "./class-schedule-core";
import { viewerOverrideWhere } from "./class-schedule";
```

Trong kiểu trả về thêm `lessonOverride: ClassOverride | null;`.

Đầu thân hàm: `const overrideSelect = { where: viewerOverrideWhere(user?.id ?? null), select: CLASS_OVERRIDE_SELECT };`
Thêm `classOverrides: overrideSelect,` vào `select` của **lesson** (cạnh `unlocks`), của **section** (cạnh `unlocks`) và của
**module** (cạnh `unlocks`).

Ngay trước `const lock = computeAccessLock({`, thêm:

```ts
  // Staff always see the course schedule — also while simulating a learner (spec §4.2).
  const overrides = isOwnerOrAdmin
    ? NO_OVERRIDES
    : collectOverrides(mod.classOverrides, lesson.section?.classOverrides, lesson.classOverrides);
```

Đổi `NO_OVERRIDES` (Task 3) ở `lessonLockTiers(…)` thành `overrides`. Trong `return { … }` thêm
`lessonOverride: overrides.get(lessonId) ?? null,`.

- [ ] **Step 4:** `npx vitest run src/lib/course-access.test.ts` ⇒ PASS (test cũ không có `classOverrides` ⇒ `collectOverrides`
  bỏ qua `undefined`).

- [ ] **Step 5: Prettier + commit**

```bash
npx prettier --write src/lib/course-access.ts src/lib/course-access.test.ts
git branch --show-current
git add src/lib/course-access.ts src/lib/course-access.test.ts
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(gating): getLessonGate áp lịch/mật khẩu của lớp người xem"
```

---

### Task 6: Player (`get-course-player.ts`) áp ghi đè

**Files:**
- Modify: `src/utils/get-course-player.ts`
- Test: `src/utils/get-course-player.test.ts`

- [ ] **Step 1: Test đỏ** (dùng `baseCourse`, `moduleRow`, `lesson`, `student`, `owner` sẵn có)

```ts
describe("getCoursePlayerData — lịch theo lớp (P3-2)", () => {
  const ov = (over: Record<string, unknown>) => ({
    moduleId: null, sectionId: null, lessonId: null,
    windowSet: false, availableFrom: null, availableUntil: null,
    dueSet: false, dueAt: null, passwordSet: false, passwordHash: null,
    ...over,
  });
  const farFuture = new Date("2999-01-01");

  beforeEach(() => {
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
  });

  it("HỌC SINH trong lớp: lớp mở chương khoá còn hẹn ⇒ chương + bài mở, giữ nội dung", async () => {
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({
        enrollments: [{ lastLessonId: null }],
        modules: [moduleRow({ availableFrom: farFuture, lessons: [lesson({ videoUrl: "http://v" })] })],
      }),
    );
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([ov({ moduleId: "m1", windowSet: true })]);

    const data = await getCoursePlayerData("course-1", student);

    expect(data!.modules[0].lock.locked).toBe(false);
    expect(data!.modules[0].lessons[0].lock.locked).toBe(false);
    expect(data!.modules[0].lessons[0].videoUrl).toBe("http://v");
  });

  it("HỌC SINH không ở lớp nào (không có ghi đè) ⇒ lịch khoá vẫn khoá", async () => {
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ modules: [moduleRow({ availableFrom: farFuture })] }),
    );
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);
    const data = await getCoursePlayerData("course-1", student);
    expect(data!.modules[0].lock.locked).toBe(true);
  });

  it("CHỦ KHOÁ mô phỏng ⇒ không nạp ghi đè, thấy lịch khoá", async () => {
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ modules: [moduleRow({ availableFrom: farFuture })] }),
    );
    const data = await getCoursePlayerData("course-1", owner, { simulate: true });
    expect(prismaMock.classScheduleOverride.findMany).not.toHaveBeenCalled();
    expect(data!.modules[0].lock.locked).toBe(true);
  });
});
```

- [ ] **Step 2:** `npx vitest run src/utils/get-course-player.test.ts` ⇒ FAIL.

- [ ] **Step 3: Sửa code**

Import: `import { loadViewerOverrides } from "@/lib/class-schedule";` và `import { applyLockOverride } from "@/lib/class-schedule-core";`

Đổi `Promise.all` lấy `unlockedIds, progress` thành ba phần tử:

```ts
  const [unlockedIds, progress, overrides] = await Promise.all([
    // … two existing entries unchanged …
    loadViewerOverrides(isGuest ? null : (user?.id ?? null), course.id, { isStaff: isOwnerOrAdmin }),
  ]);
```

Trong `course.modules.map((m) => {`:
- Dòng đầu: `const mEff = applyLockOverride(m, overrides);`
- `computeModuleLock` của chương dùng `mEff.passwordHash`, `mEff.availableFrom`, `mEff.availableUntil`.
- `lessonLockTiers({ … }, NO_OVERRIDES)` ⇒ `lessonLockTiers({ … }, overrides)` (giữ `module: m`, ghi đè áp bên trong).
- Khoá nhóm: thay `s.passwordHash` / `s.availableFrom` / `s.availableUntil` bằng giá trị của `const sEff = applyLockOverride(s, overrides);` (khai báo ngay trong vòng `for (const s of m.sections)`).

Bỏ import `NO_OVERRIDES` nếu không còn dùng.

- [ ] **Step 4:** `npx vitest run src/utils/get-course-player.test.ts "src/app/courses/[slug]/learn"` ⇒ PASS.

- [ ] **Step 5: Prettier + commit**

```bash
npx prettier --write src/utils/get-course-player.ts src/utils/get-course-player.test.ts
git branch --show-current
git add src/utils/get-course-player.ts src/utils/get-course-player.test.ts
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(player): áp lịch/mật khẩu của lớp người học"
```

---

### Task 7: Cây khoá học, route module, tệp đính kèm, guest-progress

**Files:**
- Modify: `src/utils/get-course.ts`, `src/app/api/modules/[id]/route.ts`, `src/app/api/courses/[id]/attachments/route.ts`,
  `src/app/api/courses/[id]/guest-progress/route.ts`
- Test: các file test cùng thư mục của bốn file trên

- [ ] **Step 1: `get-course.ts`**

1. Import `loadViewerOverrides` (`@/lib/class-schedule`) và `applyLockOverride, type ClassOverrideMap` (`@/lib/class-schedule-core`).
2. Tách phép kiểm nhân sự trong `toSafeCourse` thành hàm dùng chung:

```ts
function isStaffViewer(course: CourseTree, viewer: CourseViewer | null): boolean {
  return (
    !!viewer &&
    (viewer.role === "admin" ||
      (viewer.role === "teacher" && (viewer.id === course.ownerId || course.teachers.length > 0)))
  );
}
```

3. `toSafeCourse(course, viewer, overrides: ClassOverrideMap)` dùng `isStaffViewer` và truyền `overrides` vào
   `toSafeModule(m, isOwnerOrAdmin, overrides)`.
4. `toSafeModule(mod, isOwnerOrAdmin, overrides)`:
   - sau `const { lessons, sections, unlocks, ...flat } = mod;` thêm `const flatEff = applyLockOverride(flat, overrides);`
   - `computeModuleLock` dùng `flatEff.*`;
   - `lessonLockTiers({ module: flat, … }, overrides)`;
   - `serializeLockable(l)` ⇒ `serializeLockable(applyLockOverride(l, overrides))`;
   - `serializeLockable(flat)` ⇒ `serializeLockable(flatEff)`;
   - section: `serializeLockable(s)` ⇒ `serializeLockable(applyLockOverride(s, overrides))`.
5. `getCourseDetailById` / `getCourseDetailBySlug`:

```ts
  const course = await fetchCourseTree({ id }, viewer?.id ?? null);
  if (!course) return null;
  const overrides = await loadViewerOverrides(viewer?.id ?? null, course.id, {
    isStaff: isStaffViewer(course, viewer),
  });
  return toSafeCourse(course, viewer, overrides);
```

(tương tự cho bản `slug`). Màn soạn bài (nhân sự) vì vậy luôn thấy **giá trị khoá**.

- [ ] **Step 2: `api/modules/[id]/route.ts` (GET)**

Import như trên. Sau `const isOwnerOrAdmin = access.isOwnerOrAdmin;`:

```ts
    const overrides = await loadViewerOverrides(ctx.user?.id ?? null, mod.courseId, {
      isStaff: isOwnerOrAdmin,
    });
    const modEff = applyLockOverride(mod, overrides);
```

`computeModuleLock` dùng `modEff.*`; `lessonLockTiers({ module: flat, … }, overrides)`; `serializeLockable(l)` ⇒
`serializeLockable(applyLockOverride(l, overrides))`; cuối: `...serializeModule(applyLockOverride(flat, overrides))`.

- [ ] **Step 3: `api/courses/[id]/attachments/route.ts`** — trong nhánh `if (!access.isOwnerOrAdmin)`, trước
  `const lockedLessonIds`, thêm `const overrides = await loadViewerOverrides(user?.id ?? null, courseId, { isStaff: false });`
  (dùng đúng tên biến course id của route — đọc dòng đầu handler) và thay `NO_OVERRIDES` bằng `overrides`.

- [ ] **Step 4: `api/courses/[id]/guest-progress/route.ts`** — thêm `loadViewerOverrides(user.id, courseId, { isStaff: false })`
  vào `Promise.all` cùng `course` và `unlockedIds`; thay `NO_OVERRIDES` bằng kết quả.

- [ ] **Step 5: Test** — thêm một test hành vi cho mỗi file (theo khung mock sẵn có của từng file test):
  - `get-course` (học sinh trong lớp): khoá có `passwordHash: "h"` ở chương, `prismaMock.classScheduleOverride.findMany`
    trả `[{ moduleId: "m1", …, passwordSet: true, passwordHash: null }]` ⇒ `modules[0].hasPassword === false` và
    `modules[0].locked === false`. Với viewer là **chủ khoá** ⇒ `hasPassword === true` và `findMany` **không** được gọi.
  - `api/modules/[id]` GET (học sinh): cùng dữ liệu ⇒ body `data.locked === false`, `data.hasPassword === false`.
  - `attachments` (học sinh): tệp của bài trong chương mà khoá hẹn tương lai nhưng lớp mở (`windowSet: true`, ngày null) ⇒
    tệp **có** trong kết quả.
  - `guest-progress`: bài khoá theo khoá nhưng lớp mở ⇒ `migrated` tính cả bài đó.

  Mỗi test viết đỏ trước (chạy thấy FAIL), rồi mới sửa code ở Step 1–4.

- [ ] **Step 6:** `npx vitest run src/utils "src/app/api/modules" "src/app/api/courses/[id]/attachments" "src/app/api/courses/[id]/guest-progress"` rồi `npm run typecheck` ⇒ PASS.

- [ ] **Step 7: Prettier + commit**

```bash
npx prettier --write src/utils/get-course.ts "src/app/api/modules/[id]/route.ts" "src/app/api/courses/[id]/attachments/route.ts" "src/app/api/courses/[id]/guest-progress/route.ts"
git branch --show-current
git add -u src
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(gating): cây khoá học, module, tệp, guest-progress theo lịch lớp"
```

---

### Task 8: Mở khoá bằng mật khẩu của lớp

**Files:**
- Modify: `src/lib/access-unlock.ts:97-119`
- Test: `src/lib/access-unlock.test.ts`

- [ ] **Step 1: Test đỏ** — thêm mock và test:

```ts
vi.mock("@/lib/class-schedule", () => ({ loadViewerTargetOverride: vi.fn(async () => null) }));
import { loadViewerTargetOverride } from "@/lib/class-schedule";
```

```ts
describe("handleUnlock — mật khẩu của lớp (P3-5)", () => {
  const classHash = hashModulePassword("lop-sang");
  const classOverride = (passwordHash: string | null) => ({
    windowSet: false, availableFrom: null, availableUntil: null,
    dueSet: false, dueAt: null, passwordSet: true, passwordHash,
  });

  beforeEach(() => {
    mockedRequireAuth.mockResolvedValue(learner as never);
    mockedGetCourseViewAccess.mockResolvedValue({ canViewContent: true, isOwnerOrAdmin: false } as never);
    prismaMock.module.findUnique.mockResolvedValue({ passwordHash: storedHash, courseId: "c1" });
  });

  it("lớp đặt mật khẩu riêng ⇒ mật khẩu LỚP mở được", async () => {
    vi.mocked(loadViewerTargetOverride).mockResolvedValue(classOverride(classHash));
    const res = await handleUnlock(makeReq({ password: "lop-sang" }), "module", "m1");
    expect(res.status).toBe(200);
    expect(prismaMock.moduleUnlock.upsert).toHaveBeenCalled();
  });

  it("lớp đặt mật khẩu riêng ⇒ mật khẩu KHOÁ không còn mở được", async () => {
    vi.mocked(loadViewerTargetOverride).mockResolvedValue(classOverride(classHash));
    const res = await handleUnlock(makeReq({ password: "correct-horse" }), "module", "m1");
    expect(res.status).toBe(403);
  });

  it("lớp bỏ mật khẩu ⇒ 400 'not password protected'", async () => {
    vi.mocked(loadViewerTargetOverride).mockResolvedValue(classOverride(null));
    const res = await handleUnlock(makeReq({ password: "x" }), "module", "m1");
    expect(res.status).toBe(400);
  });

  it("CHỦ KHOÁ mô phỏng ⇒ dùng mật khẩu KHOÁ, không đọc ghi đè", async () => {
    mockedRequireAuth.mockResolvedValue(teacher as never);
    mockedGetCourseViewAccess.mockResolvedValue({ canViewContent: true, isOwnerOrAdmin: true } as never);
    const res = await handleUnlock(
      makeReq({ password: "correct-horse" }, "http://localhost/api/x/t1/unlock?simulate=1"),
      "module",
      "m1",
    );
    expect(res.status).toBe(200);
    expect(loadViewerTargetOverride).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2:** `npx vitest run src/lib/access-unlock.test.ts` ⇒ FAIL.

- [ ] **Step 3: Sửa code** — import `import { loadViewerTargetOverride } from "@/lib/class-schedule";`. Thay khối từ
  `if (target.passwordHash == null) {` tới hết khối so mật khẩu bằng:

```ts
    // A learner in a MANAGED class answers to that class's password when it set one.
    const override = simulate ? null : await loadViewerTargetOverride(user.id, scope, targetId);
    const passwordHash = override?.passwordSet ? override.passwordHash : target.passwordHash;
    if (passwordHash == null) {
      return jsonError(400, `${LABEL[scope]} is not password protected`);
    }

    const { password } = moduleUnlockSchema.parse(await req.json());
    if (!verifyModulePassword(password, passwordHash)) {
      // Mã, không phải câu tiếng Anh: client dịch qua `errors.domain.<CODE>` và
      // `field` đưa lỗi về đúng ô Mật khẩu (tầng 1). handleApiError ở catch dưới.
      throw new DomainError("UNLOCK_PASSWORD_INCORRECT", 403, "password");
    }
```

- [ ] **Step 4:** `npx vitest run src/lib/access-unlock.test.ts` ⇒ PASS (test cũ: mock trả `null` ⇒ mật khẩu khoá).

- [ ] **Step 5: Prettier + commit**

```bash
npx prettier --write src/lib/access-unlock.ts src/lib/access-unlock.test.ts
git branch --show-current
git add src/lib/access-unlock.ts src/lib/access-unlock.test.ts
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(unlock): mở khoá bằng mật khẩu riêng của lớp"
```

---

### Task 9: Hạn nộp theo lớp (chỗ nguy hiểm nhất)

**Files:**
- Modify: `src/app/api/lessons/[id]/submissions/route.ts:66-67, 130-133`
- Modify: `src/app/api/lessons/[id]/assignment/route.ts:35-39`
- Test: `src/app/api/lessons/[id]/submissions/route.test.ts`, `src/app/api/lessons/[id]/assignment/route.test.ts`

- [ ] **Step 1: Test đỏ** — trong `submissions/route.test.ts` (theo cách file đó mock `getLessonGate`), thêm ba ca cho
  `POST`, mỗi ca `assignment.allowLate = false`:

| Ca | `assignment.dueAt` | `gate.lessonOverride` | Kỳ vọng |
| -- | ------------------ | --------------------- | ------- |
| Theo khoá | hôm qua | `null` | 403 `"The due date has passed"` |
| Lớp gia hạn | hôm qua | `{ dueSet: true, dueAt: <ngày mai>, … }` | **không** 403 vì hạn (đi tiếp các bước sau) |
| Lớp bỏ hạn | hôm qua | `{ dueSet: true, dueAt: null, … }` | **không** 403 vì hạn |
| Lớp rút ngắn | ngày mai | `{ dueSet: true, dueAt: <hôm qua>, … }` | 403 |

  Với `GET` học sinh: `gate.lessonOverride = { dueSet: true, dueAt: D }` ⇒ `data.assignment.dueAt` bằng `D`.
  Trong `assignment/route.test.ts`: học sinh với `lessonOverride` ⇒ `data.dueAt` bằng hạn của lớp; giáo viên ⇒ hạn khoá.

  Mọi mock `getLessonGate` cũ trả object không có `lessonOverride` ⇒ hợp lệ (`undefined` ⇒ theo khoá).

- [ ] **Step 2:** chạy hai file test ⇒ FAIL ở ca mới.

- [ ] **Step 3: Sửa code**

`submissions/route.ts` — import `import { resolveDueAt } from "@/lib/class-schedule-core";`.

`GET`, nhánh học sinh:

```ts
    const publicAssignment = {
      ...assignment,
      dueAt: resolveDueAt(assignment.dueAt, gate.lessonOverride),
      questions: stripQuestionHints(questions),
    };
```

`POST`, thay khối kiểm hạn:

```ts
    // Due-date enforcement — the learner's class may move or drop the course due date.
    const dueAt = resolveDueAt(assignment.dueAt, gate.lessonOverride);
    if (dueAt && !assignment.allowLate && new Date() > dueAt) {
      return jsonError(403, "The due date has passed");
    }
```

`assignment/route.ts` `GET`, nhánh học sinh:

```ts
    return jsonOk({
      ...assignment,
      dueAt: resolveDueAt(assignment.dueAt, gate.lessonOverride),
      questions: stripQuestionHints(parseQuestions(assignment.questions)),
    });
```

- [ ] **Step 4:** chạy lại hai file test ⇒ PASS. Rồi `rg -n "assignment\.dueAt" src/app/api` — mọi chỗ còn lại phải là
  nhánh nhân sự hoặc ghi cấu hình (PUT); nếu có chỗ học sinh đọc trực tiếp ⇒ sửa tương tự.

- [ ] **Step 5: Đột biến** — tạm đổi `resolveDueAt(assignment.dueAt, gate.lessonOverride)` trong POST thành `assignment.dueAt`
  ⇒ ca "Lớp gia hạn" phải ĐỎ ⇒ hoàn tác.

- [ ] **Step 6: Prettier + commit**

```bash
npx prettier --write "src/app/api/lessons/[id]/submissions/route.ts" "src/app/api/lessons/[id]/submissions/route.test.ts" "src/app/api/lessons/[id]/assignment/route.ts" "src/app/api/lessons/[id]/assignment/route.test.ts"
git branch --show-current
git add "src/app/api/lessons/[id]/submissions" "src/app/api/lessons/[id]/assignment"
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(assignment): hạn nộp theo lớp ở nộp bài và cấu hình học sinh thấy"
```

---

### Task 10: `teacher-hub.ts` theo lớp

**Files:**
- Modify: `src/lib/teacher-hub.ts` (§(e) `getAttentionItems` ~289–338, `getCourseLessonStats` ~381–433, `getStudentDetail` ~478–580)
- Test: `src/lib/teacher-hub.test.ts`

- [ ] **Step 1: Sửa mock đầu file test**

```ts
vi.mock("./class-roster", () => ({
  getManagedMemberIds: vi.fn(),
  getClassMemberIds: vi.fn(),
}));
vi.mock("./class-schedule", () => ({
  loadClassOverrides: vi.fn(async () => new Map()),
}));
import { getClassMemberIds, getManagedMemberIds } from "./class-roster";
import { loadClassOverrides } from "./class-schedule";
const mockedGetClassMemberIds = vi.mocked(getClassMemberIds);
```

Trong `beforeEach` chung thêm:

```ts
  prismaMock.class.findMany.mockResolvedValue([{ id: "clsA", courseId: "c1", status: "ACTIVE" }]);
  mockedGetClassMemberIds.mockResolvedValue(["u1"]);
```

- [ ] **Step 2: Viết lại 4 test quá hạn cũ theo mô hình lớp** — trong 4 test `"returns overdue assignments with missing submission counts"`,
  `"§13.8 luật 2: …"`, `"lists integrity items before overdue items sorted by due date"`,
  `"skips overdue when every enrolled student has already submitted …"`:
  - đổi `mockedGetManagedMemberIds.mockResolvedValue([...])` ⇒ `mockedGetClassMemberIds.mockResolvedValue([...])` (cùng mảng);
  - mỗi `lesson` trong `prismaMock.assignment.findMany.mockResolvedValue` thêm `classOverrides: []`.
  Số kỳ vọng (`count`, `totalStudents`, thứ tự) **giữ nguyên** — đó là bằng chứng hành vi một lớp không đổi.
  Rồi `rg -n "assignment.findMany.mockResolvedValue" src/lib/teacher-hub*.test.ts`: mọi mock khác trả assignment có `lesson`
  cũng thêm `classOverrides: []` (Prisma luôn trả mảng cho quan hệ đã select; mock phải cùng hình dạng).

- [ ] **Step 3: Test đỏ mới**

```ts
describe("getAttentionItems — quá hạn theo lớp (P3-5)", () => {
  const assignment = (over: Record<string, unknown> = {}) => ({
    id: "a1",
    dueAt: new Date("2999-01-01"),
    lesson: {
      id: "l1",
      title: "HW",
      module: { course: { id: "c1", title: "C" } },
      classOverrides: [],
    },
    ...over,
  });

  beforeEach(() => {
    prismaMock.quizAttempt.findMany.mockResolvedValue([]);
    prismaMock.class.findMany.mockResolvedValue([
      { id: "clsA", courseId: "c1", status: "ACTIVE" },
      { id: "clsB", courseId: "c1", status: "ACTIVE" },
    ]);
    mockedGetClassMemberIds.mockImplementation(async (id: string) =>
      id === "clsA" ? ["u1", "u2"] : ["u3", "u4", "u5"],
    );
    prismaMock.submission.count.mockResolvedValue(0);
  });

  it("chỉ lớp có hạn ĐÃ qua mới bị tính (lớp A rút hạn, lớp B theo khoá còn hạn)", async () => {
    const pastA = new Date("2020-01-01");
    prismaMock.assignment.findMany.mockResolvedValue([
      assignment({
        lesson: { ...assignment().lesson, classOverrides: [{ classId: "clsA", dueAt: pastA }] },
      }),
    ]);
    const items = await getAttentionItems(teacher);
    expect(items).toEqual([
      expect.objectContaining({ kind: "OVERDUE", count: 2, totalStudents: 2, dueAt: pastA }),
    ]);
  });

  it("lớp bỏ hạn (dueAt null) không bao giờ quá hạn dù khoá đã quá", async () => {
    prismaMock.assignment.findMany.mockResolvedValue([
      assignment({
        dueAt: new Date("2020-01-01"),
        lesson: { ...assignment().lesson, classOverrides: [{ classId: "clsA", dueAt: null }] },
      }),
    ]);
    const items = await getAttentionItems(teacher);
    expect(items[0]).toMatchObject({ count: 3, totalStudents: 3 });
  });

  it("một học sinh có ở hai lớp (lớp cũ ENDED + lớp mới) chỉ bị đếm MỘT lần", async () => {
    prismaMock.class.findMany.mockResolvedValue([
      { id: "clsOld", courseId: "c1", status: "ENDED" },
      { id: "clsA", courseId: "c1", status: "ACTIVE" },
    ]);
    mockedGetClassMemberIds.mockImplementation(async (id: string) =>
      id === "clsA" ? ["u1"] : ["u1", "u9"],
    );
    prismaMock.assignment.findMany.mockResolvedValue([assignment({ dueAt: new Date("2020-01-01") })]);
    const items = await getAttentionItems(teacher);
    expect(items[0]).toMatchObject({ totalStudents: 2 });
  });
});

describe("getCourseLessonStats — hạn của lớp đang xem", () => {
  it("dùng hạn của lớp thay cho hạn khoá khi có classId", async () => {
    const classDue = new Date("2020-01-01");
    mockedBuildGradebook.mockResolvedValue({
      items: [{ lessonId: "l1", assignmentId: "a1", title: "HW", type: "ASSIGNMENT", max: 10 }],
      students: [],
      totalStudents: 0,
    } as never);
    prismaMock.lesson.findMany.mockResolvedValue([
      { id: "l1", module: { title: "M" }, assignment: { dueAt: new Date("2999-01-01"), questions: null } },
    ]);
    vi.mocked(loadClassOverrides).mockResolvedValue(
      new Map([["l1", { windowSet: false, availableFrom: null, availableUntil: null, dueSet: true, dueAt: classDue, passwordSet: false, passwordHash: null }]]),
    );
    const [stat] = await getCourseLessonStats("c1", { classId: "clsA" });
    expect(stat.dueAt).toEqual(classDue);
    expect(stat.missing).toBe(0);
  });
});
```

Thêm vào `describe` hiện có của `getStudentDetail` một test: `enrollment.findFirst` trả `{ …, classId: "clsA", class: { kind: "MANAGED" } }`,
`loadClassOverrides` trả ghi đè `lessonId: "l1", dueSet: true, dueAt: <quá khứ>` ⇒ item `l1` có `status: "MISSING"` dù hạn khoá ở
tương lai; và ghi đè `moduleId: "m1", windowSet: true` (ngày null) ⇒ `modules[0].locked === false` dù khoá hẹn tương lai.

- [ ] **Step 4:** `npx vitest run src/lib/teacher-hub.test.ts` ⇒ FAIL ở test mới.

- [ ] **Step 5: Sửa `teacher-hub.ts`**

Import: `import { getClassMemberIds } from "./class-roster";` (gộp với import sẵn có),
`import { loadClassOverrides } from "./class-schedule";`,
`import { applyLockOverride, NO_OVERRIDES, resolveDueAt } from "./class-schedule-core";`.

**(e) Quá hạn** — thay từ `const now = new Date();` của khối (e) tới hết vòng `for (const a of overdueAssignments) { … }` bằng:

```ts
  // ── (e) Quá hạn chưa nộp — per (assignment, MANAGED class) since phase 3 ─────
  // §13.8 luật 2 vẫn giữ: `enrolled` và `submissions` cùng phạm vi thành viên LỚP.
  const now = new Date();
  const overdueAssignments = await prisma.assignment.findMany({
    where: {
      lesson: { module: { course } },
      OR: [
        { dueAt: { lt: now } },
        { lesson: { classOverrides: { some: { dueSet: true, dueAt: { lt: now } } } } },
      ],
    },
    take: ATTENTION_SCAN_CAP,
    select: {
      id: true,
      dueAt: true,
      lesson: {
        select: {
          id: true,
          title: true,
          module: { select: { course: { select: { id: true, title: true } } } },
          classOverrides: { where: { dueSet: true }, select: { classId: true, dueAt: true } },
        },
      },
    },
  });

  const overdueCourseIds = [...new Set(overdueAssignments.map((a) => a.lesson.module.course.id))];
  const managedClasses =
    overdueCourseIds.length > 0
      ? await prisma.class.findMany({
          where: { courseId: { in: overdueCourseIds }, kind: "MANAGED" },
          select: { id: true, courseId: true, status: true },
        })
      : [];
  // ACTIVE first: a learner who moved on is counted in their current class.
  managedClasses.sort((x, y) => (x.status === y.status ? 0 : x.status === "ACTIVE" ? -1 : 1));
  const membersByClass = new Map<string, string[]>();
  await Promise.all(
    managedClasses.map(async (c) => {
      membersByClass.set(c.id, await getClassMemberIds(c.id));
    }),
  );

  const overdue: AttentionItem[] = [];
  for (const a of overdueAssignments) {
    const courseId = a.lesson.module.course.id;
    const dueByClass = new Map(a.lesson.classOverrides.map((o) => [o.classId, o.dueAt]));
    const counted = new Set<string>();
    let missing = 0;
    let total = 0;
    let earliest: Date | null = null;
    for (const c of managedClasses) {
      if (c.courseId !== courseId) continue;
      const due = dueByClass.has(c.id) ? (dueByClass.get(c.id) ?? null) : a.dueAt;
      if (!due || due >= now) continue;
      const members = (membersByClass.get(c.id) ?? []).filter((u) => !counted.has(u));
      if (members.length === 0) continue;
      members.forEach((u) => counted.add(u));
      const submitted = await prisma.submission.count({
        where: { assignmentId: a.id, userId: { in: members } },
      });
      missing += Math.max(0, members.length - submitted);
      total += members.length;
      if (!earliest || due < earliest) earliest = due;
    }
    if (missing === 0) continue;
    overdue.push({
      kind: "OVERDUE",
      courseId,
      courseTitle: a.lesson.module.course.title,
      lessonId: a.lesson.id,
      lessonTitle: a.lesson.title,
      count: missing,
      totalStudents: total,
      dueAt: earliest,
    });
  }
```

(Xoá khối `membersByCourse` cũ. Nếu `getManagedMemberIds` không còn dùng trong file ⇒ bỏ khỏi import.)

**`getCourseLessonStats`** — thêm `loadClassOverrides` vào `Promise.all`:

```ts
  const [gb, meta, overrides] = await Promise.all([
    buildGradebook(courseId, opts?.classId ? { classId: opts.classId } : {}),
    prisma.lesson.findMany({ /* unchanged */ }),
    opts?.classId ? loadClassOverrides(opts.classId) : Promise.resolve(NO_OVERRIDES),
  ]);
```

và `const dueAt = m?.assignment?.dueAt ?? null;` ⇒
`const dueAt = resolveDueAt(m?.assignment?.dueAt ?? null, overrides.get(item.lessonId));`

**`getStudentDetail`** — `enrollment.findFirst` `select` thêm `classId: true, class: { select: { kind: true } },`. Sau
`if (!enrollment) return null;`:

```ts
  // The learner's own class decides their schedule; self-paced learners follow the course.
  const overrides =
    enrollment.class?.kind === "MANAGED" ? await loadClassOverrides(enrollment.classId) : NO_OVERRIDES;
```

Trong `moduleRows`: `const mEff = applyLockOverride(m, overrides);` và cờ `locked` đọc `mEff.passwordHash`, `mEff.availableFrom`,
`mEff.availableUntil`. Trong `items`: `const due = resolveDueAt(dueByLesson.get(it.lessonId) ?? null, overrides.get(it.lessonId));`.

- [ ] **Step 6:** `npx vitest run src/lib/teacher-hub.test.ts src/lib/teacher-hub.search.test.ts "src/app/teach/classroom"` ⇒ PASS.

- [ ] **Step 7: Prettier + commit**

```bash
npx prettier --write src/lib/teacher-hub.ts src/lib/teacher-hub.test.ts
git branch --show-current
git add src/lib/teacher-hub.ts src/lib/teacher-hub.test.ts
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(teacher-hub): quá hạn, thống kê, chi tiết học sinh theo lịch lớp"
```

---

### Task 11: Preflight chuyển chủ khoá đếm cả ghi đè

**Files:**
- Modify: `src/lib/owner-transfer.ts:172-178`
- Test: `src/lib/owner-transfer.test.ts`

- [ ] **Step 1:** `rg -n "lesson\.count|section\.count|module\.count" src/lib/owner-transfer.test.ts` — ở mọi chỗ mock ba phép đếm
  đó, thêm `classScheduleOverride.count` trả `0` cùng kiểu (cùng client mock). Rồi thêm test: ba phép đếm cũ trả 0,
  `classScheduleOverride.count` trả 2 ⇒ preflight báo khoá có cấu hình khoá truy cập (cùng assertion mà test "chỉ một bài bị
  khoá" hiện có dùng — đọc test đó và đặt assertion giống hệt).

- [ ] **Step 2:** chạy file test ⇒ test mới FAIL.

- [ ] **Step 3: Sửa code** — thay `Promise.all([...]).then(...)` của khối "Khoá ở MỌI tầng (D-410)" bằng:

```ts
    // Khoá ở MỌI tầng (D-410) + khoá đặt riêng theo lớp (pha 3): người nhận thiếu gói
    // phải được cảnh báo kể cả khi chỉ một lớp tự đặt lịch hoặc mật khẩu.
    Promise.all([
      db.module.count({ where: { courseId, OR: LOCK_OR } }),
      db.section.count({ where: { module: { courseId }, OR: LOCK_OR } }),
      db.lesson.count({ where: { module: { courseId }, OR: LOCK_OR } }),
      db.classScheduleOverride.count({
        where: {
          class: { courseId },
          OR: [
            { windowSet: true, OR: [{ availableFrom: { not: null } }, { availableUntil: { not: null } }] },
            { passwordSet: true, passwordHash: { not: null } },
          ],
        },
      }),
    ]).then(([modules, sections, lessons, classOverrides]) => modules + sections + lessons + classOverrides),
```

- [ ] **Step 4:** chạy lại ⇒ PASS. Prettier + commit:

```bash
npx prettier --write src/lib/owner-transfer.ts src/lib/owner-transfer.test.ts
git branch --show-current
git add src/lib/owner-transfer.ts src/lib/owner-transfer.test.ts
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(owner-transfer): preflight đếm cả khoá đặt riêng theo lớp"
```

---

### Task 12: Ghi lịch lớp — `class-schedule-write.ts` + zod

**Files:**
- Create: `src/lib/class-schedule-write.ts`, `src/lib/class-schedule-write.test.ts`
- Modify: `src/lib/validation.ts` (thêm schema)

**Interfaces — Produces:**

```ts
export type OverrideMode = "inherit" | "none" | "set";
export interface OverrideInput {
  window?: { mode: OverrideMode; availableFrom?: Date | null; availableUntil?: Date | null };
  due?: { mode: OverrideMode; dueAt?: Date | null };
  password?: { mode: OverrideMode; password?: string };
}
export interface ScheduleRow { scope: LockScope; id: string; title: string; depth: 0 | 1 | 2; isAssignment: boolean; course: { availableFrom: Date | null; availableUntil: Date | null; dueAt: Date | null; hasPassword: boolean }; override: { windowSet: boolean; availableFrom: Date | null; availableUntil: Date | null; dueSet: boolean; dueAt: Date | null; passwordSet: boolean; hasPassword: boolean } | null }
export interface ClassScheduleTree { classId: string; kind: string; status: string; title: string | null; rows: ScheduleRow[] }
export async function getClassScheduleTree(classId: string): Promise<ClassScheduleTree>
export async function setClassOverride(input: { classId: string; scope: LockScope; targetId: string; actorId: string | null } & OverrideInput): Promise<{ removed: boolean }>
export async function shiftClassSchedule(input: { classId: string; days: number; actorId: string | null }): Promise<{ updated: number }>
// validation.ts
export const classOverrideSchema, classScheduleShiftSchema
```

- [ ] **Step 1: zod** — thêm vào `src/lib/validation.ts` ngay sau `classInviteCreateSchema`:

```ts
// ─── Lịch riêng theo lớp (pha 3, đợt 2) ────────────────────────────────────────
// Messages are i18n keys (form-error spec): the dialog paints them under the field.
const OVERRIDE_MODES = ["inherit", "none", "set"] as const;
const overrideDate = z.coerce.date().nullable().optional();

const classOverrideWindowSchema = z
  .object({ mode: z.enum(OVERRIDE_MODES), availableFrom: overrideDate, availableUntil: overrideDate })
  .superRefine((v, ctx) => {
    if (v.mode !== "set") return;
    if (v.availableFrom == null && v.availableUntil == null) {
      ctx.addIssue({ code: "custom", message: "teach.class.schedule.windowEmpty", path: ["availableFrom"] });
    }
    if (v.availableFrom != null && v.availableUntil != null && v.availableFrom > v.availableUntil) {
      ctx.addIssue({ code: "custom", message: "teach.module.scheduleWindowInvalid", path: ["availableUntil"] });
    }
  });

const classOverrideDueSchema = z
  .object({ mode: z.enum(OVERRIDE_MODES), dueAt: overrideDate })
  .superRefine((v, ctx) => {
    if (v.mode === "set" && v.dueAt == null) {
      ctx.addIssue({ code: "custom", message: "teach.class.schedule.dueEmpty", path: ["dueAt"] });
    }
  });

const classOverridePasswordSchema = z
  .object({
    mode: z.enum(OVERRIDE_MODES),
    password: z.string().max(200).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.mode === "set" && !v.password) {
      ctx.addIssue({ code: "custom", message: "teach.class.schedule.passwordEmpty", path: ["password"] });
    }
  });

export const classOverrideSchema = z
  .object({
    window: classOverrideWindowSchema.optional(),
    due: classOverrideDueSchema.optional(),
    password: classOverridePasswordSchema.optional(),
  })
  .refine((v) => v.window || v.due || v.password, { message: "errors.validation" });

export const classScheduleShiftSchema = z.object({
  days: z
    .number()
    .int("teach.class.schedule.shiftInvalid")
    .min(-365, "teach.class.schedule.shiftInvalid")
    .max(365, "teach.class.schedule.shiftInvalid")
    .refine((d) => d !== 0, "teach.class.schedule.shiftInvalid"),
});
```

- [ ] **Step 2: Test đỏ** — tạo `src/lib/class-schedule-write.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/entitlements", () => ({ requireFeatureForTier: vi.fn() }));

import { FEATURES } from "@/configs/features";
import { requireFeatureForTier } from "@/lib/entitlements";
import { FeatureError } from "@/lib/entitlements-core";
import { verifyModulePassword } from "@/lib/module-password";
import { getClassScheduleTree, setClassOverride, shiftClassSchedule } from "./class-schedule-write";

const klass = (over: Record<string, unknown> = {}) => ({
  id: "clsA",
  kind: "MANAGED",
  status: "ACTIVE",
  title: "Lớp sáng",
  courseId: "c1",
  course: { owner: { tier: "premium", tierExpiresAt: null } },
  ...over,
});
const F = new Date("2026-09-01T00:00:00.000Z");

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  // clearAllMocks keeps implementations: a test that makes the gate reject must not leak.
  vi.mocked(requireFeatureForTier).mockReset();
  prismaMock.class.findUnique.mockResolvedValue(klass());
  prismaMock.module.findUnique.mockResolvedValue({ courseId: "c1", availableFrom: null, availableUntil: null });
  prismaMock.classScheduleOverride.findFirst.mockResolvedValue(null);
});

describe("setClassOverride", () => {
  it("lớp OPEN ⇒ 403; lớp ENDED ⇒ 409; không ghi gì", async () => {
    prismaMock.class.findUnique.mockResolvedValueOnce(klass({ kind: "OPEN" }));
    expect(
      (await setClassOverride({ classId: "clsA", scope: "module", targetId: "m1", actorId: "t1", window: { mode: "none" } }).catch((e) => e)).status,
    ).toBe(403);
    prismaMock.class.findUnique.mockResolvedValueOnce(klass({ status: "ENDED" }));
    expect(
      (await setClassOverride({ classId: "clsA", scope: "module", targetId: "m1", actorId: "t1", window: { mode: "none" } }).catch((e) => e)).status,
    ).toBe(409);
    expect(prismaMock.classScheduleOverride.create).not.toHaveBeenCalled();
  });

  it("S4: mục thuộc khoá KHÁC ⇒ 404", async () => {
    prismaMock.module.findUnique.mockResolvedValue({ courseId: "c2", availableFrom: null, availableUntil: null });
    const err = await setClassOverride({ classId: "clsA", scope: "module", targetId: "m9", actorId: "t1", window: { mode: "none" } }).catch((e) => e);
    expect(err).toMatchObject({ status: 404, message: "SCHEDULE_TARGET_NOT_FOUND" });
  });

  it("đặt hạn nộp cho bài KHÔNG có bài tập ⇒ 400", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue({ availableFrom: null, availableUntil: null, module: { courseId: "c1" }, assignment: null });
    const err = await setClassOverride({ classId: "clsA", scope: "lesson", targetId: "l1", actorId: "t1", due: { mode: "set", dueAt: F } }).catch((e) => e);
    expect(err).toMatchObject({ status: 400, message: "DUE_REQUIRES_ASSIGNMENT" });
  });

  it("đặt ngày mới (lớp đang không có ngày) ⇒ gác module_access_lock trên tier CHỦ KHOÁ rồi tạo hàng", async () => {
    await setClassOverride({ classId: "clsA", scope: "module", targetId: "m1", actorId: "t1", window: { mode: "set", availableFrom: F, availableUntil: null } });
    expect(requireFeatureForTier).toHaveBeenCalledWith("premium", FEATURES.MODULE_ACCESS_LOCK);
    expect(prismaMock.classScheduleOverride.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ classId: "clsA", moduleId: "m1", windowSet: true, availableFrom: F, availableUntil: null }),
    });
  });

  it("chủ khoá hết gói ⇒ đặt ngày mới bị chặn, KHÔNG ghi", async () => {
    vi.mocked(requireFeatureForTier).mockRejectedValue(new FeatureError("module_access_lock", "premium"));
    const err = await setClassOverride({ classId: "clsA", scope: "module", targetId: "m1", actorId: "t1", window: { mode: "set", availableFrom: F } }).catch((e) => e);
    expect(err).toBeInstanceOf(FeatureError);
    expect(prismaMock.classScheduleOverride.create).not.toHaveBeenCalled();
  });

  it("'Bỏ' và 'Theo khoá' KHÔNG bao giờ bị gác gói", async () => {
    vi.mocked(requireFeatureForTier).mockRejectedValue(new FeatureError("module_access_lock", "premium"));
    await setClassOverride({ classId: "clsA", scope: "module", targetId: "m1", actorId: "t1", window: { mode: "none" }, password: { mode: "none" } });
    expect(prismaMock.classScheduleOverride.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ windowSet: true, availableFrom: null, passwordSet: true, passwordHash: null }),
    });
  });

  it("mật khẩu lớp được BĂM, không lưu bản rõ", async () => {
    await setClassOverride({ classId: "clsA", scope: "module", targetId: "m1", actorId: "t1", password: { mode: "set", password: "lop-sang" } });
    const data = prismaMock.classScheduleOverride.create.mock.calls[0][0].data;
    expect(data.passwordHash).not.toBe("lop-sang");
    expect(verifyModulePassword("lop-sang", data.passwordHash)).toBe(true);
  });

  it("mọi nhóm về 'Theo khoá' ⇒ xoá hàng ghi đè", async () => {
    prismaMock.classScheduleOverride.findFirst.mockResolvedValue({
      id: "o1", moduleId: "m1", sectionId: null, lessonId: null,
      windowSet: true, availableFrom: null, availableUntil: null,
      dueSet: false, dueAt: null, passwordSet: false, passwordHash: null,
    });
    expect(
      await setClassOverride({ classId: "clsA", scope: "module", targetId: "m1", actorId: "t1", window: { mode: "inherit" } }),
    ).toEqual({ removed: true });
    expect(prismaMock.classScheduleOverride.delete).toHaveBeenCalledWith({ where: { id: "o1" } });
  });
});

describe("shiftClassSchedule", () => {
  beforeEach(() => {
    prismaMock.module.findMany.mockResolvedValue([
      {
        id: "m1",
        availableFrom: F,
        availableUntil: null,
        sections: [],
        lessons: [
          { id: "l1", availableFrom: null, availableUntil: null, assignment: { dueAt: F } },
          { id: "l2", availableFrom: null, availableUntil: null, assignment: null },
        ],
      },
    ]);
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);
  });

  it("ghi ngày khoá + N cho mọi mục có ngày; bỏ qua mục không ngày", async () => {
    expect(await shiftClassSchedule({ classId: "clsA", days: 30, actorId: "t1" })).toEqual({ updated: 2 });
    const datas = prismaMock.classScheduleOverride.create.mock.calls.map((c: unknown[]) => (c[0] as { data: Record<string, unknown> }).data);
    expect(datas).toContainEqual(expect.objectContaining({ moduleId: "m1", windowSet: true, availableFrom: new Date("2026-10-01T00:00:00.000Z") }));
    expect(datas).toContainEqual(expect.objectContaining({ lessonId: "l1", dueSet: true, dueAt: new Date("2026-10-01T00:00:00.000Z") }));
    expect(datas.some((d) => "passwordSet" in d)).toBe(false);
  });

  it("lớp ENDED ⇒ 409", async () => {
    prismaMock.class.findUnique.mockResolvedValue(klass({ status: "ENDED" }));
    expect((await shiftClassSchedule({ classId: "clsA", days: 30, actorId: "t1" }).catch((e) => e)).status).toBe(409);
  });
});

describe("getClassScheduleTree", () => {
  it("không bao giờ trả hash; xếp chương → bài không nhóm → nhóm → bài trong nhóm", async () => {
    prismaMock.module.findMany.mockResolvedValue([
      {
        id: "m1", title: "Chương 1", availableFrom: null, availableUntil: null, passwordHash: "h",
        sections: [{ id: "s1", title: "Nhóm A", availableFrom: null, availableUntil: null, passwordHash: null }],
        lessons: [
          { id: "l2", title: "Trong nhóm", sectionId: "s1", availableFrom: null, availableUntil: null, passwordHash: null, assignment: null },
          { id: "l1", title: "Không nhóm", sectionId: null, availableFrom: null, availableUntil: null, passwordHash: null, assignment: { dueAt: F } },
        ],
      },
    ]);
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([
      { moduleId: "m1", sectionId: null, lessonId: null, windowSet: false, availableFrom: null, availableUntil: null, dueSet: false, dueAt: null, passwordSet: true, passwordHash: "class-hash" },
    ]);

    const tree = await getClassScheduleTree("clsA");

    expect(tree.rows.map((r) => r.id)).toEqual(["m1", "l1", "s1", "l2"]);
    expect(JSON.stringify(tree)).not.toContain("class-hash");
    expect(JSON.stringify(tree)).not.toContain('"h"');
    expect(tree.rows[0]).toMatchObject({ course: { hasPassword: true }, override: { passwordSet: true, hasPassword: true } });
    expect(tree.rows[1]).toMatchObject({ isAssignment: true, depth: 1 });
  });
});
```

- [ ] **Step 3:** `npx vitest run src/lib/class-schedule-write.test.ts` ⇒ FAIL.

- [ ] **Step 4: Tạo `src/lib/class-schedule-write.ts`**

```ts
import "server-only";
import { FEATURES } from "@/configs/features";
import { resolveLockWrite } from "@/lib/access-lock-write";
import {
  CLASS_OVERRIDE_SELECT,
  collectOverrides,
  planShift,
  type ShiftTarget,
} from "@/lib/class-schedule-core";
import { DomainError } from "@/lib/domain-error";
import { requireFeatureForTier } from "@/lib/entitlements";
import type { LockScope } from "@/lib/module-gating";
import { prisma } from "@/lib/prisma";
import { effectiveTier } from "@/lib/subscription-core";

export type OverrideMode = "inherit" | "none" | "set";

export interface OverrideInput {
  window?: { mode: OverrideMode; availableFrom?: Date | null; availableUntil?: Date | null };
  due?: { mode: OverrideMode; dueAt?: Date | null };
  password?: { mode: OverrideMode; password?: string };
}

export interface ScheduleRow {
  scope: LockScope;
  id: string;
  title: string;
  depth: 0 | 1 | 2;
  isAssignment: boolean;
  course: {
    availableFrom: Date | null;
    availableUntil: Date | null;
    dueAt: Date | null;
    hasPassword: boolean;
  };
  override: {
    windowSet: boolean;
    availableFrom: Date | null;
    availableUntil: Date | null;
    dueSet: boolean;
    dueAt: Date | null;
    passwordSet: boolean;
    hasPassword: boolean;
  } | null;
}

export interface ClassScheduleTree {
  classId: string;
  kind: string;
  status: string;
  title: string | null;
  rows: ScheduleRow[];
}

function targetColumn(scope: LockScope, id: string) {
  return scope === "module" ? { moduleId: id } : scope === "section" ? { sectionId: id } : { lessonId: id };
}

/** Writes need a running MANAGED class; the owner's tier decides the lock gate (D-219). */
async function loadWritableClass(classId: string): Promise<{ courseId: string; ownerTier: string }> {
  const row = await prisma.class.findUnique({
    where: { id: classId },
    select: {
      kind: true,
      status: true,
      courseId: true,
      course: { select: { owner: { select: { tier: true, tierExpiresAt: true } } } },
    },
  });
  if (!row) throw new DomainError("CLASS_NOT_FOUND", 404);
  if (row.kind === "OPEN") throw new DomainError("CLASS_OPEN_IMMUTABLE", 403);
  if (row.status === "ENDED") throw new DomainError("CLASS_ALREADY_ENDED", 409);
  return {
    courseId: row.courseId,
    ownerTier: effectiveTier(row.course.owner?.tier, row.course.owner?.tierExpiresAt, new Date()),
  };
}

interface TargetBase {
  availableFrom: Date | null;
  availableUntil: Date | null;
  hasAssignment: boolean;
}

/** Course values of one target, or null when the target is not in `courseId` (S4). */
async function loadTarget(scope: LockScope, id: string, courseId: string): Promise<TargetBase | null> {
  if (scope === "module") {
    const m = await prisma.module.findUnique({
      where: { id },
      select: { courseId: true, availableFrom: true, availableUntil: true },
    });
    return m && m.courseId === courseId
      ? { availableFrom: m.availableFrom, availableUntil: m.availableUntil, hasAssignment: false }
      : null;
  }
  if (scope === "section") {
    const s = await prisma.section.findUnique({
      where: { id },
      select: { availableFrom: true, availableUntil: true, module: { select: { courseId: true } } },
    });
    return s && s.module.courseId === courseId
      ? { availableFrom: s.availableFrom, availableUntil: s.availableUntil, hasAssignment: false }
      : null;
  }
  const l = await prisma.lesson.findUnique({
    where: { id },
    select: {
      availableFrom: true,
      availableUntil: true,
      module: { select: { courseId: true } },
      assignment: { select: { dueAt: true } },
    },
  });
  return l && l.module.courseId === courseId
    ? { availableFrom: l.availableFrom, availableUntil: l.availableUntil, hasAssignment: l.assignment != null }
    : null;
}

export async function setClassOverride(
  input: { classId: string; scope: LockScope; targetId: string; actorId: string | null } & OverrideInput,
): Promise<{ removed: boolean }> {
  const { courseId, ownerTier } = await loadWritableClass(input.classId);
  const base = await loadTarget(input.scope, input.targetId, courseId);
  if (!base) throw new DomainError("SCHEDULE_TARGET_NOT_FOUND", 404);
  if (input.due && !base.hasAssignment) throw new DomainError("DUE_REQUIRES_ASSIGNMENT", 400);

  const where = { classId: input.classId, ...targetColumn(input.scope, input.targetId) };
  const existing = await prisma.classScheduleOverride.findFirst({
    where,
    select: { id: true, ...CLASS_OVERRIDE_SELECT },
  });

  // Gate only what ENABLES a lock, measured against what this class sees today.
  const settingWindow = input.window?.mode === "set";
  const settingPassword = input.password?.mode === "set";
  const lockData = await resolveLockWrite(
    {
      ...(settingWindow
        ? {
            availableFrom: input.window?.availableFrom ?? null,
            availableUntil: input.window?.availableUntil ?? null,
          }
        : {}),
      ...(settingPassword ? { password: input.password?.password } : {}),
    },
    {
      ownerTier,
      loadCurrent: async () =>
        existing?.windowSet
          ? { availableFrom: existing.availableFrom, availableUntil: existing.availableUntil }
          : { availableFrom: base.availableFrom, availableUntil: base.availableUntil },
    },
  );

  const data: {
    updatedById: string | null;
    windowSet?: boolean;
    availableFrom?: Date | null;
    availableUntil?: Date | null;
    dueSet?: boolean;
    dueAt?: Date | null;
    passwordSet?: boolean;
    passwordHash?: string | null;
  } = { updatedById: input.actorId };
  if (input.window) {
    data.windowSet = input.window.mode !== "inherit";
    data.availableFrom = settingWindow ? (lockData.availableFrom ?? null) : null;
    data.availableUntil = settingWindow ? (lockData.availableUntil ?? null) : null;
  }
  if (input.due) {
    data.dueSet = input.due.mode !== "inherit";
    data.dueAt = input.due.mode === "set" ? (input.due.dueAt ?? null) : null;
  }
  if (input.password) {
    data.passwordSet = input.password.mode !== "inherit";
    data.passwordHash = settingPassword ? (lockData.passwordHash ?? null) : null;
  }

  const empty =
    !(data.windowSet ?? existing?.windowSet ?? false) &&
    !(data.dueSet ?? existing?.dueSet ?? false) &&
    !(data.passwordSet ?? existing?.passwordSet ?? false);

  return prisma.$transaction(async (tx) => {
    const current = await tx.classScheduleOverride.findFirst({ where, select: { id: true } });
    if (empty) {
      if (current) await tx.classScheduleOverride.delete({ where: { id: current.id } });
      return { removed: true };
    }
    if (current) await tx.classScheduleOverride.update({ where: { id: current.id }, data });
    else await tx.classScheduleOverride.create({ data: { ...where, ...data } });
    return { removed: false };
  });
}

export async function shiftClassSchedule(input: {
  classId: string;
  days: number;
  actorId: string | null;
}): Promise<{ updated: number }> {
  const { courseId, ownerTier } = await loadWritableClass(input.classId);
  const [modules, overrideRows] = await Promise.all([
    prisma.module.findMany({
      where: { courseId },
      select: {
        id: true,
        availableFrom: true,
        availableUntil: true,
        sections: { select: { id: true, availableFrom: true, availableUntil: true } },
        lessons: {
          select: {
            id: true,
            availableFrom: true,
            availableUntil: true,
            assignment: { select: { dueAt: true } },
          },
        },
      },
    }),
    prisma.classScheduleOverride.findMany({
      where: { classId: input.classId },
      select: CLASS_OVERRIDE_SELECT,
    }),
  ]);
  const current = collectOverrides(overrideRows);
  const target = (
    scope: ShiftTarget["scope"],
    row: { id: string; availableFrom: Date | null; availableUntil: Date | null },
    dueAt: Date | null,
  ): ShiftTarget => {
    const o = current.get(row.id);
    return {
      scope,
      id: row.id,
      availableFrom: row.availableFrom,
      availableUntil: row.availableUntil,
      dueAt,
      currentFrom: o?.windowSet ? o.availableFrom : row.availableFrom,
      currentUntil: o?.windowSet ? o.availableUntil : row.availableUntil,
    };
  };
  const targets = modules.flatMap((m) => [
    target("module", m, null),
    ...m.sections.map((s) => target("section", s, null)),
    ...m.lessons.map((l) => target("lesson", l, l.assignment?.dueAt ?? null)),
  ]);

  const { writes, enablesLock } = planShift(targets, input.days);
  if (enablesLock) await requireFeatureForTier(ownerTier, FEATURES.MODULE_ACCESS_LOCK);

  await prisma.$transaction(
    async (tx) => {
      for (const w of writes) {
        const where = { classId: input.classId, ...targetColumn(w.scope, w.id) };
        const data = {
          updatedById: input.actorId,
          ...(w.window
            ? {
                windowSet: true,
                availableFrom: w.window.availableFrom,
                availableUntil: w.window.availableUntil,
              }
            : {}),
          ...(w.due ? { dueSet: true, dueAt: w.due } : {}),
        };
        const existing = await tx.classScheduleOverride.findFirst({ where, select: { id: true } });
        if (existing) await tx.classScheduleOverride.update({ where: { id: existing.id }, data });
        else await tx.classScheduleOverride.create({ data: { ...where, ...data } });
      }
    },
    // One read + one write per dated item; a large course needs more than the 5 s default.
    { timeout: 30_000 },
  );
  return { updated: writes.length };
}

export async function getClassScheduleTree(classId: string): Promise<ClassScheduleTree> {
  const klass = await prisma.class.findUnique({
    where: { id: classId },
    select: { id: true, kind: true, status: true, title: true, courseId: true },
  });
  if (!klass) throw new DomainError("CLASS_NOT_FOUND", 404);

  const [modules, overrideRows] = await Promise.all([
    prisma.module.findMany({
      where: { courseId: klass.courseId },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        title: true,
        availableFrom: true,
        availableUntil: true,
        passwordHash: true,
        sections: {
          orderBy: { sortOrder: "asc" },
          select: { id: true, title: true, availableFrom: true, availableUntil: true, passwordHash: true },
        },
        lessons: {
          orderBy: { sortOrder: "asc" },
          select: {
            id: true,
            title: true,
            sectionId: true,
            availableFrom: true,
            availableUntil: true,
            passwordHash: true,
            assignment: { select: { dueAt: true } },
          },
        },
      },
    }),
    prisma.classScheduleOverride.findMany({ where: { classId }, select: CLASS_OVERRIDE_SELECT }),
  ]);
  const overrides = collectOverrides(overrideRows);
  // Hashes stop here: the tree carries `hasPassword` only.
  const overrideView = (id: string): ScheduleRow["override"] => {
    const o = overrides.get(id);
    return o
      ? {
          windowSet: o.windowSet,
          availableFrom: o.availableFrom,
          availableUntil: o.availableUntil,
          dueSet: o.dueSet,
          dueAt: o.dueAt,
          passwordSet: o.passwordSet,
          hasPassword: o.passwordHash != null,
        }
      : null;
  };

  const rows: ScheduleRow[] = [];
  for (const m of modules) {
    rows.push({
      scope: "module",
      id: m.id,
      title: m.title,
      depth: 0,
      isAssignment: false,
      course: {
        availableFrom: m.availableFrom,
        availableUntil: m.availableUntil,
        dueAt: null,
        hasPassword: m.passwordHash != null,
      },
      override: overrideView(m.id),
    });
    const pushLesson = (l: (typeof m.lessons)[number], depth: 1 | 2) =>
      rows.push({
        scope: "lesson",
        id: l.id,
        title: l.title,
        depth,
        isAssignment: l.assignment != null,
        course: {
          availableFrom: l.availableFrom,
          availableUntil: l.availableUntil,
          dueAt: l.assignment?.dueAt ?? null,
          hasPassword: l.passwordHash != null,
        },
        override: overrideView(l.id),
      });
    // Same order as the player: ungrouped lessons first, then each section.
    m.lessons.filter((l) => l.sectionId == null).forEach((l) => pushLesson(l, 1));
    for (const s of m.sections) {
      rows.push({
        scope: "section",
        id: s.id,
        title: s.title,
        depth: 1,
        isAssignment: false,
        course: {
          availableFrom: s.availableFrom,
          availableUntil: s.availableUntil,
          dueAt: null,
          hasPassword: s.passwordHash != null,
        },
        override: overrideView(s.id),
      });
      m.lessons.filter((l) => l.sectionId === s.id).forEach((l) => pushLesson(l, 2));
    }
  }
  return { classId: klass.id, kind: klass.kind, status: klass.status, title: klass.title, rows };
}
```

- [ ] **Step 5:** `npx vitest run src/lib/class-schedule-write.test.ts` rồi `npm run typecheck` ⇒ PASS.

- [ ] **Step 6: Prettier + commit**

```bash
npx prettier --write src/lib/class-schedule-write.ts src/lib/class-schedule-write.test.ts src/lib/validation.ts
git branch --show-current
git add src/lib/class-schedule-write.ts src/lib/class-schedule-write.test.ts src/lib/validation.ts
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(class-schedule): đọc cây lịch lớp, ghi ghi-đè, dời toàn bộ N ngày"
```

---

### Task 13: API `/api/classes/[id]/schedule/**`

**Files:**
- Create: `src/app/api/classes/[id]/schedule/route.ts` (+ `route.test.ts`)
- Create: `src/app/api/classes/[id]/schedule/[scope]/[targetId]/route.ts` (+ `route.test.ts`)
- Create: `src/app/api/classes/[id]/schedule/shift/route.ts` (+ `route.test.ts`)

- [ ] **Step 1: Test đỏ** — ba file test, cùng khung mock như `src/app/api/classes/[id]/members/route.test.ts`
  (`@/lib/auth` mock `requirePermission`, `@/lib/class-route-guard` mock `resolveClassCourse` ⇒ `{ courseId: "c1" }`,
  `@/lib/class-schedule-write` mock ba hàm). Mỗi file phủ:
  - **4 vai:** owner / co-teacher (`requirePermission` resolve) ⇒ 200; admin ⇒ 200; student (`requirePermission` reject
    `new AuthError(403, "nope")`) ⇒ 403. Assert `requirePermission` được gọi với `(…, "update", "class", { courseId: "c1" })`.
  - **S4:** `resolveClassCourse` reject `new DomainError("CLASS_NOT_FOUND", 404)` ⇒ 404, hàm ghi **không** được gọi.
  - PUT: `scope` lạ (`"quiz"`) ⇒ 404 không gọi `setClassOverride`; body `{ window: { mode: "set" } }` ⇒ 400 với
    `fields["window.availableFrom"] === "teach.class.schedule.windowEmpty"`; body hợp lệ ⇒ `setClassOverride` nhận
    `{ classId: "clsA", scope: "module", targetId: "m1", actorId: "t1", window: { mode: "none" } }`.
  - POST shift: `{ days: 0 }` ⇒ 400 `fields.days === "teach.class.schedule.shiftInvalid"`; `{ days: 30 }` ⇒ 200 `data.updated`.

- [ ] **Step 2:** chạy ba file ⇒ FAIL (route chưa có).

- [ ] **Step 3: `schedule/route.ts`**

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { getClassScheduleTree } from "@/lib/class-schedule-write";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/classes/[id]/schedule ───────────────────────────────────────────
// Course schedule + this class's overrides. Management data ⇒ guarded like a write
// (`read` is public in requirePermission). S4: courseId comes FROM the class.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    await requirePermission(req, "update", "class", { courseId });
    return jsonOk(await getClassScheduleTree(classId));
  } catch (error) {
    return handleApiError(error, "GET /api/classes/[id]/schedule");
  }
}
```

- [ ] **Step 4: `schedule/[scope]/[targetId]/route.ts`**

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { setClassOverride } from "@/lib/class-schedule-write";
import type { LockScope } from "@/lib/module-gating";
import { classOverrideSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; scope: string; targetId: string }> };

const SCOPES: readonly LockScope[] = ["module", "section", "lesson"];

// ─── PUT /api/classes/[id]/schedule/[scope]/[targetId] ────────────────────────
// Set / clear this class's own window, due date and password for one item.
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const { id: classId, scope, targetId } = await params;
    if (!SCOPES.includes(scope as LockScope)) return jsonError(404, "Not found");
    const { courseId } = await resolveClassCourse(classId);
    const ctx = await requirePermission(req, "update", "class", { courseId });
    const body = classOverrideSchema.parse(await req.json());
    const result = await setClassOverride({
      classId,
      scope: scope as LockScope,
      targetId,
      actorId: ctx.user?.id ?? null,
      ...body,
    });
    return jsonOk(result);
  } catch (error) {
    return handleApiError(error, "PUT /api/classes/[id]/schedule/[scope]/[targetId]");
  }
}
```

- [ ] **Step 5: `schedule/shift/route.ts`**

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { shiftClassSchedule } from "@/lib/class-schedule-write";
import { classScheduleShiftSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/classes/[id]/schedule/shift ────────────────────────────────────
// Class dates = course dates + N days for every dated item (P3-4).
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    const ctx = await requirePermission(req, "update", "class", { courseId });
    const { days } = classScheduleShiftSchema.parse(await req.json());
    return jsonOk(await shiftClassSchedule({ classId, days, actorId: ctx.user?.id ?? null }));
  } catch (error) {
    return handleApiError(error, "POST /api/classes/[id]/schedule/shift");
  }
}
```

- [ ] **Step 6:** chạy ba file test ⇒ PASS; `npm run test:new-files` ⇒ không báo thiếu test.

- [ ] **Step 7: Prettier + commit**

```bash
npx prettier --write "src/app/api/classes/[id]/schedule"
git branch --show-current
git add "src/app/api/classes/[id]/schedule"
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(api): đọc / ghi / dời lịch lớp"
```

---

### Task 14: `ClassOverrideDialog`

**Files:**
- Create: `src/app/teach/classroom/[courseId]/schedule/schedule-types.ts`
- Create: `src/app/teach/classroom/[courseId]/schedule/ClassOverrideDialog.tsx` (+ `.test.tsx`)
- Modify: `src/i18n/messages/{vi,en}.ts`

- [ ] **Step 1: Kiểu DTO** — tạo `schedule-types.ts`:

```ts
/** `ScheduleRow` after JSON serialisation (dates become ISO strings). */
export interface ScheduleRowDto {
  scope: "module" | "section" | "lesson";
  id: string;
  title: string;
  depth: 0 | 1 | 2;
  isAssignment: boolean;
  course: {
    availableFrom: string | null;
    availableUntil: string | null;
    dueAt: string | null;
    hasPassword: boolean;
  };
  override: {
    windowSet: boolean;
    availableFrom: string | null;
    availableUntil: string | null;
    dueSet: boolean;
    dueAt: string | null;
    passwordSet: boolean;
    hasPassword: boolean;
  } | null;
}
```

- [ ] **Step 2: i18n** — thêm khối con `schedule` vào `teach.class` (cả hai file), và `schedule` vào `teach.hub.tabs`.

`en.ts` — `teach.hub.tabs`: `schedule: "Class schedule",`. `teach.class`:

```ts
      schedule: {
        openClassEmpty:
          "Self-paced learners follow the dates in the course editor. Pick a class to give it its own schedule.",
        endedReadonly: "This class has ended — its schedule is read-only.",
        colItem: "Item",
        colCourse: "Course",
        colClass: "This class",
        followCourse: "Follows the course",
        alwaysOpen: "Always open",
        from: "Opens {date}",
        until: "Closes {date}",
        due: "Due {date}",
        noDue: "No due date",
        passwordOn: "Password",
        passwordOff: "No password",
        edit: "Edit",
        editTitle: "Class schedule — {title}",
        windowSection: "Open / close",
        dueSection: "Due date",
        passwordSection: "Password",
        modeInherit: "Follow the course",
        modeSet: "Set for this class",
        modeNone: "Remove for this class",
        fieldFrom: "Opens at",
        fieldUntil: "Closes at",
        fieldDue: "Due at",
        fieldPassword: "New password",
        passwordKeepHint: "Leave empty to keep this class's current password",
        lockedFeature:
          "Setting a class's own dates or password needs a plan with module locking.",
        save: "Save",
        saving: "Saving…",
        saved: "Class schedule saved",
        shift: "Shift whole schedule…",
        shiftTitle: "Shift this class's schedule",
        shiftDays: "Days (negative = earlier)",
        shiftIntro:
          "Every item with a course date gets course date + N days for this class. Repeating the same N gives the same result. Passwords and dates only this class has are not touched.",
        shiftConfirm: "Shift schedule",
        shifting: "Shifting…",
        shiftDone: "Shifted {count} items",
        windowEmpty: "Pick an open or a close date",
        dueEmpty: "Pick a due date",
        passwordEmpty: "Enter a password",
        shiftInvalid: "Enter a whole number from -365 to 365, not 0",
      },
```

`vi.ts` — `teach.hub.tabs`: `schedule: "Lịch lớp",`. `teach.class`:

```ts
      schedule: {
        openClassEmpty:
          "Học sinh tự do theo ngày trong trình soạn bài. Chọn một lớp để đặt lịch riêng cho lớp đó.",
        endedReadonly: "Lớp đã kết thúc — lịch chỉ để xem.",
        colItem: "Mục",
        colCourse: "Theo khoá",
        colClass: "Lớp này",
        followCourse: "Theo khoá",
        alwaysOpen: "Luôn mở",
        from: "Mở {date}",
        until: "Đóng {date}",
        due: "Hạn nộp {date}",
        noDue: "Không hạn",
        passwordOn: "Có mật khẩu",
        passwordOff: "Không mật khẩu",
        edit: "Sửa",
        editTitle: "Lịch lớp — {title}",
        windowSection: "Mở / đóng",
        dueSection: "Hạn nộp",
        passwordSection: "Mật khẩu",
        modeInherit: "Theo khoá",
        modeSet: "Đặt riêng cho lớp này",
        modeNone: "Bỏ cho lớp này",
        fieldFrom: "Mở lúc",
        fieldUntil: "Đóng lúc",
        fieldDue: "Hạn nộp lúc",
        fieldPassword: "Mật khẩu mới",
        passwordKeepHint: "Để trống để giữ mật khẩu hiện tại của lớp",
        lockedFeature: "Đặt ngày hoặc mật khẩu riêng cho lớp cần gói có tính năng khoá chương.",
        save: "Lưu",
        saving: "Đang lưu…",
        saved: "Đã lưu lịch lớp",
        shift: "Dời toàn bộ lịch…",
        shiftTitle: "Dời toàn bộ lịch của lớp",
        shiftDays: "Số ngày (âm = sớm hơn)",
        shiftIntro:
          "Mọi mục có ngày trong khoá sẽ được đặt cho lớp này = ngày khoá + N ngày. Bấm lại cùng N cho cùng kết quả. Mật khẩu và các ngày chỉ lớp này có sẽ không đổi.",
        shiftConfirm: "Dời lịch",
        shifting: "Đang dời…",
        shiftDone: "Đã dời {count} mục",
        windowEmpty: "Chọn ngày mở hoặc ngày đóng",
        dueEmpty: "Chọn hạn nộp",
        passwordEmpty: "Nhập mật khẩu",
        shiftInvalid: "Nhập số nguyên từ -365 đến 365, khác 0",
      },
```

- [ ] **Step 3: Test đỏ** — tạo `ClassOverrideDialog.test.tsx`:

```tsx
import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { renderWithProviders, screen, userEvent } from "../../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ClassOverrideDialog from "./ClassOverrideDialog";
import type { ScheduleRowDto } from "./schedule-types";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
const flags = vi.hoisted(() => ({ canLock: true }));
vi.mock("@/contexts/OwnerEntitlementContext", () => ({ useOwnerFeature: () => flags.canLock }));
vi.mock("@/components/ModernDateTimePicker", () => ({
  default: ({ label, value, onChange, id, helperText }: {
    label?: string; value?: Date | null; onChange?: (v: Date | null) => void; id?: string; helperText?: string;
  }) => (
    <>
      <input
        id={id}
        aria-label={label}
        value={value ? value.toISOString() : ""}
        onChange={(e) => onChange?.(e.target.value ? new Date(e.target.value) : null)}
      />
      {helperText ? <span>{helperText}</span> : null}
    </>
  ),
}));

const fetchOk = () =>
  vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ success: true, data: { removed: false } }) });

const row = (over: Partial<ScheduleRowDto> = {}): ScheduleRowDto => ({
  scope: "module",
  id: "m1",
  title: "Chapter 1",
  depth: 0,
  isAssignment: false,
  course: { availableFrom: "2026-09-01T00:00:00.000Z", availableUntil: null, dueAt: null, hasPassword: false },
  override: null,
  ...over,
});

function renderDialog(r: ScheduleRowDto, onClose = vi.fn()) {
  renderWithProviders(
    <SnackbarProvider>
      <ClassOverrideDialog open onClose={onClose} classId="clsA" row={r} />
    </SnackbarProvider>,
    { locale: "en" },
  );
  return onClose;
}
const sentBody = () => JSON.parse((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string);

beforeEach(() => {
  vi.clearAllMocks();
  flags.canLock = true;
  vi.stubGlobal("fetch", fetchOk());
});

describe("ClassOverrideDialog", () => {
  it("defaults to Follow the course and PUTs window inherit; no due/password for a module", async () => {
    const user = userEvent.setup();
    const onClose = renderDialog(row());
    await user.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith("/api/classes/clsA/schedule/module/m1", expect.objectContaining({ method: "PUT" }));
    expect(sentBody()).toEqual({ window: { mode: "inherit" } });
    expect(refresh).toHaveBeenCalled();
  });

  it("Set for this class pre-fills the course date and sends it", async () => {
    const user = userEvent.setup();
    renderDialog(row());
    const windowGroup = screen.getByRole("group", { name: "Open / close" });
    await user.click(within(windowGroup).getByRole("radio", { name: "Set for this class" }));
    await user.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(sentBody().window).toEqual({ mode: "set", availableFrom: "2026-09-01T00:00:00.000Z", availableUntil: null });
  });

  it("assignment row also sends the due block", async () => {
    const user = userEvent.setup();
    renderDialog(row({ scope: "lesson", id: "l1", isAssignment: true, course: { availableFrom: null, availableUntil: null, dueAt: "2026-09-10T00:00:00.000Z", hasPassword: false } }));
    const dueGroup = screen.getByRole("group", { name: "Due date" });
    await user.click(within(dueGroup).getByRole("radio", { name: "Remove for this class" }));
    await user.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(sentBody().due).toEqual({ mode: "none" });
  });

  it("an existing class password is NOT re-sent when untouched", async () => {
    const user = userEvent.setup();
    renderDialog(row({ override: { windowSet: false, availableFrom: null, availableUntil: null, dueSet: false, dueAt: null, passwordSet: true, hasPassword: true } }));
    await user.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(sentBody()).not.toHaveProperty("password");
  });

  it("a typed new password is sent", async () => {
    const user = userEvent.setup();
    renderDialog(row());
    const pwGroup = screen.getByRole("group", { name: "Password" });
    await user.click(within(pwGroup).getByRole("radio", { name: "Set for this class" }));
    await user.type(screen.getByLabelText("New password"), "lop-sang");
    await user.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(sentBody().password).toEqual({ mode: "set", password: "lop-sang" });
  });

  it("owner without module locking: Set is disabled for window and password, never for due date", () => {
    flags.canLock = false;
    renderDialog(row({ scope: "lesson", id: "l1", isAssignment: true }));
    expect(within(screen.getByRole("group", { name: "Open / close" })).getByRole("radio", { name: "Set for this class" })).toBeDisabled();
    expect(within(screen.getByRole("group", { name: "Password" })).getByRole("radio", { name: "Set for this class" })).toBeDisabled();
    expect(within(screen.getByRole("group", { name: "Due date" })).getByRole("radio", { name: "Set for this class" })).toBeEnabled();
  });

  it("server field error lands under its field, dialog stays open", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        clone() { return this; },
        json: async () => ({ success: false, error: "errors.validation", fields: { "window.availableFrom": "teach.class.schedule.windowEmpty" } }),
      }),
    );
    const user = userEvent.setup();
    const onClose = renderDialog(row());
    await user.click(within(screen.getByRole("group", { name: "Open / close" })).getByRole("radio", { name: "Set for this class" }));
    await user.click(screen.getByRole("button", { name: /^Save$/ }));
    expect(await screen.findByText("Pick an open or a close date")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
```

(Thêm `within` vào import từ `@testing-library/react`.)

- [ ] **Step 4:** chạy ⇒ FAIL (component chưa có).

- [ ] **Step 5: Tạo `ClassOverrideDialog.tsx`**

```tsx
"use client";

import { FormControlLabel, Radio, RadioGroup, Stack } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDateTimePicker from "@/components/ModernDateTimePicker";
import ModernDialog from "@/components/ModernDialog";
import ModernField from "@/components/ModernField";
import ModernTextField from "@/components/ModernTextField";
import { FEATURES } from "@/configs/features";
import { useTranslation } from "@/contexts/LocaleContext";
import { useOwnerFeature } from "@/contexts/OwnerEntitlementContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";
import type { ScheduleRowDto } from "./schedule-types";

type Mode = "inherit" | "set" | "none";

function initialMode(isSet: boolean, hasValue: boolean): Mode {
  if (!isSet) return "inherit";
  return hasValue ? "set" : "none";
}

const toDate = (v: string | null | undefined) => (v ? new Date(v) : null);

/**
 * Edit one item's schedule for one class: open/close window, due date (assignments)
 * and password — each independently "follow the course", "set" or "remove".
 */
export default function ClassOverrideDialog({
  open,
  onClose,
  classId,
  row,
}: {
  open: boolean;
  onClose: () => void;
  classId: string;
  row: ScheduleRowDto;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const canLock = useOwnerFeature(FEATURES.MODULE_ACCESS_LOCK);
  const o = row.override;

  const initialWindow = initialMode(!!o?.windowSet, !!(o?.availableFrom || o?.availableUntil));
  const initialPassword = initialMode(!!o?.passwordSet, !!o?.hasPassword);

  const [windowMode, setWindowMode] = useState<Mode>(initialWindow);
  const [from, setFrom] = useState(toDate(o?.windowSet ? o.availableFrom : row.course.availableFrom));
  const [until, setUntil] = useState(
    toDate(o?.windowSet ? o.availableUntil : row.course.availableUntil),
  );
  const [dueMode, setDueMode] = useState<Mode>(initialMode(!!o?.dueSet, !!o?.dueAt));
  const [due, setDue] = useState(toDate(o?.dueSet ? o.dueAt : row.course.dueAt));
  const [passwordMode, setPasswordMode] = useState<Mode>(initialPassword);
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const {
    formError,
    formErrorProps,
    fieldProps,
    submit: submitForm,
    reset,
  } = useFormErrors({
    t,
    idPrefix: "class-override",
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("teach.class.requestFailed"), system: t("teach.class.requestFailed") },
  });

  // Turning a lock ON needs the owner's plan; keeping a value the class already has,
  // or removing one, never does — the server applies the same rule (resolveLockWrite).
  const setLocked = (initial: Mode) => !canLock && initial !== "set";

  const save = async () => {
    setPending(true);
    try {
      const body: Record<string, unknown> = {
        window:
          windowMode === "set"
            ? {
                mode: "set",
                availableFrom: from?.toISOString() ?? null,
                availableUntil: until?.toISOString() ?? null,
              }
            : { mode: windowMode },
      };
      if (row.isAssignment) {
        body.due =
          dueMode === "set" ? { mode: "set", dueAt: due?.toISOString() ?? null } : { mode: dueMode };
      }
      // The class password's plaintext is not known here, so an untouched one is not re-sent.
      if (passwordMode !== initialPassword || password.length > 0) {
        body.password = passwordMode === "set" ? { mode: "set", password } : { mode: passwordMode };
      }
      const result = await submitForm(() =>
        apiFetch(`/api/classes/${classId}/schedule/${row.scope}/${row.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
      if (result.ok) {
        snackbar.success(t("teach.class.schedule.saved"));
        onClose();
        router.refresh();
      }
    } finally {
      setPending(false);
    }
  };

  const modes = (lockGated: boolean, initial: Mode) => (
    <>
      <FormControlLabel
        value="inherit"
        control={<Radio size="small" />}
        label={t("teach.class.schedule.modeInherit")}
      />
      <FormControlLabel
        value="set"
        control={<Radio size="small" />}
        label={t("teach.class.schedule.modeSet")}
        disabled={lockGated && setLocked(initial)}
      />
      <FormControlLabel
        value="none"
        control={<Radio size="small" />}
        label={t("teach.class.schedule.modeNone")}
      />
    </>
  );

  return (
    <ModernDialog
      open={open}
      onClose={pending ? () => {} : onClose}
      title={t("teach.class.schedule.editTitle", { title: row.title })}
      maxWidth="sm"
      footer={
        <>
          <ModernButton buttonVariant="ghost" disabled={pending} onClick={onClose}>
            {t("common.cancel")}
          </ModernButton>
          <ModernButton loading={pending} loadingPosition="start" onClick={save}>
            {pending ? t("teach.class.schedule.saving") : t("teach.class.schedule.save")}
          </ModernButton>
        </>
      }
    >
      <Stack spacing={2.5}>
        {formError ? (
          <ModernAlert severity="error" onClose={reset} {...formErrorProps}>
            {formError}
          </ModernAlert>
        ) : null}
        {!canLock ? (
          <ModernAlert severity="info">{t("teach.class.schedule.lockedFeature")}</ModernAlert>
        ) : null}

        <ModernField id="class-override-window" label={t("teach.class.schedule.windowSection")}>
          <RadioGroup row value={windowMode} onChange={(_, v) => setWindowMode(v as Mode)}>
            {modes(true, initialWindow)}
          </RadioGroup>
          {windowMode === "set" ? (
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mt: 1 }}>
              <ModernDateTimePicker
                mode="datetime"
                label={t("teach.class.schedule.fieldFrom")}
                value={from}
                onChange={(v) => setFrom(v instanceof Date || v == null ? v : null)}
                disabled={pending}
                {...fieldProps("window.availableFrom")}
              />
              <ModernDateTimePicker
                mode="datetime"
                label={t("teach.class.schedule.fieldUntil")}
                value={until}
                onChange={(v) => setUntil(v instanceof Date || v == null ? v : null)}
                disabled={pending}
                {...fieldProps("window.availableUntil")}
              />
            </Stack>
          ) : null}
        </ModernField>

        {row.isAssignment ? (
          <ModernField id="class-override-due" label={t("teach.class.schedule.dueSection")}>
            <RadioGroup row value={dueMode} onChange={(_, v) => setDueMode(v as Mode)}>
              {modes(false, "set")}
            </RadioGroup>
            {dueMode === "set" ? (
              <ModernDateTimePicker
                mode="datetime"
                label={t("teach.class.schedule.fieldDue")}
                value={due}
                onChange={(v) => setDue(v instanceof Date || v == null ? v : null)}
                disabled={pending}
                {...fieldProps("due.dueAt")}
              />
            ) : null}
          </ModernField>
        ) : null}

        <ModernField id="class-override-password" label={t("teach.class.schedule.passwordSection")}>
          <RadioGroup row value={passwordMode} onChange={(_, v) => setPasswordMode(v as Mode)}>
            {modes(true, initialPassword)}
          </RadioGroup>
          {passwordMode === "set" ? (
            <ModernTextField
              kind="password"
              label={t("teach.class.schedule.fieldPassword")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              fullWidth
              size="small"
              disabled={pending}
              {...fieldProps(
                "password.password",
                initialPassword === "set" ? t("teach.class.schedule.passwordKeepHint") : undefined,
              )}
            />
          ) : null}
        </ModernField>
      </Stack>
    </ModernDialog>
  );
}
```

- [ ] **Step 6:** chạy test ⇒ PASS; `npm run test:i18n`, `npm run test:input-labels` ⇒ PASS. Nếu `getByRole("group", { name })`
  không tìm thấy nhóm ⇒ đọc `src/components/ModernField/index.tsx:55-103` (nhãn nối bằng `aria-labelledby` từ `id`) — không
  đổi assertion sang `getAllByRole`.

- [ ] **Step 7: Prettier + commit**

```bash
npx prettier --write "src/app/teach/classroom/[courseId]/schedule" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git branch --show-current
git add "src/app/teach/classroom/[courseId]/schedule" src/i18n/messages/en.ts src/i18n/messages/vi.ts
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(classroom): hộp thoại lịch riêng của lớp cho một mục"
```

---

### Task 15: Trang "Lịch lớp" + tab + nút dời lịch

**Files:**
- Create: `src/app/teach/classroom/[courseId]/schedule/ClassScheduleView.tsx` (+ `.test.tsx`)
- Create: `src/app/teach/classroom/[courseId]/schedule/page.tsx`
- Modify: `src/app/teach/classroom/[courseId]/components/ClassroomTabs.tsx` (+ test)

- [ ] **Step 1: Test đỏ** — tạo `ClassScheduleView.test.tsx` (cùng mock router/owner-feature/fetch như Task 14):

```tsx
import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { renderWithProviders, screen, userEvent } from "../../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ClassScheduleView from "./ClassScheduleView";
import type { ScheduleRowDto } from "./schedule-types";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock("@/contexts/OwnerEntitlementContext", () => ({ useOwnerFeature: () => true }));

const rows: ScheduleRowDto[] = [
  {
    scope: "module", id: "m1", title: "Chapter 1", depth: 0, isAssignment: false,
    course: { availableFrom: "2026-09-01T00:00:00.000Z", availableUntil: null, dueAt: null, hasPassword: true },
    override: null,
  },
  {
    scope: "lesson", id: "l1", title: "Homework", depth: 1, isAssignment: true,
    course: { availableFrom: null, availableUntil: null, dueAt: "2026-09-10T00:00:00.000Z", hasPassword: false },
    override: { windowSet: false, availableFrom: null, availableUntil: null, dueSet: true, dueAt: null, passwordSet: false, hasPassword: false },
  },
];

function renderView(status: "ACTIVE" | "ENDED" = "ACTIVE") {
  renderWithProviders(
    <SnackbarProvider>
      <ClassScheduleView classId="clsA" status={status} rows={rows} />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ success: true, data: { updated: 3 } }) }),
  );
});

describe("ClassScheduleView", () => {
  it("shows course values and what this class does", () => {
    renderView();
    expect(screen.getByText("Chapter 1")).toBeInTheDocument();
    expect(screen.getAllByText("Follows the course").length).toBeGreaterThan(0);
    expect(screen.getByText(/No due date/)).toBeInTheDocument();
  });

  it("ENDED class: read-only notice, no Edit, no Shift", () => {
    renderView("ENDED");
    expect(screen.getByText(/read-only/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Edit$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Shift whole schedule/ })).not.toBeInTheDocument();
  });

  it("Edit opens the item dialog", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getAllByRole("button", { name: /^Edit$/ })[0]!);
    expect(await screen.findByText("Class schedule — Chapter 1")).toBeInTheDocument();
  });

  it("Shift posts the number of days and reports how many items moved", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole("button", { name: /Shift whole schedule/ }));
    await user.type(screen.getByLabelText(/Days \(negative = earlier\)/), "30");
    await user.click(screen.getByRole("button", { name: /^Shift schedule$/ }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/classes/clsA/schedule/shift",
        expect.objectContaining({ method: "POST", body: JSON.stringify({ days: 30 }) }),
      ),
    );
    expect(await screen.findByText("Shifted 3 items")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });
});
```

Trong `ClassroomTabs.test.tsx` thêm:

```tsx
  it("links the class schedule tab and keeps ?class=", () => {
    // reuse this file's existing render helper with search "class=clsA"
    expect(screen.getByRole("link", { name: "Class schedule" })).toHaveAttribute(
      "href",
      "/teach/classroom/c1/schedule?class=clsA",
    );
  });
```

(đặt phần render theo đúng helper và cách mock `useSearchParams` của file đó — đọc test `"preserves ?class= on every tab link"` và
dựng giống hệt).

- [ ] **Step 2:** chạy hai file ⇒ FAIL.

- [ ] **Step 3: `ClassroomTabs.tsx`** — thêm phần tử thứ năm vào `items`:

```ts
    { href: `${base}/schedule`, label: t("teach.hub.tabs.schedule"), badge: 0 },
```

Sửa comment đầu file "Bốn tab" ⇒ "Năm tab".

- [ ] **Step 4: Tạo `ClassScheduleView.tsx`**

```tsx
"use client";

import { Box, Stack, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernPanel from "@/components/ModernPanel";
import ModernTable from "@/components/ModernTable";
import type { ModernTableColumn } from "@/components/ModernTable/types";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";
import { formatDate } from "@/utils/format";
import ClassOverrideDialog from "./ClassOverrideDialog";
import type { ScheduleRowDto } from "./schedule-types";

export default function ClassScheduleView({
  classId,
  status,
  rows,
}: {
  classId: string;
  status: "ACTIVE" | "ENDED";
  rows: ScheduleRowDto[];
}) {
  const { t, locale } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [editing, setEditing] = useState<ScheduleRowDto | null>(null);
  const [shiftOpen, setShiftOpen] = useState(false);
  const [days, setDays] = useState("");
  const [shifting, setShifting] = useState(false);
  const { formError, formErrorProps, fieldProps, submit, reset } = useFormErrors({
    t,
    idPrefix: "class-shift",
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("teach.class.requestFailed"), system: t("teach.class.requestFailed") },
  });
  const editable = status === "ACTIVE";

  const date = (iso: string) => formatDate(iso, locale, { withTime: true });
  const windowText = (from: string | null, until: string | null) =>
    !from && !until
      ? t("teach.class.schedule.alwaysOpen")
      : [
          from ? t("teach.class.schedule.from", { date: date(from) }) : null,
          until ? t("teach.class.schedule.until", { date: date(until) }) : null,
        ]
          .filter(Boolean)
          .join(" · ");
  const dueText = (dueAt: string | null) =>
    dueAt ? t("teach.class.schedule.due", { date: date(dueAt) }) : t("teach.class.schedule.noDue");
  const passwordText = (has: boolean) =>
    has ? t("teach.class.schedule.passwordOn") : t("teach.class.schedule.passwordOff");

  const courseText = (r: ScheduleRowDto) =>
    [
      windowText(r.course.availableFrom, r.course.availableUntil),
      r.isAssignment ? dueText(r.course.dueAt) : null,
      r.course.hasPassword ? passwordText(true) : null,
    ]
      .filter(Boolean)
      .join(" · ");

  const classText = (r: ScheduleRowDto) => {
    const o = r.override;
    const parts = [
      o?.windowSet ? windowText(o.availableFrom, o.availableUntil) : null,
      o?.dueSet ? dueText(o.dueAt) : null,
      o?.passwordSet ? passwordText(o.hasPassword) : null,
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(" · ") : t("teach.class.schedule.followCourse");
  };

  const columns: ModernTableColumn<ScheduleRowDto>[] = [
    {
      key: "item",
      title: t("teach.class.schedule.colItem"),
      renderFn: (r) => (
        <Typography
          variant="body2"
          sx={{ pl: r.depth * 2, fontWeight: r.scope === "module" ? 700 : 400 }}
        >
          {r.title}
        </Typography>
      ),
    },
    {
      key: "course",
      title: t("teach.class.schedule.colCourse"),
      renderFn: (r) => (
        <Typography variant="body2" color="text.secondary">
          {courseText(r)}
        </Typography>
      ),
    },
    {
      key: "class",
      title: t("teach.class.schedule.colClass"),
      renderFn: (r) => (
        <Typography variant="body2" sx={{ fontWeight: r.override ? 600 : 400 }}>
          {classText(r)}
        </Typography>
      ),
    },
    ...(editable
      ? ([
          {
            key: "action",
            title: "",
            align: "right" as const,
            renderFn: (r: ScheduleRowDto) => (
              <ModernButton size="small" buttonVariant="ghost" onClick={() => setEditing(r)}>
                {t("teach.class.schedule.edit")}
              </ModernButton>
            ),
          },
        ] as ModernTableColumn<ScheduleRowDto>[])
      : []),
  ];

  const shift = async () => {
    setShifting(true);
    try {
      const result = await submit<{ updated: number }>(() =>
        apiFetch(`/api/classes/${classId}/schedule/shift`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ days: Number(days) }),
        }),
      );
      if (result.ok) {
        snackbar.success(t("teach.class.schedule.shiftDone", { count: result.data?.updated ?? 0 }));
        setShiftOpen(false);
        setDays("");
        router.refresh();
      }
    } finally {
      setShifting(false);
    }
  };

  return (
    <Stack spacing={2}>
      {!editable ? <ModernAlert severity="info">{t("teach.class.schedule.endedReadonly")}</ModernAlert> : null}
      <ModernPanel
        title={t("teach.hub.tabs.schedule")}
        action={
          editable ? (
            <ModernButton size="small" buttonVariant="secondary" onClick={() => setShiftOpen(true)}>
              {t("teach.class.schedule.shift")}
            </ModernButton>
          ) : null
        }
        bodyPadding={false}
      >
        <ModernTable columns={columns} data={rows} rowKey="id" paginated={false} flush />
      </ModernPanel>

      {editing ? (
        <ClassOverrideDialog open onClose={() => setEditing(null)} classId={classId} row={editing} />
      ) : null}

      <ModernDialog
        open={shiftOpen}
        onClose={shifting ? () => {} : () => setShiftOpen(false)}
        title={t("teach.class.schedule.shiftTitle")}
        maxWidth="sm"
        footer={
          <>
            <ModernButton buttonVariant="ghost" disabled={shifting} onClick={() => setShiftOpen(false)}>
              {t("common.cancel")}
            </ModernButton>
            <ModernButton loading={shifting} loadingPosition="start" onClick={shift}>
              {shifting ? t("teach.class.schedule.shifting") : t("teach.class.schedule.shiftConfirm")}
            </ModernButton>
          </>
        }
      >
        <Stack spacing={2}>
          {formError ? (
            <ModernAlert severity="error" onClose={reset} {...formErrorProps}>
              {formError}
            </ModernAlert>
          ) : null}
          <Typography variant="body2" color="text.secondary">
            {t("teach.class.schedule.shiftIntro")}
          </Typography>
          <Box sx={{ maxWidth: 240 }}>
            <ModernTextField
              type="number"
              label={t("teach.class.schedule.shiftDays")}
              value={days}
              onChange={(e) => setDays(e.target.value)}
              fullWidth
              size="small"
              disabled={shifting}
              {...fieldProps("days")}
            />
          </Box>
        </Stack>
      </ModernDialog>
    </Stack>
  );
}
```

Trước khi viết, đọc props của `ModernPanel` (`action`, `bodyPadding`) và `ModernTable` (`rowKey`, `paginated`, `flush`) — cả hai đã được
`RosterTable.tsx:286-329` dùng đúng như trên; nếu `ModernButton` không có `buttonVariant="secondary"` thì dùng biến thể mà
`ClassBar.tsx` dùng cho nút phụ.

- [ ] **Step 5: Tạo `page.tsx`**

```tsx
import { Box } from "@mui/material";
import ModernEmptyState from "@/components/ModernEmptyState";
import { CalendarIcon } from "@/components/icons";
import { OwnerEntitlementProvider } from "@/contexts/OwnerEntitlementContext";
import { getT } from "@/i18n/server";
import { getClassScheduleTree } from "@/lib/class-schedule-write";
import { getCourseOwner } from "@/lib/course-access";
import { getCatalog } from "@/lib/entitlements";
import { buildSnapshot } from "@/lib/entitlements-core";
import { requireClassroomAccess } from "../access";
import ClassScheduleView from "./ClassScheduleView";
import type { ScheduleRowDto } from "./schedule-types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Tab Lịch lớp — lịch khoá + ghi đè của lớp đang chọn (pha 3, P3-2). */
export default async function ClassroomSchedulePage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ class?: string }>;
}) {
  const { courseId } = await params;
  const { class: classId } = await searchParams;
  const { activeClass } = await requireClassroomAccess(courseId, classId);
  const t = await getT();

  if (!activeClass || activeClass.kind === "OPEN") {
    return (
      <Box sx={{ py: 2 }}>
        <ModernEmptyState
          icon={<CalendarIcon size={32} />}
          description={t("teach.class.schedule.openClassEmpty")}
        />
      </Box>
    );
  }

  const [tree, owner, { catalog }] = await Promise.all([
    getClassScheduleTree(activeClass.id),
    getCourseOwner(courseId),
    getCatalog(),
  ]);
  // Lock gates resolve on the course OWNER's tier (D-219).
  const ownerSnapshot = buildSnapshot(catalog, {
    planKey: owner?.ownerTier ?? "free",
    isAdmin: false,
  });
  const rows = JSON.parse(JSON.stringify(tree.rows)) as ScheduleRowDto[];

  return (
    <OwnerEntitlementProvider snapshot={ownerSnapshot}>
      <ClassScheduleView classId={activeClass.id} status={activeClass.status} rows={rows} />
    </OwnerEntitlementProvider>
  );
}
```

(`CalendarIcon` có sẵn ở `src/components/icons/CalendarIcon.tsx`, xuất qua `src/components/icons/index.ts` — đã kiểm 2026-10-29.)

- [ ] **Step 6:** `npx vitest run "src/app/teach/classroom/[courseId]"` rồi `npm run test:i18n`, `npm run test:input-labels`,
  `npm run typecheck` ⇒ PASS.

- [ ] **Step 7: Prettier + commit**

```bash
npx prettier --write "src/app/teach/classroom/[courseId]/schedule" "src/app/teach/classroom/[courseId]/components/ClassroomTabs.tsx" "src/app/teach/classroom/[courseId]/components/ClassroomTabs.test.tsx"
git branch --show-current
git add "src/app/teach/classroom/[courseId]"
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "feat(classroom): tab Lịch lớp + dời toàn bộ lịch N ngày (P3-4)"
```

---

### Task 16: Cổng kiểm, migration, rà tay, Decision Log, memory

- [ ] **Step 1: Toàn bộ cổng** — mỗi lệnh phải xanh:

```bash
npm run lint
npm run typecheck
npm run test:i18n
npm run test:input-labels
npm run test:new-files
npm run test:layout-guard
npm test
npm run build
```

`npm run test:layout-guard` phải **không** liệt kê file chịu lực nào (kiểm thêm:
`git diff --name-only master...HEAD | rg "PlayerRail|LessonPane|ClientWrapper|Providers|layout.tsx|player-route"` ⇒ rỗng).

- [ ] **Step 2: Soát cưỡng chế**

- `rg -n "lessonLockTiers\(" src --glob '!*.test.*'` — mọi lời gọi có tham số thứ hai; chỗ nào còn `NO_OVERRIDES` phải là nơi
  người xem **không thể** ở lớp `MANAGED` (ghi lý do trong checkpoint).
- `rg -n "computeModuleLock\(" src --glob '!*.test.*'` — mọi lời gọi ngoài `module-gating.ts` đọc giá trị đã qua `applyLockOverride`.
- `rg -n "\.dueAt" src/app/api src/lib --glob '!*.test.*'` — mọi chỗ học sinh đọc hạn đi qua `resolveDueAt`.

- [ ] **Step 3: Áp migration (hỏi owner trước — DB dùng chung)**

```bash
npm run db:migrate:deploy
npx prisma migrate status
```

- [ ] **Step 4: Cổng layout (khuyến nghị — dữ liệu khoá của player đã đổi đường đi)** — `npm run seed:qa-layout` rồi
  `LAYOUT_PLAYER_URL=<link ?share= của khoá qa-layout> npm run test:layout`. Dán số đo vào Decision Log. **Không** commit token.

- [ ] **Step 5: Rà tay trên `npm run dev`** (skill `verify` nếu dùng được) — ghi kết quả từng mục:
1. Khoá có "Chương 2 mở 15/9". Lớp "Tháng 10": tab Lịch lớp ⇒ "Dời toàn bộ lịch…" 30 ⇒ dòng Chương 2 cột "Lớp này" = "Mở 15/10".
2. Học sinh lớp "Tháng 10" ngày 20/9 ⇒ Chương 2 khoá; học sinh lớp "Tháng 9" ⇒ mở.
3. Đặt mật khẩu riêng cho Chương 3 ở lớp "Tháng 10" ⇒ học sinh lớp đó nhập mật khẩu khoá ⇒ sai; nhập mật khẩu lớp ⇒ mở.
4. Bài tập `allowLate=false`, hạn khoá hôm qua, lớp gia hạn tới mai ⇒ học sinh lớp đó nộp được; học sinh lớp khác bị chặn.
5. Chủ khoá mô phỏng học sinh ⇒ thấy lịch **khoá**. Co-teacher sửa lịch lớp được. Tài khoản free: nút "Đặt riêng" bị khoá cho
   mở/đóng + mật khẩu, không khoá cho hạn nộp; "Bỏ cho lớp này" vẫn lưu được.

- [ ] **Step 6: Decision Log** — entry `D-<n>` cuối mảng: P3-2…P3-6 đã làm, quyết định Cách C thay S3 (ghi `"reverses": true` cho
  Đ6/§3.4/§4 của spec gốc), số đo cổng + layout, kết quả rà tay, migration, rủi ro còn mở (spec §6).

- [ ] **Step 7: Docs + memory**
- `docs/learning-platform-redesign.md` §5 (module gating): thêm một câu — lịch / mật khẩu có thể ghi đè theo lớp
  (`ClassScheduleOverride`), áp qua `lessonLockTiers(…, overrides)`.
- Blueprint `docs/md/04-*.md` + `docs/html/04-*.html` (ghi danh / lớp) — đây là thay đổi cấu trúc ⇒ cập nhật **cả hai** theo luật
  blueprint (đọc code thật, trích `file:line`).
- Memory `class-cohort-epic.md`: pha 3 xong, nợ còn lại; dòng chỉ mục `MEMORY.md`.

- [ ] **Step 8: Commit docs + checkpoint**

```bash
git branch --show-current
git add docs
git -c user.name="lcdkhoa" -c user.email="lcdkhoa@hotmail.com" commit -m "docs: Decision Log + blueprint lớp học pha 3 đợt 2"
```

Báo owner: số đo, rà tay, rủi ro. Owner chuyển Opus review 4 vai (D-409). **Không** tự merge, **không** đánh tag.
