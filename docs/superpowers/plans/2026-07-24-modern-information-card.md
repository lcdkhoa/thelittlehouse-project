# ModernInformationCard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tạo shared component `ModernInformationCard` (slotted shell) và refactor sidebar của CourseOverview để `InstructorCard`, `QaPlaceholderCard` và khối "Course details" đều dùng chung nó.

**Architecture:** Một vỏ presentational: `Paper elevation=0 · radius.md · p 2.5` + header eyebrow (icon tùy chọn + title uppercase primary) + slot `children` (body) + slot `actions` (footer). Ba khối sidebar trở thành nội dung inline trong CourseOverview truyền qua shell này; hai file card cũ bị xóa.

**Tech Stack:** Next.js 16 / React 19 / MUI 9 + Emotion / TypeScript / Vitest + React Testing Library.

## Global Constraints

- Không hardcode màu/size — lấy từ `theme.palette.*` / `tokens` (CLAUDE.md). Eyebrow dùng `color: "primary.main"`.
- Icon lấy từ store `@/components/icons` (không tạo icon mới): `GraduationCapIcon`, `HelpIcon`, `InfoIcon`.
- Component mới có logic render ⇒ bắt buộc `.test.tsx` cùng thư mục (CLAUDE.md Testing).
- Giữ nguyên mọi i18n key hiện có: `courses.overview.instructorTitle · qaTitle · detailsTitle · viewProfile · qaBody · qaCta · qaComingSoon · detailsTitle · details.*`.
- Không thêm entry Decision Log (refactor thuần — theo xác nhận của owner).
- Path alias `@/*` → `src/*`. Prettier chỉ format file đã đổi (KHÔNG chạy `npm run format`).

---

### Task 1: ModernInformationCard shell + test

**Files:**
- Create: `src/components/ModernInformationCard/index.tsx`
- Test: `src/components/ModernInformationCard/index.test.tsx`

**Interfaces:**
- Consumes: `tokens` từ `@/styles/color` (đã tồn tại); MUI `Paper`/`Stack`/`Box`/`Typography`.
- Produces:
  ```ts
  export interface ModernInformationCardProps {
    title: string;
    icon?: React.ReactNode;
    children: React.ReactNode;
    actions?: React.ReactNode;
    sx?: SxProps<Theme>;
  }
  export default function ModernInformationCard(props: ModernInformationCardProps): JSX.Element;
  ```

- [ ] **Step 1: Viết test đỏ**

`src/components/ModernInformationCard/index.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ModernInformationCard from "./index";

describe("ModernInformationCard", () => {
  it("renders the title and body children", () => {
    render(
      <ModernInformationCard title="Chi tiết">
        <p>Nội dung body</p>
      </ModernInformationCard>,
    );
    expect(screen.getByText("Chi tiết")).toBeInTheDocument();
    expect(screen.getByText("Nội dung body")).toBeInTheDocument();
  });

  it("renders the icon when provided", () => {
    render(
      <ModernInformationCard title="Có icon" icon={<svg data-testid="lead-icon" />}>
        <span>x</span>
      </ModernInformationCard>,
    );
    expect(screen.getByTestId("lead-icon")).toBeInTheDocument();
  });

  it("does not render an icon slot when icon is omitted", () => {
    render(
      <ModernInformationCard title="Không icon">
        <span>x</span>
      </ModernInformationCard>,
    );
    expect(screen.queryByTestId("lead-icon")).not.toBeInTheDocument();
  });

  it("renders the actions footer when provided", () => {
    render(
      <ModernInformationCard title="T" actions={<button>Nút footer</button>}>
        <span>x</span>
      </ModernInformationCard>,
    );
    expect(screen.getByRole("button", { name: "Nút footer" })).toBeInTheDocument();
  });

  it("omits the actions footer when not provided", () => {
    render(
      <ModernInformationCard title="T">
        <span>body-only</span>
      </ModernInformationCard>,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Chạy test để xác nhận ĐỎ**

Run: `npx vitest run src/components/ModernInformationCard/index.test.tsx`
Expected: FAIL — `Cannot find module './index'` (file chưa tồn tại).

- [ ] **Step 3: Viết implementation tối thiểu**

`src/components/ModernInformationCard/index.tsx`:

```tsx
"use client";

import { Box, Paper, Stack, Typography } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";
import { tokens } from "@/styles/color";

export interface ModernInformationCardProps {
  /** Nhãn eyebrow (uppercase, letter-spacing, primary.main). */
  title: string;
  /** Icon đứng trước title. */
  icon?: ReactNode;
  /** Body của card. */
  children: ReactNode;
  /** Hàng footer (button / chip). */
  actions?: ReactNode;
  /** Style bổ sung merge vào Paper. */
  sx?: SxProps<Theme>;
}

/**
 * ModernInformationCard — vỏ sidebar dùng chung: Paper (elevation 0, radius.md,
 * p 2.5) + header eyebrow (icon tùy chọn + title uppercase primary) + slot body
 * (`children`) + slot footer (`actions`). Thay cho InstructorCard / QaPlaceholderCard
 * / khối "Course details" từng inline riêng trong CourseOverview.
 */
export default function ModernInformationCard({
  title,
  icon,
  children,
  actions,
  sx,
}: ModernInformationCardProps) {
  return (
    <Paper
      elevation={0}
      sx={[
        { borderRadius: `${tokens.radius.md}px`, p: 2.5 },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        {icon}
        <Typography
          sx={{
            fontSize: 10.5,
            fontWeight: 700,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: "primary.main",
          }}
        >
          {title}
        </Typography>
      </Stack>
      <Box sx={{ mt: 1.5 }}>{children}</Box>
      {actions ? <Box sx={{ mt: 1.5 }}>{actions}</Box> : null}
    </Paper>
  );
}
```

- [ ] **Step 4: Chạy test để xác nhận XANH**

Run: `npx vitest run src/components/ModernInformationCard/index.test.tsx`
Expected: PASS — cả 5 test xanh.

- [ ] **Step 5: Commit**

```bash
git add src/components/ModernInformationCard/index.tsx src/components/ModernInformationCard/index.test.tsx
git commit -m "feat(ui): add ModernInformationCard shared shell"
```

---

### Task 2: Refactor CourseOverview + xóa 2 card cũ

**Files:**
- Modify: `src/app/courses/components/overview/CourseOverview.tsx` (imports 3/16/26-28; sidebar 322-367)
- Delete: `src/app/courses/components/overview/InstructorCard.tsx`
- Delete: `src/app/courses/components/overview/QaPlaceholderCard.tsx`
- Test: `src/app/courses/components/overview/CourseOverview.test.tsx` (suite hiện có — chạy để không hồi quy)

**Interfaces:**
- Consumes: `ModernInformationCard` (Task 1); `ModernButton` (`@/components/ModernButton`); `ModernChip` (đã import); `GraduationCapIcon`/`HelpIcon`/`InfoIcon` (`@/components/icons`); `Avatar`/`Link` (đã import); helper `DetailRow` (đã có trong file).
- Produces: không có API mới cho task sau.

- [ ] **Step 1: Cập nhật import trong CourseOverview**

Trong `src/app/courses/components/overview/CourseOverview.tsx`:

Sửa block icons (dòng 7-14) thêm 3 icon:

```tsx
import {
  BookOpenIcon,
  ChartBarIcon,
  CheckCircleIcon,
  ClockIcon,
  FolderIcon,
  GraduationCapIcon,
  HelpIcon,
  InfoIcon,
  StackIcon,
} from "@/components/icons";
```

Thêm import `ModernButton` (cạnh các import `Modern*`, sau dòng `ModernBreadcrumb`):

```tsx
import ModernButton from "@/components/ModernButton";
```

Thêm import `ModernInformationCard`:

```tsx
import ModernInformationCard from "@/components/ModernInformationCard";
```

Xóa 2 dòng import card cũ (dòng 27-28):

```tsx
// XÓA:
// import InstructorCard from "./InstructorCard";
// import QaPlaceholderCard from "./QaPlaceholderCard";
```

- [ ] **Step 2: Thay 3 khối sidebar bằng ModernInformationCard**

Thay nguyên khối `<Stack spacing={2.5}>…</Stack>` trong sidebar Grid (dòng 324-366) bằng:

```tsx
          <Stack spacing={2.5}>
            {instructor ? (
              <ModernInformationCard
                title={t("courses.overview.instructorTitle")}
                icon={<GraduationCapIcon size={16} sx={{ color: "primary.main" }} />}
                actions={
                  <ModernButton
                    component={Link}
                    href={`/instructor/${instructor.id}`}
                    buttonVariant="secondary"
                    size="small"
                    withArrow
                  >
                    {t("courses.overview.viewProfile")}
                  </ModernButton>
                }
              >
                <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                  <Avatar src={instructor.image ?? undefined} sx={{ width: 48, height: 48 }}>
                    {instructor.name.charAt(0).toUpperCase()}
                  </Avatar>
                  <Typography variant="h6" sx={{ fontSize: "1rem", minWidth: 0 }}>
                    {instructor.name}
                  </Typography>
                </Stack>
                {instructor.bio ? (
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{
                      mt: 1.5,
                      display: "-webkit-box",
                      WebkitLineClamp: 3,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {instructor.bio}
                  </Typography>
                ) : null}
              </ModernInformationCard>
            ) : null}

            <ModernInformationCard
              title={t("courses.overview.qaTitle")}
              icon={<HelpIcon size={16} sx={{ color: "primary.main" }} />}
              actions={
                <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                  <ModernButton buttonVariant="secondary" size="small" disabled>
                    {t("courses.overview.qaCta")}
                  </ModernButton>
                  <ModernChip tone="neutral" label={t("courses.overview.qaComingSoon")} />
                </Stack>
              }
            >
              <Typography variant="body2" color="text.secondary">
                {t("courses.overview.qaBody")}
              </Typography>
            </ModernInformationCard>

            <ModernInformationCard
              title={t("courses.overview.detailsTitle")}
              icon={<InfoIcon size={16} sx={{ color: "primary.main" }} />}
            >
              <Stack spacing={1} sx={{ "& hr": { my: 0.5 } }}>
                <DetailRow
                  label={t("courses.overview.details.level")}
                  value={levelLabel(course.level)}
                />
                {course.category ? (
                  <DetailRow
                    label={t("courses.overview.details.category")}
                    value={resolveLocale(course.category.name, locale)}
                  />
                ) : null}
                <DetailRow
                  label={t("courses.overview.details.language")}
                  value={t("courses.overview.details.languageValue")}
                />
                <DetailRow
                  label={t("courses.overview.details.updated")}
                  value={new Date(course.updatedAt).toLocaleDateString(
                    locale === "vi" ? "vi-VN" : "en-US",
                    { year: "numeric", month: "long", day: "numeric" },
                  )}
                />
              </Stack>
            </ModernInformationCard>
          </Stack>
```

> Lưu ý: `Paper` không còn dùng trực tiếp cho 3 khối này. Nếu sau khi sửa `Paper` chỉ còn dùng ở nơi khác trong file (khối tab wrapper dòng ~319 vẫn dùng), GIỮ import `Paper`. Kiểm tra bằng lint ở Step 5.

- [ ] **Step 3: Xóa 2 file card cũ**

```bash
git rm src/app/courses/components/overview/InstructorCard.tsx src/app/courses/components/overview/QaPlaceholderCard.tsx
```

- [ ] **Step 4: Chạy test hồi quy CourseOverview**

Run: `npx vitest run src/app/courses/components/overview/CourseOverview.test.tsx`
Expected: PASS — vẫn render được instructor/Q&A/details (title qua i18n key không đổi).
Nếu test cũ assert bằng role/variant của header (VD `overline`), cập nhật assertion sang text nội dung (`getByText(t(...))`) — hành vi quan sát được giữ nguyên, chỉ style header đổi.

- [ ] **Step 5: Type-check + lint + build**

Run: `npx tsc --noEmit` → không lỗi.
Run: `npm run lint` → xanh (bắt lỗi import thừa như `Paper`/`ModernButton` nếu có; xóa import không dùng).
Run: `npm run build` → xanh (build thật bắt semantic-check mà local `tsc` có thể bỏ qua — xem memory "run full build before push").

- [ ] **Step 6: Commit**

```bash
git add src/app/courses/components/overview/CourseOverview.tsx
git commit -m "refactor(overview): use ModernInformationCard for sidebar cards; drop InstructorCard/QaPlaceholderCard"
```

---

## Self-Review

**1. Spec coverage:**
- Shell dùng chung slotted (title/icon/children/actions/sx) → Task 1. ✅
- Header thống nhất eyebrow uppercase primary + icon → Task 1 (style) + Task 2 (3 icon). ✅
- Xóa InstructorCard/QaPlaceholderCard, inline vào CourseOverview → Task 2. ✅
- Icon từ store, không tạo mới → GraduationCap/Help/Info. ✅
- Test bắt buộc cho component mới → Task 1 Step 1-4. ✅
- Không Decision Log → Global Constraints. ✅

**2. Placeholder scan:** không có TBD/TODO; mọi step có code/lệnh cụ thể. ✅

**3. Type consistency:** `ModernInformationCardProps` (title/icon/children/actions/sx) khớp giữa Task 1 (định nghĩa) và Task 2 (sử dụng); icon dùng prop `size`/`sx` đúng `IconProps`. ✅
