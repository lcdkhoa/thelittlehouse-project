# Admin Courses ModernTable Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply `ModernTable` pagination and a search toolbar to the administrative courses listing page `/admin/courses`.

**Architecture:**
1. Update `src/app/admin/courses/page.tsx` to read search parameters, query database with pagination/filter using Prisma, and pass them to toolbar and table components.
2. Implement new component `CoursesToolbar.tsx` handling URL-driven search.
3. Update `CoursesTable.tsx` using `ModernTable` instead of custom MUI tables.
4. Add search placeholders to translations catalogs.

**Tech Stack:** Next.js App Router (Node.js API routes), Prisma, React, Material UI (MUI).

## Global Constraints
- Enforce clean layout and responsiveness.
- Perform pagination and search reset to page 1 on search change.

---

### Task 1: Translation Messages
Add the localized messages in Vietnamese and English for the search bar placeholder.

**Files:**
- Modify: [vi.ts](file:///d:/personal_repo/littlehouse-project/src/i18n/messages/vi.ts)
- Modify: [en.ts](file:///d:/personal_repo/littlehouse-project/src/i18n/messages/en.ts)

**Interfaces:**
- Produces: `admin.courses.searchPlaceholder` translation keys.

- [ ] **Step 1: Modify translation messages in vi.ts**
  Add `searchPlaceholder` key inside the `admin.courses` object:
  ```typescript
      courses: {
        title: "Khóa học",
        subtitle: "Tất cả các khóa học công khai và riêng tư.",
        colTitle: "Tiêu đề",
        colOwner: "Chủ sở hữu",
        colVisibility: "Chế độ hiển thị",
        open: "Mở",
        edit: "Chỉnh sửa",
        progress: "Tiến độ",
        empty: "Không có khóa học nào.",
        searchPlaceholder: "Tìm kiếm khóa học...",
      },
  ```

- [ ] **Step 2: Modify translation messages in en.ts**
  Add `searchPlaceholder` key inside the `admin.courses` object:
  ```typescript
      courses: {
        title: "Courses",
        subtitle: "All public and private courses.",
        colTitle: "Title",
        colOwner: "Owner",
        colVisibility: "Visibility",
        open: "Open",
        edit: "Edit",
        progress: "Progress",
        empty: "No courses.",
        searchPlaceholder: "Search courses...",
      },
  ```

- [ ] **Step 3: Verify no syntax errors in translations**
  Run: `npm run lint`

- [ ] **Step 4: Commit**
  ```bash
  git add src/i18n/messages/vi.ts src/i18n/messages/en.ts
  git commit -m "feat: add search translation strings for admin courses"
  ```

---

### Task 2: Implement CoursesToolbar Component
Create the search bar component for filtering courses.

**Files:**
- Create: [CoursesToolbar.tsx](file:///d:/personal_repo/littlehouse-project/src/app/admin/courses/CoursesToolbar.tsx)

**Interfaces:**
- Produces: `CoursesToolbar` component taking `initialQuery: string`.

- [ ] **Step 1: Create CoursesToolbar.tsx**
  Write the following content:
  ```tsx
  "use client";

  import { Stack } from "@mui/material";
  import { useRouter } from "nextjs-toploader/app";
  import { useState } from "react";
  import ModernTextField from "@/components/ModernTextField";
  import { useTranslation } from "@/contexts/LocaleContext";

  export default function CoursesToolbar({ initialQuery }: { initialQuery: string }) {
    const router = useRouter();
    const { t } = useTranslation();
    const [q, setQ] = useState(initialQuery);

    const push = (query: string) => {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      const qs = params.toString();
      router.push(qs ? `/admin/courses?${qs}` : "/admin/courses");
    };

    return (
      <Stack direction="row" spacing={1.5} sx={{ mb: 2 }}>
        <ModernTextField
          kind="search"
          placeholder={t("admin.courses.searchPlaceholder")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onClear={() => {
            setQ("");
            push("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") push(q);
          }}
          size="small"
          sx={{ flex: 1 }}
        />
      </Stack>
    );
  }
  ```

- [ ] **Step 2: Commit**
  ```bash
  git add src/app/admin/courses/CoursesToolbar.tsx
  git commit -m "feat: implement CoursesToolbar for admin courses search"
  ```

---

### Task 3: Modify CoursesTable Component
Replace the manual MUI table in `CoursesTable.tsx` with the generic `ModernTable` component.

**Files:**
- Modify: [CoursesTable.tsx](file:///d:/personal_repo/littlehouse-project/src/app/admin/courses/CoursesTable.tsx)

**Interfaces:**
- Consumes: `ModernTable`
- Produces: `CoursesTable` component taking `courses`, `page`, `total`, `pageSize`, `q`.

- [ ] **Step 1: Modify CoursesTable.tsx**
  Update the code with:
  ```tsx
  "use client";

  import { Button, Chip, Stack } from "@mui/material";
  import Link from "next/link";
  import ModernTable from "@/components/ModernTable";
  import type { ModernTableColumn } from "@/components/ModernTable";
  import { useTranslation } from "@/contexts/LocaleContext";

  interface Row {
    id: string;
    slug: string;
    title: string;
    visibility: "DRAFT" | "PRIVATE" | "PUBLIC";
    ownerEmail: string | null;
  }

  export default function CoursesTable({
    courses,
    page,
    total,
    pageSize,
    q,
  }: {
    courses: Row[];
    page: number;
    total: number;
    pageSize: number;
    q: string;
  }) {
    const { t } = useTranslation();

    const columns: ModernTableColumn<Row>[] = [
      { key: "title", title: t("admin.courses.colTitle") },
      { key: "ownerEmail", title: t("admin.courses.colOwner") },
      {
        key: "visibility",
        title: t("admin.courses.colVisibility"),
        renderFn: (row) => (
          <Chip
            size="small"
            color={row.visibility === "PUBLIC" ? "success" : "info"}
            label={
              row.visibility === "PUBLIC"
                ? t("teach.visibility.public")
                : t("teach.visibility.private")
            }
          />
        ),
      },
      {
        key: "actions",
        title: "",
        align: "right",
        renderFn: (row) => (
          <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
            <Button component={Link} href={`/courses/${row.slug}`} size="small">
              {t("admin.courses.open")}
            </Button>
            <Button component={Link} href={`/admin/courses/${row.id}`} size="small">
              {t("admin.courses.progress")}
            </Button>
            <Button component={Link} href={`/teach/courses/${row.id}`} size="small">
              {t("admin.courses.edit")}
            </Button>
          </Stack>
        ),
      },
    ];

    return (
      <ModernTable
        columns={columns}
        data={courses}
        rowKey="id"
        page={page}
        total={total}
        pageSize={pageSize}
        basePath="/admin/courses"
        params={{ q }}
        emptyMessage={t("admin.courses.empty")}
      />
    );
  }
  ```

- [ ] **Step 2: Commit**
  ```bash
  git add src/app/admin/courses/CoursesTable.tsx
  git commit -m "feat: migrate CoursesTable to use ModernTable component"
  ```

---

### Task 4: Modify Courses Page Server Component
Update `page.tsx` to handle search parameters and fetch paginated data.

**Files:**
- Modify: [page.tsx](file:///d:/personal_repo/littlehouse-project/src/app/admin/courses/page.tsx)

**Interfaces:**
- Produces: Updated server component rendering toolbar and table.

- [ ] **Step 1: Modify page.tsx**
  Update the code with:
  ```tsx
  import type { Metadata } from "next";
  import { Prisma } from "@prisma/client";
  import { prisma } from "@/lib/prisma";
  import { getT } from "@/i18n/server";
  import { pageTitleFromKey } from "@/lib/page-metadata";
  import PageContainer from "@/components/PageContainer";
  import PageHeader from "@/components/PageHeader";
  import CoursesToolbar from "./CoursesToolbar";
  import CoursesTable from "./CoursesTable";
  import { parsePageSize } from "@/components/ModernTable/constants";

  export const runtime = "nodejs";
  export const dynamic = "force-dynamic";

  export async function generateMetadata(): Promise<Metadata> {
    return pageTitleFromKey("admin.courses.title");
  }

  type SearchParams = Promise<{
    q?: string;
    page?: string;
    pageSize?: string;
  }>;

  export default async function AdminCoursesPage({ searchParams }: { searchParams: SearchParams }) {
    const t = await getT();
    const sp = await searchParams;
    const q = (sp.q ?? "").trim();
    const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
    const pageSize = parsePageSize(sp.pageSize);

    const where: Prisma.CourseWhereInput = {
      visibility: { in: ["PUBLIC", "PRIVATE"] },
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: "insensitive" } },
              { slug: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [courses, total] = await Promise.all([
      prisma.course.findMany({
        where,
        orderBy: [{ updatedAt: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          slug: true,
          title: true,
          visibility: true,
          owner: { select: { email: true } },
        },
      }),
      prisma.course.count({ where }),
    ]);

    return (
      <PageContainer tier="wide">
        <PageHeader title={t("admin.courses.title")} subtitle={t("admin.courses.subtitle")} />
        <CoursesToolbar initialQuery={q} />
        <CoursesTable
          courses={courses.map((c) => ({
            id: c.id,
            slug: c.slug,
            title: c.title,
            visibility: c.visibility,
            ownerEmail: c.owner?.email ?? null,
          }))}
          page={page}
          total={total}
          pageSize={pageSize}
          q={q}
        />
      </PageContainer>
    );
  }
  ```

- [ ] **Step 2: Run linter and verify**
  Run: `npm run lint`

- [ ] **Step 3: Commit**
  ```bash
  git add src/app/admin/courses/page.tsx
  git commit -m "feat: support pagination and search parameters on admin courses page"
  ```
