# Spec: Add User Registration Date Column to Admin User List

Add a new column "Ngày đăng ký" / "Registration Date" showing the user's registration date and time to the admin users list.

## User Review Required

No high-risk items or breaking changes. The change only adds a column to the admin user list table.

## Proposed Changes

### Translations

#### [MODIFY] [vi.ts](file:///d:/personal_repo/littlehouse-project/src/i18n/messages/vi.ts)

- Add `colCreatedAt: "Ngày đăng ký"` under `admin.users`.

#### [MODIFY] [en.ts](file:///d:/personal_repo/littlehouse-project/src/i18n/messages/en.ts)

- Add `colCreatedAt: "Registration Date"` under `admin.users`.

### Admin User List Components

#### [MODIFY] [page.tsx](file:///d:/personal_repo/littlehouse-project/src/app/admin/users/page.tsx)

- Add `createdAt: true` to the Prisma `findMany` query select statement.
- Map the retrieved `users` to include `createdAt: u.createdAt.toISOString()`.

#### [MODIFY] [UsersTable.tsx](file:///d:/personal_repo/littlehouse-project/src/app/admin/users/UsersTable.tsx)

- Update `Row` type to include `createdAt: string`.
- Import `Typography` from `@mui/material`.
- Import `formatDate` from `@/utils/format`.
- Add a new column definition for `createdAt`:
  ```typescript
  {
    key: "createdAt",
    title: t("admin.users.colCreatedAt"),
    renderFn: (row) => (
      <Typography variant="body2" sx={{ fontSize: "0.85rem", color: "text.secondary" }}>
        {formatDate(row.createdAt, locale, { withTime: true })}
      </Typography>
    ),
  }
  ```

## Verification Plan

### Manual Verification

- Navigate to the admin user list page: `/admin/users`
- Verify that a new column named "Ngày đăng ký" is displayed.
- Verify that the values format as: `DD/MM/YYYY HH:MM` (e.g., `04/07/2026 20:44` in Vietnamese locale).
- Switch the language to English, verify that the column header becomes "Registration Date" and the date matches the English locale format.
