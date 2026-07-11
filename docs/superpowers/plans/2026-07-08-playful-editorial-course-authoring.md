# Course-Authoring Recompose (Playful-Editorial, Teacher Studio surface 1) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Recompose the `/teach` course-authoring surface (dashboard + `CourseEditor` shell + module tree + `LessonEditor` shell) into the Playful-Editorial language, preserving all data, behaviour, RBAC and i18n.

**Architecture:** Restyle in place using the shipped Foundation-C primitives (`ModernButton`/`ModernChip`/`ModernEmptyState`/`LessonTypeIcon`) + the custom `@/components/icons` set. First add the missing icons, then roll out surface-by-surface in owner-checkpointed batches. No new routes, no schema, no API changes.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 + Emotion, TypeScript, Vitest + React Testing Library. Icons are React components on `IconBase` (24×24, stroke 2, `currentColor`).

## Global Constraints

- **Palette unchanged** — pull colours from `theme.palette.*` / brand tokens; never hardcode hex.
- **Radii from tokens** — `src/styles/brand.config.ts` `radius` (`xs 8 / sm 12 / md 18 / lg 24 / xl 34 / pill`); import via `tokens.radius.*` from `@/styles/color` where a raw value is needed.
- **i18n rule** — every user-facing string goes through a key in **both** `src/i18n/messages/vi.ts` (canonical) and `en.ts` (mirror). No hardcoded literals. Data values (titles, slugs, counts) are not translated.
- **Coexistence rule** — in every in-scope file, MUI icons → custom `@/components/icons`; MUI `Button` → `ModernButton`; MUI `Chip` → `ModernChip`. Out-of-scope files keep their MUI icons.
- **Motion** — all delight (hover lift, arrow-slide, tilt, hover-reveal) gated by `prefers-reduced-motion`; reuse the existing `useReducedMotion` hook / CSS media query. Hover-reveal controls stay keyboard-reachable via `:focus-within`.
- **Green bars** — `npm run lint`, `npm run build`, and the full Vitest suite (currently **1122** tests) stay green at every commit.
- **Light-only** — no dark-mode styles (`theme.applyStyles("dark", …)` forbidden, D-157).
- **Owner checkpoint** after each batch (A → B → C → D); the owner eyeballs the live app before the next batch. Batches B–D are expanded in this doc **after** the preceding checkpoint (batch+checkpoint agreement, D-162/D-163).

**Spec:** `docs/superpowers/specs/2026-07-08-playful-editorial-course-authoring-design.md` · **Decision Log:** D-163.

---

## File Structure

**Batch A — new icons + dashboard**

- Create: `src/components/icons/SearchIcon.tsx`, `EyeIcon.tsx`, `TrashIcon.tsx`, `GearIcon.tsx`, `ExternalLinkIcon.tsx`, `ChartBarIcon.tsx`, `GripIcon.tsx`, `PlusIcon.tsx`, `FolderIcon.tsx`, `PublishIcon.tsx`, `RestoreIcon.tsx` (11 icons).
- Modify: `src/components/icons/index.ts` (barrel), `src/components/icons/types.ts` (`IconName` union), `src/components/icons/icons.test.tsx` (add `BATCH_D`, bump count assertion 27→38).
- Modify: `src/app/teach/components/CreateCourseButton.tsx`, `TeachCourseCard.tsx`, `TeachNav.tsx`, `src/app/teach/page.tsx`.
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts` (new eyebrow keys).

**Batch B — editor shell** (expanded after A checkpoint): `src/app/teach/components/CourseEditor.tsx` (masthead + action bar + summary/readiness, lines ~485–702).

**Batch C — module tree** (expanded after B checkpoint): `CourseEditor.tsx` internals `SortableModuleCard`/`SortableSection`/`SortableLessonRow`/`lessonRow`/`OnboardingEmpty`/`DragHandle`/`BuilderAside` (lines ~135–182, 447–483, 1511–2135).

**Batch D — lesson editor shell** (expanded after C checkpoint): `src/app/teach/components/LessonEditor.tsx` (header/meta/save chrome only).

---

## Batch A — New icons + Dashboard

### Task A1: Add the 11 new icons

**Files:**

- Create: `src/components/icons/{Search,Eye,Trash,Gear,ExternalLink,ChartBar,Grip,Plus,Folder,Publish,Restore}Icon.tsx`
- Modify: `src/components/icons/index.ts`, `src/components/icons/types.ts`
- Test: `src/components/icons/icons.test.tsx`

**Interfaces:**

- Consumes: `IconBase` (default export from `./IconBase`), `IconProps` (from `./types`).
- Produces: 11 named exports from `@/components/icons`: `SearchIcon`, `EyeIcon`, `TrashIcon`, `GearIcon`, `ExternalLinkIcon`, `ChartBarIcon`, `GripIcon`, `PlusIcon`, `FolderIcon`, `PublishIcon`, `RestoreIcon` — each `(props: IconProps) => JSX.Element`.

- [ ] **Step 1: Write the failing test** — append to `src/components/icons/icons.test.tsx`:

```tsx
import SearchIcon from "./SearchIcon";
import EyeIcon from "./EyeIcon";
import TrashIcon from "./TrashIcon";
import GearIcon from "./GearIcon";
import ExternalLinkIcon from "./ExternalLinkIcon";
import ChartBarIcon from "./ChartBarIcon";
import GripIcon from "./GripIcon";
import PlusIcon from "./PlusIcon";
import FolderIcon from "./FolderIcon";
import PublishIcon from "./PublishIcon";
import RestoreIcon from "./RestoreIcon";

const BATCH_D: Array<[string, IconComp, string]> = [
  ["search", SearchIcon, "m21 21-4-4"],
  ["eye", EyeIcon, "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"],
  ["trash", TrashIcon, "M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"],
  ["gear", GearIcon, "M19 12a7 7 0 0 0-.1-1.2"],
  ["external-link", ExternalLinkIcon, "M14 4h6v6"],
  ["chart-bar", ChartBarIcon, "M8 19v-6M12 19V8M16 19v-9"],
  ["grip", GripIcon, 'cx="9" cy="6"'],
  ["plus", PlusIcon, "M12 5v14M5 12h14"],
  [
    "folder",
    FolderIcon,
    "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z",
  ],
  ["publish", PublishIcon, "M12 3v12M8 7l4-4 4 4"],
  ["restore", RestoreIcon, "M4 12a8 8 0 1 1 2.3 5.6"],
];

describe("icon batch D (course authoring)", () => {
  it.each(BATCH_D)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("brings the icon set to 38 across four batches", () => {
    expect(BATCH_A.length + BATCH_B.length + BATCH_C.length + BATCH_D.length).toBe(38);
  });
});
```

Also update the existing assertion in `describe("icon batch C")` — change `.toBe(27)` to `.toBe(27)` remains valid (it only sums A+B+C). Leave it; the new count lives in Batch D's assertion.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/icons/icons.test.tsx`
Expected: FAIL — cannot resolve `./SearchIcon` (module not found).

- [ ] **Step 3: Create the 11 icon components** — each file follows the `StackIcon` pattern exactly (paths lifted verbatim from the approved mockup so the shipped icons match it):

`SearchIcon.tsx`:

```tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function SearchIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4-4" />
    </IconBase>
  );
}
```

`EyeIcon.tsx`:

```tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function EyeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </IconBase>
  );
}
```

`TrashIcon.tsx`:

```tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function TrashIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" />
    </IconBase>
  );
}
```

`GearIcon.tsx`:

```tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function GearIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L16 3H8l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 3 12l-.1 1.2-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L8 21h8l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.07-.4.1-.8.1-1.2Z" />
    </IconBase>
  );
}
```

`ExternalLinkIcon.tsx`:

```tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ExternalLinkIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M14 4h6v6M20 4l-8 8M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" />
    </IconBase>
  );
}
```

`ChartBarIcon.tsx`:

```tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ChartBarIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 19V5M4 19h16M8 19v-6M12 19V8M16 19v-9M20 19v-4" />
    </IconBase>
  );
}
```

`GripIcon.tsx` (six dots; small filled circles read as a drag handle):

```tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function GripIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="9" cy="6" r="1.3" />
      <circle cx="15" cy="6" r="1.3" />
      <circle cx="9" cy="12" r="1.3" />
      <circle cx="15" cy="12" r="1.3" />
      <circle cx="9" cy="18" r="1.3" />
      <circle cx="15" cy="18" r="1.3" />
    </IconBase>
  );
}
```

`PlusIcon.tsx`:

```tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function PlusIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 5v14M5 12h14" />
    </IconBase>
  );
}
```

`FolderIcon.tsx`:

```tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function FolderIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
    </IconBase>
  );
}
```

`PublishIcon.tsx` (up-arrow into a tray):

```tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function PublishIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3v12M8 7l4-4 4 4M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" />
    </IconBase>
  );
}
```

`RestoreIcon.tsx` (counter-clockwise restore arrow):

```tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function RestoreIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 12a8 8 0 1 1 2.3 5.6" />
      <path d="M4 20v-4h4" />
    </IconBase>
  );
}
```

- [ ] **Step 4: Export the 11 icons** — append to `src/components/icons/index.ts`:

```ts
export { default as SearchIcon } from "./SearchIcon";
export { default as EyeIcon } from "./EyeIcon";
export { default as TrashIcon } from "./TrashIcon";
export { default as GearIcon } from "./GearIcon";
export { default as ExternalLinkIcon } from "./ExternalLinkIcon";
export { default as ChartBarIcon } from "./ChartBarIcon";
export { default as GripIcon } from "./GripIcon";
export { default as PlusIcon } from "./PlusIcon";
export { default as FolderIcon } from "./FolderIcon";
export { default as PublishIcon } from "./PublishIcon";
export { default as RestoreIcon } from "./RestoreIcon";
```

And extend the `IconName` union in `src/components/icons/types.ts`:

```ts
  | "sparkle"
  | "search"
  | "eye"
  | "trash"
  | "gear"
  | "external-link"
  | "chart-bar"
  | "grip"
  | "plus"
  | "folder"
  | "publish"
  | "restore";
```

(Move the trailing `;` from after `"sparkle"` to after `"restore"`.)

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/components/icons/icons.test.tsx`
Expected: PASS (batch D renders; total = 38).

- [ ] **Step 6: Commit**

```bash
git add src/components/icons
git commit -m "feat(icons): 11 course-authoring line icons (D-163 Batch A)"
```

### Task A2: `CreateCourseButton` → `ModernButton` + `PlusIcon`

**Files:**

- Modify: `src/app/teach/components/CreateCourseButton.tsx`
- Test: `src/app/teach/components/CreateCourseButton.test.tsx` (create if absent)

**Interfaces:**

- Consumes: `ModernButton` (`@/components/ModernButton`), `PlusIcon` (`@/components/icons`).

- [ ] **Step 1: Read the current file** to preserve its click/navigation behaviour (it POSTs `/api/courses` or opens a dialog — keep that logic verbatim).

Run: `cat src/app/teach/components/CreateCourseButton.tsx`

- [ ] **Step 2: Write/adjust the test** — assert the button renders its label and fires its handler. Example (adapt selector to the real label key):

```tsx
import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import CreateCourseButton from "./CreateCourseButton";

describe("CreateCourseButton", () => {
  it("renders a create action the teacher can click", async () => {
    renderWithProviders(<CreateCourseButton />);
    const btn = screen.getByRole("button", { name: /tạo khoá học|create course/i });
    expect(btn).toBeInTheDocument();
    await userEvent.click(btn); // should not throw
  });
});
```

- [ ] **Step 3: Run test to verify it fails (or passes trivially)** — Run: `npx vitest run src/app/teach/components/CreateCourseButton.test.tsx`. If the file already used a plain MUI `Button` with the same accessible name, the test passes now; that's fine — it guards behaviour through the swap.

- [ ] **Step 4: Swap the button** — replace the MUI `Button` + `Add` icon with `ModernButton` + `PlusIcon`, keeping all handlers/props:

```tsx
import ModernButton from "@/components/ModernButton";
import { PlusIcon } from "@/components/icons";
// …
<ModernButton buttonVariant="primary" startIcon={<PlusIcon size={18} />} onClick={handleCreate}>
  {t("teach.dashboard.create")}
</ModernButton>;
```

Remove the now-unused `@mui/icons-material` import and MUI `Button` import if nothing else uses them.

- [ ] **Step 5: Run test + lint** — Run: `npx vitest run src/app/teach/components/CreateCourseButton.test.tsx && npx eslint src/app/teach/components/CreateCourseButton.tsx`. Expected: PASS + no lint errors.

- [ ] **Step 6: Commit**

```bash
git add src/app/teach/components/CreateCourseButton.tsx src/app/teach/components/CreateCourseButton.test.tsx
git commit -m "feat(ui): CreateCourseButton uses ModernButton + PlusIcon (D-163 Batch A)"
```

### Task A3: `TeachCourseCard` restyle

**Files:**

- Modify: `src/app/teach/components/TeachCourseCard.tsx`
- Test: `src/app/teach/components/TeachCourseCard.test.tsx` (create)

**Interfaces:**

- Consumes: `ModernChip` (`tone`), `ModernButton`, custom icons `UsersIcon`/`StackIcon`/`EyeIcon`/`TrashIcon`/`BookOpenIcon`.

- [ ] **Step 1: Write the failing test** — guard the behaviour that must survive the restyle: visibility→tone mapping, co-teacher badge, and the delete-confirm flow.

```tsx
import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import TeachCourseCard from "./TeachCourseCard";

const base = {
  id: "c1",
  title: "Toán 10",
  slug: "toan-10",
  coverImage: null,
  updatedAt: new Date().toISOString(),
  students: 84,
  modules: 6,
  ownerId: "u1",
};

describe("TeachCourseCard", () => {
  it("shows the public visibility chip", () => {
    renderWithProviders(<TeachCourseCard course={{ ...base, visibility: "PUBLIC" }} />);
    expect(screen.getByText(/công khai|public/i)).toBeInTheDocument();
  });

  it("opens the delete confirm dialog from the trash action", async () => {
    renderWithProviders(<TeachCourseCard course={{ ...base, visibility: "DRAFT" }} />);
    await userEvent.click(screen.getByRole("button", { name: /xoá|delete/i }));
    expect(screen.getByText(/xoá khoá học|delete this course/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify current state** — Run: `npx vitest run src/app/teach/components/TeachCourseCard.test.tsx`. Expected: PASS today (behaviour exists) — these are regression guards for the swap.

- [ ] **Step 3: Apply the restyle** — change imports and JSX (keep every handler, prop, `isOwner`/`vis` logic, and the `ModernDialog` flow):

Imports — drop `DeleteOutlined, GroupsOutlined, MenuBookOutlined, SchoolOutlined, VisibilityOutlined` and MUI `Chip`, `Button`; add:

```tsx
import { UsersIcon, StackIcon, EyeIcon, TrashIcon, BookOpenIcon } from "@/components/icons";
import ModernChip, { type ChipTone } from "@/components/ModernChip";
import ModernButton from "@/components/ModernButton";
```

Visibility map → tones:

```tsx
const vis: { tone: ChipTone; label: string } =
  course.visibility === "PUBLIC"
    ? { tone: "success", label: t("teach.visibility.public") }
    : course.visibility === "PRIVATE"
      ? { tone: "info", label: t("teach.visibility.private") }
      : { tone: "warning", label: t("teach.visibility.draft") };
```

Card wrapper radius → `tokens.radius.md` (add `import { tokens } from "@/styles/color";`), hover lift:

```tsx
<Card elevation={1} sx={{ borderRadius: `${tokens.radius.md}px`, transition: "transform .12s ease, box-shadow .12s ease",
  "@media (hover:hover)": { "&:hover": { transform: "translateY(-2px)", boxShadow: 4 } } }}>
```

Cover fallback icon: `<SchoolOutlined … />` → `<BookOpenIcon size={22} sx={{ opacity: 0.5 }} />`.
Meta icons: `<GroupsOutlined sx={{ fontSize: 15 }} />` → `<UsersIcon size={15} />`; `<MenuBookOutlined sx={{ fontSize: 15 }} />` → `<StackIcon size={15} />`.
Co-teacher badge: MUI `Chip color="secondary"` → `<ModernChip tone="son" label={t("teach.classroom.coTeachers.badge")} />`.
Visibility chip: `<Chip size="small" color={vis.color} … />` → `<ModernChip tone={vis.tone} label={vis.label} />`.
Preview `IconButton`: `<VisibilityOutlined fontSize="small" />` → `<EyeIcon size={18} />`.
Delete `IconButton`: `<DeleteOutlined fontSize="small" />` → `<TrashIcon size={18} />`.
Dialog footer `Button`s → `ModernButton` (`buttonVariant="ghost"` for cancel; keep the error-coloured delete via `sx` or a `son`/error treatment — cancel = ghost, confirm keeps MUI semantics through `ModernButton` with an error `sx`; simplest: cancel `ghost`, confirm `<ModernButton buttonVariant="son" onClick={onDelete}>`), preserving `disabled={busy}`.

- [ ] **Step 4: Run test + lint** — Run: `npx vitest run src/app/teach/components/TeachCourseCard.test.tsx && npx eslint src/app/teach/components/TeachCourseCard.tsx`. Expected: PASS + clean.

- [ ] **Step 5: Commit**

```bash
git add src/app/teach/components/TeachCourseCard.tsx src/app/teach/components/TeachCourseCard.test.tsx
git commit -m "feat(ui): TeachCourseCard restyle — ModernChip/ModernButton + custom icons (D-163 Batch A)"
```

### Task A4: Dashboard page restyle (`teach/page.tsx`)

**Files:**

- Modify: `src/app/teach/page.tsx`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts` (new eyebrow key)

**Interfaces:**

- Consumes: custom icons `BookIcon`/`UsersIcon`/`GlobeIcon`/`SearchIcon`; existing `StatStrip`/`Stat`, `PageHeader`, `ModernPagination`.

- [ ] **Step 1: Add the eyebrow i18n key** — in `src/i18n/messages/vi.ts` under the `teach.dashboard` group add `eyebrow: "Bảng điều khiển"`; mirror in `en.ts`: `eyebrow: "Dashboard"`. (Only add if the masthead eyebrow uses new copy; if `PageHeader` already renders an eyebrow slot, reuse it.)

- [ ] **Step 2: Write the failing test** — Run: `npx vitest run` is heavy; instead assert the i18n mirror by the existing catalog test if present (`npm run test` includes a locale-parity check). If a page test is impractical (server component), rely on the i18n parity test + build. Add nothing bespoke here beyond the key.

- [ ] **Step 3: Swap the StatStrip icons + search icon** — in `src/app/teach/page.tsx`:
  - Drop `GroupsOutlined, MenuBookOutlined, PublicOutlined, Search` from `@mui/icons-material`; add `import { BookIcon, UsersIcon, GlobeIcon, SearchIcon } from "@/components/icons";`.
  - `Stat icon`: `<MenuBookOutlined />` → `<BookIcon size={20} />`; `<GroupsOutlined />` → `<UsersIcon size={20} />`; `<PublicOutlined />` → `<GlobeIcon size={20} />` (palettes unchanged).
  - Search box: `<Search sx={{ fontSize: 20, … }} />` → `<SearchIcon size={20} />` inside a `Box` that sets `color: "text.secondary"`; bump `borderRadius: "10px"` → `` `${tokens.radius.sm}px` `` (add `tokens` import).
  - Optional eyebrow: pass the eyebrow text to `PageHeader` if it supports it, else prepend a `Typography` eyebrow (body font, uppercase, `letterSpacing`, `color: text.secondary`) above the title.

- [ ] **Step 4: Run lint + build** — Run: `npx eslint src/app/teach/page.tsx && npm run build`. Expected: clean + build succeeds (this is a server component — build is the real check).

- [ ] **Step 5: Commit**

```bash
git add src/app/teach/page.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(ui): teach dashboard — custom stat/search icons + eyebrow (D-163 Batch A)"
```

### Task A5: `TeachNav` verify

**Files:**

- Modify (only if needed): `src/app/teach/components/TeachNav.tsx`

- [ ] **Step 1:** `TeachNav` wraps the shared `SectionNav` with i18n labels and has **no icons and no MUI Button/Chip** — it needs no change for this batch. Confirm with: `grep -n "@mui/icons-material\|<Button\|<Chip" src/app/teach/components/TeachNav.tsx` → expect no matches. No commit if unchanged.

### Batch A gate

- [ ] Run the full suite: `npm run test` → all green (1122 + new tests).
- [ ] Run `npm run lint` and `npm run build` → green.
- [ ] **Owner checkpoint** — owner eyeballs `/teach` in the live app. On approval, expand Batch B below.

---

## Batch B — Editor shell (masthead · action bar · summary/readiness)

**Status: EXPANDED (post-A-checkpoint, 2026-07-08). Ready to execute.**

**Target file:** `src/app/teach/components/CourseEditor.tsx`, top-render region verified at **lines 470–702** (`visibilityChip` 470–483; masthead `Stack` 516–545; action `Stack` 546–629 incl. Publish at 619–628; `StatStrip` summary + readiness 638–702). Props: `CourseEditor({ course: SafeCourseDetail, readiness: LessonReadiness | null, categories })` (line 182). Ownership: `isOwner = user?.role==="admin" || !course.ownerId || course.ownerId===user?.id` (line 325) — with no `AuthProvider` in tests `useAuth()` returns ANONYMOUS (`user` null), so **`ownerId:null` ⇒ isOwner true; `ownerId:"other" ⇒ isOwner false`** (no auth mock needed to exercise the gate).

**Verified facts driving the expansion:**

- `ModernButton` (`buttonVariant` `primary|secondary|ghost|son|straw`, `withArrow`, passes `component`/`href`/`target`/`disabled`/`onClick`/`startIcon` through to MUI `Button`). `ModernChip` (`tone` incl. `success|warning|info`, `label`). Both already imported patterns exist in the file's ecosystem.
- All Batch-B icons already exported from `@/components/icons`: `PublishIcon`, `CheckCircleIcon`, `GearIcon`, `ChatIcon`, `MedalIcon`, `RestoreIcon`, `ChartBarIcon`, `ExternalLinkIcon`, `StackIcon`, `BookIcon`, `LockIcon`, `ClockIcon`.
- `Stat` icon slot sizes MUI icons via `"& svg": { fontSize:20 }`, which does **not** size a fixed-dimension custom SVG — pass `size={20}` explicitly (as Batch A's dashboard StatStrip did).
- `StatStrip` already wraps both the `Stat`s **and** the readiness `Box` in one `radius.md` `Paper` (638–702) — the "merge into one card" is structurally already true; B3 only swaps the 4 stat icons + restyles the readiness meter internals (no `StatStrip`/`Stat` API change).
- Eyebrow style: body face, uppercase, `letterSpacing:"0.1em"`, `fontWeight:700`, `color:"secondary.dark"`, `fontSize:11` (matches `PageHeader`'s eyebrow minus the retired mono family, per spec §4.2 "eyebrow = body face uppercase").
- **Test wiring** (mirror `TeachCourseCard.test.tsx`): `vi.mock("nextjs-toploader/app", …)` for `useRouter`; wrap render in `SnackbarProvider`; `renderWithProviders(node, { locale:"en" })`; build the `course` fixture as `{…} as unknown as SafeCourseDetail` (the real Prisma type is too large to hand-author — cast a minimal shape covering `id/title/slug/visibility/ownerId/modules[]/…`).

### Task B1: Masthead — eyebrow + visibility `ModernChip` + Publish `ModernButton`

**Files:** modify `CourseEditor.tsx`; add i18n `teach.builder.eyebrow` (vi+en); create `CourseEditor.test.tsx`.

- [ ] **Step 1 — i18n.** Add to the `teach.builder` group: **en** `eyebrow: "Course builder"` (after `heading`, ~line 1250 en.ts); **vi** `eyebrow: "Trình soạn khoá học"` at the matching spot in vi.ts. (Locale-parity test guards the mirror.)
- [ ] **Step 2 — failing test.** Create `src/app/teach/components/CourseEditor.test.tsx`. Mock `nextjs-toploader/app`; helper `withSnackbar`; `courseFixture(overrides)` returning `{ id:"c1", title:"Đại số 10", slug:"dai-so-10", visibility:"DRAFT", ownerId:null, excerpt:"", description:null, coverImage:null, coverPosition:null, categoryId:null, level:"BEGINNER", tags:[], accentKey:null, outcomes:[], seriesId:null, seriesOrder:0, modules:[], ...overrides } as unknown as SafeCourseDetail`. Tests:
  - `renders the course-builder eyebrow` → `getByText("Course builder")`.
  - `draft + owner → Publish is enabled` → `getByRole("button", { name: /publish/i })` not disabled.
  - `published course → shows Published, disabled` → fixture `visibility:"PUBLIC"`; `getByRole("button", { name: /published/i })` has `disabled`.
  - `draft + non-owner → Publish disabled` → fixture `ownerId:"other"`; publish button disabled.
    Run `npx vitest run src/app/teach/components/CourseEditor.test.tsx` — expect FAIL (eyebrow text absent; publish is still an MUI `Button` — the enabled/disabled assertions may pass, the eyebrow one must fail). **Capture the real exit code to a file** (gotcha 3): `npx vitest run … ; echo $? > /tmp/vitest_exit` then read it — never pipe to `tail`.
- [ ] **Step 3 — implement.** In `CourseEditor.tsx`:
  - Import `ModernButton`, `ModernChip`, and `{ PublishIcon, CheckCircleIcon }` (plus the action-bar icons land in B2). Keep the MUI `Chip` import only if still used elsewhere (it isn't after this — remove once B2/B3 drop the rest).
  - Replace `visibilityChip` (470–483) with a `ModernChip`: `tone` = `PUBLIC→"success" | PRIVATE→"info" | DRAFT→"warning"`, `label={t(\`teach.visibility.${course.visibility.toLowerCase()}\`)}`.
  - Recompose the masthead `Box` (524–545): prepend an eyebrow `Typography` (`t("teach.builder.eyebrow")`, style above). Wrap title-row + slug in a left `Box`, and put the **Publish** control on the right of a `Stack direction="row" justifyContent="space-between" alignItems="flex-start" flexWrap="wrap" gap`. Publish:
    ```tsx
    isDraft ? (
      <ModernButton
        buttonVariant="primary"
        withArrow
        startIcon={<PublishIcon size={18} />}
        disabled={busy || !isOwner}
        onClick={isOwner ? publish : undefined}
      >
        {t("teach.course.publish")}
      </ModernButton>
    ) : (
      <ModernButton
        buttonVariant="ghost"
        disabled
        startIcon={<CheckCircleIcon size={18} />}
        sx={{ color: "success.dark" }}
      >
        {t("teach.course.published")}
      </ModernButton>
    );
    ```
    Remove the old Publish `Button` from the action `Stack` (619–628).
- [ ] **Step 4 — green.** `npx vitest run src/app/teach/components/CourseEditor.test.tsx` (capture exit) → PASS. `npx eslint src/app/teach/components/CourseEditor.tsx` → clean.
- [ ] **Step 5 — commit.** `git add … && git commit -m "feat(ui): CourseEditor masthead — eyebrow + ModernChip visibility + ModernButton Publish (D-163 Batch B)"`

### Task B2: Action bar — one soft bar (`ModernButton` + custom icons + Settings count)

**Files:** modify `CourseEditor.tsx`; extend `CourseEditor.test.tsx`.

- [ ] **Step 1 — failing/guard test.** Add tests to `CourseEditor.test.tsx` (owner fixture, `ownerId:null`):
  - `renders the action entry points` → `getByRole("button", { name: /settings/i })`, `/classroom|lớp/i`… assert Settings, Classroom, Gradebook, Preview present (and Certs/Backup for owner). Use the real EN labels (`t` keys: `teach.course.settings`, `teach.classroom.title`, `teach.gradebook.link`, `teach.common.preview`).
  - `clicking Settings opens the course info drawer` → `await userEvent.click(getByRole("button",{name:/settings/i}))` then `getByText(<info drawer title>)` (`teach.course.info`). This guards the Settings entry-point wiring survives the swap.
    Run + capture exit — the entry-point tests likely PASS pre-change (regression guards); that is fine per plan (they guard behaviour through the swap).
- [ ] **Step 2 — implement.** Import `{ GearIcon, ChatIcon, MedalIcon, RestoreIcon, ChartBarIcon, ExternalLinkIcon }`. Replace the action `Stack` (546–629, now Publish-free) with a **soft bar**: a `Paper variant="outlined"` at `borderRadius:\`${tokens.radius.md}px\``, `p:0.75`, `display:flex`, `flexWrap:"wrap"`, `alignItems:"center"`, `gap:0.5`. Inside, grouped:
  - **Structural:** Settings · Classroom · (owner) Certs · (owner) Backup — each `<ModernButton buttonVariant="ghost" size="small" startIcon={…}>`; icons `GearIcon`/`ChatIcon`/`MedalIcon`/`RestoreIcon`. Keep every `onClick` (`setInfoOpen`/`setClassroomOpen`/`setCertOpen`/`setBackupOpen`).
  - `<Divider orientation="vertical" flexItem sx={{ mx:0.5, my:0.5 }} />`.
  - **External:** Gradebook (`component={Link}` `href={\`/teach/courses/${course.id}/gradebook\`}` `startIcon={<ChartBarIcon size={18}/>}`) · Preview (`component={Link}` `href={\`/courses/${course.slug}/learn?preview=1\`}` `target="\_blank"` `endIcon={<ExternalLinkIcon size={18}/>}`) — both `buttonVariant="ghost" size="small"`.
  - **Settings count adornment** (reuse `hasAttemptedLeave && changedCount > 0`): render the count as a small trailing span inside the Settings button children — `<>{t("teach.course.settings")}{showCount ? <Box component="span" sx={{ ml:0.75, px:0.75, borderRadius:"pill", bgcolor:"warning.main", color:"warning.contrastText", fontSize:10, lineHeight:"16px", minWidth:16, textAlign:"center" }}>{changedCount}</Box> : null}</>`. Drop the MUI `Badge` wrapper. Keep `SettingsOutlined`→`GearIcon`. (`Badge` import may become unused — remove if so.)
  - Remove now-unused MUI icon imports for this region (`ClassOutlined`, `WorkspacePremiumOutlined`, `SettingsBackupRestoreOutlined`, `GradeOutlined`, `OpenInNew`, `PublishOutlined`, `SettingsOutlined`) **only if** no other in-file use remains (grep first).
- [ ] **Step 3 — green.** vitest (capture exit) + `npx eslint …CourseEditor.tsx`.
- [ ] **Step 4 — commit.** `feat(ui): CourseEditor action bar — soft ModernButton bar + custom icons + Settings count (D-163 Batch B)`

### Task B3: Summary + readiness card

**Files:** modify `CourseEditor.tsx`; extend `CourseEditor.test.tsx`.

- [ ] **Step 1 — failing/guard test.** Fixture with **one module holding one lesson** and a `readiness` map (`{ l1:false }` → 0/1). Assert:
  - summary labels render → `getByText(<summaryModules label>)` & `<summaryLessons label>` (keys `teach.course.summaryModules`/`summaryLessons`).
  - readiness detail renders → text matching `teach.course.completenessDetail` with `ready:0,total:1` (assert the "0" / "1" appear via a regex on the rendered detail).
    Note: pass `readiness` as the 2nd prop. Run + capture exit.
- [ ] **Step 2 — implement.** In the `StatStrip` block (638–702): swap `Stat` icons → `<StackIcon size={20}/>` (modules), `<BookIcon size={20}/>` (lessons), `<LockIcon size={20}/>` (locked), `<ClockIcon size={20}/>` (duration) — palettes unchanged. Restyle the readiness `Box` (669–700): replace the `caption` label with an **eyebrow** `Typography` (same eyebrow style as B1) reading `t("teach.course.completeness")`; render `ready/total` (`completenessDetail`) in the **display face** (`fontFamily:"var(--font-display)"`, drop `var(--font-mono)`), keeping the `completionPct===100 ? "success.main":"text.secondary"` colour rule; keep the `LinearProgress` at `radius.pill` and the `completionPct===100 ? "success":"primary"` bar colour. Remove now-unused `ViewModuleOutlined`/`MenuBookOutlined`/`LockOutlined`/`ScheduleOutlined` imports (grep first).
- [ ] **Step 3 — green.** vitest (capture exit) + eslint.
- [ ] **Step 4 — commit.** `feat(ui): CourseEditor summary+readiness — custom stat icons + editorial readiness meter (D-163 Batch B)`

### Batch B gate

- [ ] `npm run test` full suite green (1137 + new CourseEditor tests). Capture the real exit code (gotcha 3).
- [ ] `npm run lint` + `npm run build` green.
- [ ] **Owner checkpoint** — owner eyeballs the `/teach` course editor live. On approval, expand Batch C below.

---

## Batch C — Module tree

**Status: EXPANDED (post-B-checkpoint, 2026-07-08). Ready to execute.**

**Verified line map (`CourseEditor.tsx`, current):** `PaletteKey` type (134, `"primary"|"secondary"|"success"|"error"|"info"` — **no `warning`**); `DragHandle` (140, `<DragIndicator fontSize="small"/>` 172); `lessonRow` factory (452); main render module list (1219–1469): header add-module `Button` (1230), `OnboardingEmpty` invoke (1243), `SortableModuleCard` invoke + gating chips (1261–1300), add-lesson-to-section `Button` (1404), module-level add-lesson/add-section `Button`s (1420–1437), footer dashed add-module `Button` (1447); `SortableModuleCard` (1570, `accent = locked ? "secondary":"primary"` 1603, badge 1631–1647, edit/delete IconButtons 1665–1674); `SortableLessonRow` (1684, DragHandle 1728, `LessonTypeIcon` 1729, incomplete `Chip` 1738, edit/delete 1753–1762); `SortableSection` (1769, `FolderOutlined` 1815, mono count 1819, edit/delete 1832–1841); `OnboardingEmpty` (1850, `AutoStories` tile + 4 step chips + `Button` CTA); `BuilderAside` (2131, `CourseOutline` + legend). Icons `GripIcon`/`PencilIcon`/`TrashIcon`/`FolderIcon`/`PlusIcon`/`LockIcon`/`ClockIcon`/`BookOpenIcon`/`CheckIcon` all exported. `ModernEmptyState({ icon, title?, description, action?, sx? })` — pine-tinted 76px tile, sizes `& > svg` (pass explicit `size`). Extend the existing `CourseEditor.test.tsx` (`moduleFixture` already present).

### Task C1: `DragHandle` → `GripIcon`

- [ ] Swap `<DragIndicator fontSize="small" />` (172) for `<GripIcon size={18} />`; import `GripIcon`. `DragIndicator` stays imported only if still used elsewhere (grep — it is not after this; remove). Lint + `npx vitest run …CourseEditor.test.tsx` (capture exit) green.
- [ ] Commit: `feat(ui): CourseEditor DragHandle uses GripIcon (D-163 Batch C)`.

### Task C2: `SortableModuleCard` numbered chapter card + gating chips

- [ ] **Test first** — extend `CourseEditor.test.tsx`: a `gatedModuleFixture` (module `hasPassword:true`) → assert the password gating chip renders (`teach.module.passwordChip` EN label) and the edit control fires the module dialog: click the module edit button (`teach.module.edit` label) → the module drawer/dialog opens (assert its heading/text). Run (capture exit) — edit-fires guard likely passes pre-change; the chip assertion guards the `Chip`→`ModernChip` swap.
- [ ] **Implement** — widen `PaletteKey` (134) to add `"warning"`. In `SortableModuleCard` set `const accent: PaletteKey = locked ? "warning" : "primary";` (straw badge + stripe when gated). Edit/delete `IconButton`s (1665–1674): `EditOutlined`→`<PencilIcon size={18} />`, `DeleteOutlined`→`<TrashIcon size={18} />` (keep `color="error"` on delete, `onEdit`/`onDelete`, tooltips). In the main render (1279–1298) swap both gating `Chip`s → `ModernChip`: password `tone="warning" icon={<LockIcon size={14}/>}` label `teach.module.passwordChip`; schedule `tone="info" icon={<ClockIcon size={14}/>}` label `teach.module.scheduleChip`.
- [ ] Green (lint + vitest, capture exit) → commit `feat(ui): CourseEditor module card — straw gated badge, ModernChip gating, Pencil/Trash (D-163 Batch C)`.

### Task C3: `SortableLessonRow` readiness dot + icons

- [ ] **Test first** — extend: render `moduleFixture()` with `readiness={ l1:false }` then `{ l1:true }`; assert a readiness dot exposes state via `data-ready` (`"false"` vs `"true"`). Add the `data-ready` hook in impl. Run (capture exit) — fails until the dot exists.
- [ ] **Implement** — in `SortableLessonRow` add a leading dot `Box` (before `DragHandle`) `data-ready={incomplete ? "false" : "true"}`, `width/height 8`, `borderRadius:"50%"`, `bgcolor: incomplete ? "action.disabled" : "success.main"`, `flexShrink:0`. Edit/delete (1753–1762): `EditOutlined`→`<PencilIcon size={18}/>` (keep `component={Link} href`), `DeleteOutlined`→`<TrashIcon size={18}/>`. Incomplete `Chip` (1738) → `ModernChip tone="warning" label={incompleteLabel}`. Add `"&:focus-within .lesson-actions": { opacity: 1 }` beside the existing `&:hover` reveal (a11y, spec §6).
- [ ] Green → commit `feat(ui): CourseEditor lesson row — readiness dot + Pencil/Trash + focus-within reveal (D-163 Batch C)`.

### Task C4: `SortableSection` + add-actions

- [ ] **Test first** — extend: assert the footer add-module control (`teach.module.add`) fires the module create dialog (click → module dialog opens). Run (capture exit).
- [ ] **Implement** — `SortableSection`: `FolderOutlined` (1815) → `<FolderIcon size={17} />`; edit/delete → `PencilIcon`/`TrashIcon`. Add-lesson-to-section `Button` (1404) → `<ModernButton buttonVariant="ghost" size="small" startIcon={<PlusIcon size={16}/>}>`. Module-level (1420–1437): add-lesson → `ModernButton buttonVariant="secondary" size="small" startIcon={<PlusIcon size={16}/>}`; add-section → `ModernButton buttonVariant="ghost" size="small" startIcon={<FolderIcon size={16}/>}`. Header add-module (1230) → `ModernButton buttonVariant="ghost" size="small" startIcon={<PlusIcon size={16}/>}`. Footer dashed add-module (1447) → keep the `radius.md` dashed affordance but render as `ModernButton buttonVariant="ghost" startIcon={<PlusIcon size={18}/>}` with the dashed `sx` retained. Drop now-unused `Add`/`FolderOutlined` MUI imports (grep first — `FolderOutlined` may remain elsewhere).
- [ ] Green → commit `feat(ui): CourseEditor section + add actions — FolderIcon/PlusIcon + ModernButton (D-163 Batch C)`.

### Task C5: `OnboardingEmpty` → `ModernEmptyState`

- [ ] **Test first** — extend: empty-course fixture (`modules:[]`) → assert the onboarding CTA (`teach.onboarding.cta`) renders and clicking it opens the module create dialog. Run (capture exit) — passes pre-change (CTA exists); guards the swap.
- [ ] **Implement** — replace the bespoke `OnboardingEmpty` body with `ModernEmptyState` (`icon={<BookOpenIcon size={38} />}`, `title={t("teach.onboarding.title")}`, `description={t("teach.onboarding.body")}`, `action={<ModernButton buttonVariant="primary" withArrow onClick={onAdd}>{t("teach.onboarding.cta")}</ModernButton>}`). Per spec §4.3 the 4 step-chips are dropped (recompose, owner-approved mockup). Remove now-unused `AutoStories`/`RocketLaunchOutlined`/`ArrowForwardRounded`/`Fragment` imports **iff** unused elsewhere (grep).
- [ ] Green → commit `feat(ui): CourseEditor onboarding empty → ModernEmptyState (D-163 Batch C)`.

### Task C6: `BuilderAside` light restyle

- [ ] **Implement** (pure restyle, no new logic) — keep `CourseOutline` + legend; give the legend title the editorial eyebrow treatment (uppercase, letter-spacing, `secondary.dark`) and, if it reads well, a subtle pine-tinted container on the legend group (`rgba(primary.mainChannel / 0.04)`, `radius.md`). Keep copy + `LessonTypeIcon` legend. No test (presentational). Lint + vitest (capture exit) green.
- [ ] Commit `feat(ui): CourseEditor BuilderAside editorial eyebrow + pine tint (D-163 Batch C)`.

### Batch C gate

- [ ] Full suite `npm run test` green (capture exit) + `npm run lint` + `npm run build` green.
- [ ] **Owner checkpoint** — owner eyeballs the `/teach` module tree live. On approval, expand Batch D below.

---

## Batch D — Lesson editor shell

**Status: EXPANDED (post-C-checkpoint, 2026-07-08). Ready to execute.**

**Target file:** `src/app/teach/components/LessonEditor.tsx` (1357 lines). Verified line map:

- Imports: MUI icons block 3–16; MUI `{ Box, Button, Chip, Fab, …, Badge }` 17–30. `import { tokens } from "@/styles/color"` already present (47) → `tokens.radius.pill` usable.
- **Header chrome (in scope):** `ModernBreadcrumb` 500–513 (already the shared primitive — unchanged); masthead `Stack` 514–583: title `Typography` 525–534, **type `Chip`** 535–540, module subline 542–544; action `Stack` 546–582 with the **Details `Button`** (outlined, `Badge`+`TuneOutlined`, opens `setInfoOpen(true)`) 547–571 and the **Preview `Button`** (`component={Link}`, `target="_blank"`, `endIcon={<OpenInNew/>}`) 572–581.
- **Meta drawer footer (in scope, "save controls"):** `ModernFormDrawer` footer 677–691 — Delete `Button color="error"` 679–681, Close `Button variant="outlined"` 683–685, SaveMeta `Button variant="contained"` (`disabled={busy||!metaDirty}`) 686–688.
- **Out of scope (canvas / content-adjacent):** the per-type `StatStrip`s 585–664 and their MUI stat icons (`SubjectOutlined`/`ScheduleOutlined`/`ImageOutlined`/`SmartDisplayOutlined`/`FactCheckOutlined`/`EmojiEventsOutlined`); `VideoPreview` helper 1243–1357 + its `Button`s/icons; the `Fab` scroll-to-top 1137–1159 (`KeyboardArrowUp`); the drawer _fields_ (autosave `LockOutlined`/`AutoFixHighOutlined`); the `confirmDelete`/`leaveDialog` **destructive** footers 992–1045; `BlockEditor`/`QuizEditor`/`AssignmentConfigPanel`/`VideoUrlDialog` children. These keep their MUI icons/Buttons this batch.

**Scope decision (chrome-only, aligned with spec §4.4 "lightest touch" + shipped precedent):**

1. Restyle only the **header action row + type chip + drawer footer save controls**. No layout recompose; no new icons; no new i18n keys (all copy already keyed).
2. Icon swaps limited to chrome: `TuneOutlined`→`GearIcon`, `OpenInNew`→`ExternalLinkIcon` (both already exported from `@/components/icons`, Batch A).
3. **Destructive buttons stay MUI `Button color="error"`** — matches the shipped `CourseEditor.tsx` precedent (its `leaveDialog`/delete-confirm footers were left as MUI error Buttons through Batch B/C). So LessonEditor's drawer **Delete**, the `confirmDelete` dialog, and the `leaveDialog` keep MUI error Buttons. Only the non-destructive Close + SaveMeta swap.
4. The per-type `StatStrip` icons, `VideoPreview`, and the `Fab` **intentionally keep MUI icons** — restyling them needs net-new icons (word-count/image/video-source/quiz glyphs), which contradicts "lightest touch." Flag this at the checkpoint; owner may request a follow-up icon batch.

**Test wiring** (mirror `CourseEditor.test.tsx`): `vi.mock("nextjs-toploader/app", …)`; `vi.mock("@/contexts/EntitlementContext", …)` (LessonEditor calls `useFeature(FEATURES.AUTOSAVE)` + `useEntitlements()`); `vi.mock("pdfjs-dist", …)` (defensive); **stub the heavy children** — `vi.mock("@/components/BlockEditor/BlockEditor", () => ({ default: () => <div data-testid="block-editor" /> }))`, plus `./QuizEditor`, `./AssignmentConfigPanel`, `@/components/Media/VideoUrlDialog` as trivial stubs (keeps the test fast + focused on chrome). Wrap render in `SnackbarProvider`; `renderWithProviders(node, { locale: "en" })`. `lessonFixture(overrides)` returns a full `LessonData` (all 13 fields — `id/title/type/optional/estimatedMinutes/videoUrl/completionRule/completionThreshold/completionEnforced/sectionId/moduleTitle/courseId/courseSlug`); pass `sections={[]}`. `ModernButton` sets `data-variant` on its root `<Button>` → assert it for a genuine red→green on each swap. Capture the **real** vitest exit code to a file, never pipe to `tail` (gotcha 4).

### Task D1: Header controls — Details/Preview `ModernButton` + type `ModernChip` + icon swaps

**Files:** modify `LessonEditor.tsx`; create `src/app/teach/components/LessonEditor.test.tsx`.

- [ ] **Step 1 — failing test.** Create `LessonEditor.test.tsx` with the mocks above + `lessonFixture`. Tests:
  - `renders the lesson type chip` → `getByText("Reading")` (READING fixture, `teach.lessonType.reading.label`).
  - `Details opens the info drawer` → `getByRole("button", { name: /details/i })` → **`toHaveAttribute("data-variant", "secondary")`** (RED pre-change) → `await userEvent.click` → `getByText(<drawer basics section title>)` (`teach.lesson.sectionBasic`, drawer-only text).
  - `Preview is an external link` → `getByRole("link", { name: /preview/i })` has `href` containing `/courses/lh-course/learn?lesson=` + `target="_blank"` + **`data-variant="primary"`** (RED pre-change).
  - `mounts the BlockEditor host for a reading lesson` → `getByTestId("block-editor")`.
    Run `npx vitest run src/app/teach/components/LessonEditor.test.tsx ; echo $? > /tmp/led_exit` then read `/tmp/led_exit` — expect FAIL (the two `data-variant` assertions).
- [ ] **Step 2 — implement.** In `LessonEditor.tsx`:
  - Imports: drop `TuneOutlined`, `OpenInNew` from the `@mui/icons-material` block; drop `Badge` from the `@mui/material` block; drop `Chip` from `@mui/material` (used only at 535). Add `import ModernButton from "@/components/ModernButton";`, `import ModernChip from "@/components/ModernChip";`, and `import { GearIcon, ExternalLinkIcon } from "@/components/icons";`. Keep MUI `Button` (still used by the destructive footers + VideoPreview).
  - **Type chip** (535–540) → `<ModernChip label={t(\`teach.lessonType.${type.toLowerCase()}.label\`)} />`(neutral tone; drop`variant="outlined"`/`sx`).
  - **Details** (547–571) → `<ModernButton buttonVariant="secondary" size="small" startIcon={<GearIcon size={18} />} onClick={() => setInfoOpen(true)}>{t("teach.lesson.details")}{hasAttemptedLeave && changedCount > 0 ? <Box component="span" sx={{ ml: 0.75, px: 0.5, minWidth: 16, display: "inline-block", textAlign: "center", borderRadius: \`${tokens.radius.pill}px\`, bgcolor: "warning.main", color: "warning.contrastText", fontSize: 10, lineHeight: "16px" }}>{changedCount}</Box> : null}</ModernButton>`— count adornment copied verbatim from the shipped`CourseEditor.tsx` Settings button (596–623).
  - **Preview** (572–581) → `<ModernButton component={Link} href={…same…} target="_blank" buttonVariant="primary" size="small" endIcon={<ExternalLinkIcon size={18} />}>{t("teach.common.preview")}</ModernButton>` (keep the exact `href`).
- [ ] **Step 3 — green.** vitest (capture exit) PASS; `npx eslint src/app/teach/components/LessonEditor.tsx` clean.
- [ ] **Step 4 — commit.** `feat(ui): LessonEditor header — ModernButton Details/Preview + ModernChip type + Gear/ExternalLink icons (D-163 Batch D)`

### Task D2: Drawer footer save controls → `ModernButton`

**Files:** modify `LessonEditor.tsx`; extend `LessonEditor.test.tsx`.

- [ ] **Step 1 — failing/guard test.** Add: open the drawer (click Details), then:
  - `save-meta button is disabled when nothing changed` → `getByRole("button", { name: /save/i })` (`teach.lesson.saveMeta`) is `disabled` **and** `toHaveAttribute("data-variant", "primary")` (RED pre-change).
  - `delete opens the confirm dialog` → click `getByRole("button", { name: /delete/i })` (drawer footer `teach.lesson.deleteButton`) → `getByText(<deleteConfirm text>)` (`teach.lesson.deleteConfirm`). (Guards the destructive flow — Delete stays MUI error.)
    Run (capture exit) — RED on the `data-variant` assertion.
- [ ] **Step 2 — implement.** In the `ModernFormDrawer` footer (677–691): Close (683–685) → `<ModernButton buttonVariant="ghost" onClick={() => setInfoOpen(false)} disabled={busy}>{t("common.close")}</ModernButton>`; SaveMeta (686–688) → `<ModernButton buttonVariant="primary" onClick={saveMeta} disabled={busy || !metaDirty}>{t("teach.lesson.saveMeta")}</ModernButton>`. **Leave the Delete `Button color="error"` (679–681) as-is** (destructive precedent). Leave `confirmDelete`/`leaveDialog` footers unchanged.
- [ ] **Step 3 — green.** vitest (capture exit) + eslint clean.
- [ ] **Step 4 — commit.** `feat(ui): LessonEditor drawer footer — ModernButton Close/Save (D-163 Batch D)`

### Batch D gate

- [ ] Full suite `npm run test` green (1153 + new LessonEditor tests). Capture the real exit code (gotcha 4) — never pipe vitest to `tail`.
- [ ] `npm run lint` + `npm run build` green.
- [ ] **Owner checkpoint** — owner eyeballs the `/teach` lesson editor live; flag the intentionally-retained MUI stat-strip/VideoPreview/Fab icons. On approval → **course-authoring surface complete**: update **D-163** status in `docs/learning-platform-redesign.md` + the `ui-rebuild-playful-editorial` memory.

---

## Self-Review

- **Spec coverage:** §4.0 icons→A1; §4.1 dashboard→A2/A3/A4/A5; §4.2 editor shell→Batch B; §4.3 module tree→Batch C; §4.4 lesson shell→Batch D; §5 i18n→A4 + B; §6 motion/a11y→global constraints + per-task (hover-reveal `:focus-within` in C); §7 testing→each task's TDD steps. All sections mapped.
- **Placeholders:** Batch A steps carry full code (icon SVGs verbatim from the approved mockup + exact import swaps). Batches B–D are deliberately outlines pending the owner checkpoints (batch+checkpoint agreement) — each will be expanded to full TDD tasks before execution, not left vague at execution time.
- **Type consistency:** icon components are `(props: IconProps) => JSX.Element`; `ModernChip` uses `tone` (not `color`); `ModernButton` uses `buttonVariant` + `withArrow`; `Stat` takes `icon/value/label/palette`. Names match the read primitives.
