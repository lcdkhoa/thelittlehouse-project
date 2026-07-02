# Admin User Deletion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement a "Delete Account" feature for administrators to delete a user's account and cleanly cascade delete or nullify related database entities.

**Architecture:** 
1. Backend API `DELETE /api/admin/users/[id]` enforcing `requireAdmin` validation, checking for self-deletion, and using `auth.api.removeUser` to perform database deletion and audit trail registration.
2. Frontend addition of a red "Delete Account" button and a destructive confirmation dialog inside the `UserActionsPanel.tsx` component. On successful deletion, redirect to `/admin/users`.
3. Multi-language localization updates in translation message catalogs (`en.ts` and `vi.ts`).

**Tech Stack:** Next.js App Router (Node.js API routes), Better Auth Admin Plugin, Prisma, React, Material UI (MUI).

## Global Constraints
- Admin-only routes must use `requireAdmin(req)`.
- Self-deletion is strictly forbidden.
- Cleanly delete all associated data via Prisma's schema cascades (handled by DB schema).

---

### Task 1: Translation Messages
Add the localized messages in Vietnamese and English for the Delete Account button, confirmation dialog, and success notifications.

**Files:**
- Modify: [vi.ts](file:///d:/personal_repo/littlehouse-project/src/i18n/messages/vi.ts)
- Modify: [en.ts](file:///d:/personal_repo/littlehouse-project/src/i18n/messages/en.ts)

**Interfaces:**
- Produces: `admin.actions.deleteUser`, `admin.actions.deleteUserConfirmTitle`, `admin.actions.deleteUserConfirmBody`, and `admin.actions.deleted` keys.

- [ ] **Step 1: Modify translation messages in vi.ts**
  Add keys inside the `admin.actions` object around line 425:
  ```typescript
      deleteUser: "Xóa tài khoản",
      deleteUserConfirmTitle: "Xóa tài khoản này?",
      deleteUserConfirmBody: "Hành động này là vĩnh viễn và không thể hoàn tác. Toàn bộ các dữ liệu liên quan đến tài khoản này (tiến độ học tập, đăng ký học, đơn hàng...) sẽ bị xóa.",
      deleted: "Đã xóa người dùng thành công",
  ```

- [ ] **Step 2: Modify translation messages in en.ts**
  Add keys inside the `admin.actions` object around line 420:
  ```typescript
      deleteUser: "Delete account",
      deleteUserConfirmTitle: "Delete this user?",
      deleteUserConfirmBody: "This action is permanent and cannot be undone. All data related to this user (lesson progress, enrollments, orders, etc.) will be deleted.",
      deleted: "User deleted successfully",
  ```

- [ ] **Step 3: Verify no syntax errors in translations**
  Ensure the TS compiler compiles clean without syntax/structure errors in translation files.
  Run: `npm run lint`

- [ ] **Step 4: Commit**
  ```bash
  git add src/i18n/messages/vi.ts src/i18n/messages/en.ts
  git commit -m "feat: add translation strings for admin delete user"
  ```

---

### Task 2: Backend DELETE Route Implementation
Create the DELETE request handler in the admin user route file.

**Files:**
- Modify: [route.ts](file:///d:/personal_repo/littlehouse-project/src/app/api/admin/users/[id]/route.ts)

**Interfaces:**
- Produces: `DELETE /api/admin/users/[id]` returning `{ success: true, data: { id: string, deleted: true } }` on success, or appropriate `jsonError`.

- [ ] **Step 1: Implement the DELETE handler in route.ts**
  Append the `DELETE` handler function at the end of `src/app/api/admin/users/[id]/route.ts`:
  ```typescript
  // ─── DELETE /api/admin/users/[id] ─────────────────────────────────────────────
  // Delete a user account. Admin-only; audited.
  export async function DELETE(req: NextRequest, { params }: Params) {
    try {
      const { id } = await params;
      const admin = await requireAdmin(req);

      // Prevent self-deletion
      if (id === admin.id) {
        return jsonError(400, "Cannot delete your own admin account");
      }

      const target = await prisma.user.findUnique({
        where: { id },
        select: { id: true, email: true, name: true },
      });
      if (!target) return jsonError(404, "User not found");

      // Deletes user from DB (Prisma cascade onDelete deletes referencing rows)
      // and cleans up Better Auth session caches
      await auth.api.removeUser({ body: { userId: id }, headers: req.headers });

      await logAdminAction({
        actor: admin,
        action: "user.delete",
        targetUserId: id,
        targetEmail: target.email,
        detail: { email: target.email, name: target.name },
      });

      return jsonOk({ id, deleted: true });
    } catch (error) {
      return handleApiError(error, "DELETE /api/admin/users/[id]");
    }
  }
  ```

- [ ] **Step 2: Run build / check lint**
  Verify the route builds correctly.
  Run: `npm run lint`

- [ ] **Step 3: Commit**
  ```bash
  git add src/app/api/admin/users/[id]/route.ts
  git commit -m "feat: implement DELETE handler for admin user route"
  ```

---

### Task 3: Frontend Delete UI
Add the "Delete Account" button and the confirmation modal to the user actions panel, executing the delete action and redirecting on success.

**Files:**
- Modify: [UserActionsPanel.tsx](file:///d:/personal_repo/littlehouse-project/src/app/admin/users/[id]/UserActionsPanel.tsx)

**Interfaces:**
- Consumes: `DELETE /api/admin/users/[id]`

- [ ] **Step 1: Add state and handlers to UserActionsPanel.tsx**
  Add state for the confirmation modal:
  ```typescript
  const [deleteDialog, setDeleteDialog] = useState(false);
  ```
  Add the deletion run handler under other handlers (e.g., around line 122):
  ```typescript
  const deleteUser = () =>
    run(async () => {
      await call(`/api/admin/users/${user.id}`, "DELETE");
      setDeleteDialog(false);
      snackbar.success(t("admin.actions.deleted"));
      router.push("/admin/users");
      router.refresh();
    });
  ```

- [ ] **Step 2: Render the Delete button**
  Add the button in the Actions card panel (around line 265, right after the Impersonate button):
  ```tsx
            <Button
              variant="outlined"
              size="small"
              color="error"
              disabled={busy || isSelf}
              onClick={() => setDeleteDialog(true)}
            >
              {t("admin.actions.deleteUser")}
            </Button>
  ```

- [ ] **Step 3: Render the Delete confirmation dialog**
  Add the `ModernDialog` at the end of the return statement (around line 380, before the closing `</Box>`):
  ```tsx
        {/* Delete user confirm */}
        <ModernDialog
          open={deleteDialog}
          onClose={() => setDeleteDialog(false)}
          maxWidth="xs"
          title={t("admin.actions.deleteUserConfirmTitle")}
          footer={
            <>
              <Button onClick={() => setDeleteDialog(false)} disabled={busy}>
                {t("common.cancel")}
              </Button>
              <Button variant="contained" color="error" onClick={deleteUser} disabled={busy}>
                {t("admin.actions.deleteUser")}
              </Button>
            </>
          }
        >
          <Typography variant="body2">{t("admin.actions.deleteUserConfirmBody")}</Typography>
        </ModernDialog>
  ```

- [ ] **Step 4: Verify UI lint and compile**
  Run: `npm run lint`

- [ ] **Step 5: Commit**
  ```bash
  git add src/app/admin/users/[id]/UserActionsPanel.tsx
  git commit -m "feat: add delete user button and dialog to admin user panel"
  ```
