# Admin Plan/Feature CRUD UI — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Add Create/Edit/Delete UI for subscription Features and Plans on the existing `/admin/plans` page, using the CRUD APIs already built.

**Architecture:** The CRUD APIs (`POST/PATCH/DELETE /api/admin/plans` and `/api/admin/features`) and zod schemas already exist. This adds only the admin UI: two MUI modal form dialogs (feature, plan), a reusable confirm-delete dialog, and feature/plan list sections wired into the existing `PlansManager`. After any mutation the client calls `router.refresh()` so the server-rendered matrix + lists re-fetch (the APIs already call `invalidateEntitlements()`).

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 + Emotion, the existing i18n catalogs.

## Global Constraints

- `/admin/plans` is admin-only (admin layout `AuthGuard roles={["admin"]}`); every write API re-checks `requireAdmin`.
- Feature/plan `key` is the stable code reference (e.g. `FEATURES.RICH_EDITOR_MATH`, `requireFeature(req, "rich_editor_math")`). **`key` is editable only on CREATE; read-only on EDIT.**
- Reuse the existing CRUD APIs and zod schemas (`featureCreateSchema`/`featureUpdateSchema`/`planCreateSchema`/`planUpdateSchema`) — do NOT add new endpoints or schemas. PATCH sends only changed/sendable fields; create sends `key`.
- New features are created NOT enabled for any plan; the admin then ticks the matrix (explicit-matrix design / Hướng B).
- Delete uses a confirmation dialog. DB cascade (`onDelete: Cascade`) removes the related `PlanFeature` rows; deleting a plan a user holds is safe (entitlements fail-closed to `free`).
- After each successful mutation: show a success snackbar (`useSnackbar()` exposes `success(msg)`/`error(msg)`), close the dialog, and call `router.refresh()`.
- MUI 9: style via `sx`, not system props. i18n: `vi.ts` canonical, `en.ts` mirrors exactly; both get the same new `admin.plans.*` keys.
- No test runner. Verify with `npm run lint` + `npm run build` AND by actually running the page (`/admin/plans`) — render, create/edit/delete a feature and a plan, confirm the matrix updates.

---

### Task 1: New dialog components + server-page full fields + i18n

**Files:**
- Modify: `src/app/admin/plans/page.tsx` (pass full plan/feature fields to `PlansManager`)
- Create: `src/app/admin/plans/ConfirmDialog.tsx`
- Create: `src/app/admin/plans/FeatureFormDialog.tsx`
- Create: `src/app/admin/plans/PlanFormDialog.tsx`
- Modify: `src/i18n/messages/vi.ts` and `src/i18n/messages/en.ts`

**Interfaces:**
- Produces: `FeatureData` + `FeatureFormDialog` (default export), `PlanData` + `PlanFormDialog` (default export), `ConfirmDialog` (default export). The server page now passes full objects (shapes = `FeatureData`/`PlanData` below) to `PlansManager`.

- [ ] **Step 1: Add i18n keys to BOTH catalogs**

In `src/i18n/messages/vi.ts`, inside the existing `admin.plans` object, ADD these keys (keep the existing ones — `title/subtitle/matrix/feature/saved/saveFailed`):

```ts
      // CRUD UI
      features: "Tính năng",
      plans: "Gói",
      newFeature: "Thêm tính năng",
      editFeature: "Sửa tính năng",
      newPlan: "Thêm gói",
      editPlan: "Sửa gói",
      edit: "Sửa",
      delete: "Xoá",
      cancel: "Huỷ",
      save: "Lưu",
      confirmDeleteFeature: "Xoá tính năng này? Các ô gán gói liên quan cũng bị xoá.",
      confirmDeletePlan: "Xoá gói này? Các ô gán tính năng liên quan cũng bị xoá.",
      deleted: "Đã xoá",
      deleteFailed: "Xoá thất bại",
      keyHint: "Mã ổn định, code tham chiếu. Không đổi được sau khi tạo.",
      fKey: "Khoá (key)",
      fName: "Tên",
      fDescription: "Mô tả",
      fIcon: "Icon (tên MUI)",
      fCategory: "Nhóm",
      fOrder: "Thứ tự",
      fEnabled: "Bật (toàn hệ thống)",
      pRank: "Cấp (rank)",
      pPrice: "Giá (VNĐ, để trống = miễn phí)",
      pBadge: "Nhãn",
      pActive: "Đang bật",
```

Mirror EXACTLY the same keys in `src/i18n/messages/en.ts` `admin.plans` with English values:
`features: "Features"`, `plans: "Plans"`, `newFeature: "Add feature"`, `editFeature: "Edit feature"`, `newPlan: "Add plan"`, `editPlan: "Edit plan"`, `edit: "Edit"`, `delete: "Delete"`, `cancel: "Cancel"`, `save: "Save"`, `confirmDeleteFeature: "Delete this feature? Its plan assignments are removed too."`, `confirmDeletePlan: "Delete this plan? Its feature assignments are removed too."`, `deleted: "Deleted"`, `deleteFailed: "Delete failed"`, `keyHint: "Stable code reference. Cannot change after creation."`, `fKey: "Key"`, `fName: "Name"`, `fDescription: "Description"`, `fIcon: "Icon (MUI name)"`, `fCategory: "Category"`, `fOrder: "Order"`, `fEnabled: "Enabled (global)"`, `pRank: "Rank"`, `pPrice: "Price (VND, empty = free)"`, `pBadge: "Badge"`, `pActive: "Active"`.

- [ ] **Step 2: Create `ConfirmDialog.tsx`**

```tsx
"use client";

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";

/** Reusable confirm-delete dialog for the admin plans page. */
export default function ConfirmDialog({
  open,
  title,
  message,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onCancel} maxWidth="xs" fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <DialogContentText>{message}</DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel} color="inherit" disabled={busy}>
          {t("admin.plans.cancel")}
        </Button>
        <Button onClick={onConfirm} color="error" variant="contained" disabled={busy}>
          {t("admin.plans.delete")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
```

- [ ] **Step 3: Create `FeatureFormDialog.tsx`**

```tsx
"use client";

import { useEffect, useState } from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
} from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

export interface FeatureData {
  id: string;
  key: string;
  name: string;
  description: string | null;
  icon: string | null;
  category: string | null;
  order: number;
  enabled: boolean;
}

const EMPTY = { key: "", name: "", description: "", icon: "", category: "", order: 0, enabled: true };

/** Create (initial=null) or edit (initial=row) a Feature. key is read-only on edit. */
export default function FeatureFormDialog({
  open,
  initial,
  onClose,
  onSaved,
}: {
  open: boolean;
  initial: FeatureData | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const isEdit = initial !== null;
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(
      initial
        ? {
            key: initial.key,
            name: initial.name,
            description: initial.description ?? "",
            icon: initial.icon ?? "",
            category: initial.category ?? "",
            order: initial.order,
            enabled: initial.enabled,
          }
        : EMPTY,
    );
  }, [open, initial]);

  async function save() {
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        icon: form.icon.trim() || null,
        category: form.category.trim() || null,
        order: Number(form.order) || 0,
        enabled: form.enabled,
      };
      if (!isEdit) payload.key = form.key.trim();
      const res = await fetch(
        isEdit ? `/api/admin/features/${initial.id}` : "/api/admin/features",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      if (!res.ok) throw new Error("save failed");
      snackbar.success(t("admin.plans.saved"));
      onSaved();
      onClose();
    } catch {
      snackbar.error(t("admin.plans.saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  const canSave = form.name.trim().length > 0 && (isEdit || form.key.trim().length > 0);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{isEdit ? t("admin.plans.editFeature") : t("admin.plans.newFeature")}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            label={t("admin.plans.fKey")}
            value={form.key}
            disabled={isEdit}
            helperText={t("admin.plans.keyHint")}
            onChange={(e) => setForm({ ...form, key: e.target.value })}
            fullWidth
          />
          <TextField
            label={t("admin.plans.fName")}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            fullWidth
          />
          <TextField
            label={t("admin.plans.fDescription")}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            fullWidth
            multiline
          />
          <TextField
            label={t("admin.plans.fIcon")}
            value={form.icon}
            onChange={(e) => setForm({ ...form, icon: e.target.value })}
            fullWidth
          />
          <TextField
            label={t("admin.plans.fCategory")}
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            fullWidth
          />
          <TextField
            label={t("admin.plans.fOrder")}
            type="number"
            value={form.order}
            onChange={(e) => setForm({ ...form, order: Number(e.target.value) })}
            fullWidth
          />
          <FormControlLabel
            control={
              <Switch
                checked={form.enabled}
                onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
              />
            }
            label={t("admin.plans.fEnabled")}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit" disabled={busy}>
          {t("admin.plans.cancel")}
        </Button>
        <Button onClick={save} variant="contained" disabled={busy || !canSave}>
          {t("admin.plans.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
```

- [ ] **Step 4: Create `PlanFormDialog.tsx`**

Same structure as `FeatureFormDialog`, for plans. Fields: key (read-only on edit), name, rank (number), priceAmount (number, empty→null), badge, description, order (number), isActive (switch). Endpoint `/api/admin/plans` (POST) / `/api/admin/plans/${id}` (PATCH).

```tsx
"use client";

import { useEffect, useState } from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
} from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

export interface PlanData {
  id: string;
  key: string;
  name: string;
  rank: number;
  description: string | null;
  priceAmount: number | null;
  badge: string | null;
  order: number;
  isActive: boolean;
}

const EMPTY = { key: "", name: "", rank: 0, price: "", badge: "", description: "", order: 0, isActive: true };

/** Create (initial=null) or edit (initial=row) a Plan. key is read-only on edit. */
export default function PlanFormDialog({
  open,
  initial,
  onClose,
  onSaved,
}: {
  open: boolean;
  initial: PlanData | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const isEdit = initial !== null;
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(
      initial
        ? {
            key: initial.key,
            name: initial.name,
            rank: initial.rank,
            price: initial.priceAmount == null ? "" : String(initial.priceAmount),
            badge: initial.badge ?? "",
            description: initial.description ?? "",
            order: initial.order,
            isActive: initial.isActive,
          }
        : EMPTY,
    );
  }, [open, initial]);

  async function save() {
    setBusy(true);
    try {
      const priceStr = String(form.price).trim();
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        rank: Number(form.rank) || 0,
        priceAmount: priceStr === "" ? null : Number(priceStr),
        badge: form.badge.trim() || null,
        description: form.description.trim() || null,
        order: Number(form.order) || 0,
        isActive: form.isActive,
      };
      if (!isEdit) payload.key = form.key.trim();
      const res = await fetch(isEdit ? `/api/admin/plans/${initial.id}` : "/api/admin/plans", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("save failed");
      snackbar.success(t("admin.plans.saved"));
      onSaved();
      onClose();
    } catch {
      snackbar.error(t("admin.plans.saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  const canSave = form.name.trim().length > 0 && (isEdit || form.key.trim().length > 0);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{isEdit ? t("admin.plans.editPlan") : t("admin.plans.newPlan")}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            label={t("admin.plans.fKey")}
            value={form.key}
            disabled={isEdit}
            helperText={t("admin.plans.keyHint")}
            onChange={(e) => setForm({ ...form, key: e.target.value })}
            fullWidth
          />
          <TextField
            label={t("admin.plans.fName")}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            fullWidth
          />
          <TextField
            label={t("admin.plans.pRank")}
            type="number"
            value={form.rank}
            onChange={(e) => setForm({ ...form, rank: Number(e.target.value) })}
            fullWidth
          />
          <TextField
            label={t("admin.plans.pPrice")}
            type="number"
            value={form.price}
            onChange={(e) => setForm({ ...form, price: e.target.value })}
            fullWidth
          />
          <TextField
            label={t("admin.plans.pBadge")}
            value={form.badge}
            onChange={(e) => setForm({ ...form, badge: e.target.value })}
            fullWidth
          />
          <TextField
            label={t("admin.plans.fDescription")}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            fullWidth
            multiline
          />
          <TextField
            label={t("admin.plans.fOrder")}
            type="number"
            value={form.order}
            onChange={(e) => setForm({ ...form, order: Number(e.target.value) })}
            fullWidth
          />
          <FormControlLabel
            control={
              <Switch
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              />
            }
            label={t("admin.plans.pActive")}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit" disabled={busy}>
          {t("admin.plans.cancel")}
        </Button>
        <Button onClick={save} variant="contained" disabled={busy || !canSave}>
          {t("admin.plans.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
```

- [ ] **Step 5: Server page passes full fields**

In `src/app/admin/plans/page.tsx`, change the two `.map(...)` calls that build the `plans` and `features` props so they pass the full field set (the matrix code already only reads `id`/`name`, so this is purely additive):

```tsx
        plans={plans.map((p) => ({
          id: p.id,
          key: p.key,
          name: p.name,
          rank: p.rank,
          description: p.description,
          priceAmount: p.priceAmount,
          badge: p.badge,
          order: p.order,
          isActive: p.isActive,
        }))}
        features={features.map((f) => ({
          id: f.id,
          key: f.key,
          name: f.name,
          description: f.description,
          icon: f.icon,
          category: f.category,
          order: f.order,
          enabled: f.enabled,
        }))}
```

- [ ] **Step 6: Verify + commit**

Run: `npm run build` and `npm run lint` — both clean. (The dialogs aren't wired in yet — Task 2 — so they're unused; that's fine for this commit, but if lint flags unused exports it won't, since they're module exports. If the build complains about an unused import in the server page, ensure props shapes match what `PlansManager` currently types — you may need to TEMPORARILY widen `PlansManager`'s prop types in this step OR do Step 5 together with Task 2. If a type error arises from the server page passing extra fields, that's expected to be resolved in Task 2 when `PlansManager` prop types are updated — in that case, do Step 5 as the first step of Task 2 instead and commit Task 1 with just the dialogs + i18n.)

```bash
git add src/app/admin/plans/ConfirmDialog.tsx src/app/admin/plans/FeatureFormDialog.tsx src/app/admin/plans/PlanFormDialog.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(subs): admin CRUD dialog components + i18n for plans/features"
```

> NOTE TO IMPLEMENTER: `PlansManager`'s current prop types are narrower than `FeatureData`/`PlanData`. Passing extra fields from the server page (Step 5) is only type-valid once `PlansManager` accepts them (Task 2). To keep each commit building: either (a) defer Step 5 to the start of Task 2, or (b) in Step 5 also widen `PlansManager`'s `plans`/`features` prop types to `PlanData[]`/`FeatureData[]` (importing the types) without yet rendering the new UI. Choose whichever keeps `npm run build` green for this commit, and note your choice in the report.

---

### Task 2: Wire CRUD into `PlansManager` (list sections + dialogs + delete)

**Files:**
- Modify: `src/app/admin/plans/PlansManager.tsx`

**Interfaces:**
- Consumes: `FeatureData`/`FeatureFormDialog`, `PlanData`/`PlanFormDialog`, `ConfirmDialog` from Task 1; the existing CRUD APIs.
- Produces: the finished `/admin/plans` page with feature + plan management above the matrix.

- [ ] **Step 1: Read the current `PlansManager.tsx`**

It currently takes `plans`, `features`, `enabledCells` and renders only the matrix (with `saving` as a `Set<string>`). Preserve the matrix exactly. You will: import the new dialogs + types, widen the `plans`/`features` prop types to `PlanData[]`/`FeatureData[]`, add two list sections above the matrix, and manage dialog state.

- [ ] **Step 2: Update imports, prop types, and add `useRouter`**

```tsx
import { useRouter } from "next/navigation";
import AddIcon from "@mui/icons-material/Add";
import EditIcon from "@mui/icons-material/Edit";
import DeleteIcon from "@mui/icons-material/DeleteOutline";
import { Box, Button, Checkbox, IconButton, List, ListItem, ListItemText, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import ConfirmDialog from "./ConfirmDialog";
import FeatureFormDialog, { type FeatureData } from "./FeatureFormDialog";
import PlanFormDialog, { type PlanData } from "./PlanFormDialog";
```

Change the component props to:

```tsx
export default function PlansManager({
  plans,
  features,
  enabledCells,
}: {
  plans: PlanData[];
  features: FeatureData[];
  enabledCells: string[];
}) {
```

The matrix render uses `p.id`/`p.name`/`f.id`/`f.name`/`f.category` — all still present on the wider types, so the matrix code is unchanged.

- [ ] **Step 3: Add dialog + delete state and handlers**

Inside the component, add:

```tsx
  const router = useRouter();
  const [featureDialog, setFeatureDialog] = useState<{ open: boolean; initial: FeatureData | null }>({ open: false, initial: null });
  const [planDialog, setPlanDialog] = useState<{ open: boolean; initial: PlanData | null }>({ open: false, initial: null });
  const [confirm, setConfirm] = useState<
    | { kind: "feature" | "plan"; id: string; message: string }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  async function doDelete() {
    if (!confirm) return;
    setDeleting(true);
    try {
      const url =
        confirm.kind === "feature"
          ? `/api/admin/features/${confirm.id}`
          : `/api/admin/plans/${confirm.id}`;
      const res = await fetch(url, { method: "DELETE" });
      if (!res.ok) throw new Error("delete failed");
      snackbar.success(t("admin.plans.deleted"));
      setConfirm(null);
      router.refresh();
    } catch {
      snackbar.error(t("admin.plans.deleteFailed"));
    } finally {
      setDeleting(false);
    }
  }
```

(`snackbar` and `t` already exist in the component from Task 7.)

- [ ] **Step 4: Render the Plans and Features list sections above the matrix**

Wrap the existing matrix `Paper` and the two new sections in a `Stack` (or render the sections before the matrix `Paper`). Add:

```tsx
      {/* Plans management */}
      <Paper sx={{ p: 2 }}>
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
          <Typography variant="h6">{t("admin.plans.plans")}</Typography>
          <Button startIcon={<AddIcon />} onClick={() => setPlanDialog({ open: true, initial: null })}>
            {t("admin.plans.newPlan")}
          </Button>
        </Box>
        <List dense>
          {plans.map((p) => (
            <ListItem
              key={p.id}
              secondaryAction={
                <>
                  <IconButton aria-label={t("admin.plans.edit")} onClick={() => setPlanDialog({ open: true, initial: p })}>
                    <EditIcon />
                  </IconButton>
                  <IconButton
                    aria-label={t("admin.plans.delete")}
                    onClick={() => setConfirm({ kind: "plan", id: p.id, message: t("admin.plans.confirmDeletePlan") })}
                  >
                    <DeleteIcon />
                  </IconButton>
                </>
              }
            >
              <ListItemText primary={`${p.name} (${p.key})`} secondary={`rank ${p.rank}`} />
            </ListItem>
          ))}
        </List>
      </Paper>

      {/* Features management */}
      <Paper sx={{ p: 2 }}>
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
          <Typography variant="h6">{t("admin.plans.features")}</Typography>
          <Button startIcon={<AddIcon />} onClick={() => setFeatureDialog({ open: true, initial: null })}>
            {t("admin.plans.newFeature")}
          </Button>
        </Box>
        <List dense>
          {features.map((f) => (
            <ListItem
              key={f.id}
              secondaryAction={
                <>
                  <IconButton aria-label={t("admin.plans.edit")} onClick={() => setFeatureDialog({ open: true, initial: f })}>
                    <EditIcon />
                  </IconButton>
                  <IconButton
                    aria-label={t("admin.plans.delete")}
                    onClick={() => setConfirm({ kind: "feature", id: f.id, message: t("admin.plans.confirmDeleteFeature") })}
                  >
                    <DeleteIcon />
                  </IconButton>
                </>
              }
            >
              <ListItemText primary={`${f.name} (${f.key})`} secondary={f.category ?? undefined} />
            </ListItem>
          ))}
        </List>
      </Paper>
```

Wrap all three Papers (plans, features, matrix) in `<Stack spacing={3}>...</Stack>` so they stack with spacing. Keep the existing matrix `Paper` as the last child.

- [ ] **Step 5: Render the dialogs at the end of the component's JSX**

```tsx
      <PlanFormDialog
        open={planDialog.open}
        initial={planDialog.initial}
        onClose={() => setPlanDialog({ open: false, initial: null })}
        onSaved={() => router.refresh()}
      />
      <FeatureFormDialog
        open={featureDialog.open}
        initial={featureDialog.initial}
        onClose={() => setFeatureDialog({ open: false, initial: null })}
        onSaved={() => router.refresh()}
      />
      <ConfirmDialog
        open={confirm !== null}
        title={t("admin.plans.delete")}
        message={confirm?.message ?? ""}
        busy={deleting}
        onConfirm={doDelete}
        onCancel={() => setConfirm(null)}
      />
```

- [ ] **Step 6: Verify (build + lint + RUN THE PAGE) + commit**

Run: `npm run build` and `npm run lint` — both clean.

**Run the page** (this verification is mandatory — the parent feature shipped a bug that build+lint missed):
- Start the dev server on a free port: `PORT=3105 npm run dev` (port 3000 may be in use). Wait for "Ready".
- The page is admin-gated; verify it at least renders without a server/RSC error. If you have an admin session/cookie available, exercise: open `/admin/plans`, click **Add feature** → fill key+name → Save → the new feature appears in the list and as a new matrix row; tick its **Ultra** cell; **Edit** it (confirm key field is disabled); **Delete** it (confirm dialog → row + matrix row disappear). Repeat for a plan.
- If you cannot authenticate as admin in this environment, confirm the route compiles and renders (no 500 / no "Functions cannot be passed" error in the server log) for an unauthenticated request (expect a redirect, not a crash), and report that the interactive CRUD steps need manual confirmation by the user. Capture the dev-server log lines showing the route compiled with no error.

```bash
git add src/app/admin/plans/PlansManager.tsx
git commit -m "feat(subs): wire feature/plan CRUD into admin plans page"
```

---

## Self-Review

- CRUD UI for features + plans → Tasks 1 (dialogs) + 2 (wiring). ✓
- Reuses existing APIs/schemas, no new endpoints. ✓
- `key` read-only on edit (`disabled={isEdit}`), editable on create (payload.key only when `!isEdit`). ✓
- Delete confirmation + cascade behavior documented; `router.refresh()` after mutations. ✓
- i18n keys mirrored in both catalogs. ✓
- New features created disabled-everywhere (no matrix write on create) → admin ticks matrix after. ✓
- **Verification includes actually running the page** (Task 2 Step 6), closing the gap that let the earlier RSC bug through. ✓

**Type consistency:** `FeatureData`/`PlanData` are defined in the dialog files (Task 1) and imported by `PlansManager` (Task 2). The server page (Task 1 Step 5) passes objects matching these shapes. `useSnackbar().success/error` matches the API confirmed in Task 7.
