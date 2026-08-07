# Loading Feedback Audit — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: `superpowers:executing-plans` (Inline Execution — this
> repo's `CLAUDE.md` mandates Inline for every plan, never subagent-driven; do not ask which
> approach to use). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every button that fires a mutating API call (delete/save/submit/upload/approve/revoke/…)
gives the user visible in-flight feedback — a spinner (or, failing that, a disabled state) — instead
of looking identical to "nothing happened" or "disabled because invalid".

**Architecture:** No new subsystem. This is a sweep over existing screens: (1) add a `loading` prop
to the shared `ModernButton` so most fixes become a one-line change, (2) wire a `busy`/`pending`
state into every button found with **zero** protection (worst case — double-submit risk + silent
UI), (3) add a spinner to every **destructive/irreversible** action currently stuck at
"disabled-only" (has click protection, but looks the same whether busy or just invalid — the exact
bug the user reported via screenshot, `MediaManager.tsx`'s bulk-delete dialog).

**Tech Stack:** React 19, MUI 9 (`CircularProgress`, `Button`), the shared `ModernButton`
(`src/components/ModernButton/`), Vitest + React Testing Library.

> **✅ STATUS (2026-08-07, after the Phase D remediation): all four phases complete, mergeable.**
> The strict-QA pass (D-347) found 10 findings, two HIGH; **all 10 are now fixed** (D-348) across 22
> commits, each with its own red→green test. Verified on the final tree: `npm run build` green,
> `npm run lint` clean on every touched file (the 9 pre-existing errors in
> `src/components/icons/generate-icon-data.js` / `icons-data.js` predate this branch and are
> untouched), and the FULL suite green — **635 files / 7020 tests, 0 failures**.
>
> **STATUS (2026-08-07): Phase A + Phase B + Phase C all shipped.** Tasks 1–13 (Phase A/B) done in
> the first session; the 18-row Backlog table below (Phase C) done in a follow-up session, each row
> with its own red→green test and its own commit on branch `feat/loading-feedback-audit`. Full
> `npm run build` is green; the FULL test suite (not just touched files) is green — 632 files /
> 6946 tests; lint is clean on every touched file (pre-existing unrelated errors remain in
> `src/components/icons/generate-icon-data.js` / `icons-data.js`, untouched by this work).
>
> One row (`NotificationInbox.tsx:126`, mark-all-read) got **no code change**: the button already
> unmounts the instant it's clicked (`unread > 0` flips to false optimistically), so there is no
> window where the UI looks idle — adding a spinner would require delaying that optimistic hide
> until the fire-and-forget POST settles, a bigger behavior change than this low-priority item
> warranted. Logged here rather than silently dropped, per the "no silent caps" rule.
>
> Two corrections made **during** execution, not anticipated when this plan was first written —
> read before resuming Phase C:
>
> 1. The AMENDMENT above (native MUI `loading` prop) — use it instead of the manual
>    `startIcon`-ternary shown in each task's original code sample.
> 2. **New gotcha found in Tasks 2/3/13 (generalize to any Phase C item with an inline/dialog
>    confirm step):** some confirm flows call `setConfirming(false)` (or equivalent) **synchronously
>    at the top** of the handler, before the `await` — so the confirm UI (and any spinner you put on
>    its button) vanishes the instant the user clicks, before the request even starts. Fix: move
>    that close call to fire only **after** the request settles (success, and — separately — on
>    error, so the error banner isn't left behind a still-open modal). Confirmed present in
>    `AttachmentManager.tsx`'s inline delete-confirm (fixed by moving the spinner to the
>    still-visible trigger icon instead), `ShareCourseDialog.tsx`'s rotate-confirm (fixed by
>    reordering), and `UpgradeForm.tsx`'s downgrade dialog (fixed by reordering + closing in the
>    catch branch too). Grep for `set.*Confirm.*\(false\)` / `set.*Open\(false\)` **before** the
>    first `await` in any handler you touch in Phase C.

## Audit method (already done, don't repeat)

Four parallel read-only `Explore` agents swept `src/app/teach+admin`, `src/app/account+courses+my-
learning+instructor`, `src/components/**`, and the remaining top-level routes, grepping every
`onClick=` handler that calls `fetch("/api/...")`/`apiFetch(...)` and checking whether it's wired to
a busy/pending/saving state and whether that state drives a spinner. Findings below were then
re-verified by direct `Read` of each file (per this repo's "KHÔNG BỊA CODE" rule) before this plan
was written.

## AMENDMENT (found during Task 1 execution, 2026-08-07) — supersedes the recipe below

Discovered mid-execution: this repo's MUI version (`@mui/material` — check
`node_modules/@mui/material/Button/Button.d.ts:57-73`) already ships a **native** `loading` /
`loadingIndicator` / `loadingPosition` prop on the base `Button` (formerly `@mui/lab`'s
`LoadingButton`, merged upstream). Since `ModernButtonProps extends Omit<ButtonProps, "variant" |
"color">`, `ModernButton` **already forwards `loading` with zero source changes** — confirmed by
writing regression tests against the unmodified component and watching 3 of 4 pass immediately
(`src/components/ModernButton/index.test.tsx`).

Native behavior: `loading` auto-sets `disabled`; default `loadingPosition="center"` fades the
button's own content to transparent (via a `.Mui-loading{color:transparent}` root rule) and centers
`loadingIndicator` (default: `<CircularProgress color="inherit" size={16}/>`) over it — visually
equivalent to this codebase's existing "swap the whole label for a spinner" convention (e.g.
`CertificateSettings.tsx`), but it **keeps the original width** (no layout jump) because the label
stays mounted, just invisible. Pass `loadingPosition="start"` to instead fade _only_ the
`startIcon` slot and show the spinner there while keeping the label text visible — reproduces the
`CourseBackupSettings.tsx` convention exactly.

**Revised recipe — use this instead of the manual ternary below, for every remaining task in this
plan (Task 1 needs no further code, only the two extra regression tests already added):**

- `ModernButton` call sites: add `loading={busyVar}` (plus `loadingPosition="start"` when the
  button already had a semantic icon you want to keep visible). Delete the old standalone
  `disabled={busyVar}` — `loading` already implies it.
- Raw MUI `Button` call sites: same — `<Button loading={busyVar} loadingPosition="start" startIcon={<Icon/>}>` —
  no manual `CircularProgress` import needed, no ternary. Only import `CircularProgress` yourself if
  a file needs a _custom_ `loadingIndicator` (none of the tasks below do).
- Each task below still shows the **old** manual-ternary snippet as it was originally planned before
  this discovery — when implementing, translate it to the `loading=` form above instead. The
  file/line/handler-name research in each task is still accurate and doesn't need re-verification;
  only the JSX for the button itself changes shape.

## Global Constraints

- Do **not** run `npm run format` (reformats the whole repo). Only `npx prettier --write` on files
  you actually touch.
- No new i18n keys needed for Phase A/B — every button touched here already renders through `t(...)`
  with an existing key; only the _icon slot_ changes, not the copy. Do not hardcode strings.
- Don't change any RBAC/gating/business logic — this plan only adds visual busy-state feedback
  around already-correct handlers. If a handler is missing `disabled` entirely, add the minimal
  `disabled={busy}` alongside the spinner (never disable-without-feedback, per the goal above).
- Each task's test only needs to assert the **new** behavior (spinner present/absent by busy state);
  don't re-test the whole component.
- ~~Follow the existing per-repo pattern exactly: `startIcon={busy ? <CircularProgress size={16}
color="inherit" /> : <OriginalIcon />}` for icon-bearing buttons, or swap the whole label for
  `<CircularProgress size={16} color="inherit" />` for label-only buttons — this is what
  `CourseBackupSettings.tsx`, `CertificateSettings.tsx`, `ImagePickerDialog.tsx`, and `LoginForm.tsx`
  already do. Don't invent a new visual style.~~ — **superseded by the AMENDMENT above:** use the
  native `loading`/`loadingPosition` prop instead of hand-rolling this ternary.

---

## Task 1: lock in `ModernButton`'s native `loading` passthrough with regression tests

**Status: DONE — no source change needed.** See the AMENDMENT above. `ModernButton` already
forwards MUI's native `loading`/`loadingPosition`/`loadingIndicator` untouched, since
`ModernButtonProps extends Omit<ButtonProps, "variant" | "color">` and neither is omitted.

**Files:**

- Test only: `src/components/ModernButton/index.test.tsx` (`src/components/ModernButton/index.tsx`
  was NOT modified)

**What was done:**

- [x] Added 4 regression tests to the existing `describe("<ModernButton />")` block: spinner +
      auto-disable when `loading`, no spinner when not loading, spinner still wins when a `startIcon`
      is also passed (default `loadingPosition="center"`), and the `loadingPosition="start"` variant
      keeps the start-icon slot present alongside the spinner. Ran `npx vitest run
src/components/ModernButton/index.test.tsx` — **23/23 passed** with zero changes to
      `index.tsx`, confirming the passthrough already worked; no red step exists for this task because
      there was no missing behavior, only a missing regression guard.

- [x] **Commit**

```bash
git add src/components/ModernButton/index.test.tsx
git commit -m "test(ModernButton): lock in the native loading/loadingPosition passthrough"
```

---

## Phase A — zero protection (double-submit risk, no feedback at all)

### Task 2: `AttachmentManager.tsx` — delete a lesson/course attachment

**Files:**

- Modify: `src/app/teach/components/AttachmentManager.tsx` (component around line 130 for state, the
  `remove` handler at `:222-233`, the confirm button at `:444-451`)
- Test: `src/app/teach/components/AttachmentManager.test.tsx` (existing file — extend it)

**Current gap:** `remove(id)` (line 222) has no busy state at all — `setConfirming(null)` fires
immediately and the DELETE fetch runs with zero UI lock. A user double-clicking "Xoá" during a slow
network can fire two DELETE requests for the same id, and there's no visual sign anything is
happening between click and the row disappearing.

- [x] **Step 1: Write the failing test**

```tsx
// AttachmentManager.test.tsx — add near the existing delete-confirm tests
it("shows a spinner on the delete button while the DELETE request is in flight", async () => {
  let resolveDelete: (v: Response) => void;
  vi.mocked(global.fetch).mockImplementation((url) => {
    if (String(url).includes("/api/attachments/") && !String(url).includes("bulk")) {
      return new Promise((resolve) => {
        resolveDelete = resolve;
      }) as unknown as Promise<Response>;
    }
    return Promise.resolve(new Response(JSON.stringify({ success: true, data: {} })));
  });
  renderWithProviders(<AttachmentManager /* existing required props */ />);
  // ...open the row's delete-confirm state as the existing tests already do...
  fireEvent.click(screen.getByText(/xoá$/i));
  expect(screen.getByRole("progressbar")).toBeInTheDocument();
  resolveDelete!(new Response(JSON.stringify({ success: true })));
});
```

(Match this to whatever fetch-mocking convention the existing tests in this file already use —
read the file first; don't introduce a second mocking style.)

- [x] **Step 2: Run it, confirm it fails** (`npx vitest run src/app/teach/components/AttachmentManager.test.tsx`) — no `role="progressbar"` exists yet.

- [x] **Step 3: Implement**

```tsx
// add alongside the other useState calls near the top of the component
const [removingId, setRemovingId] = useState<string | null>(null);

// replace the remove() handler
const remove = async (id: string) => {
  setConfirming(null);
  setRemovingId(id);
  try {
    const res = await fetch(`/api/attachments/${id}`, { method: "DELETE" });
    if (res.ok) {
      setFiles((prev) => prev.filter((f) => f.id !== id));
      onChanged?.();
    } else snackbar.error(t("teach.attachments.uploadFailed"));
  } catch {
    snackbar.error(t("teach.attachments.uploadFailed"));
  } finally {
    setRemovingId(null);
  }
};
```

`FileRow` needs the flag threaded through as a new prop (`isDeleting: boolean`) alongside the
existing `isConfirming`/`onDelete` props, and its confirm button becomes:

```tsx
<ModernButton
  size="small"
  buttonVariant="primary"
  sx={{ bgcolor: "error.main", "&:hover": { bgcolor: "error.dark" } }}
  loading={isDeleting}
  onClick={onDelete}
>
  {t("teach.attachments.deleteYes")}
</ModernButton>
```

Pass `isDeleting={removingId === f.id}` at both `<FileRow>` call sites (`:319` course-readonly list
and `:350` lesson list).

- [x] **Step 4: Run it, confirm it passes.**

- [x] **Step 5: Commit**

```bash
git add src/app/teach/components/AttachmentManager.tsx src/app/teach/components/AttachmentManager.test.tsx
git commit -m "fix(teach): show spinner while deleting a lesson/course attachment"
```

### Task 3: `ShareCourseDialog.tsx` — invite / toggle access / rotate link

**Files:**

- Modify: `src/app/teach/components/ShareCourseDialog.tsx`
- Test: create `src/app/teach/components/ShareCourseDialog.test.tsx` if it doesn't already exist
  (check first — `Glob src/app/teach/components/ShareCourseDialog.test.tsx`), otherwise extend it.

**Current gap:** the whole file has **no busy state at all**. Three destructive-ish actions have
zero feedback: `addInvite` (`:60-70`, button `:135`), `enable`/`disable` (`:72-84`, the segmented
control at `:199`), and `rotate` (`:87-92`, button `:258`) — the file's own comment says rotation
"kills every existing link", yet a slow network gives no indication the click did anything.

- [x] **Step 1: Write the failing test**

```tsx
it("disables the rotate button and shows a spinner while rotating", async () => {
  let resolveRotate: (v: unknown) => void;
  // mock the `api()` helper's underlying fetch to hang until resolveRotate is called
  renderWithProviders(
    <ShareCourseDialog open courseId="c1" courseSlug="s" courseTitle="T" initialShareToken="tok" />,
  );
  fireEvent.click(screen.getByText(/rotate|làm mới/i));
  fireEvent.click(screen.getByText(/rotateYes|xác nhận/i));
  expect(screen.getByRole("progressbar")).toBeInTheDocument();
  resolveRotate!({});
});
```

(Adapt the exact button text lookups to the real `vi.ts` strings for `teach.share.rotate` /
`teach.share.rotateYes` — read `src/i18n/messages/vi.ts` first.)

- [x] **Step 2: Run it, confirm it fails.**

- [x] **Step 3: Implement** — add three independent busy flags (each action is a separate control,
      so don't collapse them into one shared boolean or clicking "invite" would visually block "rotate"):

```tsx
const [inviting, setInviting] = useState(false);
const [togglingAccess, setTogglingAccess] = useState(false);
const [rotating, setRotating] = useState(false);

const addInvite = async () => {
  const value = email.trim().toLowerCase();
  if (!value) return;
  setInviting(true);
  try {
    const inv = await api(`/api/courses/${courseId}/invites`, "POST", { email: value });
    setInvites((prev) => [inv, ...prev]);
    setEmail("");
  } catch {
    /* surfaced by the disabled state / no-op on failure */
  } finally {
    setInviting(false);
  }
};

const enable = async () => {
  if (anyone) return;
  setTogglingAccess(true);
  try {
    const data = await api(`/api/courses/${courseId}/share`, "POST");
    setToken(data.token);
    setUrl(data.url);
  } finally {
    setTogglingAccess(false);
  }
};
const disable = async () => {
  if (!anyone) return;
  setTogglingAccess(true);
  try {
    await api(`/api/courses/${courseId}/share`, "DELETE");
    setToken(null);
    setUrl("");
    setConfirmingRotate(false);
  } finally {
    setTogglingAccess(false);
  }
};
const rotate = async () => {
  setConfirmingRotate(false);
  setRotating(true);
  try {
    const data = await api(`/api/courses/${courseId}/share`, "POST", { rotate: true });
    setToken(data.token);
    setUrl(data.url);
  } finally {
    setRotating(false);
  }
};
```

Buttons (all three are plain MUI `Button`, not `ModernButton`, so apply the manual
`startIcon`/label-swap recipe rather than Task 1's prop):

```tsx
// invite button, :135
<Button variant="contained" onClick={addInvite} disabled={inviting}
  startIcon={inviting ? <CircularProgress size={16} color="inherit" /> : undefined}>
  {t("teach.share.invite")}
</Button>

// segmented control, :194-224 — disable the whole radiogroup while toggling and
// swap the active option's inner text for a small spinner
<Box
  ...
  onClick={() => { if (togglingAccess) return; void (opt.key === "anyone" ? enable() : disable()); }}
  aria-disabled={togglingAccess}
  sx={{ ...existingSx, opacity: togglingAccess ? 0.6 : 1, pointerEvents: togglingAccess ? "none" : "auto" }}
>
  {togglingAccess && opt.active ? <CircularProgress size={14} color="inherit" /> : opt.label}
</Box>

// rotate confirm button, :258
<Button size="small" variant="contained" color="warning" onClick={rotate} disabled={rotating}
  startIcon={rotating ? <CircularProgress size={16} color="inherit" /> : undefined}>
  {t("teach.share.rotateYes")}
</Button>
```

Import `CircularProgress` from `@mui/material` at the top of the file.

- [x] **Step 4: Run it, confirm it passes.**

- [x] **Step 5: Commit**

```bash
git add src/app/teach/components/ShareCourseDialog.tsx src/app/teach/components/ShareCourseDialog.test.tsx
git commit -m "fix(teach): add busy feedback to share-dialog invite/toggle/rotate"
```

### Task 4: `ModernFavoriteButton` — surface the already-tracked `busy` state

**Files:**

- Modify: `src/components/ModernFavoriteButton/index.tsx`
- Test: `src/components/ModernFavoriteButton/index.test.tsx` (existing — extend)

**Current gap:** `busy` (line 35) is tracked and used for re-entrancy (`if (busy) return`, line 42),
but it's never rendered — the `IconButton` is never `disabled` and the heart never shows a spinner.
A user can spam-click and fire many overlapping POST/DELETE requests with zero visual sign anything
is happening (the eventual optimistic heart flip is the only feedback, which can flicker oddly under
rapid double-clicks racing each other).

- [x] **Step 1: Write the failing test**

```tsx
it("disables the button and shows a spinner while the favorite request is in flight", async () => {
  let resolveFetch: (v: Response) => void;
  vi.mocked(global.fetch).mockReturnValue(
    new Promise((resolve) => {
      resolveFetch = resolve;
    }) as unknown as Promise<Response>,
  );
  renderWithProviders(<ModernFavoriteButton courseId="c1" />);
  fireEvent.click(screen.getByRole("button"));
  expect(screen.getByRole("button")).toBeDisabled();
  expect(screen.getByRole("progressbar")).toBeInTheDocument();
  resolveFetch!(new Response(JSON.stringify({ success: true })));
});
```

- [x] **Step 2: Run it, confirm it fails.**

- [x] **Step 3: Implement**

```tsx
import { CircularProgress, IconButton, Tooltip, type SxProps, type Theme } from "@mui/material";
// ...
return (
  <Tooltip title={label}>
    <span>
      <IconButton
        size={size}
        aria-label={label}
        aria-pressed={favorited}
        disabled={busy}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void toggle();
        }}
        sx={sx}
      >
        {busy ? (
          <CircularProgress size={iconSize} color="inherit" />
        ) : (
          <HeartIcon
            size={iconSize}
            sx={favorited ? { fill: "currentColor", color: "secondary.main" } : undefined}
          />
        )}
      </IconButton>
    </span>
  </Tooltip>
);
```

(Wrapping in `<span>` is required because MUI's `Tooltip` can't attach listeners to a `disabled`
child directly — same reason `CoTeachersManager.tsx:140` already wraps its own disabled button.)

- [x] **Step 4: Run it, confirm it passes.**

- [x] **Step 5: Commit**

```bash
git add src/components/ModernFavoriteButton/index.tsx src/components/ModernFavoriteButton/index.test.tsx
git commit -m "fix(favorite): surface the existing busy state as a spinner"
```

### Task 5: `ImpersonationBanner` — "Stop" button

**Files:**

- Modify: `src/components/ImpersonationBanner/index.tsx`
- Test: create `src/components/ImpersonationBanner/index.test.tsx` if absent (check first), else extend.

**Current gap:** `stop()` (line 22) has no busy state whatsoever — an admin double-clicking "Stop"
during a slow round-trip can call `stopImpersonating()` twice.

- [x] **Step 1: Write the failing test**

```tsx
it("disables Stop and shows a spinner while stopping impersonation", async () => {
  let resolveStop: (v: unknown) => void;
  vi.spyOn(authClient.admin, "stopImpersonating").mockReturnValue(
    new Promise((resolve) => {
      resolveStop = resolve;
    }) as never,
  );
  renderWithProviders(<ImpersonationBanner />); // with a session mock that has impersonatedBy set
  fireEvent.click(screen.getByRole("button"));
  expect(screen.getByRole("button")).toBeDisabled();
  expect(screen.getByRole("progressbar")).toBeInTheDocument();
  resolveStop!(undefined);
});
```

(Match whatever session-mocking convention other `Auth`-adjacent tests in this repo already use for
`authClient.useSession` — grep for an existing test that mocks it before writing this one.)

- [x] **Step 2: Run it, confirm it fails.**

- [x] **Step 3: Implement**

```tsx
import { Box, Button, CircularProgress, Typography } from "@mui/material";
import { useState } from "react";
// ...
const [stopping, setStopping] = useState(false);

const stop = async () => {
  setStopping(true);
  try {
    await authClient.admin.stopImpersonating();
    router.push("/admin/users");
    router.refresh();
  } finally {
    setStopping(false);
  }
};
// ...
<Button
  size="small"
  variant="outlined"
  color="inherit"
  onClick={stop}
  disabled={stopping}
  startIcon={stopping ? <CircularProgress size={14} color="inherit" /> : undefined}
>
  {t("admin.impersonating.stop")}
</Button>;
```

- [x] **Step 4: Run it, confirm it passes.**

- [x] **Step 5: Commit**

```bash
git add src/components/ImpersonationBanner/index.tsx src/components/ImpersonationBanner/index.test.tsx
git commit -m "fix(admin): add busy feedback to the stop-impersonation button"
```

---

## Phase B — destructive/irreversible actions stuck at "disabled-only"

Same recipe every time: the busy state **already exists** (that's why these are "disabled-only, not
"none"") — the fix is purely additive (spinner), no new state needed except where noted. Each task:
read the file, confirm the variable name still matches this plan (files can drift), add the spinner,
add/extend one RTL assertion, commit.

### Task 6: `MediaManager.tsx` — delete asset + bulk delete (**the exact screenshot bug**)

**Files:** `src/app/teach/multimedia/MediaManager.tsx`, its `.test.tsx`.

Two call sites, both already have a busy flag:

- Single delete: button `:836` (`disabled={busy}`), handler `doDelete` `:346-367` (`busy`
  set at `:351`/`:365`).
- **Bulk delete — this is the dialog in the user's screenshot:** button `:927`
  (`disabled={bulkBusy}`), handler `doBulkDelete` `:267-300` (`bulkBusy` set at `:268`/`:291`).

- [x] **Step 1: Write the failing test** (extend `MediaManager.test.tsx`) asserting
      `screen.getByRole("progressbar")` appears after clicking the bulk-delete confirm button and before
      the mocked `fetch` resolves — match the file's existing fetch-mocking convention.

- [x] **Step 2: Run it, confirm it fails.**

- [x] **Step 3: Implement.** Both buttons are plain MUI `Button` (not `ModernButton`), so:

```tsx
// single delete, :836
<Button
  variant="contained"
  color="error"
  onClick={doDelete}
  disabled={busy}
  startIcon={busy ? <CircularProgress size={16} color="inherit" /> : undefined}
>
  {t("common.delete")}
</Button>

// bulk delete, :927
<Button
  variant="contained"
  color="error"
  onClick={doBulkDelete}
  disabled={bulkBusy}
  startIcon={bulkBusy ? <CircularProgress size={16} color="inherit" /> : undefined}
>
  {t("common.delete")}
</Button>
```

`CircularProgress` is likely already imported in this file (it renders MediaUploadDialog-adjacent
UI) — check before adding a duplicate import.

- [x] **Step 4: Run it, confirm it passes.**

- [x] **Step 5: Commit**

```bash
git add src/app/teach/multimedia/MediaManager.tsx src/app/teach/multimedia/MediaManager.test.tsx
git commit -m "fix(media): show spinner on delete/bulk-delete confirm buttons"
```

### Task 7: `CourseFileHub.tsx` — bulk delete attachments (permanent R2 delete)

**Files:** `src/app/teach/components/CourseFileHub.tsx`, its `.test.tsx`.

Button at `:564-571` is a `ModernButton` with `disabled={busy}` already wired (handler `runBulk`,
`:142-174`, `busy` set at `:143`/`:172`). Since it's a `ModernButton`, this is the one-line version
of the fix, using Task 1's new prop:

- [x] **Step 1: Write the failing test** asserting a spinner shows while `runBulk("delete")` is in flight.
- [x] **Step 2: Run it, confirm it fails.**
- [x] **Step 3: Implement**

```tsx
<ModernButton
  buttonVariant="primary"
  loading={busy}
  sx={{ bgcolor: "error.main", "&:hover": { bgcolor: "error.dark" } }}
  onClick={() => void runBulk("delete")}
>
  {t("teach.attachments.deleteManyConfirm", { count: selected.size })}
</ModernButton>
```

(Drop the old standalone `disabled={busy}` — `loading` now covers it.)

- [x] **Step 4: Run it, confirm it passes.**
- [x] **Step 5: Commit**

```bash
git add src/app/teach/components/CourseFileHub.tsx src/app/teach/components/CourseFileHub.test.tsx
git commit -m "fix(teach): show spinner on the course-file-hub bulk delete button"
```

### Task 8: Admin plans — delete a plan

**Files:** `src/app/admin/plans/ConfirmDialog.tsx`, `src/app/admin/plans/PlansManager.tsx`, their tests.

`ConfirmDialog` is a small reusable wrapper already taking a `busy?: boolean` prop (used only for
`disabled` today). Give it a `loading`-style confirm button:

- [x] **Step 1: Write the failing test** in `ConfirmDialog.test.tsx` (create if absent): render with
      `busy` and assert a spinner renders on the confirm button.
- [x] **Step 2: Run it, confirm it fails.**
- [x] **Step 3: Implement** — in `ConfirmDialog.tsx`, replace the confirm `Button`:

```tsx
import { Button, CircularProgress, Typography } from "@mui/material";
// ...
<Button
  onClick={onConfirm}
  color="error"
  variant="contained"
  disabled={busy}
  startIcon={busy ? <CircularProgress size={16} color="inherit" /> : undefined}
>
  {t("admin.plans.delete")}
</Button>;
```

No change needed in `PlansManager.tsx` — it already passes `busy={deleting}` (`:406`), and
`deleting` is already toggled correctly around the `doDelete` call (`:105`/`:118`).

- [x] **Step 4: Run it, confirm it passes.**
- [x] **Step 5: Commit**

```bash
git add src/app/admin/plans/ConfirmDialog.tsx src/app/admin/plans/ConfirmDialog.test.tsx
git commit -m "fix(admin): show spinner on the plan-delete confirm button"
```

### Task 9: Admin certificates — approve/reject a revocation request

**Files:** `src/app/admin/certificates/RevocationQueue.tsx`, its test.

Two buttons at `:124-133` (approve, plain `Button`) and `:134-141` (reject, `ModernButton`), both
gated on `disabled={busyCode === item.code}` with the shared `resolve(code, action)` handler
(`:47-69`, `busyCode` set at `:48`/`:67`). Since two different codes could theoretically both be
mid-flight is impossible here (one `busyCode` for the whole list, matches existing behavior — don't
change that), just add the spinner per-row, keyed on whether _this row's_ code matches:

- [x] **Step 1: Write the failing test** asserting a spinner shows on the clicked row's button (and
      NOT on other rows) while `resolve` is in flight.
- [x] **Step 2: Run it, confirm it fails.**
- [x] **Step 3: Implement**

```tsx
const isBusy = busyCode === item.code;
// ...
<Button
  variant="contained"
  color="error"
  startIcon={isBusy ? <CircularProgress size={16} color="inherit" /> : <BanIcon size={16} />}
  disabled={isBusy}
  onClick={() => resolve(item.code, "approve")}
  sx={{ textTransform: "none", fontWeight: 600 }}
>
  {t("admin.certificates.approve")}
</Button>
<ModernButton
  buttonVariant="secondary"
  startIcon={<XIcon size={16} />}
  loading={isBusy}
  onClick={() => resolve(item.code, "reject")}
>
  {t("admin.certificates.reject")}
</ModernButton>
```

(`XIcon` startIcon is dropped automatically by `loading` per Task 1's design — no manual ternary
needed for the `ModernButton` one.)

- [x] **Step 4: Run it, confirm it passes.**
- [x] **Step 5: Commit**

```bash
git add src/app/admin/certificates/RevocationQueue.tsx src/app/admin/certificates/RevocationQueue.test.tsx
git commit -m "fix(admin): show spinner on certificate approve/reject buttons"
```

### Task 10: `CoTeachersManager.tsx` — remove a co-teacher

**Files:** `src/app/teach/components/classroom/CoTeachersManager.tsx`, its test.

Confirm-dialog button `:229` (plain `Button`, `disabled={removing}`, handler `remove` `:93-110`,
`removing` set at `:99`/`:108`) has no spinner and no label change at all — the weakest of the
"disabled-only" cases in this batch.

- [x] **Step 1: Write the failing test** asserting a spinner on the Remove button while `remove()` is in flight.
- [x] **Step 2: Run it, confirm it fails.**
- [x] **Step 3: Implement**

```tsx
<Button
  onClick={remove}
  disabled={removing}
  variant="contained"
  color="error"
  startIcon={removing ? <CircularProgress size={16} color="inherit" /> : undefined}
>
  {t("teach.classroom.coTeachers.remove")}
</Button>
```

- [x] **Step 4: Run it, confirm it passes.**
- [x] **Step 5: Commit**

```bash
git add src/app/teach/components/classroom/CoTeachersManager.tsx src/app/teach/components/classroom/CoTeachersManager.test.tsx
git commit -m "fix(teach): show spinner on the remove-co-teacher confirm button"
```

### Task 11: `BroadcastForm.tsx` — send a broadcast notification (can't be un-sent)

**Files:** `src/app/admin/notifications/BroadcastForm.tsx`, its test.

Button `:185-192` (`ModernButton`, `disabled={submitting}`, handler `submit` `:65-94`, `submitting`
set at `:71`/`:94`) — one-line fix via Task 1's prop:

- [x] **Step 1: Write the failing test** asserting a spinner shows while `submit()` is in flight.
- [x] **Step 2: Run it, confirm it fails.**
- [x] **Step 3: Implement**

```tsx
<ModernButton
  buttonVariant="primary"
  onClick={submit}
  loading={submitting}
  startIcon={<SendIcon size={16} />}
>
  {t("admin.notifications.send")}
</ModernButton>
```

- [x] **Step 4: Run it, confirm it passes.**
- [x] **Step 5: Commit**

```bash
git add src/app/admin/notifications/BroadcastForm.tsx src/app/admin/notifications/BroadcastForm.test.tsx
git commit -m "fix(admin): show spinner on the broadcast-send button"
```

### Task 12: `DevicesSection.tsx` — revoke a device session

**Files:** `src/components/Auth/DevicesSection.tsx`, its test.

Button `:95-103` (plain `Button`, `disabled={busy === s.token}`, handler `revoke` `:49-61`, `busy`
set at `:50`/`:59`):

- [x] **Step 1: Write the failing test** asserting a spinner shows on the clicked device's row only.
- [x] **Step 2: Run it, confirm it fails.**
- [x] **Step 3: Implement**

```tsx
<Button
  size="small"
  color="error"
  startIcon={
    busy === s.token ? <CircularProgress size={16} color="inherit" /> : <LogOutIcon size={18} />
  }
  disabled={busy === s.token}
  onClick={() => revoke(s.token)}
>
  {t("common.signOut")}
</Button>
```

`CircularProgress` is already imported in this file (used for the page-load spinner at `:69`).

- [x] **Step 4: Run it, confirm it passes.**
- [x] **Step 5: Commit**

```bash
git add src/components/Auth/DevicesSection.tsx src/components/Auth/DevicesSection.test.tsx
git commit -m "fix(auth): show spinner on the revoke-device button"
```

### Task 13: `UpgradeForm.tsx` — confirm downgrade (billing-affecting)

**Files:** `src/app/upgrade/UpgradeForm.tsx`, its test.

Button `:528-536` (plain `Button`, `disabled={submitting}`, handler `handleDowngrade` `:183-209`,
`submitting` set at `:184`/`:209` — shared with the main checkout flow, which already does the
label-swap at `:511`; only the **dialog's** confirm button is missing it):

- [x] **Step 1: Write the failing test** asserting a spinner shows on the dialog's confirm button
      while `handleDowngrade()` is in flight.
- [x] **Step 2: Run it, confirm it fails.**
- [x] **Step 3: Implement**

```tsx
<Button
  onClick={handleDowngrade}
  variant="contained"
  color="warning"
  disabled={submitting}
  autoFocus
  startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : undefined}
>
  {t("upgrade.confirmDowngradeButton")}
</Button>
```

- [x] **Step 4: Run it, confirm it passes.**
- [x] **Step 5: Commit**

```bash
git add src/app/upgrade/UpgradeForm.tsx src/app/upgrade/UpgradeForm.test.tsx
git commit -m "fix(upgrade): show spinner on the downgrade-confirm button"
```

---

## Self-Review

**Spec coverage:** every "NONE-state" finding from the 4-agent audit has a task (Task 2-5). Every
destructive/irreversible "disabled-only" finding has a task (Task 6-13), including the exact
screenshot bug (Task 6, `MediaManager.tsx` bulk delete). Non-destructive / already-mitigated /
already-text-swapped findings are intentionally deferred — see Backlog below — matching this repo's
established practice of triaging test/UX debt into a maintenance pass (`D-234`) rather than blocking
one epic on 100% of a long tail.

**Type/name consistency:** `ModernButton`'s new `loading` prop name and behavior (Task 1) is reused
identically in every task that touches a `ModernButton` call site (Tasks 7, 9, 11) — no renamed
variant slipped in.

**Placeholder scan:** no task says "add appropriate handling" without showing the code; every step
either has a real code block or explicitly says which file's existing convention to match (e.g.
"match the file's existing fetch-mocking style") because copying an untouched neighboring test's
mocking setup verbatim without reading it first would itself violate this repo's "no fabricated
code" rule.

## Backlog — Phase C (DONE — 2026-08-07 follow-up session)

Lower urgency: either the action isn't destructive, or it already gives _some_ feedback (a text
label swap, e.g. "Đang xoá…", just not an animated spinner), or impact is mitigated by optimistic
UI. Applied the same recipe (Task 1's `loading` prop for `ModernButton` sites, manual
`startIcon`/spinner swap otherwise) to every row:

| File:line                                                         | Action                                                  | Was                                                 | Now                                                                                                                                                                                                                                                                                |
| ----------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ClassBar.tsx:456`                                                | delete class member                                     | TEXT-SWAP only (`teach.class.deleting`), no spinner | DONE — `loading` prop, text-swap removed                                                                                                                                                                                                                                           |
| `ClassBar.tsx:362/381/400`                                        | create/edit/end class                                   | DISABLED-ONLY                                       | DONE — `loading` prop on all three                                                                                                                                                                                                                                                 |
| `ResetProgressDialog.tsx:83`                                      | reset student progress                                  | TEXT-SWAP only (`teach.class.resetting`)            | DONE — `loading` prop                                                                                                                                                                                                                                                              |
| `CoTeachersManager.tsx:144`                                       | invite co-teacher                                       | DISABLED-ONLY                                       | DONE — `loading` prop                                                                                                                                                                                                                                                              |
| `LiveSessionsPanel.tsx:217/328`                                   | save/remove live session                                | DISABLED-ONLY                                       | DONE — `loading` (save) + `startIcon` spinner (remove, plain `Button`)                                                                                                                                                                                                             |
| `AdmitByEmailField.tsx:127`                                       | admit class members                                     | DISABLED-ONLY                                       | DONE — `loading` prop                                                                                                                                                                                                                                                              |
| `PlansManager.tsx:205/217/230`                                    | toggle plan feature cell                                | DISABLED-ONLY                                       | DONE — cell always wraps in a row + conditional `CircularProgress` (never conditionally wrap, or the control remounts and drops focus/checked state mid-test — see gotcha below)                                                                                                   |
| `PlanFormDialog.tsx:221`                                          | save plan form                                          | DISABLED-ONLY                                       | DONE — `loading` prop                                                                                                                                                                                                                                                              |
| `DiscountFormDialog.tsx:210`                                      | save discount form                                      | DISABLED-ONLY                                       | DONE — `loading` prop                                                                                                                                                                                                                                                              |
| `GrantSeatsDialog.tsx:126`                                        | grant bonus seats                                       | DISABLED-ONLY                                       | DONE — `loading` prop                                                                                                                                                                                                                                                              |
| `ProctorSettings.tsx:249`                                         | save proctor settings                                   | DISABLED-ONLY                                       | DONE — `loading` prop on both save + downgraded-disable buttons                                                                                                                                                                                                                    |
| `MediaManager.tsx:701/903`                                        | save asset metadata / replace source                    | DISABLED-ONLY                                       | DONE — `loading` (save-metadata, `ModernButton`) + `startIcon` spinner (replace-confirm, plain `Button`)                                                                                                                                                                           |
| `VideoLessonPlayer.tsx:1246`                                      | confirm in-video quiz answer                            | DISABLED-ONLY                                       | DONE — `loading` prop                                                                                                                                                                                                                                                              |
| `LessonPane.tsx:721`                                              | save a note                                             | DISABLED-ONLY                                       | DONE — `loading` prop                                                                                                                                                                                                                                                              |
| `ClassInviteBanner.tsx:131/134` + `ClassInvitesPanel.tsx:142/149` | accept/decline class invite (duplicated logic, 2 files) | DISABLED-ONLY                                       | DONE both files — split the shared `pending` boolean into a `{id, action}`-shaped state so only the clicked button spins; the other button disables (not spins) to avoid racing two mutations on the same invite                                                                   |
| `NotificationPreferencesSection.tsx:91`                           | toggle marketing opt-in                                 | DISABLED-ONLY, low                                  | DONE — same always-wrap-plus-conditional-spinner pattern as `PlansManager`                                                                                                                                                                                                         |
| `UpgradeForm.tsx:373`                                             | apply discount code                                     | DISABLED-ONLY, low                                  | DONE — `startIcon` spinner (plain `Button`)                                                                                                                                                                                                                                        |
| `NotificationInbox.tsx:126`                                       | mark all notifications read                             | NONE, low (optimistic UI hides the button on click) | **NO CODE CHANGE** — the button unmounts the instant it's clicked (optimistic `unread=0`), so there is no window where the UI looks idle; adding a spinner would mean delaying that hide until the fire-and-forget POST settles, a bigger behavior change than this item warranted |

**New gotcha found in this pass (generalizes beyond this plan):** a control that's only wrapped in
an extra `<Stack>`/`<Box>` _while busy_ gets unmounted and remounted by React the instant `busy`
flips (the tree shape changed), which drops focus and — worse — silently invalidates any DOM
reference a test took before the click (`PlansManager.test.tsx`'s rollback tests broke this way,
symptom: `expect(toggle).not.toBeChecked()` failing on a node that still reports the OLD checked
value). Fix: wrap unconditionally, and make only the spinner itself conditional inside the wrapper.

---

## Phase D — QA verification findings (2026-08-07, D-347) — **ALL FIXED (D-348)**

A strict-QA regression pass over `0a16783..HEAD` (33 fix commits) found **10 findings**. Build is
green and 131 files / 1619 tests in the touched areas pass — the defects below are ones the existing
tests do not assert. Owner decision: **fix all of them, leave no debt.** Ordered by severity.

**Resolution (D-348).** All ten are fixed, each with a test written red first:

- [x] **D1** — scoped the disabled-colour override to `&.Mui-disabled:not(.MuiButton-loadingPositionCenter)`
      in `ModernButton`. That class only exists while loading (`Button.js:42`), so
      `loadingPosition="start"|"end"` — where MUI intends the label to stay visible — is untouched.
      All 18 sites inherit the fix. The five `ModernButton` tests now assert
      `getComputedStyle().color === "rgba(0, 0, 0, 0)"` per variant instead of merely finding a
      spinner element, and the mis-named "MUI's native loading wins visually" test was renamed.
- [x] **D2** — guarded the wrapper `<span>` with `preventDefault` + `stopPropagation`
      (**not** `pointer-events: none`, which would reopen the hole). Tests click the span in both
      the busy and idle states inside an `<a onClick>` and assert the handler never fires.
- [x] **D3** — `enable`/`disable`/`rotate`/`addInvite` all have a `catch` now, routed per the 3-tier
      rule: whole-dialog failures to a `ModernAlert` banner, an invite the server blames on the
      email box to that field (`error` + `helperText` + `id`). `api()` stopped discarding the error
      body so `fields` can reach tier 1. The rotate confirm row resets instead of hanging open.
- [x] **D4** — `busyCode` → `{code, action}`; the row still blocks its other button but no longer
      claims it is running. The `toHaveLength(2)` assertion that cemented the bug is replaced, and a
      mirror test covers the Reject branch.
- [x] **D5** — swept in full; see the table below for what was fixed and what was deliberately not.
- [x] **D6** — owner chose the _keep-the-verb_ option: all five keys are referenced again via
      `loadingPosition="start"` on their Phase B buttons. None deleted.
- [x] **D7** — mark-all-read rolls back and reports (new `notifications.markAllReadFailed` in vi+en).
      An existing test asserted the swallow — i.e. cemented the lie — and was rewritten.
- [x] **D8** — `ImpersonationBanner` no longer clears its flag in a `finally`; it stays disabled
      until the banner unmounts, and only rolls back on a genuine error.
- [x] **D9** — decline-branch mirror tests added to `ClassInviteBanner` and `ClassInvitesPanel`.
      Both passed on first run: the epic's `{id, action}` fix was right, it was merely unproven.
- [x] **D10** — was already fixed by the QA edit itself.

### D5 sweep — what was fixed, and what was deliberately left alone

Re-running the scan over the final tree leaves 65 hits, and **every one is intentional**. The
original "56 sites" count was a heuristic that could not tell an async action from a button that
merely opens a dialog. The real rule that emerged:

> A spinner belongs on the control that **fires the request** — never on the one that opens the
> dialog containing it, and never on two buttons at once.

**Fixed (spinner added), by area:**

| Area           | Sites                                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Admin          | `UserActionsPanel` (10 actions, keyed incl. per-session-row revoke), `CourseProgressPanel` reset confirm, `RevocationQueue`, order confirm ×2, demo-account create                                                                                                                                                                                                                                                                   |
| Auth / account | forgot-password, reset-password, verify-email, signup, Google button, profile Save, change password                                                                                                                                                                                                                                                                                                                                  |
| Learner        | enrol CTA, lesson Enroll, assignment submit, quiz submit + start gate, module unlock, unenroll, discussion Send (per composer) + delete confirm                                                                                                                                                                                                                                                                                      |
| Teacher        | admit learners, invite revoke (per row), remove student, create/delete course, publish, save course info, create series, module/lesson/section dialogs, save lesson config, lesson delete confirm, bank save + delete, bulk file move, grading (keyed), announcements, certificate revoke, co-teacher add + per-row remove, invite accept/decline, owner-transfer accept/decline + check/send/cancel, checkout, three upload buttons |

**Deliberately NOT changed — each with its reason:**

| Site                                                                                                                                                                                                                                                                                            | Why not                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LessonActions` mark-complete                                                                                                                                                                                                                                                                   | Optimistic: flips to "Completed" (with confetti) in the same batch, so its `Saving…` branch is in fact unreachable. Now asserted by a test so nobody "fixes" it. |
| `VideoLessonPlayer` Rewatch                                                                                                                                                                                                                                                                     | Entirely synchronous — seeks the player and closes the dialog. `disabled` only prevents a rewind mid-grade.                                                      |
| `SubmissionsManager` prev/next                                                                                                                                                                                                                                                                  | Drawer navigation, no request.                                                                                                                                   |
| Media dialogs' **Insert**                                                                                                                                                                                                                                                                       | Synchronous `onSelect()` + `onClose()`. Disabled during an upload only to stop a race.                                                                           |
| `UpgradeForm` downgrade trigger, discount **Remove**                                                                                                                                                                                                                                            | The first opens a confirm dialog; the second only clears local state.                                                                                            |
| Every `disabled={busy}` button that **opens a confirm** (`CourseProgressPanel` ×4, `UserActionsPanel` ban/impersonate/delete/seats triggers, `MediaManager` delete, `LessonEditor` delete trigger, `CourseFileHub` delete trigger, `DiscussionThread` trash, `OwnerTransferPanel` send trigger) | They fire nothing. The spinner lives on the confirm button inside the dialog they open.                                                                          |
| All Cancel / Close buttons                                                                                                                                                                                                                                                                      | Excluded by the plan from the start.                                                                                                                             |
| `DiscountsManager`, `MyNotesList`, `HeaderAuth`                                                                                                                                                                                                                                                 | Confirmed correct as the QA pass stated: inherits the shared `ConfirmDialog`; fully optimistic with rollback; the menu closes on click.                          |

**Two adjacent silent-failure bugs were found while sweeping and fixed rather than logged as debt:**
the discussion DELETE response was never checked (a 403 still announced "Comment deleted." and the
comment reappeared on the next load), and the lesson delete confirm closed _before_ firing its
request, so on failure the dialog was gone with only a banner left behind.

### D1 (HIGH) — `ModernButton loading` shows the label _under_ the spinner on 18 of 23 sites

MUI hides the label with `&.MuiButton-loading { color: transparent }`
(`node_modules/@mui/material/Button/Button.js:279-287`). `ModernButton`'s `primary` / `son` / `straw`
variants add `"&.Mui-disabled": { opacity: 0.5, color: contrastText }`
(`src/components/ModernButton/index.tsx:35, 61, 70`). Same specificity (0,2,0); `sx` is serialised
**after** the root variants, so it wins. Measured `getComputedStyle().color` while `loading`:

| variant             | colour                                      | verdict           |
| ------------------- | ------------------------------------------- | ----------------- |
| `primary` (default) | `var(--mui-palette-primary-contrasttext)`   | **label visible** |
| `son`               | `var(--mui-palette-secondary-contrasttext)` | **label visible** |
| `straw`             | `var(--mui-palette-warning-contrasttext)`   | **label visible** |
| `secondary`         | `rgba(0, 0, 0, 0)`                          | correct           |
| `ghost`             | `rgba(0, 0, 0, 0)`                          | correct           |

Affected call sites (18): `DiscountFormDialog:210`, `BroadcastForm:189`, `PlanFormDialog:221`,
`GrantSeatsDialog:126`, `LessonPane:721`, `ClassInviteBanner:136`, `VideoLessonPlayer:1251`,
`ClassInvitesPanel:151`, `ClassBar:362/381/400`, `AdmitByEmailField:129`, `ResetProgressDialog:83`,
`CourseFileHub:572`, `ProctorSettings:249`, `MediaManager:702`, `CoTeachersManager:151`,
`LiveSessionsPanel:223`.

Fix in `ModernButton` only (one place, all 18 sites inherit it): scope the override so it cannot beat
the loading rule — e.g. `"&.Mui-disabled:not(.MuiButton-loading)"` — or drop `color` from the
disabled rule and keep `opacity`. **Why the epic's own tests missed it:** all five new tests in
`ModernButton/index.test.tsx` assert only that `.MuiCircularProgress-root` exists; none asserts the
label is hidden. One is literally named _"MUI's native loading wins visually"_ and checks nothing
visual — rename it and make it assert.

### D2 (HIGH) — busy `ModernFavoriteButton` lets the click escape to the card link

Task 4 wrapped the `IconButton` in a bare `<span>` (`src/components/ModernFavoriteButton/index.tsx:65,80`)
and added `disabled={busy}`. A disabled `ButtonBase` gets `pointer-events: none`
(`node_modules/@mui/material/ButtonBase/ButtonBase.js:76-80`), so the click hit-tests onto the
`<span>` — which has no `preventDefault`/`stopPropagation` — and bubbles to the card's
`<Link href={/courses/${course.slug}}>` (`CoursesIndexClient.tsx:758`, heart at `:921`). Breaks the
invariant this component documents at `index.tsx:16` ("Safe inside a linked card: clicks never
propagate"). Repro: `/courses`, signed in, throttled network, double-click a card's heart → second
click navigates away. Fix: put the same guard on the wrapper `<span>` (do **not** use
`pointer-events: none` on the span — that reopens the hole).

### D3 (MEDIUM) — `ShareCourseDialog.rotate()` fails silently, confirm row stuck open

`src/app/teach/components/ShareCourseDialog.tsx:99-110`. `setConfirmingRotate(false)` moved into the
`try` after the await, and there is no `catch`. On a failed `POST /api/courses/:id/share` the spinner
stops, the confirm row stays open, and nothing is reported — the exact "looks like nothing happened"
symptom this plan exists to remove, and a violation of the 3-tier form-error rule in `CLAUDE.md`.
Same shape in `disable()` (`:88-98`). Both also leave an unhandled promise rejection. Fix: add a
`catch` routing through the existing error surface and close/reset the confirm row.

### D4 (MEDIUM) — `RevocationQueue`: Approve spins Approve **and** Reject

`src/app/admin/certificates/RevocationQueue.tsx:124-146` — one `busyCode` drives both buttons on the
row, so the spinner lies about which action is running. This is the same gotcha the epic fixed for
`ClassInviteBanner`/`ClassInvitesPanel` via `{id, action}` — Task 9 above specified the wrong
behaviour and the new test cements it with `expect(screen.getAllByRole("progressbar")).toHaveLength(2)`.
Fix the code to `{code, action}`, and fix that assertion.

### D5 (MEDIUM) — the original audit was not exhaustive

The Self-Review above claims every destructive "disabled-only" case has a task. A re-scan for
`<Button|<ModernButton>` with a busy-shaped `disabled=` and no spinner (Cancel buttons excluded)
returns **56 sites across 34 files** (43 disabled-only + 13 text-swap-only). That count is a
heuristic upper bound — some are ghost/secondary cancels the filter missed — but these 7 were
hand-verified as genuine, in-scope misses:

| Site                             | Action                                               | State          |
| -------------------------------- | ---------------------------------------------------- | -------------- |
| `UserActionsPanel.tsx:621`       | **delete a user** (irreversible)                     | DISABLED-ONLY  |
| `UserActionsPanel.tsx` (13 more) | ban / unban / role / tier / impersonate / send reset | DISABLED-ONLY  |
| `CourseProgressPanel.tsx:421` +4 | **reset learner progress** (admin side)              | DISABLED-ONLY  |
| `OpenLearnersPanel.tsx:110`      | admit learners into a class                          | DISABLED-ONLY  |
| `ChangePasswordSection.tsx:228`  | change password                                      | TEXT-SWAP only |
| `EnrollCta.tsx:170`              | **enrol in a course** — primary learner CTA          | TEXT-SWAP only |
| `AssignmentSubmit.tsx:415`       | submit an assignment (slow, file upload)             | TEXT-SWAP only |

Note the inconsistency: `ResetProgressDialog` (teacher) got a spinner, `CourseProgressPanel` (admin,
same action) did not. **Correctly excluded, do not "fix":** `DiscountsManager` (inherits the fix via
the shared `ConfirmDialog`), `MyNotesList` (fully optimistic with rollback), `HeaderAuth.chooseTheme`
/ `handleSignOut` (the menu closes on click — same reasoning as `NotificationInbox`; write that
reasoning down this time).

### D6 (LOW) — five orphaned i18n keys

`teach.class.creating / saving / ending / deleting / resetting` (`vi.ts:2640-2643, 2701`, mirrored in
`en.ts`) are referenced nowhere in `src/` after the text-swaps were removed. Decide deliberately:
either delete all five from both files, or keep the descriptive verb by pairing the spinner with the
label (`loadingPosition="start"`) — do not leave them dangling.

### D7 (LOW) — `NotificationInbox` mark-all-read is a silent liar on failure

The Phase C "no code change" justification is **verified accurate** — `setUnread(0)` is synchronous
and the button is gated on `unread > 0`, so it genuinely unmounts on click
(`src/components/Notifications/NotificationInbox.tsx:100-104`). But the POST is `.catch(() => {})`:
a failure leaves the UI claiming "all read" until the next reload. Pre-existing, but this plan looked
straight at that line and didn't note it.

### D8 (LOW) — `ImpersonationBanner` re-enables mid-navigation

`src/components/ImpersonationBanner/index.tsx:23-32` — `finally { setStopping(false) }` fires right
after `router.push`, so the button un-disables while the navigation is still pending.

### D9 (LOW) — invite panels: only the accept branch is tested

`ClassInviteBanner` / `ClassInvitesPanel` — "decline spins, accept disabled" is unverified. Add the
mirror test to both.

### D10 (LOW) — this plan file had two duplicated, malformed table rows

Leftover `UpgradeForm.tsx:373` / `NotificationInbox.tsx:126` rows orphaned after the gotcha
paragraph. **Fixed by this edit.**

### Verified clean (don't re-audit these)

- MUI's `loading` implies `disabled` (`Button.js:578: disabled || loading`) — every site that dropped
  a standalone `disabled={busy}` is behaviourally equivalent; checked one by one that the _other_
  validation predicate survived (`LessonPane`, `VideoLessonPlayer`, `AdmitByEmailField`,
  `CoTeachersManager`, `LiveSessionsPanel`, `ResetProgressDialog`).
- No shared-flag collisions: `ClassBar`'s `pending` across 4 dialogs, `MediaManager`'s `busy`
  (delete vs replace), `ProctorSettings`' `saving` (`:155` downgraded branch vs `:249` normal) — all
  mutually exclusive.
- The unconditional-`Stack` pattern in `PlansManager` / `NotificationPreferencesSection` is applied
  correctly; `CircularProgress` is imported in both.
- `UpgradeForm` downgrade: dialog blocks close while submitting, closes on both success and error.
- The huge `UpgradeForm.test.tsx` (+525/−482) and `CoTeachersManager.test.tsx` (+298/−264) diffs are
  whitespace reflow; real change is +91/−14. No test was weakened.
- Commit discipline: 33/33 fix commits carry exactly 1 source + 1 test file.

## Note for the CLAUDE.md session close-out

If Phase A/B ship, log a `D-###` Decision Log entry (new pattern: `ModernButton.loading` prop) and
a memory file summarizing which phases shipped vs. deferred — per this repo's mandatory session
close-out.
