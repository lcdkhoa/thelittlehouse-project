# Khoá Nhóm & Bài học (mật khẩu + lịch) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: **superpowers:executing-plans** (Inline Execution —
> CLAUDE.md cấm subagent khi thi hành plan). **Model khi thi hành: Sonnet mới nhất, effort
> `medium`** (D-409). Thi hành xong, **review bằng Opus mới nhất với đủ 4 vai Tech Lead/SA · PM ·
> BA · QA** (Task 14) trước khi merge. Steps dùng checkbox (`- [ ]`).

**Goal:** Giáo viên đặt mật khẩu và lịch mở/đóng cho Nhóm (`Section`) và Bài học (`Lesson`), không
chỉ Chương; server chặn nội dung theo khoá gộp 3 tầng.

**Architecture:** Thêm 3 cột khoá vào `sections`/`lessons` và hai bảng `section_unlocks` /
`lesson_unlocks`. Một hàm thuần `computeAccessLock` (trong `src/lib/module-gating.ts`) gộp tầng
chương → nhóm → bài và trả **tầng chặn ngoài cùng**; mọi nơi đang gọi `computeModuleLock` để quyết
định nội dung của **bài** chuyển sang hàm này. Ghi cấu hình đi qua helper `resolveLockWrite`; mở khoá
đi qua handler chung `handleUnlock`.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9, Prisma 7 (PostgreSQL, schema
`littlehouse`), zod 4, Vitest + Testing Library, Playwright (`test:layout`).

**Spec:** `docs/superpowers/specs/2026-10-07-section-lesson-access-lock-design.md` — đọc trước, bảng
BR-1…BR-14 là luật.

## Global Constraints

- Nhánh: `feat/section-lesson-access-lock` (từ `master`). Trước mỗi commit chạy `git branch --show-current`.
- Commit với tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, **không** có dòng `Co-Authored-By`. Luôn
  `git commit ... -- <paths>` (thiếu pathspec là commit MỌI thứ đang staged). Message nhiều dòng:
  `git commit -F <file>`.
- `npx prettier --write <file đã sửa>` trước commit. **Không** `npm run format`.
- Cổng gói: **chỉ** `FEATURES.MODULE_ACCESS_LOCK`, qua `requireFeatureForTier(ownerTier, …)`, chỉ khi
  BẬT khoá; gỡ khoá không bao giờ bị gác. Client dùng `useOwnerFeature` (D-219).
- `passwordHash` của nhóm/bài **không bao giờ** có trong response (BR-9).
- Chủ khoá / co-teacher ACCEPTED / admin bỏ qua khoá; `simulate` chịu khoá như học sinh (BR-5).
- Mọi chữ người dùng thấy đi qua i18n, đủ `vi.ts` **và** `en.ts`.
- Coverage code mới ≥ ~70% (D-234). Test theo hành vi, đủ vai (D-213). Test viết sau code phải
  đột biến code để thấy nó đỏ được.
- `LessonPane.tsx`, `PlayerRail.tsx` là file chịu lực layout ⇒ `npm run test:layout` + ghi số đo.
- Migration viết tay, áp bằng `npm run db:migrate:deploy` (không dùng `migrate dev`).

## Review Focus

1. **Rò thân bài qua RSC:** `learn/page.tsx:159` đọc R2 trực tiếp, không qua `getLessonGate`. Bài khoá
   ở tầng nhóm/bài mà điều kiện vẫn đọc `module.lock` ⇒ thân bài lộ. Test ở Task 10.
2. **Rò `passwordHash`:** route trả nguyên hàng Prisma (`jsonOk(updated)`, `...lesson`). Mỗi route
   ghi/đọc nhóm/bài có test `not.toHaveProperty("passwordHash")` (Task 5, 9).
3. **Mở khoá chéo tầng:** mở mật khẩu chương không được mở nhóm; id unlock của bài này không mở bài
   khác. Test ở Task 2 và Task 7.
4. **Re-hash/xoá mật khẩu ngoài ý muốn:** `LessonEditor` có 3 chỗ PATCH; chỉ `saveMeta` gửi trường
   khoá, và chỉ gửi `password` khi giáo viên gõ mới hoặc bật "Gỡ mật khẩu". Test ở Task 12.
5. **Mô phỏng:** chủ khoá đang `simulate=1` nhập mật khẩu nhóm/bài phải mở được (cookie), không 403.
   Bug có sẵn với chương — test đỏ trước ở Task 11.

---

## File map

| File                                                                                                                                                                            | Trách nhiệm                                                              | Task |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ---- |
| `prisma/schema.prisma`, `prisma/migrations/20261007120000_section_lesson_access_lock/migration.sql`                                                                             | cột + bảng mới                                                           | 1    |
| `src/lib/module-gating.ts` (+test)                                                                                                                                              | `computeAccessLock`, `lessonLockTiers`                                   | 2    |
| `src/lib/validation.ts` (+test)                                                                                                                                                 | `accessLockShape`, schema nhóm/bài                                       | 3    |
| `src/utils/get-course.ts`                                                                                                                                                       | `serializeLockable`                                                      | 3    |
| `src/lib/course-access.ts` (+test)                                                                                                                                              | `getSectionContext.ownerTier`, `loadUnlockedIds`, `getLessonGate` 3 tầng | 3, 7 |
| `src/lib/access-lock-write.ts` (+test, mới)                                                                                                                                     | luật gác khi ghi cấu hình khoá                                           | 4    |
| `src/app/api/modules/[id]/route.ts`                                                                                                                                             | dùng `resolveLockWrite`                                                  | 4    |
| `src/app/api/sections/[id]/route.ts`, `src/app/api/modules/[id]/sections/route.ts`, `src/app/api/lessons/[id]/route.ts`, `src/app/api/modules/[id]/lessons/route.ts` (+test)    | ghi khoá, không lộ hash                                                  | 5    |
| `src/lib/access-unlock.ts` (+test, mới), `src/app/api/{modules,sections,lessons}/[id]/unlock/route.ts` (+test)                                                                  | mở khoá 3 tầng                                                           | 6    |
| `src/utils/get-course.ts`, `src/app/api/modules/[id]/route.ts` GET, `src/app/api/courses/[id]/attachments/route.ts`, `src/app/api/courses/[id]/guest-progress/route.ts` (+test) | đọc khoá hiệu lực                                                        | 8    |
| `src/utils/get-course-player.ts` (+test)                                                                                                                                        | `PlayerGroup.lock`, `PlayerLesson.lock`                                  | 9    |
| `src/app/courses/[slug]/learn/page.tsx`                                                                                                                                         | đọc thân bài theo `lesson.lock`                                          | 10   |
| `src/app/courses/components/UnlockForm.tsx`, `LessonPane.tsx`, `PlayerRail.tsx` (+test), i18n                                                                                   | UI player                                                                | 11   |
| `src/app/teach/components/AccessLockFields.tsx` (+test, mới), `CourseEditor.tsx`, `LessonEditor.tsx`, `src/app/teach/lessons/[id]/page.tsx`, i18n                               | UI editor                                                                | 12   |
| `src/lib/class-lifecycle.ts`, `course-backup-{schema,export,restore}.ts`, `owner-transfer.ts` (+test)                                                                           | phần phụ                                                                 | 13   |
| `docs/…`, `docs/changelogs.html`                                                                                                                                                | tài liệu, Decision Log                                                   | 14   |

---

### Task 1: Schema + migration

**Files:**

- Modify: `prisma/schema.prisma` (model `User` ~`:106`, `Lesson` `:802-863`, `Section` `:1066-1079`)
- Create: `prisma/migrations/20261007120000_section_lesson_access_lock/migration.sql`

**Interfaces:**

- Produces: Prisma models `SectionUnlock` (`prisma.sectionUnlock`, unique `sectionId_userId`),
  `LessonUnlock` (`prisma.lessonUnlock`, unique `lessonId_userId`); cột `passwordHash`,
  `availableFrom`, `availableUntil` và quan hệ `unlocks` trên `Section` và `Lesson`.

- [ ] **Step 1: Sửa `schema.prisma`**

Trong `model User`, ngay dưới dòng `unlocks                ModuleUnlock[]`:

```prisma
  sectionUnlocks         SectionUnlock[]
  lessonUnlocks          LessonUnlock[]
```

Trong `model Lesson`, ngay trước `createdAt`:

```prisma
  // ── Gating config (D-410; null = open). Cùng nghĩa với Module — xem module-gating.ts.
  passwordHash        String?
  availableFrom       DateTime?
  availableUntil      DateTime?
  unlocks             LessonUnlock[]
```

Trong `model Section`, ngay sau `lessons   Lesson[]`:

```prisma
  // ── Gating config (D-410; null = open). Cùng nghĩa với Module — xem module-gating.ts.
  passwordHash   String?
  availableFrom  DateTime?
  availableUntil DateTime?
  unlocks        SectionUnlock[]
```

Ngay sau `model ModuleUnlock { … }`:

```prisma
model SectionUnlock {
  id         String   @id @default(cuid())
  sectionId  String
  section    Section  @relation(fields: [sectionId], references: [id], onDelete: Cascade)
  userId     String
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  unlockedAt DateTime @default(now())

  @@unique([sectionId, userId])
  @@index([userId])
  @@map("section_unlocks")
  @@schema("littlehouse")
}

model LessonUnlock {
  id         String   @id @default(cuid())
  lessonId   String
  lesson     Lesson   @relation(fields: [lessonId], references: [id], onDelete: Cascade)
  userId     String
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  unlockedAt DateTime @default(now())

  @@unique([lessonId, userId])
  @@index([userId])
  @@map("lesson_unlocks")
  @@schema("littlehouse")
}
```

- [ ] **Step 2: Viết migration tay**

`prisma/migrations/20261007120000_section_lesson_access_lock/migration.sql`:

```sql
-- Khoá mật khẩu + lịch cho Nhóm và Bài học (D-410). Thuần cộng thêm, nullable, không
-- default: code cũ không đọc các cột/bảng này, nên áp trước hay sau deploy đều được.

ALTER TABLE "littlehouse"."sections" ADD COLUMN "passwordHash" TEXT;
ALTER TABLE "littlehouse"."sections" ADD COLUMN "availableFrom" TIMESTAMP(3);
ALTER TABLE "littlehouse"."sections" ADD COLUMN "availableUntil" TIMESTAMP(3);

ALTER TABLE "littlehouse"."lessons" ADD COLUMN "passwordHash" TEXT;
ALTER TABLE "littlehouse"."lessons" ADD COLUMN "availableFrom" TIMESTAMP(3);
ALTER TABLE "littlehouse"."lessons" ADD COLUMN "availableUntil" TIMESTAMP(3);

CREATE TABLE "littlehouse"."section_unlocks" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "unlockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "section_unlocks_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "littlehouse"."lesson_unlocks" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "unlockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lesson_unlocks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "section_unlocks_userId_idx" ON "littlehouse"."section_unlocks"("userId");
CREATE UNIQUE INDEX "section_unlocks_sectionId_userId_key" ON "littlehouse"."section_unlocks"("sectionId", "userId");
CREATE INDEX "lesson_unlocks_userId_idx" ON "littlehouse"."lesson_unlocks"("userId");
CREATE UNIQUE INDEX "lesson_unlocks_lessonId_userId_key" ON "littlehouse"."lesson_unlocks"("lessonId", "userId");

ALTER TABLE "littlehouse"."section_unlocks" ADD CONSTRAINT "section_unlocks_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "littlehouse"."sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."section_unlocks" ADD CONSTRAINT "section_unlocks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."lesson_unlocks" ADD CONSTRAINT "lesson_unlocks_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "littlehouse"."lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."lesson_unlocks" ADD CONSTRAINT "lesson_unlocks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

- [ ] **Step 3: Sinh client và kiểm schema khớp migration**

Run: `npm run db:generate`
Expected: "Generated Prisma Client" không lỗi.

Run: `npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url "$DIRECT_URL" --script`
Expected: in ra script **rỗng** (hoặc chỉ comment). Nếu lệnh hỏng ở shadow DB (gotcha đã biết,
memory `prisma-migrate-dev-shadow-db-broken`), bỏ bước này và ghi lại; đừng dùng `migrate dev`.

- [ ] **Step 4: Áp migration vào DB dev**

Run: `npm run db:migrate:deploy`
Expected: "1 migration applied" (`20261007120000_section_lesson_access_lock`).

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20261007120000_section_lesson_access_lock/migration.sql
git commit -m "feat(db): cột khoá + bảng unlock cho nhóm và bài học (D-410)" -- prisma/schema.prisma prisma/migrations/20261007120000_section_lesson_access_lock/migration.sql
```

---

### Task 2: Bộ máy khoá gộp 3 tầng

**Files:**

- Modify: `src/lib/module-gating.ts`
- Test: `src/lib/module-gating.test.ts`

**Interfaces:**

- Consumes: `computeModuleLock`, `ModuleLock`, `LockReason` (có sẵn).
- Produces:

  ```ts
  export type LockScope = "module" | "section" | "lesson";
  export interface LockColumns {
    passwordHash?: string | null;
    availableFrom?: Date | null;
    availableUntil?: Date | null;
  }
  export interface LockTier {
    scope: LockScope;
    id: string;
    passwordHash: string | null;
    availableFrom: Date | null;
    availableUntil: Date | null;
  }
  export interface AccessLock extends ModuleLock {
    scope: LockScope | null;
    targetId: string | null;
  }
  export const OPEN_ACCESS_LOCK: AccessLock;
  export function lessonLockTiers(input: {
    module: { id: string } & LockColumns;
    section: ({ id: string } & LockColumns) | null;
    lesson: { id: string } & LockColumns;
  }): LockTier[];
  export function computeAccessLock(opts: {
    tiers: LockTier[];
    unlockedIds: ReadonlySet<string>;
    isOwnerOrAdmin: boolean;
    now?: Date;
  }): AccessLock;
  ```

- [ ] **Step 1: Viết test đỏ** — sửa dòng import đầu `src/lib/module-gating.test.ts` thành
      `import { computeAccessLock, computeModuleLock, lessonLockTiers, OPEN_ACCESS_LOCK } from "./module-gating";`
      rồi thêm vào cuối file:

```ts
describe("computeAccessLock (D-410)", () => {
  const NOW = new Date("2026-10-07T00:00:00Z");
  const FUTURE = new Date("2999-01-01T00:00:00Z");
  const PAST = new Date("2000-01-01T00:00:00Z");
  const open = { passwordHash: null, availableFrom: null, availableUntil: null };
  const tiers = (over: { m?: object; s?: object | null; l?: object } = {}) =>
    lessonLockTiers({
      module: { id: "m1", ...open, ...over.m },
      section: over.s === null ? null : { id: "s1", ...open, ...over.s },
      lesson: { id: "l1", ...open, ...over.l },
    });
  const run = (t: ReturnType<typeof tiers>, unlocked: string[] = [], staff = false) =>
    computeAccessLock({
      tiers: t,
      unlockedIds: new Set(unlocked),
      isOwnerOrAdmin: staff,
      now: NOW,
    });

  it("mở khi cả ba tầng đều mở", () => {
    expect(run(tiers())).toEqual(OPEN_ACCESS_LOCK);
  });

  it("bài không thuộc nhóm chỉ có hai tầng", () => {
    expect(tiers({ s: null }).map((t) => t.scope)).toEqual(["module", "lesson"]);
  });

  it("khoá bằng mật khẩu ở tầng NHÓM thì báo scope section", () => {
    const lock = run(tiers({ s: { passwordHash: "h" } }));
    expect(lock).toMatchObject({
      locked: true,
      scope: "section",
      targetId: "s1",
      reasons: ["password"],
    });
  });

  it("khoá lịch ở tầng BÀI thì báo scope lesson", () => {
    const lock = run(tiers({ l: { availableFrom: FUTURE } }));
    expect(lock).toMatchObject({
      locked: true,
      scope: "lesson",
      targetId: "l1",
      reasons: ["schedule_before"],
    });
  });

  it("tầng chặn là tầng NGOÀI CÙNG (BR-3)", () => {
    const lock = run(
      tiers({ m: { availableUntil: PAST }, s: { passwordHash: "h" }, l: { passwordHash: "h" } }),
    );
    expect(lock).toMatchObject({ scope: "module", targetId: "m1", reasons: ["schedule_after"] });
  });

  it("mở chương KHÔNG mở nhóm (BR-4)", () => {
    const lock = run(tiers({ m: { passwordHash: "h" }, s: { passwordHash: "h" } }), ["m1"]);
    expect(lock).toMatchObject({ locked: true, scope: "section" });
  });

  it("mở đủ các tầng có mật khẩu thì bài mở", () => {
    const t = tiers({
      m: { passwordHash: "h" },
      s: { passwordHash: "h" },
      l: { passwordHash: "h" },
    });
    expect(run(t, ["m1", "s1", "l1"]).locked).toBe(false);
  });

  it("unlock của bài khác không mở bài này", () => {
    expect(run(tiers({ l: { passwordHash: "h" } }), ["l2"]).locked).toBe(true);
  });

  it("đã mở mật khẩu vẫn bị khoá lịch của cùng tầng", () => {
    const lock = run(tiers({ l: { passwordHash: "h", availableFrom: FUTURE } }), ["l1"]);
    expect(lock).toMatchObject({ locked: true, reasons: ["schedule_before"] });
  });

  it("nhân sự (owner/co-teacher/admin) bỏ qua mọi tầng", () => {
    const t = tiers({
      m: { passwordHash: "h" },
      s: { availableFrom: FUTURE },
      l: { availableUntil: PAST },
    });
    expect(run(t, [], true).locked).toBe(false);
  });

  it("cột undefined (hàng select thiếu cột) được coi là null", () => {
    const t = lessonLockTiers({ module: { id: "m1" }, section: null, lesson: { id: "l1" } });
    expect(t[1]).toEqual({
      scope: "lesson",
      id: "l1",
      passwordHash: null,
      availableFrom: null,
      availableUntil: null,
    });
  });
});
```

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run src/lib/module-gating.test.ts`
Expected: FAIL — `computeAccessLock` / `lessonLockTiers` / `OPEN_ACCESS_LOCK` không tồn tại.

- [ ] **Step 3: Cài đặt** — thêm vào cuối `src/lib/module-gating.ts`:

```ts
// ─── Khoá gộp 3 tầng: chương → nhóm → bài (D-410) ─────────────────────────────

export type LockScope = "module" | "section" | "lesson";

/** Ba cột khoá, như một hàng Prisma đã select. `undefined` được coi là null. */
export interface LockColumns {
  passwordHash?: string | null;
  availableFrom?: Date | null;
  availableUntil?: Date | null;
}

export interface LockTier {
  scope: LockScope;
  id: string;
  passwordHash: string | null;
  availableFrom: Date | null;
  availableUntil: Date | null;
}

/**
 * Khoá hiệu lực của một BÀI: chính là `ModuleLock` của tầng chặn, cộng tầng nào
 * (`scope`) và id của tầng đó (`targetId`) — UI dùng cặp này để biết gọi route mở
 * khoá nào. Là siêu tập của `ModuleLock`, nên chỗ nào đọc `lock.locked` không đổi.
 */
export interface AccessLock extends ModuleLock {
  scope: LockScope | null;
  targetId: string | null;
}

export const OPEN_ACCESS_LOCK: AccessLock = {
  locked: false,
  reasons: [],
  hasPassword: false,
  availableFrom: null,
  availableUntil: null,
  scope: null,
  targetId: null,
};

function toTier(scope: LockScope, row: { id: string } & LockColumns): LockTier {
  return {
    scope,
    id: row.id,
    passwordHash: row.passwordHash ?? null,
    availableFrom: row.availableFrom ?? null,
    availableUntil: row.availableUntil ?? null,
  };
}

/** Các tầng chứa một bài, theo thứ tự NGOÀI → TRONG. Bài không thuộc nhóm có hai tầng. */
export function lessonLockTiers(input: {
  module: { id: string } & LockColumns;
  section: ({ id: string } & LockColumns) | null;
  lesson: { id: string } & LockColumns;
}): LockTier[] {
  return [
    toTier("module", input.module),
    ...(input.section ? [toTier("section", input.section)] : []),
    toTier("lesson", input.lesson),
  ];
}

/**
 * Bài bị khoá khi BẤT KỲ tầng nào khoá (BR-2). Trả tầng ĐẦU TIÊN bị khoá — tức tầng
 * ngoài cùng (BR-3): học sinh mở tầng ngoài trước rồi mới thấy form của tầng trong.
 * `unlockedIds` chứa id đã mở bằng mật khẩu của CẢ BA loại (cuid không trùng giữa
 * các bảng), nên mở chương không bao giờ mở nhóm (BR-4).
 */
export function computeAccessLock(opts: {
  tiers: LockTier[];
  unlockedIds: ReadonlySet<string>;
  isOwnerOrAdmin: boolean;
  now?: Date;
}): AccessLock {
  const now = opts.now ?? new Date();
  for (const tier of opts.tiers) {
    const lock = computeModuleLock({
      passwordHash: tier.passwordHash,
      availableFrom: tier.availableFrom,
      availableUntil: tier.availableUntil,
      isUnlocked: opts.unlockedIds.has(tier.id),
      isOwnerOrAdmin: opts.isOwnerOrAdmin,
      now,
    });
    if (lock.locked) return { ...lock, scope: tier.scope, targetId: tier.id };
  }
  return OPEN_ACCESS_LOCK;
}
```

Sửa doc comment đầu file: "Module gating engine" → "Gating engine (module / section / lesson)".

- [ ] **Step 4: Chạy, thấy xanh**

Run: `npx vitest run src/lib/module-gating.test.ts`
Expected: PASS toàn bộ (test cũ của `computeModuleLock` vẫn xanh).

- [ ] **Step 5: Đột biến chứng minh test đỏ được** — tạm đổi `return { ...lock, scope… }` thành
      chỉ chạy khi `tier.scope === "module"`; chạy lại, phải thấy ít nhất 3 test đỏ; hoàn tác.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/lib/module-gating.ts src/lib/module-gating.test.ts
git commit -m "feat(gating): computeAccessLock gộp 3 tầng chương/nhóm/bài (D-410)" -- src/lib/module-gating.ts src/lib/module-gating.test.ts
```

---

### Task 3: Schema zod, `serializeLockable`, `getSectionContext.ownerTier`

**Files:**

- Modify: `src/lib/validation.ts:308-366`, `src/utils/get-course.ts:71-80`, `src/lib/course-access.ts:136-158`
- Test: `src/lib/validation.test.ts` (đã có — thêm `describe`), `src/lib/course-access.test.ts:176-191`, `src/utils/get-course.test.ts`

**Interfaces:**

- Produces:
  - `sectionCreateSchema`, `sectionUpdateSchema` nhận thêm `password?: string | null`, `availableFrom?: Date | null`, `availableUntil?: Date | null`, refine cửa sổ lịch.
  - `lessonUpdateSchema` nhận thêm ba trường đó, refine cửa sổ lịch. `lessonCreateSchema` **không** đổi.
  - `serializeLockable<T extends { passwordHash?: string | null }>(row: T): Omit<T, "passwordHash"> & { hasPassword: boolean }` ở `src/utils/get-course.ts`; `serializeModule` thành alias của nó.
  - `getSectionContext(id)` trả thêm `ownerTier: string`.

- [ ] **Step 1: Test đỏ cho validation** — thêm vào `src/lib/validation.test.ts`:

```ts
import {
  lessonCreateSchema,
  lessonUpdateSchema,
  sectionCreateSchema,
  sectionUpdateSchema,
} from "./validation";

describe("access lock fields on section/lesson (D-410)", () => {
  const from = "2026-10-10T00:00:00.000Z";
  const until = "2026-10-01T00:00:00.000Z";

  it("section create + update nhận mật khẩu và lịch", () => {
    expect(
      sectionCreateSchema.parse({ title: "A", password: "pw", availableFrom: from }),
    ).toMatchObject({
      password: "pw",
      availableFrom: new Date(from),
    });
    expect(sectionUpdateSchema.parse({ password: null })).toEqual({ password: null });
  });

  it("từ chối cửa sổ đảo ngược ở nhóm và bài (BR-7)", () => {
    expect(() =>
      sectionUpdateSchema.parse({ availableFrom: from, availableUntil: until }),
    ).toThrow();
    expect(() =>
      lessonUpdateSchema.parse({ availableFrom: from, availableUntil: until }),
    ).toThrow();
  });

  it("lesson update nhận trường khoá; lesson create thì KHÔNG", () => {
    expect(lessonUpdateSchema.parse({ password: "pw" })).toEqual({ password: "pw" });
    expect(lessonCreateSchema.parse({ title: "L", password: "pw" })).not.toHaveProperty("password");
  });

  it("mật khẩu rỗng bị từ chối", () => {
    expect(() => sectionUpdateSchema.parse({ password: "" })).toThrow();
  });
});
```

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run src/lib/validation.test.ts -t "access lock fields"`
Expected: FAIL (trường `password` bị strip / không có refine).

- [ ] **Step 3: Cài đặt validation** — trong `src/lib/validation.ts`, thay khối `moduleCreateShape` …
      `lessonUpdateSchema` (`:308-366`) bằng:

```ts
// Ba trường khoá truy cập dùng chung cho chương / nhóm / bài (D-410).
// `password`: undefined = giữ nguyên, null = gỡ, chuỗi = đặt mới.
const accessLockShape = {
  password: z.string().min(1).nullable().optional(),
  availableFrom: z.coerce.date().nullable().optional(),
  availableUntil: z.coerce.date().nullable().optional(),
};

const moduleCreateShape = {
  title: z.string().trim().min(1, "title is required"),
  summary: z.string().trim().min(1).optional(),
  sortOrder: z.number().int().optional(),
  ...accessLockShape,
};
```

Giữ nguyên `moduleWindowRefine`, `moduleWindowRefineOpts`, `moduleCreateSchema`, `moduleUpdateSchema`.
Sửa phần section:

```ts
// Section (sub-module). `moduleId` comes from the route. Khoá truy cập: D-410.
const sectionCreateShape = {
  title: z.string().trim().min(1, "title is required"),
  sortOrder: z.number().int().optional(),
  ...accessLockShape,
};
export const sectionCreateSchema = z
  .object(sectionCreateShape)
  .refine(moduleWindowRefine, moduleWindowRefineOpts);
export const sectionUpdateSchema = z
  .object(sectionCreateShape)
  .partial()
  .refine(moduleWindowRefine, moduleWindowRefineOpts);
```

Sửa dòng `lessonUpdateSchema`:

```ts
// PATCH: `type`/`optional` carry create defaults — see `withoutDefaults`. Left
// in, a title-only PATCH rewrote `type` to READING and turned a VIDEO lesson
// into a reading one. Khoá truy cập chỉ có ở PATCH (form tạo bài không có ô này).
export const lessonUpdateSchema = z
  .object({ ...withoutDefaults(lessonCreateShape), ...accessLockShape })
  .partial()
  .refine(moduleWindowRefine, moduleWindowRefineOpts);
```

- [ ] **Step 4: Test đỏ cho `serializeLockable` và `getSectionContext`**

Trong `src/utils/get-course.test.ts` thêm:

```ts
import { serializeLockable } from "./get-course";

describe("serializeLockable (D-410)", () => {
  it("bỏ passwordHash, thêm hasPassword", () => {
    const out = serializeLockable({ id: "s1", passwordHash: "salt:hash" });
    expect(out).toEqual({ id: "s1", hasPassword: true });
    expect(out).not.toHaveProperty("passwordHash");
  });
  it("hash null hoặc thiếu ⇒ hasPassword false", () => {
    expect(serializeLockable({ id: "s1", passwordHash: null }).hasPassword).toBe(false);
    expect(serializeLockable({ id: "s1" }).hasPassword).toBe(false);
  });
});
```

Trong `src/lib/course-access.test.ts`, sửa test `getSectionContext resolves module + course owner`
(`:176-191`): mock trả `course: { ownerId: "owner1", owner: { tier: "premium", tierExpiresAt: null } }`
và kỳ vọng thêm `ownerTier: "premium"`. Thêm một case `owner: null` ⇒ `ownerTier: "free"`
(xem `effectiveTier` ở `src/lib/subscription-core.ts` để biết giá trị trả khi tier null — **đọc trước,
đừng đoán**).

- [ ] **Step 5: Cài đặt**

`src/utils/get-course.ts`, thay `serializeModule` (`:71-80`):

```ts
/**
 * Strip `passwordHash` from a module / section / lesson row, exposing only
 * `hasPassword` (BR-9, D-410). Works for flat rows and rows-with-children alike.
 */
export function serializeLockable<T extends { passwordHash?: string | null }>(
  row: T,
): Omit<T, "passwordHash"> & { hasPassword: boolean } {
  const { passwordHash, ...rest } = row;
  return { ...rest, hasPassword: passwordHash != null };
}

/** Giữ tên cũ cho các route chương đang dùng. */
export const serializeModule = serializeLockable;
```

`src/lib/course-access.ts` `getSectionContext` (`:136-158`): thêm `ownerTier: string` vào kiểu trả,
select `course: { select: { ownerId: true, owner: { select: { tier: true, tierExpiresAt: true } } } }`,
và trả `ownerTier: effectiveTier(section.module.course.owner?.tier, section.module.course.owner?.tierExpiresAt, new Date())`
— y hệt `getModuleContext` (`:108-134`).

- [ ] **Step 6: Chạy, thấy xanh**

Run: `npx vitest run src/lib/validation.test.ts src/utils/get-course.test.ts src/lib/course-access.test.ts "src/app/api/modules"`
Expected: PASS. (Route chương dùng `serializeModule` — alias phải giữ chúng xanh.)

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/lib/validation.ts src/lib/validation.test.ts src/utils/get-course.ts src/utils/get-course.test.ts src/lib/course-access.ts src/lib/course-access.test.ts
git commit -m "feat(gating): schema khoá cho nhóm/bài + serializeLockable (D-410)" -- src/lib/validation.ts src/lib/validation.test.ts src/utils/get-course.ts src/utils/get-course.test.ts src/lib/course-access.ts src/lib/course-access.test.ts
```

---

### Task 4: Helper ghi cấu hình khoá `resolveLockWrite`

**Files:**

- Create: `src/lib/access-lock-write.ts`, `src/lib/access-lock-write.test.ts`
- Modify: `src/app/api/modules/[id]/route.ts:66-122`

**Interfaces:**

- Consumes: `requireFeatureForTier`, `FEATURES.MODULE_ACCESS_LOCK`, `hashModulePassword`.
- Produces:

  ```ts
  export interface LockWriteInput {
    password?: string | null;
    availableFrom?: Date | null;
    availableUntil?: Date | null;
  }
  export interface LockWriteData {
    passwordHash?: string | null;
    availableFrom?: Date | null;
    availableUntil?: Date | null;
  }
  export async function resolveLockWrite(
    input: LockWriteInput,
    opts: {
      ownerTier: string;
      loadCurrent: () => Promise<{
        availableFrom: Date | null;
        availableUntil: Date | null;
      } | null>;
    },
  ): Promise<LockWriteData>;
  ```

- [ ] **Step 1: Test đỏ** — `src/lib/access-lock-write.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/entitlements", () => ({ requireFeatureForTier: vi.fn() }));

import { resolveLockWrite } from "./access-lock-write";
import { requireFeatureForTier } from "@/lib/entitlements";
import { verifyModulePassword } from "@/lib/module-password";

const gate = vi.mocked(requireFeatureForTier);
const D1 = new Date("2026-10-10T00:00:00Z");
const D2 = new Date("2026-10-20T00:00:00Z");
const none = async () => null;
const fromSet = async () => ({ availableFrom: D1, availableUntil: null });

beforeEach(() => vi.clearAllMocks());

describe("resolveLockWrite (BR-8)", () => {
  it("không có trường khoá ⇒ data rỗng, không gác", async () => {
    expect(await resolveLockWrite({}, { ownerTier: "free", loadCurrent: none })).toEqual({});
    expect(gate).not.toHaveBeenCalled();
  });

  it("đặt mật khẩu ⇒ gác trên tier CHỦ KHOÁ và băm mật khẩu", async () => {
    const data = await resolveLockWrite(
      { password: "pw" },
      { ownerTier: "premium", loadCurrent: none },
    );
    expect(gate).toHaveBeenCalledWith("premium", "module_access_lock");
    expect(verifyModulePassword("pw", data.passwordHash as string)).toBe(true);
  });

  it("gỡ mật khẩu ⇒ không gác, ghi null", async () => {
    expect(
      await resolveLockWrite({ password: null }, { ownerTier: "free", loadCurrent: none }),
    ).toEqual({ passwordHash: null });
    expect(gate).not.toHaveBeenCalled();
  });

  it("mốc lịch chuyển null → có giá trị ⇒ gác", async () => {
    await resolveLockWrite({ availableFrom: D1 }, { ownerTier: "free", loadCurrent: none });
    expect(gate).toHaveBeenCalledTimes(1);
  });

  it("form gửi lại mốc đã có + gỡ mốc kia ⇒ KHÔNG gác (chủ đã hạ gói vẫn gỡ được)", async () => {
    const data = await resolveLockWrite(
      { availableFrom: D1, availableUntil: null },
      { ownerTier: "free", loadCurrent: fromSet },
    );
    expect(gate).not.toHaveBeenCalled();
    expect(data).toEqual({ availableFrom: D1, availableUntil: null });
  });

  it("đổi mốc đã có sang ngày khác ⇒ không gác", async () => {
    await resolveLockWrite({ availableFrom: D2 }, { ownerTier: "free", loadCurrent: fromSet });
    expect(gate).not.toHaveBeenCalled();
  });

  it("cổng ném ⇒ lỗi lan ra, không trả data", async () => {
    gate.mockRejectedValueOnce(new Error("FEATURE_LOCKED"));
    await expect(
      resolveLockWrite({ password: "pw" }, { ownerTier: "free", loadCurrent: none }),
    ).rejects.toThrow("FEATURE_LOCKED");
  });
});
```

Ghi chú: chuỗi `"module_access_lock"` trong assertion phải trùng giá trị của
`FEATURES.MODULE_ACCESS_LOCK` — mở `src/configs/features.ts` để xác nhận trước khi chạy.

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run src/lib/access-lock-write.test.ts`
Expected: FAIL — không tìm thấy module `./access-lock-write`.

- [ ] **Step 3: Cài đặt** — `src/lib/access-lock-write.ts`:

```ts
import "server-only";
import { FEATURES } from "@/configs/features";
import { requireFeatureForTier } from "@/lib/entitlements";
import { hashModulePassword } from "@/lib/module-password";

/**
 * Luật GHI cấu hình khoá truy cập, dùng chung cho chương / nhóm / bài (D-410, BR-8).
 * Tách nguyên văn từ PATCH /api/modules/[id] để ba route không lệch nhau.
 *
 * Chỉ gác khi BẬT: đặt mật khẩu mới, hoặc một mốc lịch chuyển null → có giá trị.
 * Form gửi lại TOÀN BỘ trường khi lưu, nên "trong body có mốc khác null" không có
 * nghĩa là đang bật khoá — phải so với hàng hiện tại (đọc lười, chỉ khi cần).
 * Gỡ khoá không bao giờ bị gác: chủ khoá đã hạ gói phải luôn tắt được.
 */
export interface LockWriteInput {
  password?: string | null;
  availableFrom?: Date | null;
  availableUntil?: Date | null;
}

export interface LockWriteData {
  passwordHash?: string | null;
  availableFrom?: Date | null;
  availableUntil?: Date | null;
}

export async function resolveLockWrite(
  input: LockWriteInput,
  opts: {
    ownerTier: string;
    /** Hàng hiện tại; trả null khi đang TẠO mới. */
    loadCurrent: () => Promise<{ availableFrom: Date | null; availableUntil: Date | null } | null>;
  },
): Promise<LockWriteData> {
  const { password, availableFrom, availableUntil } = input;
  const settingPassword = typeof password === "string" && password.length > 0;
  const touchesFrom = availableFrom !== undefined;
  const touchesUntil = availableUntil !== undefined;

  let settingSchedule = false;
  if ((touchesFrom && availableFrom != null) || (touchesUntil && availableUntil != null)) {
    const current = await opts.loadCurrent();
    const wasFromSet = (current?.availableFrom ?? null) != null;
    const wasUntilSet = (current?.availableUntil ?? null) != null;
    settingSchedule =
      (touchesFrom && availableFrom != null && !wasFromSet) ||
      (touchesUntil && availableUntil != null && !wasUntilSet);
  }
  if (settingPassword || settingSchedule) {
    await requireFeatureForTier(opts.ownerTier, FEATURES.MODULE_ACCESS_LOCK);
  }

  const data: LockWriteData = {};
  if (touchesFrom) data.availableFrom = availableFrom;
  if (touchesUntil) data.availableUntil = availableUntil;
  if (password !== undefined) {
    data.passwordHash = password === null ? null : hashModulePassword(password);
  }
  return data;
}
```

- [ ] **Step 4: Chạy, thấy xanh**

Run: `npx vitest run src/lib/access-lock-write.test.ts`
Expected: PASS.

- [ ] **Step 5: Route chương dùng helper** — trong `src/app/api/modules/[id]/route.ts` PATCH, thay
      `:75-117` bằng:

```ts
const { password, availableFrom, availableUntil, ...rest } = moduleUpdateSchema.parse(
  await req.json(),
);
// Luật gác bật/gỡ khoá: xem access-lock-write.ts (D-410, tách từ chính route này).
const lockData = await resolveLockWrite(
  { password, availableFrom, availableUntil },
  {
    ownerTier: ctx.ownerTier,
    loadCurrent: () =>
      prisma.module.findUnique({
        where: { id },
        select: { availableFrom: true, availableUntil: true },
      }),
  },
);

const updated = await prisma.module.update({
  where: { id },
  data: { ...rest, ...lockData },
});
```

Xoá import không còn dùng (`Prisma`, `FEATURES`, `requireFeatureForTier`, `hashModulePassword`) và
thêm `import { resolveLockWrite } from "@/lib/access-lock-write";`. **Chú ý test hiện có mock
`@/lib/entitlements`** — helper import nó qua cùng module id, nên mock vẫn ăn.

- [ ] **Step 6: Hành vi chương không đổi**

Run: `npx vitest run "src/app/api/modules/[id]/route.test.ts"`
Expected: PASS **không sửa test nào**. Nếu một test đỏ: dừng, so lại với code cũ — helper phải
tương đương từng nhánh; không được sửa assertion.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/lib/access-lock-write.ts src/lib/access-lock-write.test.ts "src/app/api/modules/[id]/route.ts"
git commit -m "refactor(gating): tách luật ghi khoá thành resolveLockWrite (D-410)" -- src/lib/access-lock-write.ts src/lib/access-lock-write.test.ts "src/app/api/modules/[id]/route.ts"
```

---

### Task 5: Route ghi nhóm/bài nhận khoá, không lộ hash

**Files:**

- Modify: `src/app/api/sections/[id]/route.ts`, `src/app/api/modules/[id]/sections/route.ts`,
  `src/app/api/lessons/[id]/route.ts`, `src/app/api/modules/[id]/lessons/route.ts`
- Test: các file `route.test.ts` cùng thư mục (đã có)

**Interfaces:**

- Consumes: `resolveLockWrite` (Task 4), `serializeLockable` (Task 3), `getSectionContext().ownerTier`
  (Task 3), `getLessonContext().ownerTier`, `getModuleContext().ownerTier` (có sẵn).
- Produces: response của 4 route chứa `hasPassword`, không chứa `passwordHash`.

- [ ] **Step 1: Test đỏ — `src/app/api/sections/[id]/route.test.ts`**

Thêm `vi.mock("@/lib/entitlements", () => ({ requireFeatureForTier: vi.fn() }));` cạnh các mock
khác, import `requireFeatureForTier`, và đổi `sectionCtx` thành có `ownerTier: "premium"`. Thêm:

```ts
describe("PATCH /api/sections/[id] — khoá truy cập (D-410)", () => {
  beforeEach(() => {
    mockedGetSectionContext.mockResolvedValue(sectionCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
  });

  it("đặt mật khẩu: gác trên tier chủ khoá, lưu hash, KHÔNG trả hash", async () => {
    prismaMock.section.update.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({
        id: "s1",
        title: "A",
        ...data,
      }),
    );
    const res = await PATCH(makeReq({ password: "pw" }), params);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(vi.mocked(requireFeatureForTier)).toHaveBeenCalledWith("premium", "module_access_lock");
    const written = prismaMock.section.update.mock.calls[0][0].data;
    expect(typeof written.passwordHash).toBe("string");
    expect(json.data).not.toHaveProperty("passwordHash");
    expect(json.data.hasPassword).toBe(true);
  });

  it("chủ khoá không đủ gói ⇒ 403, không ghi", async () => {
    vi.mocked(requireFeatureForTier).mockRejectedValueOnce(new AuthError(403, "FEATURE_LOCKED"));
    const res = await PATCH(makeReq({ password: "pw" }), params);
    expect(res.status).toBe(403);
    expect(prismaMock.section.update).not.toHaveBeenCalled();
  });

  it("gỡ mật khẩu khi đã hạ gói ⇒ được, không gác", async () => {
    prismaMock.section.update.mockResolvedValue({ id: "s1", title: "A", passwordHash: null });
    const res = await PATCH(makeReq({ password: null }), params);
    expect(res.status).toBe(200);
    expect(vi.mocked(requireFeatureForTier)).not.toHaveBeenCalled();
  });

  it("cửa sổ lịch đảo ngược ⇒ 400", async () => {
    const res = await PATCH(
      makeReq({ availableFrom: "2026-10-10T00:00:00Z", availableUntil: "2026-10-01T00:00:00Z" }),
      params,
    );
    expect(res.status).toBe(400);
  });
});
```

Ghi chú: `FEATURE_LOCKED` thật được ném dưới dạng gì? Mở `src/lib/entitlements.ts` xem
`requireFeatureForTier` ném lớp lỗi nào và `handleApiError` map nó ra status nào, rồi dùng đúng lớp
đó trong `mockRejectedValueOnce` (thay `AuthError` nếu khác). **Đọc trước, đừng đoán.**

- [ ] **Step 2: Test đỏ — `src/app/api/modules/[id]/sections/route.test.ts`** (POST): một case tạo
      nhóm có `password` ⇒ gác + hash ghi + response không có `passwordHash`; một case tạo không có
      trường khoá ⇒ không gác. Mock `@/lib/entitlements` như trên; context từ `getModuleContext` có
      `ownerTier`.

- [ ] **Step 3: Test đỏ — `src/app/api/lessons/[id]/route.test.ts`**

  - PATCH `{ password: "pw" }` ⇒ gác `(ownerTier, "module_access_lock")`, `data.passwordHash` là
    chuỗi, body trả không có `passwordHash`, có `hasPassword: true`.
  - PATCH `{ title: "x" }` ⇒ **không** có khoá nào trong `data` ghi xuống, không gác.
  - GET khi hàng Prisma có `passwordHash: "salt:hash"` ⇒ body không có `passwordHash`.
  - `src/app/api/modules/[id]/lessons/route.test.ts` POST: hàng tạo có `passwordHash: null` ⇒ body
    có `hasPassword: false`, không có `passwordHash`.

- [ ] **Step 4: Chạy, thấy đỏ**

Run: `npx vitest run "src/app/api/sections" "src/app/api/modules/[id]/sections" "src/app/api/lessons/[id]/route.test.ts" "src/app/api/modules/[id]/lessons"`
Expected: các case mới FAIL; case cũ xanh.

- [ ] **Step 5: Cài đặt `PATCH /api/sections/[id]`**

```ts
import { resolveLockWrite } from "@/lib/access-lock-write";
import { serializeLockable } from "@/utils/get-course";
// …
await requirePermission(req, "update", "section", { courseId: ctx.courseId });
const { password, availableFrom, availableUntil, ...rest } = sectionUpdateSchema.parse(
  await req.json(),
);
const lockData = await resolveLockWrite(
  { password, availableFrom, availableUntil },
  {
    ownerTier: ctx.ownerTier,
    loadCurrent: () =>
      prisma.section.findUnique({
        where: { id },
        select: { availableFrom: true, availableUntil: true },
      }),
  },
);

const updated = await prisma.section.update({ where: { id }, data: { ...rest, ...lockData } });
return jsonOk(serializeLockable(updated));
```

Sửa comment đầu handler: "Rename / reorder / lock (D-410) a sub-module."

- [ ] **Step 6: Cài đặt `POST /api/modules/[id]/sections`**

```ts
const { password, availableFrom, availableUntil, ...rest } = sectionCreateSchema.parse(
  await req.json(),
);
const lockData = await resolveLockWrite(
  { password, availableFrom, availableUntil },
  { ownerTier: ctx.ownerTier, loadCurrent: async () => null },
);
const created = await prisma.section.create({ data: { ...rest, ...lockData, moduleId } });
return jsonOk(serializeLockable(created), 201);
```

- [ ] **Step 7: Cài đặt `src/app/api/lessons/[id]/route.ts`**

GET: thay `return jsonOk({ ...lesson, … })` bằng `return jsonOk({ ...serializeLockable(lesson), videoUrl: …, audioUrl: …, audioTranscript: … })` (giữ nguyên ba trường giữ lại theo khoá).

PATCH: ngay sau `requirePermission`:

```ts
const { password, availableFrom, availableUntil, ...data } = lessonUpdateSchema.parse(
  await req.json(),
);
const lockData = await resolveLockWrite(
  { password, availableFrom, availableUntil },
  {
    ownerTier: ctx.ownerTier,
    loadCurrent: () =>
      prisma.lesson.findUnique({
        where: { id },
        select: { availableFrom: true, availableUntil: true },
      }),
  },
);
```

Mọi chỗ sau đó trong handler vẫn đọc `data` (không chứa trường khoá). Đổi lệnh ghi thành
`prisma.lesson.update({ where: { id }, data: { ...data, ...lockData } })` và
`return jsonOk(serializeLockable(updated));`.

`src/app/api/modules/[id]/lessons/route.ts`: `return jsonOk(serializeLockable(created), 201);`.

- [ ] **Step 8: Rà mọi chỗ khác trả hàng Section/Lesson thô**

Run: `grep -rn "prisma.section\.\(create\|update\|findUnique\|findMany\)\|prisma.lesson\.\(create\|update\)" src/app/api --include=route.ts`
Với mỗi kết quả: response có chứa nguyên hàng không? Nếu có ⇒ bọc `serializeLockable`. Đã biết
`lessons/[id]/content/route.ts:83` chỉ trả `{ ok: true }` (an toàn). Ghi danh sách đã rà vào
commit message.

- [ ] **Step 9: Chạy, thấy xanh**

Run: `npx vitest run "src/app/api/sections" "src/app/api/modules" "src/app/api/lessons/[id]/route.test.ts"`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
npx prettier --write "src/app/api/sections/[id]/route.ts" "src/app/api/sections/[id]/route.test.ts" "src/app/api/modules/[id]/sections/route.ts" "src/app/api/modules/[id]/sections/route.test.ts" "src/app/api/lessons/[id]/route.ts" "src/app/api/lessons/[id]/route.test.ts" "src/app/api/modules/[id]/lessons/route.ts" "src/app/api/modules/[id]/lessons/route.test.ts"
git commit -m "feat(api): ghi khoá cho nhóm/bài, không lộ passwordHash (D-410)" -- "src/app/api/sections/[id]" "src/app/api/modules/[id]/sections" "src/app/api/lessons/[id]/route.ts" "src/app/api/lessons/[id]/route.test.ts" "src/app/api/modules/[id]/lessons"
```

---

### Task 6: Mở khoá 3 tầng — handler chung + 2 route mới

**Files:**

- Create: `src/lib/access-unlock.ts`, `src/lib/access-unlock.test.ts`,
  `src/app/api/sections/[id]/unlock/route.ts` (+`route.test.ts`),
  `src/app/api/lessons/[id]/unlock/route.ts` (+`route.test.ts`)
- Modify: `src/app/api/modules/[id]/unlock/route.ts`

**Interfaces:**

- Consumes: `LockScope` (Task 2), `getCourseViewAccess`, `verifyModulePassword`, `enforceRateLimit`,
  `parseSimUnlock`/`serializeSimUnlock`/`simUnlockCookieName`, `moduleUnlockSchema`.
- Produces: `export async function handleUnlock(req: NextRequest, scope: LockScope, targetId: string): Promise<Response>`.

- [ ] **Step 1: Test đỏ — `src/lib/access-unlock.test.ts`**

Sao **toàn bộ** khung mock từ `src/app/api/modules/[id]/unlock/route.test.ts:1-75` (prisma,
`@/lib/auth`, `@/lib/course-access`, `@/lib/rate-limit`, `next/headers`), đổi import thành
`import { handleUnlock } from "./access-unlock";`, rồi viết `describe.each` cho ba scope:

```ts
const CASES = [
  {
    scope: "module",
    findModel: "module",
    unlockModel: "moduleUnlock",
    key: "moduleId_userId",
    row: (h: string) => ({ passwordHash: h, courseId: "c1" }),
  },
  {
    scope: "section",
    findModel: "section",
    unlockModel: "sectionUnlock",
    key: "sectionId_userId",
    row: (h: string) => ({ passwordHash: h, module: { courseId: "c1" } }),
  },
  {
    scope: "lesson",
    findModel: "lesson",
    unlockModel: "lessonUnlock",
    key: "lessonId_userId",
    row: (h: string) => ({ passwordHash: h, module: { courseId: "c1" } }),
  },
] as const;

describe.each(CASES)("handleUnlock — $scope", (c) => {
  const url = `http://localhost/api/x/t1/unlock`;
  function arm() {
    mockedRequireAuth.mockResolvedValue(learner as never);
    prismaMock[c.findModel].findUnique.mockResolvedValue(c.row(storedHash));
    mockedGetCourseViewAccess.mockResolvedValue({
      isOwnerOrAdmin: false,
      canViewContent: true,
    } as never);
  }

  it("đúng mật khẩu ⇒ ghi unlock của ĐÚNG bảng", async () => {
    arm();
    const res = await handleUnlock(makeReq({ password: "correct-horse" }, url), c.scope, "t1");
    expect(res.status).toBe(200);
    expect(prismaMock[c.unlockModel].upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { [c.key]: { [c.key.split("_")[0]]: "t1", userId: "u1" } },
      }),
    );
  });

  it("sai mật khẩu ⇒ 403, không ghi", async () => {
    arm();
    const res = await handleUnlock(makeReq({ password: "nope" }, url), c.scope, "t1");
    expect(res.status).toBe(403);
    expect(prismaMock[c.unlockModel].upsert).not.toHaveBeenCalled();
  });

  it("đích không có mật khẩu ⇒ 400", async () => {
    arm();
    prismaMock[c.findModel].findUnique.mockResolvedValue(c.row(null as never));
    expect((await handleUnlock(makeReq({ password: "x" }, url), c.scope, "t1")).status).toBe(400);
  });

  it("không xem được nội dung ⇒ 404", async () => {
    arm();
    mockedGetCourseViewAccess.mockResolvedValue({
      isOwnerOrAdmin: false,
      canViewContent: false,
    } as never);
    expect(
      (await handleUnlock(makeReq({ password: "correct-horse" }, url), c.scope, "t1")).status,
    ).toBe(404);
  });

  it("đích không tồn tại ⇒ 404", async () => {
    arm();
    prismaMock[c.findModel].findUnique.mockResolvedValue(null);
    expect((await handleUnlock(makeReq({ password: "x" }, url), c.scope, "t1")).status).toBe(404);
  });

  it("mô phỏng bởi nhân sự ⇒ ghi cookie, KHÔNG ghi DB", async () => {
    arm();
    mockedRequireAuth.mockResolvedValue(teacher as never);
    mockedGetCourseViewAccess.mockResolvedValue({
      isOwnerOrAdmin: true,
      canViewContent: true,
    } as never);
    const res = await handleUnlock(
      makeReq({ password: "correct-horse" }, `${url}?simulate=1`),
      c.scope,
      "t1",
    );
    expect(res.status).toBe(200);
    expect(cookieStore.set).toHaveBeenCalledWith("lh-sim-unlock-c1", "t1", expect.anything());
    expect(prismaMock[c.unlockModel].upsert).not.toHaveBeenCalled();
  });

  it("giáo viên ngoài đội ngũ, không mô phỏng ⇒ assertLearner chặn", async () => {
    arm();
    mockedRequireAuth.mockResolvedValue(teacher as never);
    mockedAssertLearner.mockImplementation(() => {
      throw new AuthError(403, "learners only");
    });
    expect(
      (await handleUnlock(makeReq({ password: "correct-horse" }, url), c.scope, "t1")).status,
    ).toBe(403);
  });
});
```

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run src/lib/access-unlock.test.ts`
Expected: FAIL — không có `./access-unlock`.

- [ ] **Step 3: Cài đặt** — `src/lib/access-unlock.ts`. Chép **nguyên thứ tự** các bước của
      `src/app/api/modules/[id]/unlock/route.ts:22-89`, chỉ đổi phần đọc đích và phần ghi:

```ts
import "server-only";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { assertLearner, requireAuth } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import type { LockScope } from "@/lib/module-gating";
import { verifyModulePassword } from "@/lib/module-password";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { parseSimUnlock, serializeSimUnlock, simUnlockCookieName } from "@/lib/sim-unlock";
import { moduleUnlockSchema } from "@/lib/validation";

const LABEL: Record<LockScope, string> = { module: "Module", section: "Section", lesson: "Lesson" };

/** Đích mở khoá: hash + khoá học chứa nó. null = không tồn tại. */
async function loadTarget(
  scope: LockScope,
  id: string,
): Promise<{ passwordHash: string | null; courseId: string } | null> {
  if (scope === "module") {
    return prisma.module.findUnique({
      where: { id },
      select: { passwordHash: true, courseId: true },
    });
  }
  const row =
    scope === "section"
      ? await prisma.section.findUnique({
          where: { id },
          select: { passwordHash: true, module: { select: { courseId: true } } },
        })
      : await prisma.lesson.findUnique({
          where: { id },
          select: { passwordHash: true, module: { select: { courseId: true } } },
        });
  return row ? { passwordHash: row.passwordHash, courseId: row.module.courseId } : null;
}

async function recordUnlock(scope: LockScope, id: string, userId: string): Promise<void> {
  if (scope === "module") {
    await prisma.moduleUnlock.upsert({
      where: { moduleId_userId: { moduleId: id, userId } },
      update: {},
      create: { moduleId: id, userId },
    });
  } else if (scope === "section") {
    await prisma.sectionUnlock.upsert({
      where: { sectionId_userId: { sectionId: id, userId } },
      update: {},
      create: { sectionId: id, userId },
    });
  } else {
    await prisma.lessonUnlock.upsert({
      where: { lessonId_userId: { lessonId: id, userId } },
      update: {},
      create: { lessonId: id, userId },
    });
  }
}

/**
 * Mở khoá bằng mật khẩu cho một tầng (chương / nhóm / bài — D-410). Thứ tự các
 * phép kiểm giữ NGUYÊN của route chương cũ: xác thực → (vai học viên, trừ khi xin
 * mô phỏng) → rate-limit → đích tồn tại → quyền xem nội dung → nhánh mô phỏng →
 * có mật khẩu → so mật khẩu → ghi. Lịch (nếu có) vẫn khoá riêng sau khi mở.
 */
export async function handleUnlock(
  req: NextRequest,
  scope: LockScope,
  targetId: string,
): Promise<Response> {
  const notFound = `${LABEL[scope]} not found`;
  try {
    const user = await requireAuth(req);
    const wantsSimulate = req.nextUrl.searchParams.get("simulate") === "1";
    // Teachers author, they don't learn (D-151) — staff bypass every lock anyway.
    if (!wantsSimulate) assertLearner(user);

    await enforceRateLimit(`${user.id}:${targetId}`, {
      name: `${scope}-unlock`,
      limit: 10,
      windowSec: 300,
    });

    const target = await loadTarget(scope, targetId);
    if (!target) return jsonError(404, notFound);

    const access = await getCourseViewAccess(target.courseId, user);
    if (!access?.canViewContent) return jsonError(404, notFound);

    const simulate = wantsSimulate && access.isOwnerOrAdmin;
    if (wantsSimulate && !simulate) assertLearner(user);

    if (target.passwordHash == null) {
      return jsonError(400, `${LABEL[scope]} is not password protected`);
    }

    const { password } = moduleUnlockSchema.parse(await req.json());
    if (!verifyModulePassword(password, target.passwordHash)) {
      return jsonError(403, "Incorrect password");
    }

    if (simulate) {
      // Không ghi DB (D-349). Cookie mô phỏng chứa id của MỌI tầng — cuid không trùng.
      const jar = await cookies();
      const name = simUnlockCookieName(target.courseId);
      const next = serializeSimUnlock([...parseSimUnlock(jar.get(name)?.value), targetId]);
      jar.set(name, next, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      });
      return jsonOk({ unlocked: true, simulated: true });
    }

    await recordUnlock(scope, targetId, user.id);
    return jsonOk({ unlocked: true });
  } catch (error) {
    return handleApiError(error, `POST /api/${scope}s/[id]/unlock`);
  }
}
```

**Trước khi coi là xong:** đặt route cũ và helper cạnh nhau, đối chiếu từng dòng: thông điệp lỗi
404/400/403 và context của `handleApiError` (`"POST /api/modules/[id]/unlock"`) phải giữ nguyên chữ
nếu test cũ assert chúng. Nếu test cũ assert context chính xác, truyền context qua tham số thay vì
dựng chuỗi.

- [ ] **Step 4: Ba route mỏng**

`src/app/api/modules/[id]/unlock/route.ts` (giữ comment đầu mô tả hành vi):

```ts
import type { NextRequest } from "next/server";
import { handleUnlock } from "@/lib/access-unlock";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/modules/[id]/unlock ────────────────────────────────────────────
// Verify a module's password for the current user. Body chung: access-unlock.ts.
export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return handleUnlock(req, "module", id);
}
```

`src/app/api/sections/[id]/unlock/route.ts` và `src/app/api/lessons/[id]/unlock/route.ts`: y hệt,
đổi `"module"` thành `"section"` / `"lesson"` và tiêu đề comment.

Mỗi route mới có `route.test.ts` tối thiểu (bắt buộc theo quy tắc file mới): mock `@/lib/access-unlock`
và assert route gọi `handleUnlock(req, "<scope>", "<id từ params>")` và trả nguyên response.

- [ ] **Step 5: Chạy, thấy xanh — kể cả test cũ của route chương**

Run: `npx vitest run src/lib/access-unlock.test.ts "src/app/api/modules/[id]/unlock" "src/app/api/sections/[id]/unlock" "src/app/api/lessons/[id]/unlock"`
Expected: PASS. Test cũ `modules/[id]/unlock/route.test.ts` xanh **không sửa**.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/lib/access-unlock.ts src/lib/access-unlock.test.ts "src/app/api/modules/[id]/unlock/route.ts" "src/app/api/sections/[id]/unlock" "src/app/api/lessons/[id]/unlock"
git commit -m "feat(api): mở khoá mật khẩu cho nhóm và bài (D-410)" -- src/lib/access-unlock.ts src/lib/access-unlock.test.ts "src/app/api/modules/[id]/unlock/route.ts" "src/app/api/sections/[id]/unlock" "src/app/api/lessons/[id]/unlock"
```

---

### Task 7: `getLessonGate` 3 tầng + `loadUnlockedIds`

**Files:**

- Modify: `src/lib/course-access.ts:261-353`
- Test: `src/lib/course-access.test.ts`

**Interfaces:**

- Consumes: `computeAccessLock`, `lessonLockTiers`, `AccessLock` (Task 2); `readSimUnlockedModuleIds`.
- Produces:
  - `getLessonGate(...)` trả `lock: AccessLock` (thay `ModuleLock`; siêu tập nên route không đổi).
  - `export async function loadUnlockedIds(userId: string | null, courseId: string, opts?: { simulate?: boolean }): Promise<Set<string>>` — id đã mở của cả ba bảng trong khoá học, cộng cookie mô phỏng khi `simulate`.

- [ ] **Step 1: Test đỏ** — trong `describe("getLessonGate")` của `src/lib/course-access.test.ts`,
      mở rộng `lessonRow` để nhận khoá tầng nhóm/bài mà không phá test cũ:

```ts
const lessonRowWith = (
  tiers: { section?: Record<string, unknown> | null; lesson?: Record<string, unknown> } = {},
) => ({
  ...lessonRow({ id: "m1" }),
  passwordHash: null,
  availableFrom: null,
  availableUntil: null,
  unlocks: [],
  ...tiers.lesson,
  section:
    tiers.section === undefined || tiers.section === null
      ? null
      : {
          id: "s1",
          passwordHash: null,
          availableFrom: null,
          availableUntil: null,
          unlocks: [],
          ...tiers.section,
        },
});

const FUTURE = new Date("2999-01-01");

it("D-410: học sinh bị chặn bởi khoá NHÓM", async () => {
  prismaMock.lesson.findUnique.mockResolvedValue(lessonRowWith({ section: { passwordHash: "h" } }));
  const gate = await getLessonGate("l1", stranger);
  expect(gate?.lock).toMatchObject({ locked: true, scope: "section", targetId: "s1" });
});

it("D-410: học sinh bị chặn bởi khoá lịch của BÀI", async () => {
  prismaMock.lesson.findUnique.mockResolvedValue(
    lessonRowWith({ lesson: { availableFrom: FUTURE } }),
  );
  const gate = await getLessonGate("l1", stranger);
  expect(gate?.lock).toMatchObject({ locked: true, scope: "lesson", targetId: "l1" });
});

it("D-410: học sinh đã mở mật khẩu bài ⇒ mở", async () => {
  prismaMock.lesson.findUnique.mockResolvedValue(
    lessonRowWith({ lesson: { passwordHash: "h", unlocks: [{ id: "u" }] } }),
  );
  expect((await getLessonGate("l1", stranger))?.lock.locked).toBe(false);
});

it.each([
  ["owner", owner],
  ["admin", admin],
])("D-410: %s bỏ qua khoá nhóm + bài", async (_n, viewer) => {
  prismaMock.lesson.findUnique.mockResolvedValue(
    lessonRowWith({ section: { passwordHash: "h" }, lesson: { availableFrom: FUTURE } }),
  );
  expect((await getLessonGate("l1", viewer))?.lock.locked).toBe(false);
});

it("D-410: co-teacher ACCEPTED bỏ qua khoá nhóm", async () => {
  const row = lessonRowWith({ section: { passwordHash: "h" } });
  row.module.course.teachers = [{ id: "ct" }] as never;
  prismaMock.lesson.findUnique.mockResolvedValue(row);
  expect((await getLessonGate("l1", otherTeacher))?.lock.locked).toBe(false);
});

it("D-410: chủ khoá đang mô phỏng bị khoá nhóm chặn, cookie mở được", async () => {
  prismaMock.lesson.findUnique.mockResolvedValue(lessonRowWith({ section: { passwordHash: "h" } }));
  expect((await getLessonGate("l1", owner, { simulate: true }))?.lock.locked).toBe(true);
  cookieValue.current = "s1";
  expect((await getLessonGate("l1", owner, { simulate: true }))?.lock.locked).toBe(false);
});
```

Đảm bảo `beforeEach` (hoặc `afterEach`) reset `cookieValue.current = undefined` — đọc block
`beforeEach` có sẵn ở `:41` trước khi thêm.

Thêm `describe("loadUnlockedIds")`:

```ts
describe("loadUnlockedIds (D-410)", () => {
  it("gộp id của ba bảng unlock trong khoá học", async () => {
    prismaMock.moduleUnlock.findMany.mockResolvedValue([{ moduleId: "m1" }]);
    prismaMock.sectionUnlock.findMany.mockResolvedValue([{ sectionId: "s1" }]);
    prismaMock.lessonUnlock.findMany.mockResolvedValue([{ lessonId: "l1" }]);
    expect([...(await loadUnlockedIds("u1", "c1"))].sort()).toEqual(["l1", "m1", "s1"]);
    expect(prismaMock.sectionUnlock.findMany).toHaveBeenCalledWith({
      where: { userId: "u1", section: { module: { courseId: "c1" } } },
      select: { sectionId: true },
    });
  });
  it("người xem vô danh ⇒ rỗng, không truy vấn", async () => {
    expect((await loadUnlockedIds(null, "c1")).size).toBe(0);
    expect(prismaMock.moduleUnlock.findMany).not.toHaveBeenCalled();
  });
  it("simulate ⇒ cộng id trong cookie", async () => {
    cookieValue.current = "s9";
    expect((await loadUnlockedIds(null, "c1", { simulate: true })).has("s9")).toBe(true);
  });
});
```

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run src/lib/course-access.test.ts`
Expected: case D-410 FAIL; case cũ xanh.

- [ ] **Step 3: Cài đặt**

Thêm vào `src/lib/course-access.ts` (import `computeAccessLock`, `lessonLockTiers`, `type AccessLock`
từ `./module-gating`; giữ import `computeModuleLock`/`ModuleLock` nếu còn dùng):

```ts
/**
 * Id đã mở bằng mật khẩu của người xem trong một khoá học — gộp chương / nhóm / bài
 * (D-410). Cộng cookie mô phỏng khi `simulate` (D-349): cookie chứa id mọi tầng.
 */
export async function loadUnlockedIds(
  userId: string | null,
  courseId: string,
  opts: { simulate?: boolean } = {},
): Promise<Set<string>> {
  const ids = new Set<string>();
  if (userId) {
    const [mods, secs, lessons] = await Promise.all([
      prisma.moduleUnlock.findMany({
        where: { userId, module: { courseId } },
        select: { moduleId: true },
      }),
      prisma.sectionUnlock.findMany({
        where: { userId, section: { module: { courseId } } },
        select: { sectionId: true },
      }),
      prisma.lessonUnlock.findMany({
        where: { userId, lesson: { module: { courseId } } },
        select: { lessonId: true },
      }),
    ]);
    mods.forEach((u) => ids.add(u.moduleId));
    secs.forEach((u) => ids.add(u.sectionId));
    lessons.forEach((u) => ids.add(u.lessonId));
  }
  if (opts.simulate) {
    for (const id of await readSimUnlockedModuleIds(courseId)) ids.add(id);
  }
  return ids;
}
```

Trong `getLessonGate`: đổi kiểu trả `lock: ModuleLock` → `lock: AccessLock`. Trong `select` của
`prisma.lesson.findUnique` thêm (cạnh `type`, `completionRule`):

```ts
      passwordHash: true,
      availableFrom: true,
      availableUntil: true,
      unlocks: { where: { userId: user?.id ?? "" }, select: { id: true } },
      section: {
        select: {
          id: true,
          passwordHash: true,
          availableFrom: true,
          availableUntil: true,
          unlocks: { where: { userId: user?.id ?? "" }, select: { id: true } },
        },
      },
```

Thay khối `computeModuleLock({...})` (`:333-342`) bằng:

```ts
// Khoá hiệu lực 3 tầng (D-410). Id đã mở: hàng unlock của người xem ở cả ba tầng
// + cookie mô phỏng. `simulate` chỉ chảy vào ĐÚNG chỗ này (D-349).
const unlockedIds = new Set<string>(simUnlocked);
if (mod.unlocks.length > 0) unlockedIds.add(mod.id);
if (lesson.section && lesson.section.unlocks.length > 0) unlockedIds.add(lesson.section.id);
if (lesson.unlocks.length > 0) unlockedIds.add(lessonId);
const lock = computeAccessLock({
  tiers: lessonLockTiers({
    module: mod,
    section: lesson.section,
    lesson: { ...lesson, id: lessonId },
  }),
  unlockedIds,
  isOwnerOrAdmin: isOwnerOrAdmin && !opts.simulate,
});
```

**Bẫy:** test cũ mock hàng thiếu `unlocks`/`section` trên lesson ⇒ `lesson.unlocks.length` ném. Vì
mock không phải dữ liệu thật, dùng `lesson.unlocks?.length` và `lesson.section ?? null` **chỉ nếu**
TypeScript cho phép không cảnh báo; nếu không, sửa `lessonRow` trong test cho có
`unlocks: [], section: null` (đó là dữ liệu đúng hình dạng select mới — không phải sửa assertion).

Sửa doc comment của `getLessonGate`: "the computed module lock" → "the effective 3-tier lock (D-410)".

- [ ] **Step 4: Chạy, thấy xanh** — cả các route dùng gate

Run: `npx vitest run src/lib/course-access.test.ts "src/app/api/lessons" src/lib/lesson-attachments.test.ts`
Expected: PASS.

- [ ] **Step 5: Đột biến** — tạm bỏ dòng `unlockedIds.add(lesson.section.id)`; test "đã mở" tương ứng
      phải đỏ (thêm một case "đã mở mật khẩu NHÓM ⇒ mở" nếu chưa có); hoàn tác.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/lib/course-access.ts src/lib/course-access.test.ts
git commit -m "feat(gating): getLessonGate tính khoá 3 tầng + loadUnlockedIds (D-410)" -- src/lib/course-access.ts src/lib/course-access.test.ts
```

---

### Task 8: Các đường đọc khác — editor tree, module GET, attachments, guest-progress

**Files:**

- Modify: `src/utils/get-course.ts:63-157`, `src/app/api/modules/[id]/route.ts:20-64`,
  `src/app/api/courses/[id]/attachments/route.ts:117-152`, `src/app/api/courses/[id]/guest-progress/route.ts:48-86`
- Test: `src/utils/get-course.test.ts`, `src/app/api/modules/[id]/route.test.ts`,
  `src/app/api/courses/[id]/attachments/route.test.ts`, `src/app/api/courses/[id]/guest-progress/route.test.ts`

**Interfaces:**

- Consumes: Task 2, 3, 7.
- Produces: `SafeCourseDetail["modules"][n]["sections"][m]` và `…["lessons"][k]` có `hasPassword`,
  `availableFrom`, `availableUntil`, **không** có `passwordHash`/`unlocks`. (Task 12 dùng các trường này.)

- [ ] **Step 1: Test đỏ**

`src/utils/get-course.test.ts` — với cây mock có 1 chương mở, 1 nhóm `passwordHash: "h"`, 2 bài (một
trong nhóm, một ngoài nhóm có `availableFrom` tương lai), người xem là học sinh:

- bài trong nhóm: `videoUrl: null`, `audioUrl: null`, `audioTranscript: null`, `bunnyVideoId: null`;
- bài ngoài nhóm có lịch tương lai: cũng bị giữ lại;
- mọi section/lesson trả về **không** có `passwordHash`, **không** có `unlocks`; section có
  `hasPassword: true`;
- người xem là owner (`role: "teacher"`, `id === ownerId`): không trường nào bị giữ lại.
- **D-411 — co-teacher ACCEPTED** (`role: "teacher"`, `id !== ownerId`, cây mock có
  `teachers: [{ id: "ct" }]`): không trường nào bị giữ lại, và output **không** có khoá `teachers`.
  Viết test này **trước** khi sửa và thấy nó ĐỎ (bug có sẵn: hôm nay co-teacher bị xoá `videoUrl`).
- giáo viên **không** thuộc đội ngũ (`teachers: []`): vẫn bị giữ lại như học sinh.
- admin: không trường nào bị giữ lại.

`src/app/api/modules/[id]/route.test.ts` GET — bài trong nhóm khoá bị `videoUrl: null`; không bài nào
có `passwordHash`.

`attachments/route.test.ts` — tệp của bài có khoá tầng bài bị lọc khỏi danh sách cho học sinh.

`guest-progress/route.test.ts` — payload khai bài thuộc nhóm đang khoá ⇒ bài đó không được ghi
(`createMany` không chứa `lessonId` đó).

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run src/utils/get-course.test.ts "src/app/api/modules/[id]/route.test.ts" "src/app/api/courses/[id]/attachments" "src/app/api/courses/[id]/guest-progress"`

- [ ] **Step 3: Cài đặt `get-course.ts`**

`CourseTree` và `fetchCourseTree` — lessons và sections kèm unlock của người xem:

```ts
type CourseTree = Prisma.CourseGetPayload<{
  include: {
    modules: {
      include: {
        lessons: { include: { unlocks: { select: { id: true } } } };
        sections: { include: { unlocks: { select: { id: true } } } };
        unlocks: { select: { id: true } };
      };
    };
  };
}>;
```

```ts
          lessons: {
            orderBy: { sortOrder: "asc" },
            include: { unlocks: { where: { userId: viewerId ?? "" }, select: { id: true } } },
          },
          sections: {
            orderBy: { sortOrder: "asc" },
            include: { unlocks: { where: { userId: viewerId ?? "" }, select: { id: true } } },
          },
```

`toSafeModule`:

```ts
function toSafeModule(mod: CourseTree["modules"][number], isOwnerOrAdmin: boolean) {
  const { lessons, sections, unlocks, ...flat } = mod;
  const now = new Date();
  const lock = computeModuleLock({
    passwordHash: flat.passwordHash,
    availableFrom: flat.availableFrom,
    availableUntil: flat.availableUntil,
    isUnlocked: unlocks.length > 0,
    isOwnerOrAdmin,
    now,
  });

  // Id đã mở của người xem ở cả ba tầng (D-410).
  const unlockedIds = new Set<string>();
  if (unlocks.length > 0) unlockedIds.add(flat.id);
  for (const s of sections) if (s.unlocks.length > 0) unlockedIds.add(s.id);
  for (const l of lessons) if (l.unlocks.length > 0) unlockedIds.add(l.id);
  const sectionById = new Map(sections.map((s) => [s.id, s]));

  // Gating server-enforced: bài bị khoá (ở BẤT KỲ tầng nào) không được lộ nội dung
  // phát chính. Giữ lại đúng bốn trường mà player giữ lại (BR-10).
  const safeLessons = [...lessons]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(({ unlocks: _unlocks, ...l }) => {
      const lessonLock = computeAccessLock({
        tiers: lessonLockTiers({
          module: flat,
          section: l.sectionId ? (sectionById.get(l.sectionId) ?? null) : null,
          lesson: l,
        }),
        unlockedIds,
        isOwnerOrAdmin,
        now,
      });
      const safe = serializeLockable(l);
      return lessonLock.locked
        ? { ...safe, videoUrl: null, bunnyVideoId: null, audioUrl: null, audioTranscript: null }
        : safe;
    });

  return {
    ...serializeLockable(flat),
    locked: lock.locked,
    lockReasons: lock.reasons,
    lessons: safeLessons,
    sections: [...sections]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(({ unlocks: _unlocks, ...s }) => serializeLockable(s)),
  };
}
```

Spec §6 mục 6 ghi rõ việc mở rộng từ "chỉ `videoUrl`" sang bốn trường — owner duyệt (D-411).

**Co-teacher là nhân sự (spec §6.2, owner chốt SỬA — D-411).** `CourseTree` thêm
`teachers: { select: { id: true } }` ở cấp course; `fetchCourseTree` thêm, cạnh `modules`:

```ts
      // Co-teacher ACCEPTED là nhân sự (D-411) — cùng luật với getCourseViewAccess.
      teachers: { where: { userId: viewerId ?? "", status: "ACCEPTED" }, select: { id: true } },
```

`toSafeCourse`:

```ts
function toSafeCourse(course: CourseTree, viewer: CourseViewer | null) {
  // `teachers` chỉ phục vụ phép kiểm nhân sự — không đưa ra output.
  const { teachers, ...rest } = course;
  // Team-aware (owner / admin / co-teacher ACCEPTED), giống getCourseViewAccess
  // (course-access.ts:244-247). Trước D-411 thiếu co-teacher ⇒ co-teacher mở editor
  // bị xoá videoUrl của bài trong chương khoá.
  const isOwnerOrAdmin =
    !!viewer &&
    (viewer.role === "admin" ||
      (viewer.role === "teacher" && (viewer.id === course.ownerId || teachers.length > 0)));
  return {
    ...rest,
    modules: [...course.modules]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((m) => toSafeModule(m, isOwnerOrAdmin)),
  };
}
```

Rà: `grep -rn "SafeCourseDetail\|getCourseDetailBy" src` — không nơi nào đọc `course.teachers` từ
kết quả này (hôm nay trường đó không tồn tại), nên bỏ nó khỏi output không phá ai.

- [ ] **Step 4: Cài đặt `GET /api/modules/[id]`** — `include` thêm
      `lessons: { orderBy: …, include: { unlocks: { where: { userId: ctx.user?.id ?? "" }, select: { id: true } } } }`
      và `sections: { include: { unlocks: … } }`; tính `lessonLock` cho từng bài như trên (dùng
      `access.isOwnerOrAdmin`); trả `lessons` đã `serializeLockable` và bỏ `unlocks`; không trả `sections`
      (hành vi cũ không trả). Giữ `locked`/`lockReasons` là khoá chương.

- [ ] **Step 5: Cài đặt attachments** — `select` của `prisma.lesson.findMany` thêm
      `id`, `sectionId`, `passwordHash`, `availableFrom`, `availableUntil`, `section: { select: { id, passwordHash, availableFrom, availableUntil } }`,
      `module: { select: { id: true, passwordHash, availableFrom, availableUntil } }` (bỏ `unlocks` lồng
      nhau). Trước vòng lọc: `const unlockedIds = await loadUnlockedIds(user?.id ?? null, courseId);`.
      Điều kiện lọc: `computeAccessLock({ tiers: lessonLockTiers({ module: l.module, section: l.section, lesson: l }), unlockedIds, isOwnerOrAdmin: false }).locked`.

- [ ] **Step 6: Cài đặt guest-progress** — `select` modules thêm
      `sections: { select: { id, passwordHash, availableFrom, availableUntil } }` và lessons thêm
      `sectionId, passwordHash, availableFrom, availableUntil`. Thay `prisma.moduleUnlock.findMany` bằng
      `loadUnlockedIds(user.id, courseId)`. Vòng lặp: với mỗi bài, tính
      `computeAccessLock({ tiers: lessonLockTiers({ module: m, section, lesson: l }), unlockedIds, isOwnerOrAdmin: false, now })`;
      chỉ thêm `l.id` vào `allowed` khi không khoá. Giữ comment "CỐ Ý false".

- [ ] **Step 7: Chạy, thấy xanh**

Run: `npx vitest run src/utils/get-course.test.ts "src/app/api/modules" "src/app/api/courses/[id]/attachments" "src/app/api/courses/[id]/guest-progress" "src/app/api/courses/[id]/route.test.ts"`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
npx prettier --write src/utils/get-course.ts src/utils/get-course.test.ts "src/app/api/modules/[id]/route.ts" "src/app/api/modules/[id]/route.test.ts" "src/app/api/courses/[id]/attachments/route.ts" "src/app/api/courses/[id]/attachments/route.test.ts" "src/app/api/courses/[id]/guest-progress/route.ts" "src/app/api/courses/[id]/guest-progress/route.test.ts"
git commit -m "feat(gating): đường đọc editor/attachments/guest theo khoá 3 tầng (D-410)" -- src/utils/get-course.ts src/utils/get-course.test.ts "src/app/api/modules/[id]/route.ts" "src/app/api/modules/[id]/route.test.ts" "src/app/api/courses/[id]/attachments" "src/app/api/courses/[id]/guest-progress"
```

---

### Task 9: Loader của player

**Files:**

- Modify: `src/utils/get-course-player.ts:37-84`, `:234-345`
- Test: `src/utils/get-course-player.test.ts`

**Interfaces:**

- Consumes: `loadUnlockedIds` (Task 7), `computeAccessLock`, `lessonLockTiers`, `AccessLock` (Task 2).
- Produces:
  - `PlayerLesson.lock: AccessLock` (bắt buộc).
  - `PlayerGroup.lock: ModuleLock | null` (null cho nhóm "không nhóm").
  - `PlayerModule.lock` giữ nguyên = khoá **chương**.

- [ ] **Step 1: Test đỏ** — trong `src/utils/get-course-player.test.ts` (đọc fixture có sẵn trước):

```ts
it("D-410: bài trong nhóm khoá bị giữ nội dung; group.lock + lesson.lock báo scope section", …);
it("D-410: bài có khoá lịch riêng bị giữ nội dung; bài cạnh nó thì không", …);
it("D-410: owner / co-teacher / admin thấy đủ nội dung", …);
it("D-410: PlayerLesson.lock trùng getLessonGate(...).lock cho CÙNG bài + CÙNG người xem", …);
```

Test cuối bắt buộc (D-213 — hai đường phải cho cùng kết quả): dùng cùng một bộ dữ liệu (chương mở,
nhóm có mật khẩu, bài có lịch tương lai), gọi `getCoursePlayerData` và `getLessonGate` (mock
`prisma.lesson.findUnique` theo hình select của Task 7, dựng từ cùng dữ liệu), so
`{ locked, scope, targetId, reasons }` của hai bên cho từng bài.

Mock cho `loadUnlockedIds`: `prismaMock.moduleUnlock/sectionUnlock/lessonUnlock.findMany` trả `[]`
(trừ case "đã mở").

- [ ] **Step 2: Chạy, thấy đỏ**

Run: `npx vitest run src/utils/get-course-player.test.ts`

- [ ] **Step 3: Cài đặt**

Kiểu:

```ts
import {
  computeAccessLock,
  computeModuleLock,
  lessonLockTiers,
  type AccessLock,
  type ModuleLock,
} from "@/lib/module-gating";
import { canViewContent, loadUnlockedIds } from "@/lib/course-access";

export interface PlayerLesson {
  // … các trường cũ …
  /** Khoá hiệu lực 3 tầng (D-410). Nội dung bị giữ lại khi `lock.locked`. */
  lock: AccessLock;
}

export interface PlayerGroup {
  id: string | null;
  title: string | null;
  /** Khoá của riêng tầng NHÓM (D-410); null cho nhóm "không nhóm". */
  lock: ModuleLock | null;
  lessons: PlayerLesson[];
}
```

Bỏ khối `unlockedModuleIds` + `prisma.moduleUnlock.findMany` + `readSimUnlockedModuleIds` (`:235-256`),
thay bằng:

```ts
const progressByLesson = new Map<string, LessonStatus>();
const [unlockedIds, progress] = await Promise.all([
  loadUnlockedIds(user?.id ?? null, course.id, { simulate: opts.simulate }),
  user
    ? prisma.lessonProgress.findMany({
        where: { userId: user.id, lesson: { module: { courseId: course.id } } },
        select: { lessonId: true, status: true },
      })
    : Promise.resolve([]),
]);
progress.forEach((p) => progressByLesson.set(p.lessonId, p.status as LessonStatus));
```

Xoá import `readSimUnlockedModuleIds` nếu không còn dùng. Trong `course.modules.map`:

```ts
// Mô phỏng học sinh chặt (D-349) — chỉ cổng gating, không đụng quyền xem.
const staffBypass = isOwnerOrAdmin && !opts.simulate;
const lock = computeModuleLock({
  passwordHash: m.passwordHash,
  availableFrom: m.availableFrom,
  availableUntil: m.availableUntil,
  isUnlocked: unlockedIds.has(m.id),
  isOwnerOrAdmin: staffBypass,
  now,
});
const sectionById = new Map(m.sections.map((s) => [s.id, s]));
```

Trong `m.lessons.map((l) => { … })`, ngay đầu:

```ts
const lessonLock = computeAccessLock({
  tiers: lessonLockTiers({
    module: m,
    section: l.sectionId ? (sectionById.get(l.sectionId) ?? null) : null,
    lesson: l,
  }),
  unlockedIds,
  isOwnerOrAdmin: staffBypass,
  now,
});
```

Đổi **mọi** `lock.locked` trong object bài (`videoUrl`, `bunnyVideoId`, `audioUrl`, `audioTranscript`,
`attachments`) thành `lessonLock.locked`, và thêm `lock: lessonLock` vào object trả.

Nhóm:

```ts
for (const s of m.sections) {
  groups.push({
    id: s.id,
    title: s.title,
    lock: computeModuleLock({
      passwordHash: s.passwordHash,
      availableFrom: s.availableFrom,
      availableUntil: s.availableUntil,
      isUnlocked: unlockedIds.has(s.id),
      isOwnerOrAdmin: staffBypass,
      now,
    }),
    lessons: allLessons.filter((l) => l.sectionId === s.id),
  });
}
```

Nhóm "không nhóm": `groups.push({ id: null, title: null, lock: null, lessons: ungrouped })`.

**Rà:** `grep -n "PlayerGroup\b\|groups.push" src -r` — mọi nơi dựng `PlayerGroup` khác (ví dụ
`GuestAwareRail`) phải truyền `lock`.

- [ ] **Step 4: Chạy, thấy xanh**

Run: `npx vitest run src/utils/get-course-player.test.ts`

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/utils/get-course-player.ts src/utils/get-course-player.test.ts
git commit -m "feat(player): loader tính khoá nhóm + khoá hiệu lực từng bài (D-410)" -- src/utils/get-course-player.ts src/utils/get-course-player.test.ts
```

---

### Task 10: `learn/page.tsx` — không đọc thân bài đang khoá

**Files:**

- Modify: `src/app/courses/[slug]/learn/page.tsx:159`
- Test: test của trang (tìm bằng `ls "src/app/courses/[slug]/learn"`); nếu chưa có file test, tạo
  `page.test.tsx` chỉ cho hành vi này.

- [ ] **Step 1: Test đỏ** — mock `getCoursePlayerData` trả một bài READING có
      `module.lock.locked === false` nhưng `lesson.lock.locked === true` (scope `section`); mock
      `readLessonContent`. Render page; assert `readLessonContent` **không** được gọi. (Đây là assert
      side-effect hợp lệ: "đọc R2" chính là hành vi rò rỉ.)

- [ ] **Step 2: Chạy, thấy đỏ** (code hiện đọc `current.module.lock.locked`).

- [ ] **Step 3: Sửa dòng 159**

```ts
  // Khoá hiệu lực 3 tầng (D-410) — KHÔNG phải khoá chương: nhóm/bài khoá cũng phải
  // chặn lần đọc R2 trực tiếp này, vì nó không đi qua getLessonGate.
  if (current && lessonTypeHasBody(current.lesson.type) && !current.lesson.lock.locked) {
```

- [ ] **Step 4: Chạy, thấy xanh; Step 5: Commit**

```bash
npx prettier --write "src/app/courses/[slug]/learn/page.tsx" "src/app/courses/[slug]/learn/page.test.tsx"
git commit -m "fix(player): không đọc thân bài khi nhóm/bài đang khoá (D-410)" -- "src/app/courses/[slug]/learn"
```

---

### Task 11: UI player — `UnlockForm`, `LessonPane`, `PlayerRail`, i18n

**Files:**

- Modify: `src/app/courses/components/UnlockForm.tsx`, `LessonPane.tsx`, `PlayerRail.tsx`,
  `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`
- Test: `UnlockForm.test.tsx`, `LessonPane.test.tsx`, `PlayerRail.test.tsx` (+ `GuestAwareRail.test.tsx`,
  `LessonPane.branches.test.tsx`, `LessonPane.notes.test.tsx` nếu fixture cần `lock`)

**Interfaces:**

- Consumes: `PlayerLesson.lock`, `PlayerGroup.lock` (Task 9); route unlock (Task 6).
- Produces: `UnlockForm` props `{ scope: LockScope; targetId: string; simulate?: boolean }`.

- [ ] **Step 1: Test ĐỎ cho bug có sẵn (mô phỏng)** — trong `UnlockForm.test.tsx`, **trước khi sửa
      gì**, thêm test với API **hiện tại** (`moduleId`):

```ts
  it("BUG (D-410 §6.1): ở chế độ mô phỏng phải gửi ?simulate=1", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) }));
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(withSnackbar(<UnlockForm moduleId="m1" simulate />), { locale: "en" });
    fireEvent.change(document.querySelector('input[type="password"]') as HTMLInputElement, {
      target: { value: "secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/modules/m1/unlock?simulate=1", expect.anything()),
    );
  });
```

Run: `npx vitest run src/app/courses/components/UnlockForm.test.tsx -t "BUG"` — Expected: **FAIL**
(URL thiếu `?simulate=1`). Ghi lại output đỏ vào ghi chú commit.

- [ ] **Step 2: Đổi API của `UnlockForm`** — viết lại test theo props mới, rồi sửa component:

Test (thay `render()` và test BUG):

```ts
function render(props: Partial<{ scope: "module" | "section" | "lesson"; targetId: string; simulate: boolean }> = {}) {
  return renderWithProviders(
    withSnackbar(<UnlockForm scope="module" targetId="m1" {...props} />),
    { locale: "en" },
  );
}

it.each([
  ["module", "/api/modules/t1/unlock"],
  ["section", "/api/sections/t1/unlock"],
  ["lesson", "/api/lessons/t1/unlock"],
] as const)("scope %s gọi %s", async (scope, url) => { /* như test POST cũ, assert url */ });

it("mô phỏng thêm ?simulate=1 (bug §6.1)", async () => { /* render({ simulate: true }) → "/api/modules/m1/unlock?simulate=1" */ });

it("nhóm hiện tiêu đề + mô tả của nhóm", () => {
  render({ scope: "section" });
  expect(screen.getByText("Locked lesson group")).toBeInTheDocument();
});
```

Component:

```tsx
import type { LockScope } from "@/lib/module-gating";

const BASE: Record<LockScope, string> = {
  module: "/api/modules",
  section: "/api/sections",
  lesson: "/api/lessons",
};

/**
 * Password unlock for a gated module / section / lesson (D-410). On success records
 * the unlock server-side (or the simulate cookie, D-349) and refreshes.
 */
export default function UnlockForm({
  scope,
  targetId,
  simulate = false,
}: {
  scope: LockScope;
  targetId: string;
  simulate?: boolean;
}) {
  // … state như cũ …
  const url = `${BASE[scope]}/${targetId}/unlock${simulate ? "?simulate=1" : ""}`;
  const copy = scope === "module" ? "courses.unlock" : `courses.unlock.scope.${scope}`;
  // fetch(url, …); success → t(`${copy}.success`); tiêu đề → t(`${copy}.title`); mô tả → t(`${copy}.description`)
```

`import type` từ `@/lib/module-gating` an toàn ở client (chỉ kiểu, bị xoá khi build) — xác nhận
bằng `npm run build` ở Task 14.

- [ ] **Step 3: i18n** — `vi.ts`, trong `courses.unlock` thêm:

```ts
      scope: {
        section: {
          title: "Nhóm bài học bị khóa",
          description: "Nhập mật khẩu để mở khóa các bài trong nhóm này.",
          success: "Nhóm bài học đã được mở khóa.",
        },
        lesson: {
          title: "Bài học bị khóa",
          description: "Nhập mật khẩu để mở khóa bài học này.",
          success: "Bài học đã được mở khóa.",
        },
      },
```

`en.ts`: `section: { title: "Locked lesson group", description: "Enter the password to unlock the lessons in this group.", success: "Lesson group unlocked." }`, `lesson: { title: "Locked lesson", description: "Enter the password to unlock this lesson.", success: "Lesson unlocked." }`.

Trong `courses.player.lock` (vi `:1345`) thêm:

```ts
        scope: {
          section: {
            notOpenTitle: "Nhóm bài học chưa mở",
            closedTitle: "Nhóm bài học đã đóng",
            locked: "Nhóm bài học này hiện đang bị khóa.",
          },
          lesson: {
            notOpenTitle: "Bài học chưa mở",
            closedTitle: "Bài học đã đóng",
            locked: "Bài học này hiện đang bị khóa.",
          },
        },
```

`en.ts`: "Lesson group not open yet" / "Lesson group closed" / "This lesson group is currently locked."
và "Lesson not open yet" / "Lesson closed" / "This lesson is currently locked."

Run: `npm run test:i18n` — Expected: PASS.

- [ ] **Step 4: `LessonPane`** — đổi nguồn khoá sang bài:
  - `:148`, `:153`, `:226`, `:230`: `module?.lock.locked` → `lesson?.lock.locked`.
  - `:573`, `:626`, `:695`: `module.lock.locked` → `lesson.lock.locked`.
  - `:574`: `<LockedView lock={lesson.lock} simulate={simulate} t={t} />`.
  - `LockedView` (`:1122-1176`):

```tsx
function LockedView({ lock, simulate, t }: { lock: AccessLock; simulate: boolean; t: TFn }) {
  const scheduleBefore = lock.reasons.includes("schedule_before");
  const scheduleAfter = lock.reasons.includes("schedule_after");
  const needsPassword = lock.reasons.includes("password");
  // Chuỗi theo tầng chặn (D-410). Chương giữ nguyên khoá i18n cũ.
  const copy =
    lock.scope === "section" || lock.scope === "lesson"
      ? `courses.player.lock.scope.${lock.scope}`
      : "courses.player.lock";
  // … JSX như cũ, với:
  //   <UnlockForm scope={lock.scope ?? "module"} targetId={lock.targetId ?? ""} simulate={simulate} />
  //   t(`${copy}.notOpenTitle`), t(`${copy}.closedTitle`), t(`${copy}.locked`)
  //   opensAt / closedAt giữ "courses.player.lock.opensAt|closedAt" (câu trung tính).
}
```

`import type { AccessLock } from "@/lib/module-gating";`.

- [ ] **Step 5: Fixture test của LessonPane** — hợp đồng dữ liệu mới: loader **luôn** đặt khoá
      hiệu lực lên bài. Trong `LessonPane.test.tsx`:
  - `makeLesson` thêm mặc định `lock: { ...NO_LOCK, scope: null, targetId: null }`.
  - Mock `./UnlockForm` (`:80-82`) đổi thành
    `default: ({ scope, targetId }: { scope: string; targetId: string }) => <div data-testid="unlock-form">{scope}:{targetId}</div>`.
  - Bốn test đang khoá bằng `makeModule({ lock })` (`:383`, `:398`, `:416`, `:740`): **giữ** module
    lock, **thêm** cùng lock vào `makeLesson({ lock: { ...thatLock, scope: "module", targetId: "mod-1" } })`.
    Assertion `toHaveTextContent("mod-1")` vẫn đúng. **Không sửa assertion nào.**
  - Thêm test mới:

```tsx
it("D-410: khoá NHÓM hiện form mở nhóm, giấu thân bài", () => {
  renderPane(
    <LessonPane
      {...BASE_PROPS}
      lesson={makeLesson({
        lock: {
          ...NO_LOCK,
          locked: true,
          hasPassword: true,
          reasons: ["password"],
          scope: "section",
          targetId: "sec-1",
        },
      })}
      module={makeModule()}
    />,
  );
  expect(screen.getByTestId("unlock-form")).toHaveTextContent("section:sec-1");
  expect(screen.queryByText("Hi")).not.toBeInTheDocument();
});

it("D-410: khoá lịch BÀI hiện tiêu đề của bài", () => {
  renderPane(
    <LessonPane
      {...BASE_PROPS}
      lesson={makeLesson({
        lock: {
          ...NO_LOCK,
          locked: true,
          reasons: ["schedule_before"],
          availableFrom: new Date("2999-01-01"),
          scope: "lesson",
          targetId: "lesson-1",
        },
      })}
      module={makeModule()}
    />,
  );
  expect(screen.getByText("Lesson not open yet")).toBeInTheDocument();
});
```

Chạy `LessonPane.branches.test.tsx`, `LessonPane.notes.test.tsx`: nếu đỏ vì thiếu `lesson.lock`,
thêm `lock` mặc định vào fixture của chúng theo cùng cách.

- [ ] **Step 6: `PlayerRail`**
  - Hàng bài (`:377`): `mod.lock.locked` → `lesson.lock.locked`.
  - Tiêu đề nhóm (`:340-354`): bọc trong `Stack direction="row"` để thêm, khi `group.lock?.locked`,
    `<LockIcon size={14} sx={{ color: "text.disabled" }} />` trước tên và một dòng `caption` dưới tên:
    `lockOpensAt` / `lockClosedAt` / `lockPassword` (khoá có sẵn `courses.player.*`, dùng y như khối
    chương ở `:303-330`). Không đổi `px/pt/pb` hiện có.
  - Test: fixture `lesson()` thêm `lock: { locked: false, reasons: [], hasPassword: false, availableFrom: null, availableUntil: null, scope: null, targetId: null }`;
    `unlockedModule` groups thêm `lock: null`. Test cũ khoá chương mà assert icon khoá ở hàng bài
    (`:110-145`, `:241`) ⇒ thêm khoá tương ứng vào `lessons[].lock` của fixture, **không** sửa assert.
    Test mới: nhóm có `lock.locked + reasons ["password"]` ⇒ hiện "Password required" dưới tên nhóm;
    bài có `lock.locked` trong chương mở ⇒ hàng bài có icon khoá.

- [ ] **Step 7: Chạy toàn bộ test player**

Run: `npx vitest run src/app/courses`
Expected: PASS.

- [ ] **Step 8: Cổng layout (bắt buộc — file chịu lực)**

Run: `npm run seed:qa-layout` (idempotent) rồi `npm run dev` ở cửa sổ khác, rồi
`LAYOUT_PLAYER_URL="<link ?share= của khoá qa-layout>" npm run test:layout`.
Expected: PASS. **Chép số đo in ra** vào nháp cho Decision Log (Task 14). Không có link `?share=`
⇒ dừng, hỏi owner; "chưa kiểm được vì cần đăng nhập" không phải lý do được ship.

- [ ] **Step 9: Commit**

```bash
npx prettier --write src/app/courses/components/UnlockForm.tsx src/app/courses/components/UnlockForm.test.tsx src/app/courses/components/LessonPane.tsx src/app/courses/components/LessonPane.test.tsx src/app/courses/components/PlayerRail.tsx src/app/courses/components/PlayerRail.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(player): khoá nhóm/bài trong player + sửa mở khoá khi mô phỏng (D-410)" -- src/app/courses/components src/i18n/messages/vi.ts src/i18n/messages/en.ts
```

---

### Task 12: Editor — `AccessLockFields`, nhóm, bài, chip

**Files:**

- Create: `src/app/teach/components/AccessLockFields.tsx`, `AccessLockFields.test.tsx`
- Modify: `src/app/teach/components/CourseEditor.tsx` (`ModuleDialog` `:2772-2934`, `SectionDialog`
  `:3057-3105`, `SortableSection` `:2089-2175`, `SortableLessonRow` `:1997-2088`, chip chương
  `:1588-1605`, xử lý submit nhóm `:1819-1850`), `src/app/teach/components/LessonEditor.tsx`,
  `src/app/teach/lessons/[id]/page.tsx:73-93`, `vi.ts`, `en.ts`
- Test: `AccessLockFields.test.tsx`, `CourseEditor.test.tsx`, `LessonEditor.test.tsx` (đọc file có
  sẵn để theo khuôn render/mocks)

**Interfaces:**

- Consumes: `SafeCourseDetail` sections/lessons có `hasPassword`, `availableFrom`, `availableUntil`
  (Task 8); `PATCH /api/sections/[id]`, `POST /api/modules/[id]/sections`, `PATCH /api/lessons/[id]`
  (Task 5).
- Produces:

  ```ts
  export interface AccessLockValue {
    password: string;
    clearPassword: boolean;
    from: Date | null;
    until: Date | null;
  }
  export function initialAccessLock(d: {
    availableFrom?: string | Date | null;
    availableUntil?: string | Date | null;
  }): AccessLockValue;
  export function accessLockBody(v: AccessLockValue): {
    password?: string | null;
    availableFrom: string | null;
    availableUntil: string | null;
  };
  export function accessLockWindowInvalid(v: AccessLockValue): boolean;
  export default function AccessLockFields(props: {
    scope: "module" | "section" | "lesson";
    hasPassword: boolean;
    value: AccessLockValue;
    onChange: (v: AccessLockValue) => void;
    busy: boolean;
    showWindowError: boolean;
    idPrefix: string;
  }): JSX.Element;
  export function AccessLockChips(props: {
    hasPassword: boolean;
    hasSchedule: boolean;
  }): JSX.Element | null;
  ```

- [ ] **Step 1: Test đỏ — `AccessLockFields.test.tsx`**

```tsx
import { describe, expect, it, vi } from "vitest";
import { accessLockBody, accessLockWindowInvalid, initialAccessLock } from "./AccessLockFields";

describe("accessLockBody", () => {
  const base = initialAccessLock({});
  it("không gõ mật khẩu ⇒ KHÔNG gửi password (giữ nguyên hash)", () => {
    expect(accessLockBody(base)).toEqual({ availableFrom: null, availableUntil: null });
  });
  it("gõ mật khẩu ⇒ gửi chuỗi", () => {
    expect(accessLockBody({ ...base, password: "pw" }).password).toBe("pw");
  });
  it("bật Gỡ mật khẩu ⇒ gửi null, kể cả khi ô còn chữ", () => {
    expect(accessLockBody({ ...base, password: "pw", clearPassword: true }).password).toBeNull();
  });
  it("ngày gửi dạng ISO", () => {
    const from = new Date("2026-10-10T00:00:00Z");
    expect(accessLockBody({ ...base, from }).availableFrom).toBe(from.toISOString());
  });
});

describe("accessLockWindowInvalid", () => {
  it("from > until ⇒ true; một phía ⇒ false", () => {
    const v = initialAccessLock({});
    expect(accessLockWindowInvalid({ ...v, from: new Date(2), until: new Date(1) })).toBe(true);
    expect(accessLockWindowInvalid({ ...v, from: new Date(2) })).toBe(false);
  });
});
```

Thêm test render (theo khuôn `CourseEditor.test.tsx` cho `OwnerEntitlementContext`): owner-tier
**không** có `module_access_lock` ⇒ ô mật khẩu `disabled` và bấm dòng padlock gọi `openUpgrade`;
có ⇒ ô bật. `showWindowError` + cửa sổ sai ⇒ ô "Tự động đóng vào" có `aria-invalid="true"` và helper
text `teach.module.scheduleWindowInvalid`.

- [ ] **Step 2: Chạy, thấy đỏ** — `npx vitest run src/app/teach/components/AccessLockFields.test.tsx`

- [ ] **Step 3: Cài đặt `AccessLockFields.tsx`** — chuyển nguyên JSX của
      `ModuleDialog` `:2869-2930` vào đây, tham số hoá theo `scope`:

```tsx
"use client";

import { Stack, Typography } from "@mui/material";
import { FEATURES } from "@/configs/features";
import { useEntitlements } from "@/contexts/EntitlementContext";
import { useOwnerFeature } from "@/contexts/OwnerEntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import ModernChip from "@/components/ModernChip";
import ModernDateTimePicker from "@/components/ModernDateTimePicker";
import ModernPremiumFeature from "@/components/ModernPremiumFeature";
import ModernTextField from "@/components/ModernTextField";
import ModernToggle from "@/components/ModernToggle";
import { ClockIcon, LockIcon } from "@/components/icons";

export type AccessLockScope = "module" | "section" | "lesson";

export interface AccessLockValue {
  password: string;
  clearPassword: boolean;
  from: Date | null;
  until: Date | null;
}

export function initialAccessLock(d: {
  availableFrom?: string | Date | null;
  availableUntil?: string | Date | null;
}): AccessLockValue {
  return {
    password: "",
    clearPassword: false,
    from: d.availableFrom ? new Date(d.availableFrom) : null,
    until: d.availableUntil ? new Date(d.availableUntil) : null,
  };
}

/** Body gửi lên route. `password` chỉ có mặt khi giáo viên đổi nó (BR-8, Review Focus 4). */
export function accessLockBody(v: AccessLockValue): {
  password?: string | null;
  availableFrom: string | null;
  availableUntil: string | null;
} {
  const body: {
    password?: string | null;
    availableFrom: string | null;
    availableUntil: string | null;
  } = {
    availableFrom: v.from ? v.from.toISOString() : null,
    availableUntil: v.until ? v.until.toISOString() : null,
  };
  if (v.clearPassword) body.password = null;
  else if (v.password) body.password = v.password;
  return body;
}

export function accessLockWindowInvalid(v: AccessLockValue): boolean {
  return !!v.from && !!v.until && v.from > v.until;
}

const HELPER: Record<AccessLockScope, string> = {
  module: "teach.module.passwordHelper",
  section: "teach.access.passwordHelperSection",
  lesson: "teach.access.passwordHelperLesson",
};

/**
 * Khối "Khoá quyền truy cập" dùng chung cho chương / nhóm / bài (D-410). Padlock theo
 * tier CHỦ KHOÁ (`useOwnerFeature`, D-219) — co-teacher thấy đúng như server sẽ xử.
 */
export default function AccessLockFields({
  scope,
  hasPassword,
  value,
  onChange,
  busy,
  showWindowError,
  idPrefix,
}: {
  scope: AccessLockScope;
  hasPassword: boolean;
  value: AccessLockValue;
  onChange: (v: AccessLockValue) => void;
  busy: boolean;
  /** true sau lần bấm Lưu đầu tiên (validate khi submit, rồi khi gõ). */
  showWindowError: boolean;
  idPrefix: string;
}) {
  const { t } = useTranslation();
  const canLock = useOwnerFeature(FEATURES.MODULE_ACCESS_LOCK);
  const { openUpgrade } = useEntitlements();
  const windowError = showWindowError && accessLockWindowInvalid(value);
  const set = (patch: Partial<AccessLockValue>) => onChange({ ...value, ...patch });

  return (
    <>
      {/* JSX của ModuleDialog :2870-2930, với:
          - helperText ô mật khẩu: hasPassword ? t("teach.module.passwordHelperExisting") : t(HELPER[scope])
          - id ô: `${idPrefix}-password`, `${idPrefix}-from`, `${idPrefix}-until`
          - picker "Tự động đóng vào": error={windowError} helperText={windowError ? t("teach.module.scheduleWindowInvalid") : undefined}
          - scope === "section": thêm Typography caption t("teach.access.sectionRemovedHint") (BR-14) */}
    </>
  );
}

export function AccessLockChips({
  hasPassword,
  hasSchedule,
}: {
  hasPassword: boolean;
  hasSchedule: boolean;
}) {
  const { t } = useTranslation();
  if (!hasPassword && !hasSchedule) return null;
  return (
    <>
      {hasPassword ? (
        <ModernChip
          tone="warning"
          icon={<LockIcon size={14} />}
          label={t("teach.module.passwordChip")}
        />
      ) : null}
      {hasSchedule ? (
        <ModernChip
          tone="info"
          icon={<ClockIcon size={14} />}
          label={t("teach.module.scheduleChip")}
        />
      ) : null}
    </>
  );
}
```

Path import ở trên đã đối chiếu với `CourseEditor.tsx:54-101` (2026-10-07). `ModernDateTimePicker`
nhận `id` (`index.tsx:67`) và `helperText` + `error` (xem `index.test.tsx:413`), nên báo lỗi lịch ở
tầng field bằng chính hai prop đó — **không** sửa shared component. Với `scope="module"`, giữ thêm
dòng `Typography color="error.main"` cũ (`CourseEditor.tsx:2926-2930`) chỉ khi test cũ của
`ModuleDialog` assert nó.

- [ ] **Step 4: `ModuleDialog` dùng component** — thay state `password/clearPassword/from/until` bằng
      `const [lockValue, setLockValue] = useState(() => initialAccessLock(d));`; `submit` dùng
      `Object.assign(body, accessLockBody(lockValue))`; giữ `disabled={!title.trim() || accessLockWindowInvalid(lockValue)}`
      (giữ hành vi chương — nợ ghi ở spec); render `<AccessLockFields scope="module" hasPassword={!!d.hasPassword} value={lockValue} onChange={setLockValue} busy={busy} showWindowError idPrefix="module-access" />`.
      Chạy `npx vitest run src/app/teach/components/CourseEditor.test.tsx` — test cũ của dialog chương
      phải xanh không sửa (trừ flaky save-flow đã biết; chạy lại một lần để phân biệt).

- [ ] **Step 5: `SectionDialog`** — props `dialog.data?: { id: string; title: string; hasPassword?: boolean; availableFrom?: string | Date | null; availableUntil?: string | Date | null }`,
      `onSubmit: (body: Record<string, unknown>) => void`, `maxWidth="sm"`. State
      `lockValue` + `tried` (bool). Nút Lưu `disabled={!title.trim()}` (không disable vì lịch sai). Bấm
      Lưu: `setTried(true); if (accessLockWindowInvalid(lockValue)) return; onSubmit({ title, ...accessLockBody(lockValue) })`.
      Render `AccessLockFields scope="section" … showWindowError={tried} idPrefix="section-access"` dưới
      ô tên, trong một `Stack` có tiêu đề `t("teach.module.accessSection")` (chuỗi "Khóa quyền truy cập
      (tùy chọn)" trung tính).
      Nơi gọi (`:1668-1673`): `data: { id: section.id, title: section.title, hasPassword: section.hasPassword, availableFrom: section.availableFrom, availableUntil: section.availableUntil }`.
      Handler (`:1827-1840`): POST gửi `{ ...body, sortOrder }`, PATCH gửi `body`.

- [ ] **Step 6: Chip** — chương (`:1588-1605`): thay hai chip bằng
      `<AccessLockChips hasPassword={mod.hasPassword} hasSchedule={!!(mod.availableFrom || mod.availableUntil)} />`.
      `SortableSection`: thêm prop `chips?: ReactNode`, render ngay trước `<Typography variant="caption">{count}`;
      nơi gọi truyền `<AccessLockChips hasPassword={section.hasPassword} hasSchedule={!!(section.availableFrom || section.availableUntil)} />`.
      `SortableLessonRow`: render `<AccessLockChips …lesson… />` ngay trước khối `incomplete`.

- [ ] **Step 7: `LessonEditor`**
  - `LessonData` thêm `hasPassword: boolean; availableFrom: string | Date | null; availableUntil: string | Date | null`.
  - `page.tsx` (`:73-93`) truyền `hasPassword: lesson.passwordHash != null`, `availableFrom: lesson.availableFrom`, `availableUntil: lesson.availableUntil` — **không** truyền `passwordHash`.
  - State: `const [lockValue, setLockValue] = useState(() => initialAccessLock(lesson));` và `const [lockTried, setLockTried] = useState(false);`.
  - `getChangedFields` thêm:

```ts
// Khoá truy cập (D-410). Mật khẩu "đổi" khi gõ mới hoặc bật Gỡ.
if (lockValue.password || lockValue.clearPassword) changes.push("password");
const iso = (d: string | Date | null) => (d ? new Date(d).toISOString() : null);
if ((lockValue.from?.toISOString() ?? null) !== iso(lesson.availableFrom))
  changes.push("availableFrom");
if ((lockValue.until?.toISOString() ?? null) !== iso(lesson.availableUntil))
  changes.push("availableUntil");
```

- `saveMeta` đầu hàm: `setLockTried(true); if (accessLockWindowInvalid(lockValue)) return;` (trước
  `setBusy`). Sau khi dựng `body`: `Object.assign(body, accessLockBody(lockValue));`. Sau khi lưu
  thành công: `setLockValue((v) => ({ ...v, password: "", clearPassword: false }))`.
- **Không** thêm trường khoá vào hai PATCH ở `handleVideoChange` / `handleAudioChange`
  (`:703`, `:769`).
- Drawer: thêm `DrawerSection title={t("teach.module.accessSection")}` ngay trước section Autosave,
  chứa `<AccessLockFields scope="lesson" hasPassword={lesson.hasPassword} value={lockValue} onChange={(v) => { setUserTouchedMeta(true); setLockValue(v); }} busy={busy} showWindowError={lockTried} idPrefix="lesson-access" />`.
- Test (`LessonEditor.test.tsx`): (a) gõ mật khẩu rồi Lưu ⇒ body PATCH có `password: "pw"`;
  (b) Lưu khi chỉ đổi tiêu đề ⇒ body **không** có khoá `password`; (c) đổi video
  (`handleVideoChange`) ⇒ body **không** có `password`; (d) cửa sổ sai ⇒ bấm Lưu không gọi fetch,
  ô báo lỗi; (e) co-teacher trên khoá owner premium (snapshot owner có `module_access_lock`) ⇒ ô
  mật khẩu bật dù actor là free.

- [ ] **Step 8: i18n teacher** — `vi.ts` thêm khối `teach.access`:

```ts
    access: {
      passwordHelperSection: "Bỏ trống nếu không muốn khóa nhóm.",
      passwordHelperLesson: "Bỏ trống nếu không muốn khóa bài học.",
      sectionRemovedHint: "Xóa nhóm sẽ gỡ khóa của nhóm khỏi các bài bên trong.",
    },
```

`en.ts`: "Leave blank to keep the group unlocked." / "Leave blank to keep the lesson unlocked." /
"Deleting the group removes its lock from the lessons inside."

Đổi giá trị (giữ key): `features.names.module_access_lock` → vi "Khóa chương, nhóm, bài học (mật mã /
lịch mở khóa)", en tương ứng; `features.gate.moduleLock` → vi "Nâng cấp để khóa chương, nhóm hoặc bài
học bằng mật mã hoặc lịch mở", en tương ứng. Đọc chuỗi en hiện tại trước khi sửa.

Run: `npm run test:i18n` — PASS.

- [ ] **Step 9: Chạy test editor**

Run: `npx vitest run src/app/teach/components "src/app/teach/lessons"`
Expected: PASS (ngoài flaky save-flow đã biết — chạy lại để phân biệt).

- [ ] **Step 10: Commit**

```bash
npx prettier --write src/app/teach/components/AccessLockFields.tsx src/app/teach/components/AccessLockFields.test.tsx src/app/teach/components/CourseEditor.tsx src/app/teach/components/CourseEditor.test.tsx src/app/teach/components/LessonEditor.tsx src/app/teach/components/LessonEditor.test.tsx "src/app/teach/lessons/[id]/page.tsx" src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(teach): form khoá cho nhóm và bài + chip khoá (D-410)" -- src/app/teach/components "src/app/teach/lessons/[id]/page.tsx" src/i18n/messages/vi.ts src/i18n/messages/en.ts
```

---

### Task 13: Phần phụ — đặt lại tiến độ, backup/restore, chuyển quyền

**Files:**

- Modify: `src/lib/class-lifecycle.ts:427-447`, `src/lib/course-backup-schema.ts:122-128` + `:96-117`,
  `src/lib/course-backup-export.ts:35-60`, `src/lib/course-backup-restore.ts:175-199`,
  `src/lib/owner-transfer.ts:165-173`
- Test: `src/lib/class-lifecycle.test.ts`, `course-backup-schema.test.ts`, `course-backup-export.test.ts`,
  `course-backup-restore.test.ts`, `owner-transfer.test.ts`

- [ ] **Step 1: Test đỏ**
  - `resetLearnerProgress`: gọi `sectionUnlock.deleteMany` và `lessonUnlock.deleteMany` với
    `where: { userId, section: { module: { courseId } } }` / `lesson: { module: { courseId } }`;
    `unlocks` trả về = tổng ba `count`.
  - Backup schema: section và lesson nhận `passwordHash`/`availableFrom`/`availableUntil`; một file
    **không** có các khoá này vẫn `parse` được.
  - Export: select section/lesson có ba cột; output mang `passwordHash` nguyên văn (không băm lại).
  - Restore: section/lesson được ghi ba cột từ file; file cũ thiếu cột ⇒ ghi `null`.
  - Owner-transfer: khoá chỉ có **một bài** bị khoá ⇒ `hasModuleLock: true`.

- [ ] **Step 2: Chạy, thấy đỏ** — `npx vitest run src/lib/class-lifecycle.test.ts src/lib/course-backup-*.test.ts src/lib/owner-transfer.test.ts`

- [ ] **Step 3: Cài đặt**

`class-lifecycle.ts` trong transaction, sau `moduleUnlock.deleteMany`:

```ts
const sectionUnlocks = await tx.sectionUnlock.deleteMany({
  where: { userId: input.userId, section: { module: { courseId: input.courseId } } },
});
const lessonUnlocks = await tx.lessonUnlock.deleteMany({
  where: { userId: input.userId, lesson: { module: { courseId: input.courseId } } },
});
```

và `unlocks: unlocks.count + sectionUnlocks.count + lessonUnlocks.count`. Sửa doc comment
"✅ `ModuleUnlock`" → "✅ `ModuleUnlock` / `SectionUnlock` / `LessonUnlock` (D-410)".

`course-backup-schema.ts` — `backupSectionSchema` và `backupLessonSchema` thêm:

```ts
    // Khoá truy cập (D-410). `.optional()`: file backup trước D-410 không có. Hash
    // ghi lại nguyên văn, không băm lại — như passwordHash của chương.
    passwordHash: z.string().nullable().optional(),
    availableFrom: z.coerce.date().nullable().optional(),
    availableUntil: z.coerce.date().nullable().optional(),
```

`course-backup-export.ts`: select section thêm `passwordHash: true, availableFrom: true, availableUntil: true`;
select lesson thêm ba cột đó. Nếu export map tay sang object (không spread), thêm ba trường vào map.

`course-backup-restore.ts`:

```ts
const data = {
  title: section.title,
  sortOrder: section.sortOrder,
  passwordHash: section.passwordHash ?? null,
  availableFrom: section.availableFrom ?? null,
  availableUntil: section.availableUntil ?? null,
};
```

và `lessonData` thêm ba dòng cùng kiểu.

`owner-transfer.ts` — thay phần tử `db.module.count({...})` trong `Promise.all` bằng:

```ts
    // Khoá ở MỌI tầng (D-410): người nhận thiếu gói phải được cảnh báo kể cả khi chỉ
    // một bài bị khoá.
    Promise.all([
      db.module.count({ where: { courseId, OR: LOCK_OR } }),
      db.section.count({ where: { module: { courseId }, OR: LOCK_OR } }),
      db.lesson.count({ where: { module: { courseId }, OR: LOCK_OR } }),
    ]).then(([a, b, c]) => a + b + c),
```

với `const LOCK_OR = [{ passwordHash: { not: null } }, { availableFrom: { not: null } }, { availableUntil: { not: null } }];`
khai báo ở đầu module (kiểu: để TypeScript suy, hoặc chú thích bằng `Prisma.ModuleWhereInput["OR"]`
nếu cần — kiểm `tsc`).

- [ ] **Step 4: Chạy, thấy xanh; Step 5: Commit**

```bash
npx prettier --write src/lib/class-lifecycle.ts src/lib/class-lifecycle.test.ts src/lib/course-backup-schema.ts src/lib/course-backup-schema.test.ts src/lib/course-backup-export.ts src/lib/course-backup-export.test.ts src/lib/course-backup-restore.ts src/lib/course-backup-restore.test.ts src/lib/owner-transfer.ts src/lib/owner-transfer.test.ts
git commit -m "feat(gating): reset/backup/transfer biết khoá nhóm và bài (D-410)" -- src/lib/class-lifecycle.ts src/lib/class-lifecycle.test.ts src/lib/course-backup-schema.ts src/lib/course-backup-schema.test.ts src/lib/course-backup-export.ts src/lib/course-backup-export.test.ts src/lib/course-backup-restore.ts src/lib/course-backup-restore.test.ts src/lib/owner-transfer.ts src/lib/owner-transfer.test.ts
```

---

### Task 14: Kiểm toàn nhánh, tài liệu, review 4 vai

- [ ] **Step 1: Rà chỗ còn gọi khoá chương cho nội dung bài**

Run: `grep -rn "computeModuleLock\|module.lock.locked\|module?.lock.locked\|mod.lock.locked" src --include=*.ts --include=*.tsx | grep -v "\.test\."`
Expected: chỉ còn: định nghĩa trong `module-gating.ts`, khoá **chương** ở `get-course.ts`,
`get-course-player.ts` (module + group), `modules/[id]/route.ts` GET (`locked` của chương),
`PlayerRail` đầu chương, `teacher-hub.ts` (ngoài phạm vi). Mọi chỗ khác là bug — sửa.

- [ ] **Step 2: Toàn bộ cổng**

Run lần lượt: `npm run lint`, `npm run typecheck` (hoặc `npx tsc --noEmit` sau khi xoá `.next/dev/types`
— gotcha D-200), `npm run test:i18n`, `npx vitest run`, `npm run build`.
Expected: tất cả xanh. Dán số test (`Tests  N passed`) vào Decision Log.

- [ ] **Step 3: Chạy app thật** — dùng skill `verify` (đăng nhập teacher): đặt mật khẩu cho một
      nhóm và lịch tương lai cho một bài; chuyển `?preview=1&simulate=1`; xác nhận rail hiện khoá ở nhóm
      và bài, nhập mật khẩu nhóm mở được (không 403). Chụp màn hình.

- [ ] **Step 4: Tài liệu**
  - `docs/learning-platform-redesign.md` §5: thêm dòng bảng "Section / Lesson gate (D-410)" và câu
    "Khoá hiệu lực của bài = gộp chương → nhóm → bài; `computeAccessLock`".
  - `docs/md/04-ghi-danh-hoc.md` **và** `docs/html/04-ghi-danh-hoc.html`: đoạn về khoá chương thêm
    nhóm/bài, `file:line` thật (grep lại sau khi code xong).
  - `.claude/skills/entitlements/SKILL.md:44` (và bản sao `.agents/skills/entitlements/SKILL.md` nếu có):
    "when a module, section or lesson sets a password or scheduled window".
  - Decision Log `docs/changelogs.html`: thêm entry `D-412` (đóng epic) với số đo `test:layout`,
    số test vitest, những gì chưa làm. Sau khi append, chạy
    `node -e "const s=require('fs').readFileSync('docs/changelogs.html','utf8');const m=s.match(/DECISIONS\s*=\s*(\[[\s\S]*?\n  \]);/);eval(m[1]);console.log('ok')"`
    (memory: file từng bị agent khác làm hỏng — phải parse lại được).

- [ ] **Step 5: Commit tài liệu**

```bash
git commit -m "docs: khoá nhóm/bài (D-412)" -- docs .claude/skills/entitlements/SKILL.md
```

- [ ] **Step 6: Review bằng Opus mới nhất, đủ 4 vai (D-409)** — dừng, báo owner chuyển
      `/model opus`. Reviewer đọc spec + plan + `git diff master...HEAD` và báo cáo theo 4 vai:
  - **Tech Lead / SA:** một nguồn tính khoá duy nhất; không route nào tự tính lại; `server-only`;
    không lộ `passwordHash`; truy vấn thêm có index; migration an toàn khi áp trước deploy.
  - **PM:** đủ phạm vi spec §2, không thừa (không có "hoàn thành X"); nợ và rủi ro §6 đã ghi.
  - **BA:** BR-1…BR-14 đúng cho student / teacher-owner / co-teacher ACCEPTED / admin / khách share /
    chế độ mô phỏng; chuỗi vi/en đúng nghĩa.
  - **QA:** 5 mục Review Focus có test và test đỏ được; edge case (xoá nhóm, chuyển bài sang nhóm
    khác, double-click mở khoá, sai mật khẩu 11 lần ⇒ rate-limit, cửa sổ một phía); `test:layout` có
    số đo.
    Mỗi finding: mức độ, `file:line`, kịch bản lỗi. Sửa finding chặn, review lại tới khi sạch.

- [ ] **Step 7: Kết thúc nhánh** — `superpowers:finishing-a-development-branch`. Merge vào `master`
      chỉ khi owner đồng ý; **không** đụng `deploy/*`; push nhánh không deploy.
