# Spec: Admin Users — Subscription Plan Column

Add a **Gói đăng kí** / **Plan** column to `/admin/users`, placed immediately after **Ngày đăng ký** and before **Trạng thái**. Every role (teacher, student, admin) shows the user's stored `User.tier`; students typically sit on `free` and therefore read as Cơ bản / Basic.

## Decisions (owner-approved)

- **Admin:** show actual DB `tier` (same as teacher).
- **Student:** show actual DB `tier` (not hard-coded Cơ bản); default seed/`free` already renders as Cơ bản.
- **No tier filter** on the toolbar in this change.
- **Reuse** existing `admin.tiers.{free|premium|ultra}` labels; only add a column header key.

## Out of scope

- Toolbar filter by plan.
- Changing grant-tier / billing flows.
- Decision Log entry (UI-only column; no new architecture/behaviour rule beyond existing tier model).

## Data

`User.tier` is already on the model (`free` | `premium` | `ultra`). List page currently omits it from `select`.

Fallback: `null` / missing → treat as `free`.

## UI

| Column order | Name | Email | Role | Registration date | **Plan** | Status |
| ------------ | ---- | ----- | ---- | ----------------- | -------- | ------ |

- Render with `ModernChip` (same pattern as role/status).
- Tone: `free` → `neutral`, `premium` → `brand`, `ultra` → `son`.
- Label: `t(\`admin.tiers.${tier}\`)`.

## File changes

### i18n

- `src/i18n/messages/vi.ts` — `admin.users.colTier: "Gói đăng kí"`
- `src/i18n/messages/en.ts` — `admin.users.colTier: "Plan"`

### Server list

- `src/app/admin/users/page.tsx` — add `tier: true` to `select`; pass `tier: u.tier ?? "free"` into table props.

### Table

- `src/app/admin/users/UsersTable.tsx` — extend `Row` with `tier: string`; insert Plan column after `createdAt`.

### Tests

- `src/app/admin/users/UsersTable.test.tsx` — assert Plan column shows Basic / Premium / Ultra for `free` / `premium` / `ultra` (behaviour, not mock calls). Update row fixture to include `tier`.

## Verification

1. Open `/admin/users` — column **Gói đăng kí** sits after **Ngày đăng ký**.
2. Teacher/admin with `premium`/`ultra` show the matching plan chip.
3. Student with default `free` shows **Gói Cơ bản** (vi) / **Basic** (en).
4. Locale toggle updates header + labels.
5. `UsersTable` unit tests green for the three tiers.
