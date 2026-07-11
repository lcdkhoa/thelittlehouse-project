# Playful-Editorial Icon System (Foundation B) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a cohesive, animatable custom SVG icon set (27 icons) as per-icon React components on a shared `IconBase` primitive, matching the approved "Playful Editorial v2" lookbook.

**Architecture:** One `IconBase` primitive owns the SVG wrapper (24×24 viewBox, `stroke-width:2`, round caps/joins, `stroke:currentColor`, `fill:none`), size/title/animate props, and reduced-motion gating. Each of the 27 icons is its own small React component that renders the exact inner SVG markup from the mockup through `IconBase`. Color always comes from the consumer via `currentColor` (MUI `sx`/`color`), never hardcoded. Animation (flame flicker, self-drawing check) is CSS keyframes, suppressed when `prefers-reduced-motion: reduce`.

**Tech Stack:** React 19, TypeScript, MUI 9 (`Box` + `sx` + `@mui/system` `keyframes`), Vitest + Testing Library (jsdom "dom" project).

## Global Constraints

- **Branch:** `feat/playful-editorial-ui` — do NOT create a new branch, do NOT touch `master`. Verify with `git branch --show-current`.
- **Delivery shape (owner decision):** per-icon React components (e.g. `<FlameIcon />`), NOT a single inline `<symbol>` sprite. A shared `IconBase` supplies common wrapper + animation logic; each icon is its own file, tree-shakeable.
- **Convention (owner decision):** custom `<Icon>` primitive runs ALONGSIDE existing `@mui/icons-material` (99 files). Coexistence rule: new/restyled components MUST use the custom icons; MUI icons remain only on surfaces not yet reached by the per-surface rollout and are removed as each surface is converted. Do NOT add an enforced ESLint ban this phase (it would fail all 99 existing files) — document the rule only.
- **Color:** never hardcode hex/colors in an icon. Icons inherit `currentColor`; consumers set color via MUI `sx={{ color: "primary.main" }}` etc. `IconBase` sets NO color token.
- **Light-only:** no `theme.applyStyles("dark", …)` / `[data-color-scheme]`.
- **Reduced motion:** every animation gated so it does not run under `prefers-reduced-motion: reduce`.
- **Tokens over literals:** radii/weights already changed in Foundation A; icons introduce no new color/size tokens.
- **Tests:** live in the vitest **dom** project — files under `src/components/**/*.test.tsx`. Use `renderWithProviders` from `test/render` (repo-root `test/`, imported as `../../../test/render` from `src/components/<x>/`). Run with `npm run test`.
- **Green gates before finishing:** `npm run test`, `npm run lint`, `npm run build` all pass.
- **Icon markup is authoritative from the mockup.** All 27 `d`/coordinate values below are copied verbatim from the approved lookbook sprite (artifact `ca6b3c34…`, symbol block). Do not "clean up" or re-draw paths.

---

## File Structure

All new files under `src/components/icons/`:

- `useReducedMotion.ts` — jsdom/SSR-safe `matchMedia` hook; single responsibility: report whether the user prefers reduced motion.
- `types.ts` — `IconProps`, `IconAnimation`, `IconName` union.
- `IconBase.tsx` — the primitive: SVG wrapper + size + accessibility + `animate` + reduced-motion gating + shared `keyframes` (`flick`, `draw`).
- 27 icon components, one file each (see task batches). Each is `"use client"`-free (pure presentational, no hooks except `IconBase`'s internal one → actually `IconBase` uses a hook, so `IconBase` and therefore icons are client components; mark `IconBase` with `"use client"`).
- `index.ts` — barrel re-exporting `IconBase`, all 27 icons, and types.

Tests (colocated):

- `useReducedMotion.test.tsx`
- `IconBase.test.tsx`
- `icons.test.tsx` — data-driven over all 27 components.

Docs touched (Task 6): `docs/design_philosophy.md`, `docs/learning-platform-redesign.md` (Decision Log D-162 addendum), and the memory file.

---

### Task 1: `useReducedMotion` hook

**Files:**

- Create: `src/components/icons/useReducedMotion.ts`
- Test: `src/components/icons/useReducedMotion.test.tsx`

**Interfaces:**

- Produces: `export function useReducedMotion(): boolean` — `false` on the server / before mount / when `matchMedia` is unavailable; otherwise tracks `(prefers-reduced-motion: reduce)`.

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/icons/useReducedMotion.test.tsx
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useReducedMotion } from "./useReducedMotion";

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({
      matches,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  );
}

describe("useReducedMotion", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns false when the user has no reduced-motion preference", () => {
    stubMatchMedia(false);
    const { result } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(false);
  });

  it("returns true when the user prefers reduced motion", () => {
    stubMatchMedia(true);
    const { result } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(true);
  });

  it("returns false when matchMedia is unavailable", () => {
    vi.stubGlobal("matchMedia", undefined);
    const { result } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- useReducedMotion`
Expected: FAIL — `useReducedMotion` not exported / module not found.

- [ ] **Step 3: Write minimal implementation**

```ts
// src/components/icons/useReducedMotion.ts
import { useEffect, useState } from "react";

/**
 * Reports whether the user prefers reduced motion. SSR/jsdom-safe: returns
 * `false` until mounted (avoids hydration mismatch) and when `matchMedia` is
 * unavailable. Used by IconBase to suppress icon animations. Mirrors the
 * matchMedia pattern already used in Landing/MascotVideo.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const handler = (event: MediaQueryListEvent) => setReduced(event.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  return reduced;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- useReducedMotion`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/icons/useReducedMotion.ts src/components/icons/useReducedMotion.test.tsx
git commit -m "feat(icons): reduced-motion hook for icon animations (D-162)"
```

---

### Task 2: `IconBase` primitive + types

**Files:**

- Create: `src/components/icons/types.ts`
- Create: `src/components/icons/IconBase.tsx`
- Test: `src/components/icons/IconBase.test.tsx`

**Interfaces:**

- Consumes: `useReducedMotion` from Task 1.
- Produces:
  - `export type IconAnimation = "flicker" | "draw";`
  - `export interface IconProps { size?: number; title?: string; animate?: IconAnimation; className?: string; sx?: SxProps<Theme>; }`
  - `export type IconName = "book-open" | "book" | "play" | "help" | "chat" | "clock" | "heart" | "check" | "check-circle" | "x" | "arrow" | "users" | "flame" | "target" | "medal" | "crown" | "stack" | "lock" | "globe" | "alert" | "hourglass" | "upload" | "file" | "chevron" | "sprout" | "pencil" | "sparkle";`
  - `export default function IconBase(props: IconProps & { children: ReactNode }): JSX.Element` — renders the `<svg>` wrapper. When `title` is set → `role="img"` + `<title>`; else `aria-hidden="true"`. When `animate` is set AND reduced-motion is off → applies the animation and reflects it as `data-animate`. The draw animation targets any child element marked `data-draw`; flicker animates the whole svg from `center bottom`.

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/icons/IconBase.test.tsx
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import IconBase from "./IconBase";

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({
      matches,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  );
}

describe("<IconBase />", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("renders an svg with the shared line-icon attributes", () => {
    const { container } = renderWithProviders(
      <IconBase>
        <path data-testid="child" d="M0 0h1" />
      </IconBase>,
    );
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute("viewBox", "0 0 24 24");
    expect(svg).toHaveAttribute("width", "24");
    expect(svg).toHaveAttribute("height", "24");
    expect(container.querySelector('[data-testid="child"]')).not.toBeNull();
  });

  it("is decorative (aria-hidden) with no title", () => {
    const { container } = renderWithProviders(
      <IconBase>
        <path d="M0 0" />
      </IconBase>,
    );
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("is an accessible image when given a title", () => {
    const { container, getByText } = renderWithProviders(
      <IconBase title="Ngọn lửa">
        <path d="M0 0" />
      </IconBase>,
    );
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("role", "img");
    expect(svg).not.toHaveAttribute("aria-hidden");
    expect(getByText("Ngọn lửa").tagName.toLowerCase()).toBe("title");
  });

  it("applies the size prop to width and height", () => {
    const { container } = renderWithProviders(
      <IconBase size={40}>
        <path d="M0 0" />
      </IconBase>,
    );
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("width", "40");
    expect(svg).toHaveAttribute("height", "40");
  });

  it("reflects the animation via data-animate when motion is allowed", () => {
    stubMatchMedia(false);
    const { container } = renderWithProviders(
      <IconBase animate="flicker">
        <path d="M0 0" />
      </IconBase>,
    );
    expect(container.querySelector("svg")).toHaveAttribute("data-animate", "flicker");
  });

  it("suppresses animation under prefers-reduced-motion", () => {
    stubMatchMedia(true);
    const { container } = renderWithProviders(
      <IconBase animate="flicker">
        <path d="M0 0" />
      </IconBase>,
    );
    expect(container.querySelector("svg")).not.toHaveAttribute("data-animate");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- IconBase`
Expected: FAIL — `IconBase` module not found.

- [ ] **Step 3: Write the types**

```ts
// src/components/icons/types.ts
import type { SxProps, Theme } from "@mui/material";

export type IconAnimation = "flicker" | "draw";

export interface IconProps {
  /** Width & height in px. Default 24. */
  size?: number;
  /** When set, the icon is an accessible image (role=img + <title>); otherwise decorative (aria-hidden). */
  title?: string;
  /** Self-running animation: "flicker" (flame) or "draw" (self-drawing stroke on [data-draw]). Suppressed under reduced-motion. */
  animate?: IconAnimation;
  className?: string;
  sx?: SxProps<Theme>;
}

export type IconName =
  | "book-open"
  | "book"
  | "play"
  | "help"
  | "chat"
  | "clock"
  | "heart"
  | "check"
  | "check-circle"
  | "x"
  | "arrow"
  | "users"
  | "flame"
  | "target"
  | "medal"
  | "crown"
  | "stack"
  | "lock"
  | "globe"
  | "alert"
  | "hourglass"
  | "upload"
  | "file"
  | "chevron"
  | "sprout"
  | "pencil"
  | "sparkle";
```

- [ ] **Step 4: Write the IconBase implementation**

```tsx
// src/components/icons/IconBase.tsx
"use client";

import { Box } from "@mui/material";
import { keyframes } from "@mui/system";
import type { ReactNode } from "react";
import { useReducedMotion } from "./useReducedMotion";
import type { IconProps } from "./types";

// Flame flicker — matches the lookbook `flick` keyframes (transform-origin set below).
const flick = keyframes`
  0%, 100% { transform: scale(1) rotate(-1deg); }
  50% { transform: scale(1.12) rotate(1.5deg); }
`;

// Self-drawing stroke — matches the lookbook `draw` keyframes (targets [data-draw]).
const draw = keyframes`
  to { stroke-dashoffset: 0; }
`;

/**
 * IconBase — shared primitive behind every Nhà Nhỏ line icon. 24×24, stroke 2,
 * round caps/joins, `stroke: currentColor` so color comes from the consumer's
 * `sx`/`color` (never hardcoded). `animate` runs a CSS keyframe animation that
 * is suppressed under `prefers-reduced-motion`. Per-icon components pass their
 * exact inner SVG markup as children. See docs/design_philosophy.md (Icon system).
 */
export default function IconBase({
  size = 24,
  title,
  animate,
  className,
  sx,
  children,
}: IconProps & { children: ReactNode }) {
  const reduced = useReducedMotion();
  const effectiveAnimate = reduced ? undefined : animate;

  return (
    <Box
      component="svg"
      className={className}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      focusable="false"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      data-animate={effectiveAnimate}
      sx={[
        {
          display: "inline-block",
          flexShrink: 0,
          verticalAlign: "-0.125em",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 2,
          strokeLinecap: "round",
          strokeLinejoin: "round",
        },
        effectiveAnimate === "flicker" && {
          transformOrigin: "center bottom",
          animation: `${flick} 1.6s ease-in-out infinite`,
        },
        effectiveAnimate === "draw" && {
          "& [data-draw]": {
            strokeDasharray: 24,
            strokeDashoffset: 24,
            animation: `${draw} 0.4s ease forwards`,
          },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {title ? <title>{title}</title> : null}
      {children}
    </Box>
  );
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm run test -- IconBase`
Expected: PASS (6 tests).

- [ ] **Step 6: Commit**

```bash
git add src/components/icons/types.ts src/components/icons/IconBase.tsx src/components/icons/IconBase.test.tsx
git commit -m "feat(icons): IconBase primitive + types (D-162)"
```

---

### Task 3: Icon batch A — navigation, action, lesson (10 icons)

**Files:**

- Create: `src/components/icons/BookOpenIcon.tsx`, `BookIcon.tsx`, `PlayIcon.tsx`, `HelpIcon.tsx`, `ChatIcon.tsx`, `ChevronIcon.tsx`, `ArrowIcon.tsx`, `XIcon.tsx`, `CheckIcon.tsx`, `CheckCircleIcon.tsx` (all under `src/components/icons/`)
- Test: `src/components/icons/icons.test.tsx` (created here, extended in Tasks 4–5)

**Interfaces:**

- Consumes: `IconBase` (default export) + `IconProps` from Task 2.
- Produces: 10 named default-export components, each `(props: IconProps) => JSX.Element`. `PlayIcon` marks its triangle `data-pulse` (for parent-hover pulse). `CheckIcon` marks its stroke `data-draw`; `CheckCircleIcon` marks only its check path `data-draw`.

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/icons/icons.test.tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../test/render";
import BookOpenIcon from "./BookOpenIcon";
import BookIcon from "./BookIcon";
import PlayIcon from "./PlayIcon";
import HelpIcon from "./HelpIcon";
import ChatIcon from "./ChatIcon";
import ChevronIcon from "./ChevronIcon";
import ArrowIcon from "./ArrowIcon";
import XIcon from "./XIcon";
import CheckIcon from "./CheckIcon";
import CheckCircleIcon from "./CheckCircleIcon";
import type { IconProps } from "./types";

type IconComp = (props: IconProps) => React.JSX.Element;

// [Component, a distinctive path/attr fragment copied from the mockup markup]
const BATCH_A: Array<[string, IconComp, string]> = [
  ["book-open", BookOpenIcon, "M12 6.5C10.5 5.5 8 5 4 5v13"],
  ["book", BookIcon, "M6 3h11a2 2 0 0 1 2 2v15"],
  ["play", PlayIcon, "M8 5.5v13l11-6.5-11-6.5Z"],
  ["help", HelpIcon, "M9.2 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4"],
  ["chat", ChatIcon, "M20 12a7.5 7.5 0 0 1-10.8 6.7L4 20l1.3-4A7.5 7.5 0 1 1 20 12Z"],
  ["chevron", ChevronIcon, "m6 9 6 6 6-6"],
  ["arrow", ArrowIcon, "M5 12h13M13 6l6 6-6 6"],
  ["x", XIcon, "m6 6 12 12M18 6 6 18"],
  ["check", CheckIcon, "m5 12.5 4.5 4.5L19 6.5"],
  ["check-circle", CheckCircleIcon, "m8.5 12 2.4 2.4L16 9"],
];

describe("icon batch A", () => {
  it.each(BATCH_A)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("PlayIcon exposes a [data-pulse] hook for parent-hover animation", () => {
    const { container } = renderWithProviders(<PlayIcon />);
    expect(container.querySelector("[data-pulse]")).not.toBeNull();
  });

  it("CheckIcon and CheckCircleIcon mark a [data-draw] stroke for self-draw", () => {
    const check = renderWithProviders(<CheckIcon />);
    expect(check.container.querySelector("[data-draw]")).not.toBeNull();
    const circle = renderWithProviders(<CheckCircleIcon />);
    expect(circle.container.querySelector("[data-draw]")).not.toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- icons.test`
Expected: FAIL — icon modules not found.

- [ ] **Step 3: Create the 10 icon components**

Each file follows the same shape. Full contents:

```tsx
// src/components/icons/BookOpenIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function BookOpenIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 6.5C10.5 5.5 8 5 4 5v13c4 0 6.5.5 8 1.5 1.5-1 4-1.5 8-1.5V5c-4 0-6.5.5-8 1.5Z" />
      <path d="M12 6.5v13" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/BookIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function BookIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 3h11a2 2 0 0 1 2 2v15a1 1 0 0 0-1-1H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
      <path d="M6 19a2 2 0 0 0-2 2" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/PlayIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function PlayIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path data-pulse d="M8 5.5v13l11-6.5-11-6.5Z" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/HelpIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function HelpIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9.2 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4" />
      <circle cx="12" cy="17.5" r=".6" fill="currentColor" />
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/ChatIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ChatIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M20 12a7.5 7.5 0 0 1-10.8 6.7L4 20l1.3-4A7.5 7.5 0 1 1 20 12Z" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/ChevronIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ChevronIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m6 9 6 6 6-6" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/ArrowIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ArrowIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 12h13M13 6l6 6-6 6" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/XIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function XIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m6 6 12 12M18 6 6 18" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/CheckIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function CheckIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path data-draw d="m5 12.5 4.5 4.5L19 6.5" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/CheckCircleIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function CheckCircleIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path data-draw d="m8.5 12 2.4 2.4L16 9" />
    </IconBase>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- icons.test`
Expected: PASS (batch A: 10 parametrized + 2 = 12 assertions).

- [ ] **Step 5: Commit**

```bash
git add src/components/icons/BookOpenIcon.tsx src/components/icons/BookIcon.tsx src/components/icons/PlayIcon.tsx src/components/icons/HelpIcon.tsx src/components/icons/ChatIcon.tsx src/components/icons/ChevronIcon.tsx src/components/icons/ArrowIcon.tsx src/components/icons/XIcon.tsx src/components/icons/CheckIcon.tsx src/components/icons/CheckCircleIcon.tsx src/components/icons/icons.test.tsx
git commit -m "feat(icons): batch A — nav/action/lesson icons (D-162)"
```

---

### Task 4: Icon batch B — meta & status (10 icons)

**Files:**

- Create: `src/components/icons/ClockIcon.tsx`, `HeartIcon.tsx`, `UsersIcon.tsx`, `LockIcon.tsx`, `GlobeIcon.tsx`, `AlertIcon.tsx`, `FileIcon.tsx`, `UploadIcon.tsx`, `HourglassIcon.tsx`, `TargetIcon.tsx`
- Modify: `src/components/icons/icons.test.tsx` (add batch B block)

**Interfaces:**

- Consumes: `IconBase`, `IconProps`.
- Produces: 10 named default-export components `(props: IconProps) => JSX.Element`.

- [ ] **Step 1: Add the failing test block**

Append to `src/components/icons/icons.test.tsx` (add imports at top, new `describe` at bottom):

```tsx
import ClockIcon from "./ClockIcon";
import HeartIcon from "./HeartIcon";
import UsersIcon from "./UsersIcon";
import LockIcon from "./LockIcon";
import GlobeIcon from "./GlobeIcon";
import AlertIcon from "./AlertIcon";
import FileIcon from "./FileIcon";
import UploadIcon from "./UploadIcon";
import HourglassIcon from "./HourglassIcon";
import TargetIcon from "./TargetIcon";

const BATCH_B: Array<[string, IconComp, string]> = [
  ["clock", ClockIcon, "M12 8v4.2l2.8 1.8"],
  ["heart", HeartIcon, "M12 20s-7-4.4-9.3-8.6C1 8 2.8 4.5 6.2 4.5"],
  ["users", UsersIcon, "M3.5 19a5.5 5.5 0 0 1 11 0"],
  ["lock", LockIcon, "M8 10.5V7a4 4 0 0 1 8 0v3.5"],
  ["globe", GlobeIcon, "M3.5 12h17M12 3.5c2.5 2.3 2.5 14.7 0 17"],
  ["alert", AlertIcon, "M12 4 2.5 20h19L12 4Z"],
  ["file", FileIcon, "M13 3v6h6"],
  ["upload", UploadIcon, "M12 15V4M8 8l4-4 4 4"],
  ["hourglass", HourglassIcon, "M7 3c0 5 5 6 5 9M17 3c0 5-5 6-5 9"],
  ["target", TargetIcon, 'cx="12" cy="12" r="4.5"'],
];

describe("icon batch B", () => {
  it.each(BATCH_B)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- icons.test`
Expected: FAIL — batch B modules not found.

- [ ] **Step 3: Create the 10 icon components**

```tsx
// src/components/icons/ClockIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function ClockIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 8v4.2l2.8 1.8" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/HeartIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function HeartIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 20s-7-4.4-9.3-8.6C1 8 2.8 4.5 6.2 4.5c2 0 3.2 1.1 3.8 2 .6-.9 1.8-2 3.8-2 3.4 0 5.2 3.5 3.5 6.9C19 15.6 12 20 12 20Z" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/UsersIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function UsersIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
      <path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M17.5 13.5A5.5 5.5 0 0 1 20.5 18.5" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/LockIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function LockIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
      <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/GlobeIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function GlobeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.5 2.3 2.5 14.7 0 17M12 3.5c-2.5 2.3-2.5 14.7 0 17" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/AlertIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function AlertIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 4 2.5 20h19L12 4Z" />
      <path d="M12 10v4" />
      <circle cx="12" cy="17.4" r=".6" fill="currentColor" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/FileIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function FileIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9l-6-6Z" />
      <path d="M13 3v6h6" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/UploadIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function UploadIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 15V4M8 8l4-4 4 4" />
      <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/HourglassIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function HourglassIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9M17 3c0 5-5 6-5 9M7 21c0-5 5-6 5-9M17 21c0-5-5-6-5-9" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/TargetIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function TargetIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r=".8" fill="currentColor" />
    </IconBase>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- icons.test`
Expected: PASS (batch A + batch B).

- [ ] **Step 5: Commit**

```bash
git add src/components/icons/ClockIcon.tsx src/components/icons/HeartIcon.tsx src/components/icons/UsersIcon.tsx src/components/icons/LockIcon.tsx src/components/icons/GlobeIcon.tsx src/components/icons/AlertIcon.tsx src/components/icons/FileIcon.tsx src/components/icons/UploadIcon.tsx src/components/icons/HourglassIcon.tsx src/components/icons/TargetIcon.tsx src/components/icons/icons.test.tsx
git commit -m "feat(icons): batch B — meta/status icons (D-162)"
```

---

### Task 5: Icon batch C — gamification & brand (7 icons) + barrel

**Files:**

- Create: `src/components/icons/FlameIcon.tsx`, `MedalIcon.tsx`, `CrownIcon.tsx`, `StackIcon.tsx`, `SproutIcon.tsx`, `PencilIcon.tsx`, `SparkleIcon.tsx`
- Create: `src/components/icons/index.ts`
- Modify: `src/components/icons/icons.test.tsx` (add batch C block + full-count assertion)

**Interfaces:**

- Consumes: `IconBase`, `IconProps`, all 27 icon components.
- Produces: 7 named default-export components; `src/components/icons/index.ts` barrel exporting `IconBase`, `useReducedMotion`, all 27 icons (named exports), and re-exporting `types`.

- [ ] **Step 1: Add the failing test block**

Append to `src/components/icons/icons.test.tsx`:

```tsx
import FlameIcon from "./FlameIcon";
import MedalIcon from "./MedalIcon";
import CrownIcon from "./CrownIcon";
import StackIcon from "./StackIcon";
import SproutIcon from "./SproutIcon";
import PencilIcon from "./PencilIcon";
import SparkleIcon from "./SparkleIcon";

const BATCH_C: Array<[string, IconComp, string]> = [
  ["flame", FlameIcon, "M12 3c1 3 4 4.5 4 8a4 4 0 0 1-8 0"],
  ["medal", MedalIcon, "m8.5 9.5-3-6M15.5 9.5l3-6"],
  ["crown", CrownIcon, "M4 18h16M4 18 3 8l5 4 4-7 4 7 5-4-1 10"],
  ["stack", StackIcon, "M12 3.5 21 8l-9 4.5L3 8l9-4.5Z"],
  ["sprout", SproutIcon, "M12 13c0-3 2.5-5 6-5 0 3-2.5 5-6 5Z"],
  ["pencil", PencilIcon, "M15.5 5.5 18.5 8.5M4 20l1-4L16 5a2 2 0 0 1 3 3L8 19l-4 1Z"],
  ["sparkle", SparkleIcon, "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17"],
];

describe("icon batch C", () => {
  it.each(BATCH_C)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("covers all 27 icons across the three batches", () => {
    expect(BATCH_A.length + BATCH_B.length + BATCH_C.length).toBe(27);
  });

  it("FlameIcon runs the flicker animation when motion is allowed", () => {
    // matchMedia is undefined here → useReducedMotion returns false → animation on.
    const { container } = renderWithProviders(<FlameIcon animate="flicker" />);
    expect(container.querySelector("svg")).toHaveAttribute("data-animate", "flicker");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- icons.test`
Expected: FAIL — batch C modules not found.

- [ ] **Step 3: Create the 7 icon components**

```tsx
// src/components/icons/FlameIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function FlameIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3c1 3 4 4.5 4 8a4 4 0 0 1-8 0c0-1 .3-1.8.8-2.5C9 10 10 8 12 3Z" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/MedalIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function MedalIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="14" r="5" />
      <path d="m8.5 9.5-3-6M15.5 9.5l3-6M12 14v0" />
      <path
        d="m12 12.4 1 2 2 .2-1.5 1.4.4 2-1.9-1-1.9 1 .4-2L9 14.6l2-.2 1-2Z"
        fill="currentColor"
        stroke="none"
      />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/CrownIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function CrownIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 18h16M4 18 3 8l5 4 4-7 4 7 5-4-1 10" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/StackIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function StackIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3.5 21 8l-9 4.5L3 8l9-4.5Z" />
      <path d="m3 13 9 4.5L21 13" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/SproutIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function SproutIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 20v-7" />
      <path d="M12 13c0-3 2.5-5 6-5 0 3-2.5 5-6 5Z" />
      <path d="M12 15c0-3-2.5-5-6-5 0 3 2.5 5 6 5Z" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/PencilIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function PencilIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M15.5 5.5 18.5 8.5M4 20l1-4L16 5a2 2 0 0 1 3 3L8 19l-4 1Z" />
    </IconBase>
  );
}
```

```tsx
// src/components/icons/SparkleIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function SparkleIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path
        d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"
        fill="currentColor"
        stroke="none"
      />
    </IconBase>
  );
}
```

- [ ] **Step 4: Create the barrel**

```ts
// src/components/icons/index.ts
export { default as IconBase } from "./IconBase";
export { useReducedMotion } from "./useReducedMotion";
export type { IconProps, IconAnimation, IconName } from "./types";

export { default as BookOpenIcon } from "./BookOpenIcon";
export { default as BookIcon } from "./BookIcon";
export { default as PlayIcon } from "./PlayIcon";
export { default as HelpIcon } from "./HelpIcon";
export { default as ChatIcon } from "./ChatIcon";
export { default as ClockIcon } from "./ClockIcon";
export { default as HeartIcon } from "./HeartIcon";
export { default as CheckIcon } from "./CheckIcon";
export { default as CheckCircleIcon } from "./CheckCircleIcon";
export { default as XIcon } from "./XIcon";
export { default as ArrowIcon } from "./ArrowIcon";
export { default as UsersIcon } from "./UsersIcon";
export { default as FlameIcon } from "./FlameIcon";
export { default as TargetIcon } from "./TargetIcon";
export { default as MedalIcon } from "./MedalIcon";
export { default as CrownIcon } from "./CrownIcon";
export { default as StackIcon } from "./StackIcon";
export { default as LockIcon } from "./LockIcon";
export { default as GlobeIcon } from "./GlobeIcon";
export { default as AlertIcon } from "./AlertIcon";
export { default as HourglassIcon } from "./HourglassIcon";
export { default as UploadIcon } from "./UploadIcon";
export { default as FileIcon } from "./FileIcon";
export { default as ChevronIcon } from "./ChevronIcon";
export { default as SproutIcon } from "./SproutIcon";
export { default as PencilIcon } from "./PencilIcon";
export { default as SparkleIcon } from "./SparkleIcon";
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm run test -- icons.test`
Expected: PASS (all three batches + count + flicker).

- [ ] **Step 6: Verify the whole suite + lint + build are green**

Run: `npm run test`
Expected: PASS — full suite (prior ~1048 tests + the new icon tests), no regressions.

Run: `npm run lint`
Expected: no new errors.

Run: `npm run build`
Expected: succeeds (if a stale-route type error appears, `rm -rf .next` and rebuild per CLAUDE.md).

- [ ] **Step 7: Commit**

```bash
git add src/components/icons/FlameIcon.tsx src/components/icons/MedalIcon.tsx src/components/icons/CrownIcon.tsx src/components/icons/StackIcon.tsx src/components/icons/SproutIcon.tsx src/components/icons/PencilIcon.tsx src/components/icons/SparkleIcon.tsx src/components/icons/index.ts src/components/icons/icons.test.tsx
git commit -m "feat(icons): batch C — gamification/brand icons + barrel (D-162)"
```

---

### Task 6: Documentation + Decision Log + memory

**Files:**

- Modify: `docs/design_philosophy.md` (add an "Icon system" subsection)
- Modify: `docs/learning-platform-redesign.md` (D-162 addendum)
- Modify: `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\ui-rebuild-playful-editorial.md` + `MEMORY.md` (progress update)

**Interfaces:** none (docs only).

- [ ] **Step 1: Read the target docs to find insertion points**

Read `docs/design_philosophy.md` (locate the typography/§ sections and any existing icon or motion guidance) and `docs/learning-platform-redesign.md` (locate the D-162 entry). Do not guess line numbers — read first, then edit near the relevant existing section.

- [ ] **Step 2: Add the Icon system subsection to `docs/design_philosophy.md`**

Insert this block after the typography section (or wherever iconography naturally belongs):

```markdown
## Icon system (Foundation B, D-162)

Custom line-icon set at `src/components/icons/` — 24×24, `stroke-width` 2, round
caps/joins (to match the rounded Baloo 2 / Be Vietnam Pro type). Each icon is its
own React component (`<FlameIcon />`, `<CheckIcon />`, …) built on the shared
`IconBase` primitive; import from `@/components/icons`.

- **Color** comes from `currentColor` — set it on the consumer via `sx={{ color:
"primary.main" }}` (or any palette token). Never hardcode a color in an icon.
- **Size** via the `size` prop (px, default 24).
- **Accessibility:** decorative by default (`aria-hidden`); pass `title` to make it
  an `role="img"` labelled graphic.
- **Motion:** `animate="flicker"` (flame) or `animate="draw"` (self-drawing stroke,
  targets the `[data-draw]` path). All animation is suppressed under
  `prefers-reduced-motion`. `PlayIcon` exposes a `[data-pulse]` hook so a parent
  can pulse it on hover.
- **Coexistence rule:** these custom icons run alongside `@mui/icons-material`
  during the per-surface rollout. New or restyled components MUST use the custom
  icons; MUI icons remain only on surfaces not yet converted and are removed as
  each surface is reworked. (No enforced ESLint ban yet — it would fail the ~99
  files still on MUI icons.)
```

- [ ] **Step 3: Append the D-162 addendum in `docs/learning-platform-redesign.md`**

Add to the D-162 entry (Playful Editorial):

```markdown
- **Foundation B (icon system) — shipped.** Custom 24×24 line-icon set (27 icons)
  as per-icon React components on a shared `IconBase` primitive at
  `src/components/icons/`; `currentColor` theming, `size`/`title` props,
  `flicker`/`draw` animations gated by `prefers-reduced-motion`. Runs alongside
  `@mui/icons-material` under a coexistence rule (new/restyled surfaces use the
  custom set; MUI removed per-surface during rollout). Next: Foundation C
  (component restyles), then teacher-studio rollout.
```

- [ ] **Step 4: Update the memory files**

In `memory/ui-rebuild-playful-editorial.md`, under "Progress", change the "NEXT — Foundation B" line to reflect it is DONE and note the two owner decisions (per-icon components; primitive-alongside-MUI + coexistence rule). Update the corresponding `MEMORY.md` one-line pointer if its hook mentions Foundation B as pending.

- [ ] **Step 5: Commit**

```bash
git add docs/design_philosophy.md docs/learning-platform-redesign.md
git commit -m "docs: icon system (Foundation B) + D-162 addendum"
```

(The memory files live outside the repo and are not committed.)

---

## Self-Review

**Spec coverage (§5 Icon system):**

- 24×24, stroke 2, round caps → `IconBase` (Task 2). ✓
- `currentColor` theming → `IconBase` stroke + docs (Tasks 2, 6). ✓
- Animatable, respects reduced-motion → `animate` prop + `useReducedMotion` (Tasks 1, 2). ✓
- Full icon list (27) → batches A/B/C (Tasks 3–5). ✓
- "React icon component … reuse-first" → confirmed no existing custom icon primitive; per-icon components on shared base (owner decision). ✓
- Lively animations (flame flicker, self-drawing check, play pulse hook) → flicker/draw + `[data-pulse]` (Tasks 2, 3, 5). ✓

**Placeholder scan:** none — every step has concrete code/commands.

**Type consistency:** `IconProps`/`IconAnimation`/`IconName` defined in Task 2 `types.ts`; every icon consumes `IconProps`; `IconBase` default export consistent across all consumers and the barrel; test helper `IconComp` matches `(props: IconProps) => JSX.Element`. ✓

**Notes:** `data-draw`/`data-pulse`/`focusable` are valid JSX DOM attributes (lowercase passthrough). Distinctive-fragment test strings are exact substrings of the emitted `innerHTML` (jsdom lowercases/normalizes attribute quoting to double quotes, matching the `target` fragment's escaped quotes).
