# Design Spec: Admin Courses ModernTable & Search

## Overview
This spec outlines applying `ModernTable` and pagination to the administrative courses listing page (`/admin/courses`), including adding a search bar to filter courses by title and slug.

## Architecture & Design

### Backend Changes (`/admin/courses/page.tsx`)
1. Read URL query parameters:
   - `q`: search query string (defaults to `""`).
   - `page`: active page index (defaults to `1`).
   - `pageSize`: rows per page (defaults to default page size via `parsePageSize`).
2. Build the Prisma query filter:
   - Restrict to non-draft courses: `visibility: { in: ["PUBLIC", "PRIVATE"] }`.
   - If `q` is specified, add case-insensitive partial match conditions on `title` and `slug` (using `OR`).
3. Fetch paginated course data and count total matching courses in parallel.
4. Render the `CoursesToolbar` with `q` as `initialQuery`.
5. Pass paginated data, current page, total count, and search query to `CoursesTable`.

### Frontend Components

#### `CoursesToolbar.tsx` [NEW]
- Client-side component containing a `ModernTextField` of kind `"search"`.
- Syncs the search query to the URL query parameter `q` when pressing Enter or clearing the input, which resets the active page to `1`.

#### `CoursesTable.tsx` [MODIFY]
- Replace the manually built table layout with the `ModernTable` component.
- Configure column definitions declarative via `ModernTableColumn`:
  1. **Title**: Render `c.title`.
  2. **Owner**: Render `c.ownerEmail ?? "—"`.
  3. **Visibility**: Render a colored `Chip` representing public (success) or private (info) visibility.
  4. **Actions**: Render action buttons (Open, Progress, Edit) using standard MUI component links.
- Set `rowKey="id"`, `basePath="/admin/courses"`, and `params={{ q }}`.

### Translations
- **vi.ts**: Add `searchPlaceholder: "Tìm kiếm khóa học..."` under `admin.courses`.
- **en.ts**: Add `searchPlaceholder: "Search courses..."` under `admin.courses`.
