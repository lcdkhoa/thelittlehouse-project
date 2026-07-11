# Playful Editorial — Admin (phase account/admin, surface 2 = S6): design spec

_Epic D-162 / account-admin phase, surface 6 (Admin = S6, last surface of the whole epic). Companion plan:
`docs/superpowers/plans/2026-07-11-playful-editorial-admin.md`. Degree = **recompose** (owner-picked over
in-place). Owner-approved mockup first (artifact `03a7bf20-…`, real Nhà Nhỏ tokens). Follows S5 Account
(D-173, merged to master `6412092`)._

## Scope

The whole `/admin/*` console (27 files): Users, Courses, Plans, Discounts, Orders, Certificates, Audits,
Notifications, plus the shared shell (`layout.tsx` + `AdminNav`). 5 files still import
`@mui/icons-material` directly (`RevocationQueue.tsx`, `CourseProgressPanel.tsx`, `DiscountsManager.tsx`,
`orders/page.tsx`, `PlansManager.tsx`); 14 files use raw MUI `<Button>`/`<Chip>` JSX (60 occurrences).
`UserActionsPanel.tsx` (19 tags) and `CourseProgressPanel.tsx` (8 tags, plus the only raw MUI `<Table>` in
the surface) are the largest/highest-risk files.

## Non-negotiable: visual only, zero behavior change

Every admin write path stays byte-for-byte: user ban/unban/role-switch/delete/session-revoke/impersonate,
course-progress reset (single lesson / whole course / whole cohort), plan/discount CRUD, order
activate/cancel, certificate-revocation approve/reject, broadcast send, audit-log read. RBAC
(`<AuthGuard roles={["admin"]}>` in `layout.tsx` + server-side `requireAdmin`) is untouched. **Zero
automated tests exist anywhere under `src/app/admin/`** — every batch is verified by driving the app, not
by a test suite (the sole exception, as with every prior surface, is the icon batch).

## Design language (unchanged from S1–S5)

Real Nhà Nhỏ tokens; palette unchanged; light-only (D-157). Coexistence:
`@mui/icons-material` → `@/components/icons`; `Button` → `ModernButton` (bordered = `buttonVariant="secondary"`,
`ghost`, `withArrow` where it fits); `Chip` → `ModernChip`. Reuse `ModernTable`/`ModernDialog`/
`ModernTextField`/`ModernDateTimePicker`/`ModernEmptyState`/`ModernAlert`/`ModernToggle`/`ModernTabs` where
already present — don't fork.

## Destructive-action rule, broadened for this surface

The house rule ("delete/revoke stays raw MUI `color="error"`") is **broadened to any high-consequence admin
action**, matching the owner-approved mockup's legend (pine dot = recomposed, crimson dot = kept raw MUI):
user ban/unban, session revoke, impersonate-user, delete-user, course-progress reset (any granularity),
order cancel, certificate-revocation approve. These stay **raw MUI `Button`** with their **existing**
semantic color (`error` or `warning` — do not force everything to `error`; e.g. `ban` keeps `color="warning"`
as it is today). Only the *non*-destructive side of each screen (Cancel buttons, role-switch, send-reset,
"Reject" on the revocation queue, "Activate" on an order, edit/save CTAs) becomes `ModernButton`.
Row-level `IconButton` Edit/Delete in `PlansManager`/`DiscountsManager` keep their `IconButton` host
(D-163/168 in-place precedent) — only the glyph swaps; the delete one keeps its red tint.

## New icons (Batch A → `icons.test.tsx` BATCH_M)

`BanIcon` (circle + diagonal slash — certificate-revocation approve) and `TagIcon` (price-tag shape —
discounts, also used on the admin sub-nav). Icon set **76 → 78**. Everything else reuses existing icons:
`PlusIcon`/`PencilIcon`/`TrashIcon`/`XIcon`/`CheckCircleIcon`/`ChevronIcon`/`ExternalLinkIcon`/`ChartBarIcon`/
`UsersIcon`/`BookOpenIcon`/`MegaphoneIcon`/`StackIcon`/`CreditCardIcon`/`MedalIcon`/`ClipboardCheckIcon`/
`SendIcon`/`AlertIcon`.

## Shared shell: `SectionNav` + `AdminNav` (owner opted to fold this in)

`SectionNav` (`src/components/SectionNav/index.tsx`) is the pill sub-nav shared by `AdminNav`, `TeachNav`,
`MyLearningNav`, and `AccountNav` — all four already merged. Recompose it once: its raw MUI `Button` pills
→ `ModernButton` (`active` → `buttonVariant="primary"`, inactive → `buttonVariant="ghost"` keeping the
existing `text.secondary` sx override). Extend `SectionNavItem` with an **optional** `icon?: ReactNode`
field (backward compatible — the three other nav consumers keep passing no icon and render unchanged).
`AdminNav` supplies icons for its 8 items: Users→`UsersIcon`, Courses→`BookOpenIcon`,
Notifications→`MegaphoneIcon`, Plans→`StackIcon`, Discounts→`TagIcon`, Orders→`CreditCardIcon`,
Certificates→`MedalIcon`, Audits→`ClipboardCheckIcon`. Because this is a shared component, **app-drive all
four nav bars** (`/admin`, `/teach`, `/my-learning`, `/account`), not just admin's.

## Per-area recompose (from the approved mockup)

- **Users** — `UsersTable`: role/banned/active `Chip`s → `ModernChip` (role: admin=`son`, teacher=`brand`,
  student=`neutral`, mirroring the S5 `ProfileSection` convention; banned=`warning`; active=`success`).
  `UserActionsPanel`: profile-save + role-switch + send-reset + impersonate → `ModernButton`
  (primary/secondary); ban/unban, session-revoke, delete-user, and their confirm-dialog primaries stay raw
  MUI with their existing color; Cancel buttons in all 3 confirm dialogs → `ModernButton ghost`; the 4
  status `Chip`s → `ModernChip`.
- **Courses** — `CoursesTable`: visibility `Chip` → `ModernChip` (`success`/`info`); row actions
  (Open/Progress/Edit, currently plain link-`Button`s) → icon-only `ModernButton` (`ExternalLinkIcon`/
  `ChartBarIcon`/`PencilIcon`). `CourseProgressPanel`: `ExpandLess`/`ExpandMore` → `ChevronIcon` rotated via
  `sx` (existing rotate-on-state precedent from `PlayerProgressBar`); `COMPLETED`/`IN_PROGRESS` `Chip`s →
  `ModernChip`; **the raw dual `<Table>` structure (incl. the array-returned expandable detail row) stays
  bespoke MUI** — no `ModernTable` row-expansion API is built for this; all reset-progress buttons stay raw
  MUI error per the broadened rule; only the confirm-dialog Cancel → `ModernButton ghost`.
- **Plans & Discounts** — `PlansManager`/`DiscountsManager`: `AddIcon`/`EditIcon`/`DeleteIcon` →
  `PlusIcon`/`PencilIcon`/`TrashIcon`; "New plan"/"New discount" → `ModernButton primary`; row Edit/Delete
  stay `IconButton` hosts (glyph swap only); active/inactive `Chip`s → `ModernChip`; the feature-matrix's raw
  MUI `TextField` (number/enum cells) → `ModernTextField` for consistency with the boolean cells' existing
  `ModernToggle`. `DiscountsManager`'s AUTO-campaign badge → `ModernChip tone="son"`; scope/interval `Chip`s
  → `ModernChip`. `PlanFormDialog`/`DiscountFormDialog`: Cancel/Save → `ModernButton ghost`/`primary`;
  `Switch`+`FormControlLabel` → `ModernToggle`. `DiscountFormDialog`'s plan-scope/interval `Chip`s are a
  **toggle selector, not a status badge** — `ModernChip` driven by the existing `onClick` handler,
  `tone="brand"` when selected / `tone="neutral"` when not (same idiom as the D-169 course-filter pill
  chips). `ConfirmDialog` (shared by `plans/` + `discounts/`): Cancel → `ModernButton ghost`; the
  delete-confirm stays raw MUI `color="error"` (textbook destructive case) — recompose once, both callers
  benefit.
- **Orders & Certificates** — `orders/page.tsx`: `CheckIcon`/`CloseIcon` (MUI) → barrel `CheckIcon`/`XIcon`;
  "Activate" → `ModernButton` success-tinted via `sx` (mirrors the S2/S3 "success-toned `ModernButton`"
  precedent); "Cancel" (voids an order) stays raw MUI `color="error"` per the broadened rule; same split in
  the confirm dialog. **`OrderStatusChip`** (`src/components/OrderStatusChip/`, shared by `orders/page.tsx`
  **and** `PaymentSection` + `payment/result/page.tsx`, deferred from D-173 Batch D) is recomposed now —
  internals → `ModernChip` (`PAID`→`success`+`CheckCircleIcon`, `PENDING`→`warning`, `CANCELED`/`FAILED`→
  `error`+`XIcon`, `EXPIRED`→`neutral`); its existing test (`index.test.tsx`, asserts `.MuiChip-color*`
  classes) is updated in the same change to assert the `data-tone` attribute `ModernChip` sets instead —
  this is the one non-icon-batch file allowed a test update, since it's the file being directly recomposed.
  `RevocationQueue`: `BlockIcon` → new `BanIcon` (approve action, stays raw MUI `color="error"` — it *is*
  the destructive action); `CloseIcon` → `XIcon` on "Reject" (→ `ModernButton secondary`); its hand-rolled
  empty state → `ModernEmptyState` (`CheckCircleIcon`, "queue empty" framing).
- **Audits & Notifications** — `AuditLogsTable`: resource-type `Chip` → `ModernChip neutral`.
  `BroadcastForm`: Send `Button` → `ModernButton primary` + `SendIcon`. `BroadcastList`: type `Chip`
  (MARKETING/SYSTEM) → `ModernChip` (`son`/`neutral`).

## Definition of done (surface)

- All 27 `/admin/*` files + `SectionNav` + `OrderStatusChip` MUI-icon-free (icon-only `IconButton` hosts
  and the `CourseProgressPanel` raw `<Table>` are documented, intentional exceptions); `Button`/`Chip` →
  `Modern*` except the broadened destructive set (kept raw MUI, unchanged color).
- Zero behavior change — every write path, RBAC gate, and the 4 shared-nav consumers verified live per
  batch.
- `npx tsc --noEmit` + lint + prettier green each batch.
- Decision Log (new D-row, D-174) + memory updated after every batch.
- This is the **last surface of the whole Playful Editorial epic** — on completion, update the epic-level
  memory/Decision Log to reflect full completion (teacher → student → account → admin, all merged).
