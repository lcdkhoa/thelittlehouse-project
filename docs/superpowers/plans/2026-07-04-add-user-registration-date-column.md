# Add User Registration Date Column Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a new column "Ngày đăng ký" / "Registration Date" showing the user's registration date and time to the admin users list.

**Architecture:** Fetch the `createdAt` timestamp from Prisma in the server component page, serialize it as an ISO string, update the client-side table model interface and columns, and render the formatted date-time using `formatDate`.

**Tech Stack:** Next.js (App Router), Prisma, Material UI, TypeScript.

## Global Constraints

- Maintain documentation integrity: preserve all existing comments and docstrings.
- Ensure all interactive elements have unique, descriptive IDs if applicable (not applicable here).
- Keep component/file changes minimal and focused.

---

### Task 1: Add Translations

**Files:**

- Modify: `src/i18n/messages/vi.ts`
- Modify: `src/i18n/messages/en.ts`

**Interfaces:**

- Consumes: None
- Produces: `admin.users.colCreatedAt` translation key in English and Vietnamese locales.

- [ ] **Step 1: Add translation key for Vietnamese locale**
      Modify `src/i18n/messages/vi.ts` to add `colCreatedAt: "Ngày đăng ký"` under `admin.users` (around line 427).

  ```typescript
      users: {
        title: "Người dùng",
        subtitle: "Quản lý danh sách giáo viên và học sinh.",
        searchPlaceholder: "Tìm kiếm theo tên hoặc email",
        roleFilter: "Vai trò",
        allRoles: "Tất cả vai trò",
        statusFilter: "Trạng thái",
        allStatus: "Tất cả",
        active: "Đang hoạt động",
        banned: "Đã bị khóa",
        colName: "Tên",
        colEmail: "Email",
        colRole: "Vai trò",
        colStatus: "Trạng thái",
        colCreatedAt: "Ngày đăng ký", // <-- Add this
        empty: "Không tìm thấy người dùng nào phù hợp.",
  ```

- [ ] **Step 2: Add translation key for English locale**
      Modify `src/i18n/messages/en.ts` to add `colCreatedAt: "Registration Date"` under `admin.users` (around line 424).

  ```typescript
      users: {
        title: "Users",
        subtitle: "Manage teachers and students.",
        searchPlaceholder: "Search by name or email",
        roleFilter: "Role",
        allRoles: "All roles",
        statusFilter: "Status",
        allStatus: "All",
        active: "Active",
        banned: "Banned",
        colName: "Name",
        colEmail: "Email",
        colRole: "Role",
        colStatus: "Status",
        colCreatedAt: "Registration Date", // <-- Add this
        empty: "No users found.",
  ```

- [ ] **Step 3: Commit translations**
      Run:
  ```bash
  git add src/i18n/messages/vi.ts src/i18n/messages/en.ts
  git commit -m "i18n: add registration date column translations"
  ```

---

### Task 2: Fetch and Serialize User Registration Date

**Files:**

- Modify: `src/app/admin/users/page.tsx`

**Interfaces:**

- Consumes: Prisma `User` schema
- Produces: `createdAt: string` property inside the user records array passed to the client-side `UsersTable` component.

- [ ] **Step 1: Update the query select statement and serialization mapping**
      Modify `src/app/admin/users/page.tsx` (around lines 53-77) to include `createdAt: true` in the select query, and convert the retrieved Date object to an ISO string when passing users to `UsersTable`.

  ```typescript
    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: { id: true, name: true, email: true, role: true, banned: true, createdAt: true }, // <-- Added createdAt
      }),
      prisma.user.count({ where }),
    ]);

    return (
      <PageContainer tier="wide">
        <PageHeader title={t("admin.users.title")} subtitle={t("admin.users.subtitle")} />

        <UsersToolbar initialQuery={q} initialRole={role} initialStatus={status} />
        <UsersTable
          users={users.map((u) => ({
            ...u,
            banned: Boolean(u.banned),
            createdAt: u.createdAt.toISOString(), // <-- Added createdAt serialization
          }))}
          page={page}
          total={total}
          pageSize={pageSize}
          q={q}
          role={role}
          status={status}
        />
      </PageContainer>
    );
  ```

- [ ] **Step 2: Commit backend/page changes**
      Run:
  ```bash
  git add src/app/admin/users/page.tsx
  git commit -m "feat(admin): fetch and serialize user createdAt in users page"
  ```

---

### Task 3: Render User Registration Date in Table

**Files:**

- Modify: `src/app/admin/users/UsersTable.tsx`

**Interfaces:**

- Consumes: `users` array where each element satisfies the updated `Row` interface containing `createdAt: string`.
- Produces: A new column "Ngày đăng ký" / "Registration Date" rendered inside the users table.

- [ ] **Step 1: Update Row interface and add imports**
      Modify `src/app/admin/users/UsersTable.tsx` (around lines 3-15) to import `Typography` from `@mui/material`, `formatDate` from `@/utils/format`, and update the `Row` interface.

  ```typescript
  import { Chip, Typography } from "@mui/material"; // <-- Added Typography
  import { useRouter } from "nextjs-toploader/app";
  import ModernTable from "@/components/ModernTable";
  import type { ModernTableColumn } from "@/components/ModernTable";
  import { useTranslation } from "@/contexts/LocaleContext";
  import { formatDate } from "@/utils/format"; // <-- Added formatDate

  interface Row {
    id: string;
    name: string;
    email: string;
    role: string | null;
    banned: boolean;
    createdAt: string; // <-- Added createdAt
  }
  ```

- [ ] **Step 2: Add column definition in columns array**
      Modify `src/app/admin/users/UsersTable.tsx` (around lines 60-85) to add a column rendering the registration date.

  ```typescript
    const columns: ModernTableColumn<Row>[] = [
      { key: "name", title: t("admin.users.colName") },
      { key: "email", title: t("admin.users.colEmail") },
      {
        key: "role",
        title: t("admin.users.colRole"),
        renderFn: (row) => (
          <Chip size="small" color={roleColor(row.role)} label={roleLabel(row.role)} />
        ),
      },
      {
        key: "createdAt",
        title: t("admin.users.colCreatedAt"),
        renderFn: (row) => (
          <Typography variant="body2" sx={{ fontSize: "0.85rem", color: "text.secondary" }}>
            {formatDate(row.createdAt, locale, { withTime: true })}
          </Typography>
        ),
      },
      {
        key: "banned",
        title: t("admin.users.colStatus"),
        renderFn: (row) =>
          row.banned ? (
            <Chip size="small" color="warning" label={t("admin.users.banned")} />
          ) : (
            <Chip size="small" variant="outlined" label={t("admin.users.active")} />
          ),
      },
    ];
  ```

- [ ] **Step 3: Commit frontend/table changes**
      Run:
  ```bash
  git add src/app/admin/users/UsersTable.tsx
  git commit -m "feat(admin): render registration date in users table"
  ```
