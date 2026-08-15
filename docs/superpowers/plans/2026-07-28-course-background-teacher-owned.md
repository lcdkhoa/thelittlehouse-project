# Nền nội dung thuộc về khóa học — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chuyển `bgType`/`bgColor`/`bgImage` từ sở thích cá nhân của người xem (`CourseSetting`) thành thuộc tính của khóa học (`Course`), do **chủ khóa** đặt trong drawer "Tùy chỉnh giao diện" ở `/teach`, học viên không đổi được.

**Architecture:** Thêm 3 cột vào `Course` (cạnh `accentKey`), backfill từ dòng `CourseSetting` của chủ khóa, drop 3 cột khỏi `CourseSetting`. Nền đi theo luồng meta khóa học sẵn có (`PATCH /api/courses/[id]` + `CourseEditor.meta`), owner-only + gate `customize_appearance` theo actor — hệt ô accent. Player đọc nền từ `Course` qua prop mới thay vì từ context cài đặt.

**Tech Stack:** Next.js 16 App Router, Prisma 7 (Postgres/Supabase, schema `littlehouse`), React 19, MUI 9 + Emotion, zod, Vitest (đang tạm dừng).

## Global Constraints

- Spec nguồn: `docs/superpowers/specs/2026-07-28-course-background-teacher-owned-design.md`.
- **Không viết test mới** (pause D-245 + mở rộng 2026-07-25). Test hiện có bị đỏ do đổi hình dạng dữ liệu thì **sửa cho khớp, không xóa**. Không chạy `npm run test`/`test:coverage` toàn bộ.
- Cổng chất lượng duy nhất: `npm run build` và `npm run lint`, cả hai phải xanh.
- Migration viết tay dưới `prisma/migrations/<timestamp>_<name>/migration.sql`, áp bằng `npm run db:migrate:deploy` (`prisma migrate dev` từ chối drop cột trên bảng có dữ liệu trong môi trường non-interactive).
- Mọi chuỗi hiển thị phải qua i18n, thêm **cả `vi` và `en`** (D-200). Không hardcode màu/kích thước — lấy từ `theme.palette.*`.
- Không tạo component chung mới nếu đã có cái tương đương (`src/components/`). `ImagePickerDialog` và `ModernPremiumFeature` là hai thứ dùng lại.
- Commit author `lcdkhoa <lcdkhoa@hotmail.com>`, **không** có trailer `Co-Authored-By`.
- Không chạy `npm run format` (nó format cả repo). Chỉ Prettier file mình sửa.

## File Structure

**Tạo mới**

| File                                                               | Trách nhiệm                                                                                            |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `prisma/migrations/20260728120000_course_background/migration.sql` | add 3 cột vào `courses`, backfill từ `course_settings` của chủ khóa, drop 3 cột khỏi `course_settings` |
| `src/app/teach/components/CourseBackgroundPicker.tsx`              | ô chọn nền (none/color/image) cho drawer `/teach`, gate `customize_appearance`                         |

**Sửa**

| File                                                  | Thay đổi                                                                                |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                | `Course` +3 cột; `CourseSetting` −3 cột                                                 |
| `src/lib/course-settings.ts`                          | `CourseSettings` bỏ 3 field; thêm type `CourseBackground` + helper `courseBackgroundSx` |
| `src/lib/owner-transfer.ts`                           | bỏ bg khỏi object `appearance` copy sang chủ mới                                        |
| `src/lib/validation.ts`                               | `courseCreateShape` +3 field; `courseSettingSchema` −3 field                            |
| `src/app/api/courses/[id]/route.ts`                   | owner-only + gate cho bg                                                                |
| `src/app/api/courses/[id]/settings/route.ts`          | bỏ khối gate `customize_appearance` và truy vấn owner                                   |
| `src/utils/get-course-player.ts`                      | `CoursePlayerData.course` +3 field                                                      |
| `src/app/courses/[slug]/learn/page.tsx`               | truyền `courseBg`, bỏ `canCustomizeBg`                                                  |
| `src/app/courses/components/player-chrome.ts`         | bỏ `canCustomizeBg` khỏi `PlayerChrome`                                                 |
| `src/app/courses/components/PlayerShell.tsx`          | nhận `courseBg`, bỏ `canCustomizeBg`                                                    |
| `src/app/courses/components/CourseSettingsDialog.tsx` | xóa khối nền                                                                            |
| `src/app/teach/components/CourseEditor.tsx`           | 4 chỗ khai field + render picker                                                        |
| `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`  | chuyển key nền sang `teach.background.*`, thêm tip                                      |

---

### Task 1: Schema + migration

**Files:**

- Modify: `prisma/schema.prisma` (model `Course`, model `CourseSetting`)
- Create: `prisma/migrations/20260728120000_course_background/migration.sql`

**Interfaces:**

- Produces: cột `Course.bgType: String @default("none")`, `Course.bgColor: String?`, `Course.bgImage: String?`; `CourseSetting` không còn 3 cột đó.

- [ ] **Step 1: Thêm cột vào model `Course`**, ngay dưới `accentKey`:

```prisma
  accentKey      String?
  // Content background of the player, chosen by the course OWNER (plan-gated:
  // customize_appearance). Course-level since 2026-07-28 — it used to be a
  // per-learner CourseSetting field, but the look of a course belongs to the
  // teacher, not the viewer.
  bgType         String                @default("none") // "none" | "color" | "image"
  bgColor        String?
  bgImage        String?
```

- [ ] **Step 2: Bỏ 3 cột khỏi model `CourseSetting`** — xóa đúng 3 dòng:

```prisma
  bgType       String   @default("none") // "none" | "color" | "image"
  bgColor      String?
  bgImage      String?
```

- [ ] **Step 3: Viết migration SQL**

`prisma/migrations/20260728120000_course_background/migration.sql`:

```sql
-- Content background moves from the per-learner CourseSetting row to the course
-- itself: the teacher owns the look of their course (2026-07-28).
ALTER TABLE "littlehouse"."courses"
  ADD COLUMN "bgType" TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN "bgColor" TEXT,
  ADD COLUMN "bgImage" TEXT;

-- Backfill from the OWNER's own settings row, so every live course keeps the
-- exact background its author is looking at today.
UPDATE "littlehouse"."courses" c
SET "bgType" = cs."bgType",
    "bgColor" = cs."bgColor",
    "bgImage" = cs."bgImage"
FROM "littlehouse"."course_settings" cs
WHERE cs."courseId" = c."id"
  AND cs."userId" = c."ownerId";

ALTER TABLE "littlehouse"."course_settings"
  DROP COLUMN "bgType",
  DROP COLUMN "bgColor",
  DROP COLUMN "bgImage";
```

- [ ] **Step 4: Áp migration + sinh lại client**

Run: `npm run db:migrate:deploy && npm run db:generate`
Expected: migration `20260728120000_course_background` applied; Prisma client regenerated không lỗi.

- [ ] **Step 5: Kiểm chứng bằng dữ liệu thật**

Run: `npx tsx -e "import {PrismaClient} from '@prisma/client'; const p=new PrismaClient(); p.course.findMany({select:{slug:true,bgType:true,bgColor:true}}).then(r=>{console.log(r);return p.$disconnect()})"`
Expected: liệt kê được khóa học kèm `bgType`; khóa nào chủ khóa từng đặt nền màu thì `bgType='color'` và `bgColor` có giá trị.

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260728120000_course_background
git commit -m "feat(course): them cot nen noi dung vao Course, bo khoi CourseSetting"
```

---

### Task 2: Lớp lib dùng chung

**Files:**

- Modify: `src/lib/course-settings.ts`
- Modify: `src/lib/owner-transfer.ts:375-400`
- Modify: `src/lib/validation.ts` (`courseCreateShape`, `courseSettingSchema`)

**Interfaces:**

- Consumes: cột `Course.bg*` (Task 1).
- Produces:
  - `interface CourseBackground { bgType: "none" | "color" | "image"; bgColor: string | null; bgImage: string | null }`
  - `const DEFAULT_COURSE_BACKGROUND: CourseBackground`
  - `function normalizeCourseBackground(row): CourseBackground`
  - `function courseBackgroundSx(bg: CourseBackground): Record<string, unknown>`
  - `CourseSettings` chỉ còn `fontScale`/`contentWidth`/`focusMode`/`hideWidgets`.

- [ ] **Step 1: Trong `src/lib/course-settings.ts`, bỏ 3 field khỏi `CourseSettings` và `DEFAULT_COURSE_SETTINGS`**

```ts
export interface CourseSettings {
  fontScale: number; // percent, 80–160
  contentWidth: "narrow" | "comfortable" | "wide";
  focusMode: boolean; // hide the left module rail
  hideWidgets: boolean; // hide the clock widget in the top bar
}

export const DEFAULT_COURSE_SETTINGS: CourseSettings = {
  fontScale: 100,
  contentWidth: "comfortable",
  focusMode: false,
  hideWidgets: false,
};
```

- [ ] **Step 2: Thêm type + helper nền ngay dưới đó**

```ts
/**
 * The course's content background — a COURSE property set by its owner
 * (plan-gated: customize_appearance), not a viewer preference. Moved off
 * CourseSetting on 2026-07-28.
 */
export interface CourseBackground {
  bgType: "none" | "color" | "image";
  bgColor: string | null;
  bgImage: string | null;
}

export const DEFAULT_COURSE_BACKGROUND: CourseBackground = {
  bgType: "none",
  bgColor: null,
  bgImage: null,
};

/** Coerce a DB row (string columns aren't narrowed) into a typed background. */
export function normalizeCourseBackground(
  row:
    { bgType?: string | null; bgColor?: string | null; bgImage?: string | null } | null | undefined,
): CourseBackground {
  if (!row) return { ...DEFAULT_COURSE_BACKGROUND };
  return {
    bgType: row.bgType === "color" || row.bgType === "image" ? row.bgType : "none",
    bgColor: row.bgColor ?? null,
    bgImage: row.bgImage ?? null,
  };
}

/**
 * The player ground `sx` for a course background. Empty when unset so the
 * neutral `background.body` ground shows through.
 */
export function courseBackgroundSx(bg: CourseBackground) {
  if (bg.bgType === "color" && bg.bgColor) return { bgcolor: bg.bgColor };
  if (bg.bgType === "image" && bg.bgImage) {
    return {
      backgroundImage: `url(${bg.bgImage})`,
      backgroundSize: "cover",
      backgroundPosition: "center",
      backgroundAttachment: "fixed",
    };
  }
  return {};
}
```

- [ ] **Step 3: Gọt `courseDefaultsFromOwner` và `normalizeCourseSettings`**

```ts
export function courseDefaultsFromOwner(owner: CourseSettings): CourseSettings {
  return {
    fontScale: owner.fontScale,
    contentWidth: owner.contentWidth,
    focusMode: DEFAULT_COURSE_SETTINGS.focusMode,
    hideWidgets: DEFAULT_COURSE_SETTINGS.hideWidgets,
  };
}
```

Trong `normalizeCourseSettings`: xóa 3 dòng `bgType`/`bgColor`/`bgImage` khỏi cả tham số `row` lẫn object trả về.

- [ ] **Step 4: `src/lib/owner-transfer.ts` — bỏ bg khỏi `appearance`**

```ts
const appearance = {
  fontScale: look.fontScale,
  contentWidth: look.contentWidth,
};
```

- [ ] **Step 5: `src/lib/validation.ts` — thêm bg vào `courseCreateShape`** (ngay dưới `accentKey`):

```ts
  // Player content background (D-152 umbrella). Course-level since 2026-07-28:
  // owner-only in the PATCH route, and setting a non-"none" type is plan-gated
  // (customize_appearance). "none" always clears for free.
  bgType: z.enum(["none", "color", "image"]).optional(),
  bgColor: z.string().trim().max(64).nullable().optional(),
  bgImage: z.string().trim().url().nullable().optional(),
```

- [ ] **Step 6: `src/lib/validation.ts` — bỏ 3 dòng bg khỏi `courseSettingSchema`**, còn:

```ts
export const courseSettingSchema = z.object({
  fontScale: z.number().int().min(80).max(160).optional(),
  contentWidth: z.enum(["narrow", "comfortable", "wide"]).optional(),
  focusMode: z.boolean().optional(),
  hideWidgets: z.boolean().optional(),
});
```

- [ ] **Step 7: Kiểm tra biên dịch của riêng lớp lib**

Run: `npx tsc --noEmit -p tsconfig.json 2>&1 | head -40`
Expected: chỉ còn lỗi ở các file **chưa** sửa (PlayerShell, CourseSettingsDialog, route settings, các file test) — đó là danh sách việc của Task 3–6. Không có lỗi trong `course-settings.ts`, `owner-transfer.ts`, `validation.ts`.

- [ ] **Step 8: Commit**

```bash
git add src/lib/course-settings.ts src/lib/owner-transfer.ts src/lib/validation.ts
git commit -m "refactor(course): tach nen noi dung khoi CourseSettings"
```

---

### Task 3: API

**Files:**

- Modify: `src/app/api/courses/[id]/route.ts:44-115`
- Modify: `src/app/api/courses/[id]/settings/route.ts:34-84`

**Interfaces:**

- Consumes: `courseUpdateSchema` với 3 field bg (Task 2).
- Produces: `PATCH /api/courses/[id]` chấp nhận + gác bg; `PUT /api/courses/[id]/settings` không còn field bị gate.

- [ ] **Step 1: `route.ts` — thêm 3 cột vào `select` của `existing`**

```ts
      select: {
        ownerId: true,
        visibility: true,
        accentKey: true,
        bgType: true,
        bgColor: true,
        bgImage: true,
        seriesId: true,
        seriesOrder: true,
        owner: { select: { tier: true, tierExpiresAt: true } },
      },
```

- [ ] **Step 2: Thêm `changingBg` vào khối owner-only**

Ngay sau dòng `const changingAccent = …`:

```ts
// The content background is course branding just like the accent — the owner
// sets the look every learner sees, so a co-teacher must not change it.
const changingBg =
  (data.bgType !== undefined && data.bgType !== existing.bgType) ||
  (data.bgColor !== undefined && (data.bgColor ?? null) !== existing.bgColor) ||
  (data.bgImage !== undefined && (data.bgImage ?? null) !== existing.bgImage);
```

và đưa vào điều kiện owner-only:

```ts
if (changingVisibility || changingAccent || changingBg || changingSeries) {
  await requirePermission(req, "update", "course", { courseId: id, requireOwner: true });
}
```

- [ ] **Step 3: Gate `customize_appearance` khi BẬT nền**

Ngay dưới khối gate accent hiện có:

```ts
// Gate TURNING ON a content background (customize_appearance, same umbrella
// as the accent — D-152). Going back to "none" is never gated, so an owner
// whose plan lapsed can always switch it off.
const turningOnBg = changingBg && (data.bgType ?? existing.bgType) !== "none";
if (turningOnBg) {
  await requireFeature(req, FEATURES.CUSTOMIZE_APPEARANCE);
}
```

- [ ] **Step 4: `settings/route.ts` — bỏ gate + truy vấn owner khỏi PUT**

Xóa nguyên khối `if ((data.bgType && …)) { … requireFeatureForTier … }` và thu gọn truy vấn `course` còn:

```ts
const course = await prisma.course.findUnique({
  where: { id: courseId },
  select: { id: true, ownerId: true },
});
if (!course) return jsonError(404, "Course not found");
```

Xóa các import không còn dùng: `FEATURES`, `requireFeatureForTier`, `effectiveTier`. Cập nhật comment đầu file cho khớp (không còn field nào bị gate ở đây).

- [ ] **Step 5: Kiểm chứng bằng suite hẹp của chính hai route đó**

Run: `npx vitest run src/app/api/courses/\[id\]/route.test.ts src/app/api/courses/\[id\]/settings/route.test.ts 2>&1 | tail -40`
Expected: các test cũ về gate nền trong `settings/route.test.ts` ĐỎ (chúng khẳng định hành vi vừa bị bỏ). Ghi lại tên test đỏ — Task 6 sẽ chuyển chúng sang `route.test.ts`. Đây là ngoại lệ hợp lệ với pause test: chỉ chạy đúng suite của file vừa sửa để lấy bằng chứng, không chạy toàn bộ.

- [ ] **Step 6: Commit**

```bash
git add "src/app/api/courses/[id]/route.ts" "src/app/api/courses/[id]/settings/route.ts"
git commit -m "feat(api): nen noi dung do chu khoa dat qua PATCH /api/courses/[id]"
```

---

### Task 4: Player

**Files:**

- Modify: `src/utils/get-course-player.ts:65-95, 265-285`
- Modify: `src/app/courses/components/player-chrome.ts`
- Modify: `src/app/courses/components/PlayerShell.tsx:30-125, 210-225`
- Modify: `src/app/courses/components/CourseSettingsDialog.tsx`
- Modify: `src/app/courses/[slug]/learn/page.tsx:104-122`

**Interfaces:**

- Consumes: `CourseBackground`, `courseBackgroundSx`, `normalizeCourseBackground` (Task 2).
- Produces: `PlayerShell` prop `courseBg: CourseBackground`; `PlayerChrome` không còn `canCustomizeBg`; `CourseSettingsDialog` không còn prop nào ngoài `open`/`onClose`.

- [ ] **Step 1: `get-course-player.ts` — thêm bg vào type + object trả về**

Trong `CoursePlayerData["course"]`, dưới `accentKey`:

```ts
/** Teacher-chosen content background (course-level since 2026-07-28). */
bgType: string;
bgColor: string | null;
bgImage: string | null;
```

Trong object trả về, dưới `accentKey: course.accentKey,`:

```ts
      bgType: course.bgType,
      bgColor: course.bgColor,
      bgImage: course.bgImage,
```

(Truy vấn dùng `include`, nên các cột đã có sẵn trên `course` — không cần đổi query.)

- [ ] **Step 2: `player-chrome.ts` — bỏ `canCustomizeBg`**

Xóa `canCustomizeBg: boolean;` khỏi `PlayerChrome`, xóa dòng `const canCustomizeBg = …`, và trả về `{ skinId, initialSettings, resetDefaults }`. **Giữ nguyên** `ownerThemeCanUse` (skin D-181 vẫn cần). Sửa doc-comment bỏ gạch đầu dòng nói về gate nền.

- [ ] **Step 3: `PlayerShell.tsx` — thay `canCustomizeBg` bằng `courseBg`**

Prop ngoài:

```ts
  courseBg = DEFAULT_COURSE_BACKGROUND,
```

```ts
  /** Course-level content background set by the owner (plan-gated, D-152). */
  courseBg?: CourseBackground;
```

Truyền xuống `<Chrome … courseBg={courseBg} />` thay cho `canCustomizeBg`; đổi prop tương ứng trong signature của `Chrome` thành `courseBg: CourseBackground`.

Thay khối `groundSx`:

```ts
// The owner's custom content background (D-152) grounds the WHOLE player body
// — behind the rail, the lesson card AND the notes rail (D-243). The three
// cards stay paper and float on top.
const groundSx = courseBackgroundSx(courseBg);
```

Xóa `canCustomizeBg={canCustomizeBg}` ở chỗ render `CourseSettingsDialog` (dòng ~494).

Import: thêm `courseBackgroundSx`, `type CourseBackground`, `DEFAULT_COURSE_BACKGROUND` từ `@/lib/course-settings`.

- [ ] **Step 4: `CourseSettingsDialog.tsx` — xóa khối nền**

Xóa: prop `canCustomizeBg` (cả signature lẫn doc-comment), `buildSwatches` + import `BrandRamps`, `useBrand`, `PaletteIcon`, `ImagePickerDialog`, state `picker`, ref `colorInputRef`, cả hai `{canCustomizeBg ? … }` (Divider + Box nền), và `<ImagePickerDialog …/>` ở cuối. Bỏ các import MUI không còn dùng (`IconButton`, `Tooltip`). Đổi doc-comment đầu component thành: `/** Per-learner reading settings — language, type size, layout. */`

- [ ] **Step 5: `learn/page.tsx` — nối dây**

```ts
const { skinId, initialSettings, resetDefaults } = await resolvePlayerChrome(
  data.course.id,
  data.course.ownerId,
  user,
);
```

và trong `<PlayerShell>` thay `canCustomizeBg={canCustomizeBg}` bằng:

```tsx
        courseBg={{
          bgType: data.course.bgType as "none" | "color" | "image",
          bgColor: data.course.bgColor,
          bgImage: data.course.bgImage,
        }}
```

Sửa comment ở trên cho khớp (bỏ chữ "background-customization gate").

- [ ] **Step 6: Kiểm chứng biên dịch**

Run: `npx tsc --noEmit 2>&1 | grep -v "\.test\." | head -30`
Expected: không còn lỗi ở file nguồn (lỗi còn lại chỉ nằm trong `*.test.*`, sẽ xử ở Task 6).

- [ ] **Step 7: Commit**

```bash
git add src/utils/get-course-player.ts src/app/courses
git commit -m "feat(player): doc nen noi dung tu khoa hoc, bo o nen khoi cai dat hoc vien"
```

---

### Task 5: UI giáo viên

**Files:**

- Create: `src/app/teach/components/CourseBackgroundPicker.tsx`
- Modify: `src/app/teach/components/CourseEditor.tsx:229-245, 271-290, 292-314, 341-364, 1102-1111`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Interfaces:**

- Consumes: `CourseBackground` (Task 2), `useFeature`, `ModernPremiumFeature`, `ImagePickerDialog`.
- Produces: `CourseBackgroundPicker({ value: CourseBackground, onChange: (v: CourseBackground) => void })`.

- [ ] **Step 1: i18n — thêm nhánh `teach.background`** vào `vi.ts` (trong object `teach`, cạnh `course`/`fields`):

```ts
    background: {
      label: "Màu nền nội dung",
      none: "Không có",
      color: "Dùng màu",
      image: "Hình ảnh",
      pickColor: "Chọn màu",
      chooseImage: "Chọn ảnh",
      changeImage: "Đổi ảnh",
    },
```

và `en.ts`:

```ts
    background: {
      label: "Content background",
      none: "None",
      color: "Color",
      image: "Image",
      pickColor: "Pick a color",
      chooseImage: "Choose image",
      changeImage: "Change image",
    },
```

Thêm tip vào `teach.fields.tips` — `vi.ts`: `background: "Màu hoặc ảnh nền phía sau nội dung bài học. Học viên nhìn thấy đúng nền bạn đặt."`; `en.ts`: `background: "The color or image behind your lesson content. Every learner sees exactly what you set here."`

Xóa 7 key đã chuyển đi khỏi `courses.settings` ở cả hai file: `background`, `bgNone`, `bgColor`, `pickColor`, `bgImage`, `chooseImage`, `changeImage`.

- [ ] **Step 2: Tạo `CourseBackgroundPicker.tsx`**

```tsx
"use client";

import {
  Box,
  Button,
  IconButton,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
} from "@mui/material";
import { useRef, useState } from "react";
import { PaletteIcon } from "@/components/icons";
import ImagePickerDialog from "@/components/Media/ImagePickerDialog";
import ModernPremiumFeature from "@/components/ModernPremiumFeature";
import { FEATURES } from "@/configs/features";
import { useEntitlements, useFeature } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useBrand } from "@/brands/BrandContext";
import type { BrandRamps } from "@/brands/types";
import type { CourseBackground } from "@/lib/course-settings";

// Curated background swatches drawn from the active brand's 50-tints so they
// stay on-identity (real hex — the pick is persisted on the course).
function buildSwatches(ramps: BrandRamps): string[] {
  return [
    ramps.neutral[50],
    ramps.premium[50],
    ramps.primary[50],
    ramps.info[50],
    ramps.accent[50],
    ramps.neutral[0],
    ramps.neutral[900],
  ];
}

/**
 * The course's content background (none / color / image), set by the OWNER and
 * seen by every learner. Gated by customize_appearance on the actor's plan —
 * which is the owner's, since the route is owner-only. Server enforcement lives
 * in PATCH /api/courses/[id].
 */
export default function CourseBackgroundPicker({
  value,
  onChange,
}: {
  value: CourseBackground;
  onChange: (v: CourseBackground) => void;
}) {
  const { t } = useTranslation();
  const { allowed } = useFeature(FEATURES.CUSTOMIZE_APPEARANCE);
  const { openUpgrade } = useEntitlements();
  const { ramps } = useBrand();
  const SWATCHES = buildSwatches(ramps);
  const [picker, setPicker] = useState(false);
  const colorInputRef = useRef<HTMLInputElement | null>(null);

  // Turning the background ON is gated; switching back to "none" never is, so a
  // lapsed plan can always be cleared.
  const guard = (fn: () => void) => {
    if (!allowed) {
      openUpgrade(FEATURES.CUSTOMIZE_APPEARANCE);
      return;
    }
    fn();
  };

  return (
    <Stack spacing={1.5}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
        <ModernPremiumFeature
          allowed={allowed}
          icon={<PaletteIcon size={20} sx={{ color: "text.secondary" }} />}
        />
        <ToggleButtonGroup
          exclusive
          size="small"
          value={value.bgType}
          onChange={(_, v) => {
            if (!v || v === value.bgType) return;
            if (v === "none") {
              onChange({ ...value, bgType: "none" });
              return;
            }
            guard(() => {
              if (v === "color")
                onChange({ ...value, bgType: "color", bgColor: value.bgColor ?? SWATCHES[0] });
              else if (value.bgImage) onChange({ ...value, bgType: "image" });
              else setPicker(true);
            });
          }}
          sx={{ "& .MuiToggleButton-root": { textTransform: "none", py: 0.75, px: 1.5 } }}
        >
          <ToggleButton value="none">{t("teach.background.none")}</ToggleButton>
          <ToggleButton value="color">{t("teach.background.color")}</ToggleButton>
          <ToggleButton value="image">{t("teach.background.image")}</ToggleButton>
        </ToggleButtonGroup>
      </Stack>

      {value.bgType === "color" ? (
        <Stack direction="row" sx={{ alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          <Tooltip title={t("teach.background.pickColor")}>
            <IconButton
              onClick={() => guard(() => colorInputRef.current?.click())}
              sx={{
                width: 40,
                height: 40,
                borderRadius: "10px",
                border: "1px solid",
                borderColor: "divider",
                color: "primary.main",
              }}
            >
              <PaletteIcon size={20} />
            </IconButton>
          </Tooltip>
          <Box
            component="input"
            ref={colorInputRef}
            type="color"
            value={value.bgColor ?? ramps.neutral[0]}
            onChange={(e) =>
              onChange({ ...value, bgType: "color", bgColor: (e.target as HTMLInputElement).value })
            }
            sx={{ position: "absolute", width: 0, height: 0, opacity: 0, p: 0, border: 0 }}
          />
          <Box
            sx={{
              width: 28,
              height: 28,
              borderRadius: "8px",
              bgcolor: value.bgColor ?? "transparent",
              border: "2px solid",
              borderColor: "primary.main",
            }}
          />
          {SWATCHES.map((c) => (
            <Box
              key={c}
              role="button"
              aria-label={c}
              onClick={() => guard(() => onChange({ ...value, bgType: "color", bgColor: c }))}
              sx={{
                width: 28,
                height: 28,
                borderRadius: "8px",
                bgcolor: c,
                cursor: "pointer",
                border: "2px solid",
                borderColor: value.bgColor === c ? "primary.main" : "divider",
              }}
            />
          ))}
        </Stack>
      ) : null}

      {value.bgType === "image" ? (
        <Stack direction="row" sx={{ alignItems: "center", gap: 1.5 }}>
          {value.bgImage ? (
            <Box
              component="img"
              src={value.bgImage}
              alt=""
              sx={{
                width: 72,
                height: 48,
                objectFit: "cover",
                borderRadius: "8px",
                border: "1px solid",
                borderColor: "divider",
              }}
            />
          ) : null}
          <Button variant="outlined" size="small" onClick={() => guard(() => setPicker(true))}>
            {value.bgImage ? t("teach.background.changeImage") : t("teach.background.chooseImage")}
          </Button>
        </Stack>
      ) : null}

      <ImagePickerDialog
        open={picker}
        onClose={() => setPicker(false)}
        confirmLabel={t("teach.background.chooseImage")}
        onSelect={(img) => onChange({ ...value, bgType: "image", bgImage: img.url })}
      />
    </Stack>
  );
}
```

- [ ] **Step 3: `CourseEditor.tsx` — khai 3 field ở CẢ BỐN chỗ**

`useState` khởi tạo (dưới `accentKey`):

```ts
    bgType: (course.bgType ?? "none") as CourseBackground["bgType"],
    bgColor: course.bgColor ?? null,
    bgImage: course.bgImage ?? null,
```

`useEffect` rebase sau save: cùng ba dòng đó, đặt dưới `accentKey`.

`getChangedFields()` (thiếu chỗ này thì nút "Lưu chi tiết" KHÔNG BAO GIỜ sáng):

```ts
if (
  meta.bgType !== (course.bgType ?? "none") ||
  meta.bgColor !== (course.bgColor ?? null) ||
  meta.bgImage !== (course.bgImage ?? null)
) {
  changes.push("background");
}
```

`saveMeta()` payload, dưới `accentKey: meta.accentKey,`:

```ts
        bgType: meta.bgType,
        bgColor: meta.bgColor,
        bgImage: meta.bgImage,
```

Import: `import type { CourseBackground } from "@/lib/course-settings";` và `import CourseBackgroundPicker from "./CourseBackgroundPicker";`

- [ ] **Step 4: `CourseEditor.tsx` — render trong `DrawerSection` giao diện**

Ngay dưới `</Box>` của accent picker, trước `</DrawerSection>`:

```tsx
{
  isOwner ? (
    <Box sx={{ mt: 2.5 }}>
      <FieldLabel label={t("teach.background.label")} hint={t("teach.fields.tips.background")} />
      <Box
        sx={
          meta.bgType !== (course.bgType ?? "none") ||
          meta.bgColor !== (course.bgColor ?? null) ||
          meta.bgImage !== (course.bgImage ?? null)
            ? dirtyContainerSx
            : undefined
        }
      >
        <CourseBackgroundPicker
          value={{ bgType: meta.bgType, bgColor: meta.bgColor, bgImage: meta.bgImage }}
          onChange={(v) => setMeta((m) => ({ ...m, ...v }))}
        />
      </Box>
    </Box>
  ) : null;
}
```

- [ ] **Step 5: Kiểm chứng biên dịch + lint**

Run: `npx tsc --noEmit 2>&1 | grep -v "\.test\." | head -30 && npx eslint src/app/teach/components/CourseBackgroundPicker.tsx src/app/teach/components/CourseEditor.tsx`
Expected: không lỗi.

- [ ] **Step 6: Commit**

```bash
git add src/app/teach/components/CourseBackgroundPicker.tsx src/app/teach/components/CourseEditor.tsx src/i18n
git commit -m "feat(teach): o chon nen noi dung trong cai dat khoa hoc"
```

---

### Task 6: Sửa test hiện có cho khớp

**Files:**

- Modify: `src/lib/course-settings.test.ts`, `src/lib/validation.test.ts`, `src/lib/owner-transfer.test.ts`
- Modify: `src/app/api/courses/[id]/settings/route.test.ts`, `src/app/api/courses/[id]/route.test.ts`
- Modify: `src/app/courses/components/CourseSettingsDialog.test.tsx`, `src/app/courses/components/PlayerShell*.test.tsx`, `src/app/courses/components/LessonPane.branches.test.tsx`
- Modify: `src/app/teach/components/CourseEditor*.test.tsx` (nếu đỏ)

Không viết test MỚI cho tính năng (pause D-245). Việc ở đây chỉ là làm test cũ khớp hình dạng dữ liệu mới; test nào khẳng định hành vi đã bị bỏ có chủ ý thì **chuyển** sang chỗ mới, không xóa.

- [ ] **Step 1: Liệt kê chính xác test đỏ**

Run: `npx vitest run src/lib/course-settings.test.ts src/lib/validation.test.ts src/lib/owner-transfer.test.ts "src/app/api/courses/[id]" src/app/courses/components src/app/teach/components/CourseEditor.test.tsx 2>&1 | tail -60`
Expected: một danh sách file/test đỏ. Chép lại — đó là phạm vi Task này, không mở rộng thêm.

- [ ] **Step 2: Bỏ 3 field bg khỏi mọi fixture `CourseSettings`**

Trong `course-settings.test.ts`, `PlayerShell*.test.tsx`, `LessonPane.branches.test.tsx`, `CourseSettingsDialog.test.tsx`: xóa `bgType`/`bgColor`/`bgImage` khỏi object settings giả, xóa prop `canCustomizeBg`.

- [ ] **Step 3: Chuyển test nền của player sang prop `courseBg`**

Test nào từng khẳng định "settings.bgType = color ⇒ ground có bgcolor" thì đổi sang truyền `courseBg={{ bgType: "color", bgColor: "#abc", bgImage: null }}` cho `PlayerShell` và giữ nguyên assert về nền.

- [ ] **Step 4: Chuyển test gate từ `settings/route.test.ts` sang `route.test.ts`**

Test cũ ("PUT settings 403 khi chủ khóa free đặt bgType=color") chuyển thành test trên `PATCH /api/courses/[id]`: chủ khóa gói free gửi `{ bgType: "color", bgColor: "#fff" }` ⇒ 403; gửi `{ bgType: "none" }` ⇒ 200. Bổ sung nhánh trợ giảng: co-teacher ACCEPTED đổi bg ⇒ 403 (owner-only) — bắt buộc theo chuẩn test-theo-role D-213 vì đây là nhánh rẽ theo vai trò.

- [ ] **Step 5: Chạy lại đúng các suite đó**

Run: lặp lại lệnh ở Step 1.
Expected: tất cả XANH.

- [ ] **Step 6: Commit**

```bash
git add src
git commit -m "test: cap nhat test cho nen noi dung cap khoa hoc"
```

---

### Task 7: Cổng chất lượng + tài liệu

**Files:**

- Modify: `docs/changelogs.html` (đuôi mảng `DECISIONS[]`)
- Modify: `CLAUDE.md` (đoạn mô tả `customize_appearance`)
- Modify: `…/memory/MEMORY.md` + một file memory

- [ ] **Step 1: Build + lint**

Run: `npm run build && npm run lint`
Expected: cả hai xanh. Nếu build đỏ vì `.next/dev/types` cũ tham chiếu route đã bỏ, xóa `.next` rồi build lại.

- [ ] **Step 2: Rà tay trên dev** (`npm run dev`)

1. Vào `/teach/courses/<id>` → mở "Cài đặt" → mục "Tùy chỉnh giao diện" phải có ô "Màu nền nội dung" dưới "Màu sắc chủ đạo".
2. Đổi sang "Dùng màu", chọn một swatch → nút "Lưu chi tiết" phải **sáng lên** (đây là bẫy `getChangedFields`) → Lưu.
3. Mở `/courses/<slug>/learn` → nền player đúng màu vừa chọn.
4. Mở dialog cài đặt (bánh răng) trong player → **không còn** mục "Màu nền nội dung"; cỡ chữ/độ rộng vẫn chạy.
5. Bấm "Thiết lập lại" trong dialog đó → nền **không** bị mất.

- [ ] **Step 3: Thêm entry Decision Log**

`Edit` đuôi `];` của mảng `DECISIONS[]` trong `docs/changelogs.html`, thêm một object với `id` kế tiếp (đọc ~20 dòng cuối để lấy số), nội dung: nền nội dung chuyển từ `CourseSetting` (theo học viên) sang `Course` (theo khóa học), owner-only, gate `customize_appearance` theo actor vì actor luôn là chủ khóa; học viên chỉ còn cài đặt phục vụ việc học; ghi rõ đây là chỉnh phần "chỗ chỉnh" của D-152 chứ không đảo nguyên tắc gate.

- [ ] **Step 4: Sửa CLAUDE.md**

Đoạn `customize_appearance` đang ghi gate ở `PUT /api/courses/[id]/settings` — sửa thành `PATCH /api/courses/[id]` (cùng chỗ với accent), và ghi nền là cột trên `Course`, owner-only.

- [ ] **Step 5: MEMORY.md**

Thêm một file memory cho epic này + một dòng chỉ mục, ghi các bẫy: 4 chỗ phải khai field trong `CourseEditor`, và việc accent/bg đều owner-only.

- [ ] **Step 6: Commit**

```bash
git add docs CLAUDE.md
git commit -m "docs: ghi nhan nen noi dung thuoc ve khoa hoc"
```

## Self-Review

- **Phủ spec:** mô hình dữ liệu + migration → Task 1; lớp lib + owner-transfer + zod → Task 2; quyền & gate → Task 3; player + dialog học viên → Task 4; UI giáo viên + i18n → Task 5; test → Task 6; build/lint + Decision Log + CLAUDE.md → Task 7. Không mục nào của spec thiếu task.
- **Placeholder:** không có TBD/TODO; mọi bước code đều có khối code thật.
- **Nhất quán kiểu:** `CourseBackground` định nghĩa ở Task 2 và dùng nguyên tên đó ở Task 4 (`PlayerShell.courseBg`) và Task 5 (`CourseBackgroundPicker.value`). `courseBackgroundSx` chỉ định nghĩa một lần (Task 2), dùng ở Task 4.
