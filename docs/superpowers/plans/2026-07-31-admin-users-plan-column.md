# Admin Users Plan Column Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (this repo defaults to Inline Execution — do **not** use subagent-driven-development). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show each user's subscription plan (`User.tier`) as a **Gói đăng kí** / **Plan** column on `/admin/users`, immediately after Registration Date.

**Architecture:** The server page already loads users via Prisma; extend `select` with `tier`, serialize with a `free` fallback, and render a `ModernChip` in `UsersTable` using existing `admin.tiers.*` labels. No new API, schema, or toolbar filter.

**Tech Stack:** Next.js App Router, Prisma, MUI 9, Vitest, existing `ModernTable` / `ModernChip`, i18n (`src/i18n/messages`).

**Spec:** `docs/superpowers/specs/2026-07-31-admin-users-plan-column-design.md`

## Global Constraints

- Every role (teacher / student / admin) shows the **DB** `tier` — no role-based hard-code of Cơ bản.
- Reuse `admin.tiers.free|premium|ultra`; only add `admin.users.colTier` for the header.
- Column order: Name → Email → Role → Registration Date → **Plan** → Status.
- Chip tones: `free` → `neutral`, `premium` → `brand`, `ultra` → `son`.
- `null`/missing tier → treat as `"free"`.
- No Decision Log entry (UI-only).
- Tests assert observable labels (English locale in `renderWithProviders`), not mock calls.
- Commits as `lcdkhoa <lcdkhoa@hotmail.com>`; no `Co-Authored-By` trailer. Only commit when the human asks, or when a plan step explicitly says commit **and** the human has approved starting execution.
- Run Prettier only on touched files (`npx prettier --write <files>`), never `npm run format`.

## File map

| File                                      | Responsibility                      |
| ----------------------------------------- | ----------------------------------- |
| `src/i18n/messages/vi.ts` / `en.ts`       | Column header `admin.users.colTier` |
| `src/app/admin/users/page.tsx`            | Select + pass `tier`                |
| `src/app/admin/users/UsersTable.tsx`      | `Row.tier` + Plan column            |
| `src/app/admin/users/UsersTable.test.tsx` | Behaviour tests for tier labels     |

---

### Task 1: Failing tests for plan labels

**Files:**

- Modify: `src/app/admin/users/UsersTable.test.tsx`
- Modify (minimal, only if TypeScript blocks compile before Task 2): `src/app/admin/users/UsersTable.tsx` — prefer fixing types in Task 2; for the red test, add `tier` to the fixture and assert labels that do not yet render.

**Interfaces:**

- Consumes: `UsersTable` props `users: Row[]` (Task 2 will add `tier: string` to `Row`)
- Produces: Red tests that require Plan column + `tier` on each row

- [ ] **Step 1: Extend the row fixture with `tier`**

In `UsersTable.test.tsx`, update the `user()` helper:

```typescript
function user(over: Partial<React.ComponentProps<typeof UsersTable>["users"][number]> = {}) {
  return {
    id: "u1",
    name: "Khoa",
    email: "khoa@example.com",
    role: "student",
    banned: false,
    createdAt: "2026-07-01T09:30:00.000Z",
    tier: "free",
    ...over,
  };
}
```

- [ ] **Step 2: Add a describe block for plan labels**

Append after the `"UsersTable — status"` block:

```typescript
describe("UsersTable — plan (tier)", () => {
  it.each([
    ["free", "Basic"],
    ["premium", "Premium"],
    ["ultra", "Ultra"],
  ] as const)("labels tier %s as %s", (tier, label) => {
    renderTable({ users: [user({ tier })] });

    expect(within(rowFor("Khoa")).getByText(label)).toBeInTheDocument();
  });

  it("falls back to Basic when tier is missing from the row shape used by older callers", () => {
    // Intentionally omit tier — after implementation, page always sends tier;
    // table must still render Basic if an empty string slips through.
    renderTable({ users: [user({ tier: "" })] });

    expect(within(rowFor("Khoa")).getByText("Basic")).toBeInTheDocument();
  });
});
```

Note: Until Task 2 adds the column, `getByText("Basic")` etc. will fail (or TypeScript may error if `Row` lacks `tier`). If `tsc`/Vitest fails on the fixture type before the column exists, temporarily cast the spread or extend `Row` with `tier: string` in the same commit as the red test — column `renderFn` still comes in Task 2 so assertions stay red.

- [ ] **Step 3: Run the new tests — expect FAIL**

```bash
npx vitest run src/app/admin/users/UsersTable.test.tsx -t "plan (tier)"
```

Expected: FAIL — Plan label not in the row (or column not defined).

- [ ] **Step 4: Commit tests only (when human approved execution)**

```bash
git add src/app/admin/users/UsersTable.test.tsx
git commit -m "test(admin): red tests for users table plan column"
```

---

### Task 2: i18n header + table column + page select

**Files:**

- Modify: `src/i18n/messages/vi.ts` (around `admin.users.colCreatedAt`, ~line 593)
- Modify: `src/i18n/messages/en.ts` (around `admin.users.colCreatedAt`, ~line 600)
- Modify: `src/app/admin/users/UsersTable.tsx`
- Modify: `src/app/admin/users/page.tsx`

**Interfaces:**

- Consumes: `admin.tiers.free|premium|ultra` (already present); `ModernChip` + `ChipTone`
- Produces: `admin.users.colTier`; `Row.tier: string`; Plan column after `createdAt`

- [ ] **Step 1: Add i18n keys**

In `vi.ts` under `admin.users`, after `colCreatedAt`:

```typescript
colCreatedAt: "Ngày đăng ký",
colTier: "Gói đăng kí",
empty: "Không tìm thấy người dùng.",
```

In `en.ts` under `admin.users`, after `colCreatedAt`:

```typescript
colCreatedAt: "Registration Date",
colTier: "Plan",
empty: "No users found.",
```

- [ ] **Step 2: Extend `Row` and helpers in `UsersTable.tsx`**

```typescript
interface Row {
  id: string;
  name: string;
  email: string;
  role: string | null;
  banned: boolean;
  createdAt: string;
  tier: string;
}

function tierTone(tier: string): ChipTone {
  if (tier === "ultra") return "son";
  if (tier === "premium") return "brand";
  return "neutral";
}

function normalizeTier(tier: string | null | undefined): "free" | "premium" | "ultra" {
  if (tier === "premium" || tier === "ultra") return tier;
  return "free";
}
```

- [ ] **Step 3: Insert the Plan column after `createdAt`**

Inside `columns`, after the `createdAt` column object and before the `banned`/`status` column:

```typescript
{
  key: "tier",
  title: t("admin.users.colTier"),
  renderFn: (row) => {
    const tier = normalizeTier(row.tier);
    return <ModernChip tone={tierTone(tier)} label={t(`admin.tiers.${tier}`)} />;
  },
},
```

- [ ] **Step 4: Pass `tier` from the server page**

In `page.tsx` `select`, add `tier: true`:

```typescript
select: {
  id: true,
  name: true,
  email: true,
  role: true,
  banned: true,
  createdAt: true,
  tier: true,
},
```

In the `users.map`:

```typescript
users={users.map((u) => ({
  ...u,
  banned: Boolean(u.banned),
  createdAt: u.createdAt.toISOString(),
  tier: u.tier ?? "free",
}))}
```

- [ ] **Step 5: Run tests — expect PASS**

```bash
npx vitest run src/app/admin/users/UsersTable.test.tsx
```

Expected: all green, including the plan (tier) cases.

- [ ] **Step 6: Format touched files**

```bash
npx prettier --write src/i18n/messages/vi.ts src/i18n/messages/en.ts src/app/admin/users/UsersTable.tsx src/app/admin/users/page.tsx src/app/admin/users/UsersTable.test.tsx
```

- [ ] **Step 7: Commit implementation (when human approved execution)**

```bash
git add src/i18n/messages/vi.ts src/i18n/messages/en.ts src/app/admin/users/UsersTable.tsx src/app/admin/users/page.tsx src/app/admin/users/UsersTable.test.tsx
git commit -m "feat(admin): show subscription plan column on users list"
```

---

### Task 3: Smoke verification

**Files:** none (manual / lint)

- [ ] **Step 1: Lint touched paths**

```bash
npx eslint src/app/admin/users/UsersTable.tsx src/app/admin/users/page.tsx src/app/admin/users/UsersTable.test.tsx
```

Expected: no new errors.

- [ ] **Step 2: Manual check (dev server if already running)**

Open `/admin/users`:

1. Header **Gói đăng kí** sits after **Ngày đăng ký**.
2. Free users show **Gói Cơ bản**; premium/ultra match `admin.tiers.*`.
3. Switch locale to EN → header **Plan**, labels Basic / Premium / Ultra.

---

## Spec coverage (self-review)

| Spec requirement                      | Task                                      |
| ------------------------------------- | ----------------------------------------- |
| Column after registration date        | Task 2 Step 3                             |
| All roles show DB tier                | Task 2 Steps 2–4                          |
| `null` → free                         | Task 2 `normalizeTier` + page `?? "free"` |
| Reuse `admin.tiers.*` + new `colTier` | Task 2 Step 1–3                           |
| ModernChip tones                      | Task 2 `tierTone`                         |
| Unit tests free/premium/ultra         | Task 1                                    |
| No toolbar filter / no Decision Log   | Out of scope — no task                    |

No TBD/placeholder steps. Types: `Row.tier: string`; normalized key union used only inside render.
