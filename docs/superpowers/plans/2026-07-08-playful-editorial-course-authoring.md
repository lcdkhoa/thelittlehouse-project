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
  ["folder", FolderIcon, "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"],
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
</ModernButton>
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
  id: "c1", title: "Toán 10", slug: "toan-10", coverImage: null,
  updatedAt: new Date().toISOString(), students: 84, modules: 6, ownerId: "u1",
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

**Status: outline — expand into TDD tasks after the Batch A checkpoint.**

**Files:** `src/app/teach/components/CourseEditor.tsx` (top render, ~lines 485–702) + new i18n key `teach.builder.eyebrow`.

**Scope (from spec §4.2):**
1. **Masthead** — add eyebrow above the title; visibility `Chip`→`ModernChip`; keep slug mono line; promote **Publish** to `<ModernButton buttonVariant="primary" withArrow>` (`isDraft`) / success state (`CheckCircleIcon`) preserving the `isOwner && isDraft` disabled gate.
2. **Action bar** — the six secondary buttons → one `radius.md` bar, grouped structural (Settings·Classroom·Certs·Backup) · divider · external (Gradebook·Preview); all `ModernButton` (`secondary`/`ghost`); icons → `GearIcon`/`ChatIcon`/`MedalIcon`/`RestoreIcon`/`ChartBarIcon`/`ExternalLinkIcon`. Settings keeps its unsaved-count as a **small count adornment** on `ModernButton` (reuse `changedCount`/`hasAttemptedLeave`).
3. **Summary + readiness** — merge the `StatStrip` (icons → `StackIcon`/`BookIcon`/`LockIcon`/`ClockIcon`) and the completeness `LinearProgress` into one card; keep the `completionPct===100`→success rule.

**Tests:** publish-gate disabled states (`isDraft`/`isOwner`), unsaved-count adornment shows `changedCount` after an attempted leave, readiness meter renders `readyCount/lessonCount`.

**Gate:** full suite + lint + build green → owner checkpoint → expand Batch C.

---

## Batch C — Module tree

**Status: outline — expand after the Batch B checkpoint.**

**Files:** `CourseEditor.tsx` internals: `DragHandle` (~135), `lessonRow`/`SortableLessonRow` (~447/1625), `SortableModuleCard` (~1511), `SortableSection` (~1710), `OnboardingEmpty` (~1791), `BuilderAside` (~2072).

**Scope (from spec §4.3):**
1. `DragHandle` → `GripIcon`.
2. `SortableModuleCard` → numbered chapter card: pine number badge (straw when `locked`), `radius.md`, gating `Chip`s→`ModernChip` (`warning`+`LockIcon` / `info`+`ClockIcon`), edit/delete → `PencilIcon`/`TrashIcon`.
3. `SortableLessonRow` → leading readiness dot (leaf when `readiness[id] !== false`, faint otherwise) + `LessonTypeIcon` + title/meta + hover-reveal (`:hover, :focus-within`) `PencilIcon`/`TrashIcon`; keep `incomplete`/`incompleteLabel`.
4. `SortableSection` → labelled left-rail group (`FolderIcon` + eyebrow label + count); add-lesson → `ModernButton` ghost + `PlusIcon`.
5. Add actions + footer dashed add-module → `ModernButton` + `PlusIcon`, `radius.md` dashed affordance kept.
6. `OnboardingEmpty` → `ModernEmptyState` (BookOpenIcon tile, pine `ModernButton` CTA).
7. `BuilderAside` → pine-tinted reference card, `CheckIcon` bullets.

**Tests:** readiness dot reflects the `readiness` prop; gated module renders the straw badge + gating chips; add/edit/delete callbacks fire; dnd handlers untouched (smoke render of a module with sections).

**Gate:** full suite + lint + build green → owner checkpoint → expand Batch D.

---

## Batch D — Lesson editor shell

**Status: outline — expand after the Batch C checkpoint.**

**Files:** `src/app/teach/components/LessonEditor.tsx` (header/breadcrumb/meta-fields/save-publish chrome only — **not** the BlockEditor canvas).

**Scope (from spec §4.4):** MUI `Button`→`ModernButton`, MUI icons→custom set, token radii on header/meta panels. Lightest touch; no canvas recompose.

**Tests:** save/publish controls fire their handlers; guard that the BlockEditor host still mounts.

**Gate:** full suite + lint + build green → owner checkpoint → **course-authoring surface complete**; update D-163 status + the epic memory.

---

## Self-Review

- **Spec coverage:** §4.0 icons→A1; §4.1 dashboard→A2/A3/A4/A5; §4.2 editor shell→Batch B; §4.3 module tree→Batch C; §4.4 lesson shell→Batch D; §5 i18n→A4 + B; §6 motion/a11y→global constraints + per-task (hover-reveal `:focus-within` in C); §7 testing→each task's TDD steps. All sections mapped.
- **Placeholders:** Batch A steps carry full code (icon SVGs verbatim from the approved mockup + exact import swaps). Batches B–D are deliberately outlines pending the owner checkpoints (batch+checkpoint agreement) — each will be expanded to full TDD tasks before execution, not left vague at execution time.
- **Type consistency:** icon components are `(props: IconProps) => JSX.Element`; `ModernChip` uses `tone` (not `color`); `ModernButton` uses `buttonVariant` + `withArrow`; `Stat` takes `icon/value/label/palette`. Names match the read primitives.
