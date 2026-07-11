# Playful Editorial — Admin (S6): implementation plan

_Companion to `docs/superpowers/specs/2026-07-11-playful-editorial-admin-design.md`. Epic D-162,
account/admin phase, surface 6 (last surface of the epic). Degree = recompose (mockup `03a7bf20-…`
approved). New D-row = **D-174**._

## Branch

S5 merged to master (`6412092`). S6 runs on a **clean branch `feat/playful-editorial-admin`** cut off the
merged master (already created). This is the last surface — no further surface follows, so no
merge-first handoff needed after this one beyond the final PR.

## Process gate

Recompose → mockup approved → code. Batch + checkpoint; commit per batch (`git commit -F <file>` to dodge
`@` shell issues); Decision Log (D-174) + memory after every batch; then hand the owner a ready-to-paste
next-batch prompt and **stop for their app-drive eyeball.** Zero automated tests under `src/app/admin/` →
**every batch verified by driving the app** (except the icon batch, which has its own unit tests, and the
`OrderStatusChip` batch, which updates its existing test file in place). Never `npm run build` while the
dev server runs (`npx tsc --noEmit`).

## Batches (low-risk → high-risk)

### Batch A — new icons + shared shell

Add `BanIcon`, `TagIcon` on `IconBase` + barrel + `IconName` union + `icons.test.tsx` **BATCH_M** (set
76→78). Recompose `SectionNav` (`Button`→`ModernButton`, extend `SectionNavItem` with optional `icon?`)
and wire icons into `AdminNav`'s 8 items. Verify: icon suite green + tsc/lint; then app-drive **all four**
nav bars (`/admin`, `/teach`, `/my-learning`, `/account`) — pills render, active state, routing.

### Batch B — low-risk read-mostly: Audits + Notifications

`AuditLogsTable` (resource `Chip`→`ModernChip`), `BroadcastForm` (Send `Button`→`ModernButton primary`+
`SendIcon`), `BroadcastList` (type `Chip`→`ModernChip`). Verify: audit log renders + filters; send a
broadcast; broadcast list shows type chips.

### Batch C — Users

`UsersTable` (role/banned/active `Chip`→`ModernChip`). `UserActionsPanel` (highest Button/Chip density):
save-profile/role-switch/send-reset/impersonate → `ModernButton`; ban/unban, session-revoke, delete-user

- their confirm-dialog primaries **stay raw MUI** with existing color; all 3 confirm-dialog Cancels →
  `ModernButton ghost`; 4 status `Chip`s → `ModernChip`. Verify: edit + save a user's profile; role switch;
  send password-reset email; ban → unban; revoke a non-current session; impersonate (then sign back out);
  delete a disposable test user.

### Batch D — Courses

`CoursesTable` (visibility `Chip`→`ModernChip`; Open/Progress/Edit row actions → icon-only
`ModernButton`). `CourseProgressPanel` (`ExpandLess`/`ExpandMore`→`ChevronIcon` rotated by state;
`COMPLETED`/`IN_PROGRESS` `Chip`→`ModernChip`; **raw dual `<Table>` + expandable-row structure stays
bespoke MUI** — icon/chip swap only, no `ModernTable` migration; reset-progress buttons stay raw MUI
error). Verify: courses list renders + row actions navigate; progress panel both tabs (by-learner
expand/collapse, by-lesson); reset progress for one lesson / one learner / one cohort-lesson.

### Batch E — Plans + Discounts

`PlansManager` + `PlanFormDialog` + `ConfirmDialog` (shared with discounts) + `DiscountsManager` +
`DiscountFormDialog`. Icon swaps (Plus/Pencil/Trash), "New plan"/"New discount" → `ModernButton primary`;
row Edit/Delete stay `IconButton` hosts; active/inactive + AUTO-campaign `Chip`s → `ModernChip`; feature
matrix's raw `TextField` cells → `ModernTextField`; form-dialog Cancel/Save → `ModernButton`; `Switch` →
`ModernToggle`; `DiscountFormDialog`'s scope/interval chip-toggle-selector → `ModernChip` driven by the
existing `onClick` (brand=selected/neutral=not). Verify: create/edit/delete a plan; edit the feature
matrix (boolean + number + enum cells); create/edit a discount incl. the plan-scope + interval toggle
chips; delete a discount with 0 redemptions (delete a plan/discount with active orders should still be
blocked exactly as before).

### Batch F — Orders + Certificates (includes the shared `OrderStatusChip` recompose)

`orders/page.tsx`: icon swaps (`CheckIcon`/`XIcon`); "Activate" → `ModernButton` success-tinted; "Cancel"
stays raw MUI error; same split in the confirm dialog. **`OrderStatusChip`** internals → `ModernChip`
(update its `index.test.tsx` to assert `data-tone` instead of MUI color classes). `RevocationQueue`:
`BlockIcon`→`BanIcon` (approve stays raw MUI error); `CloseIcon`→`XIcon` on Reject → `ModernButton
secondary`; hand-rolled empty state → `ModernEmptyState`. Verify: orders list + filters + detail dialog;
activate an order; cancel an order; **`OrderStatusChip` rendering in `/account/subscription` and
`/payment/result` too** (shared-component blast radius); revocation queue approve + reject; empty-queue
state.

## Shared-primitive notes

- `SectionNav`'s `icon?` extension and `ConfirmDialog`'s recompose are the two cross-cutting shared-file
  touches in this surface — both are additive/in-place, no forking.
- `OrderStatusChip`'s recompose is the one place a non-icon-batch test file is touched; keep the update
  scoped to color-assertion → tone-assertion, don't rewrite the test's structure.

## Definition of done (surface)

- All 27 `/admin/*` files + `SectionNav` + `OrderStatusChip` MUI-icon-free (documented exceptions: icon-only
  `IconButton` hosts, `CourseProgressPanel`'s raw `<Table>`).
- Zero behavior change (every write path + RBAC + the 4 shared nav bars verified live).
- `npx tsc --noEmit` + lint + prettier green; app-drive per batch (icon batch has unit tests).
- Decision Log (D-174) + memory updated per batch. **This is the last surface — on completion, mark the
  whole Playful Editorial epic (D-162) complete in the epic memory and Decision Log.**
