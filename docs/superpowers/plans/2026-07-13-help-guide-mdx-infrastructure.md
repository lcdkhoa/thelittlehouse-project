# Help Guide MDX Infrastructure — Implementation Plan (Plan 1 of 3)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the shipped typed-config + i18n-keyed `/help` page with a per-group MDX content
model and real docs-site routing (`/help` overview + `/help/[slug]`), migrating the 3
already-written groups (getStarted, quiz, grading) to MDX with their existing copy. The other 6
groups become simple "coming soon" MDX stub pages — full content for them is Plan 2, and real
screenshots are Plan 3.

**Architecture:** `src/lib/help-content.ts` (fs + gray-matter) reads `src/app/help/content/*.mdx`
files, each with bilingual `{ en, vi }` frontmatter and a body containing both languages' prose
side by side inside `<LocaleContent locale="en|vi">` blocks. `src/app/help/layout.tsx` renders the
persistent sidebar/mobile nav around two routes: `/help` (overview grid of group cards) and
`/help/[slug]` (one group's MDX body + a right-hand "On this page" TOC built from its headings).

**Tech Stack:** Next.js 16 App Router (Server Components, `generateStaticParams`), `next-mdx-remote/rsc`
(already a dependency), `gray-matter` (already a dependency), `rehype-slug` +
`rehype-autolink-headings` (already dependencies), MUI 9, this project's existing `LocaleContext`/i18n.

## Global Constraints

- `@/*` path alias → `src/*`.
- Server-only modules (`src/lib/help-content.ts`, route files) import `"server-only"` at the top.
- No hardcoded colors/sizes — pull from `theme.palette.*`/`theme.typography.*`. No dark-mode
  selectors (app is light-only).
- UI chrome strings go through `help.*` i18n keys (`src/i18n/messages/{vi,en}.ts`); long-form doc
  prose lives in MDX via `<LocaleContent>` — this is the explicit, spec-approved exception to the
  project's "every string through i18n" rule (see
  `docs/superpowers/specs/2026-07-13-teacher-help-guide-mdx-redesign.md` §4).
- `/help` and `/help/[slug]` stay statically renderable — no DB reads, no `dynamic`/`runtime` exports.
- Reuse `resolveLocale()` (`src/utils/resolve-locale.ts`) for any `{ en, vi }` field — never index
  it directly.
- Prettier + ESLint are the source of truth for style; run `npm run format` before each commit.
- Vitest projects: `src/lib/**`/`src/utils/**` → node env ("unit"); `src/components/**` → jsdom env
  ("dom"). `src/app/**/layout.tsx` and `src/app/**/page.tsx` are excluded from coverage (exercised
  via manual/E2E smoke, not unit tests) — this plan's final task is a manual smoke check, not a
  route-file unit test.

---

### Task 1: `help-content.ts` — MDX content loader

**Files:**

- Create: `src/lib/help-content.ts`
- Test: `src/lib/help-content.test.ts`

**Interfaces:**

- Produces: `HelpGroupStatus = "ready" | "comingSoon"`; `HelpGroupMeta { slug, title:
LocalizedString, description: LocalizedString, status: HelpGroupStatus }`; `HelpGroupContent`
  (= `HelpGroupMeta & { content: string }`); `HELP_GROUP_ORDER: readonly string[]` (9 slugs, fixed
  display order); `getAllGroups(contentDir?: string): HelpGroupMeta[]`; `getGroupBySlug(slug:
string, contentDir?: string): HelpGroupContent | null`. Both functions accept an optional
  `contentDir` override (defaults to `src/app/help/content`) so they're testable against fixture
  directories without touching real content.
- Consumes: `LocalizedString` type from `@/utils/resolve-locale` (existing).

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/help-content.test.ts
import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getAllGroups, getGroupBySlug, HELP_GROUP_ORDER } from "./help-content";

let dir: string;

function writeFixture(slug: string, frontmatter: string, body = "hello") {
  fs.writeFileSync(path.join(dir, `${slug}.mdx`), `---\n${frontmatter}\n---\n\n${body}\n`);
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "help-content-"));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("getAllGroups", () => {
  it("parses frontmatter and sorts by HELP_GROUP_ORDER, not filename", () => {
    writeFixture(
      "quiz",
      'title:\n  en: "Quiz"\n  vi: "Quiz VI"\ndescription:\n  en: "d"\n  vi: "d"',
    );
    writeFixture(
      "getStarted",
      'title:\n  en: "Getting started"\n  vi: "Bat dau"\ndescription:\n  en: "d"\n  vi: "d"',
    );

    const groups = getAllGroups(dir);

    expect(groups.map((g) => g.slug)).toEqual(["getStarted", "quiz"]);
    expect(HELP_GROUP_ORDER.indexOf("getStarted")).toBeLessThan(HELP_GROUP_ORDER.indexOf("quiz"));
  });

  it('defaults status to "ready" and does not leak the raw content field', () => {
    writeFixture(
      "quiz",
      'title:\n  en: "Quiz"\n  vi: "Quiz VI"\ndescription:\n  en: "d"\n  vi: "d"',
    );

    const [group] = getAllGroups(dir);

    expect(group.status).toBe("ready");
    expect(group).not.toHaveProperty("content");
  });

  it("reads an explicit comingSoon status", () => {
    writeFixture(
      "backup",
      'title:\n  en: "Backup"\n  vi: "Sao luu"\ndescription:\n  en: "d"\n  vi: "d"\nstatus: comingSoon',
    );

    expect(getAllGroups(dir)[0].status).toBe("comingSoon");
  });

  it("throws when required bilingual frontmatter is missing", () => {
    writeFixture("broken", 'title:\n  en: "Only English"');

    expect(() => getAllGroups(dir)).toThrow(/missing required frontmatter/);
  });
});

describe("getGroupBySlug", () => {
  it("returns the parsed group including its raw MDX body", () => {
    writeFixture(
      "quiz",
      'title:\n  en: "Quiz"\n  vi: "Quiz VI"\ndescription:\n  en: "d"\n  vi: "d"',
      "## Heading\n\nBody text.",
    );

    const group = getGroupBySlug("quiz", dir);

    expect(group?.content.trim()).toBe("## Heading\n\nBody text.");
  });

  it("returns null for an unknown slug", () => {
    expect(getGroupBySlug("does-not-exist", dir)).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/help-content.test.ts`
Expected: FAIL — `Cannot find module './help-content'` (file doesn't exist yet).

- [ ] **Step 3: Write the implementation**

```ts
// src/lib/help-content.ts
import "server-only";

import fs from "fs";
import path from "path";
import matter from "gray-matter";
import type { LocalizedString } from "@/utils/resolve-locale";

export type HelpGroupStatus = "ready" | "comingSoon";

export interface HelpGroupMeta {
  slug: string;
  title: LocalizedString;
  description: LocalizedString;
  status: HelpGroupStatus;
}

export interface HelpGroupContent extends HelpGroupMeta {
  /** Raw MDX body — both locale blocks, not yet compiled. */
  content: string;
}

/** Fixed display order — code-owned, mirrors `GROUP_ICONS` in `groupIcons.ts`. */
export const HELP_GROUP_ORDER = [
  "getStarted",
  "authoring",
  "quiz",
  "grading",
  "classroom",
  "certificates",
  "appearance",
  "billing",
  "backup",
] as const;

const HELP_CONTENT_DIR = path.join(process.cwd(), "src/app/help/content");

function orderIndex(slug: string): number {
  const index = HELP_GROUP_ORDER.indexOf(slug as (typeof HELP_GROUP_ORDER)[number]);
  return index === -1 ? HELP_GROUP_ORDER.length : index;
}

function parseHelpFile(filePath: string, slug: string): HelpGroupContent {
  const raw = fs.readFileSync(filePath, "utf8");
  const { data, content } = matter(raw);

  if (!data.title?.en || !data.title?.vi || !data.description?.en || !data.description?.vi) {
    throw new Error(
      `help content "${slug}.mdx" is missing required frontmatter (title.{en,vi}, description.{en,vi})`,
    );
  }

  return {
    slug,
    title: data.title as LocalizedString,
    description: data.description as LocalizedString,
    status: data.status === "comingSoon" ? "comingSoon" : "ready",
    content,
  };
}

export function getAllGroups(contentDir: string = HELP_CONTENT_DIR): HelpGroupMeta[] {
  const files = fs.readdirSync(contentDir).filter((file) => file.endsWith(".mdx"));

  return files
    .map((file) => parseHelpFile(path.join(contentDir, file), file.replace(/\.mdx$/, "")))
    .sort((a, b) => orderIndex(a.slug) - orderIndex(b.slug))
    .map(({ content: _content, ...meta }) => meta);
}

export function getGroupBySlug(
  slug: string,
  contentDir: string = HELP_CONTENT_DIR,
): HelpGroupContent | null {
  const filePath = path.join(contentDir, `${slug}.mdx`);
  if (!fs.existsSync(filePath)) return null;
  return parseHelpFile(filePath, slug);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/help-content.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/help-content.ts src/lib/help-content.test.ts
git commit -m "feat(help): add MDX content loader for the help guide"
```

---

### Task 2: `LocaleContent` MDX component

**Files:**

- Create: `src/components/HelpGuide/LocaleContent.tsx`
- Test: `src/components/HelpGuide/LocaleContent.test.tsx`

**Interfaces:**

- Consumes: `useLocale()` from `@/contexts/LocaleContext` (existing).
- Produces: `LocaleContent({ locale: "en" | "vi", children: ReactNode })` — default export.

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/HelpGuide/LocaleContent.test.tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import LocaleContent from "./LocaleContent";

describe("<LocaleContent />", () => {
  it("renders its children when locale matches", () => {
    renderWithProviders(<LocaleContent locale="vi">Xin chào</LocaleContent>, { locale: "vi" });
    expect(screen.getByText("Xin chào")).toBeInTheDocument();
  });

  it("renders nothing when locale does not match", () => {
    renderWithProviders(<LocaleContent locale="vi">Xin chào</LocaleContent>, { locale: "en" });
    expect(screen.queryByText("Xin chào")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/HelpGuide/LocaleContent.test.tsx`
Expected: FAIL — `Cannot find module './LocaleContent'`.

- [ ] **Step 3: Write the implementation**

```tsx
// src/components/HelpGuide/LocaleContent.tsx
"use client";

import type { ReactNode } from "react";
import { useLocale, type Locale } from "@/contexts/LocaleContext";

interface LocaleContentProps {
  locale: Locale;
  children: ReactNode;
}

/**
 * MDX-only helper — renders children only when the current locale matches.
 * Usage inside a `.mdx` file: `<LocaleContent locale="en">...</LocaleContent>`.
 */
export default function LocaleContent({ locale, children }: LocaleContentProps) {
  const { locale: currentLocale } = useLocale();
  if (currentLocale !== locale) return null;
  return <>{children}</>;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/HelpGuide/LocaleContent.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/HelpGuide/LocaleContent.tsx src/components/HelpGuide/LocaleContent.test.tsx
git commit -m "feat(help): add LocaleContent MDX component"
```

---

### Task 3: `HelpTierBadge` MDX component

**Files:**

- Create: `src/components/HelpGuide/HelpTierBadge.tsx`
- Test: `src/components/HelpGuide/HelpTierBadge.test.tsx`
- Delete: none yet (old `HelpTopicCard.tsx` still references its own inline Chip — retired in Task 16)

**Interfaces:**

- Consumes: `useTranslation()` from `@/contexts/LocaleContext`; i18n keys `help.tierBadge.premium`/`help.tierBadge.ultra` (already exist, unchanged).
- Produces: `HelpTierBadge({ tier: "premium" | "ultra" })` — default export, exposed to MDX as `TierBadge`.

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/HelpGuide/HelpTierBadge.test.tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpTierBadge from "./HelpTierBadge";

describe("<HelpTierBadge />", () => {
  it("renders the translated premium label", () => {
    renderWithProviders(<HelpTierBadge tier="premium" />, { locale: "en" });
    expect(screen.getByText("Premium+")).toBeInTheDocument();
  });

  it("renders the translated ultra label", () => {
    renderWithProviders(<HelpTierBadge tier="ultra" />, { locale: "en" });
    expect(screen.getByText("Ultra")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/HelpGuide/HelpTierBadge.test.tsx`
Expected: FAIL — `Cannot find module './HelpTierBadge'`.

- [ ] **Step 3: Write the implementation**

```tsx
// src/components/HelpGuide/HelpTierBadge.tsx
"use client";

import { Chip } from "@mui/material";
import WorkspacePremiumOutlined from "@mui/icons-material/WorkspacePremiumOutlined";
import { useTranslation } from "@/contexts/LocaleContext";

interface HelpTierBadgeProps {
  tier: "premium" | "ultra";
}

/** MDX-only helper — the same lock-badge visual language as ModernPremiumFeature. */
export default function HelpTierBadge({ tier }: HelpTierBadgeProps) {
  const { t } = useTranslation();

  return (
    <Chip
      size="small"
      icon={<WorkspacePremiumOutlined sx={{ fontSize: "14px !important" }} />}
      label={t(`help.tierBadge.${tier}`)}
      sx={{
        bgcolor: "warning.light",
        color: "warning.dark",
        fontWeight: 800,
        fontSize: 11,
        my: 1,
      }}
    />
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/HelpGuide/HelpTierBadge.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/HelpGuide/HelpTierBadge.tsx src/components/HelpGuide/HelpTierBadge.test.tsx
git commit -m "feat(help): add HelpTierBadge MDX component"
```

---

### Task 4: `Steps`/`Step` MDX components

**Files:**

- Create: `src/components/HelpGuide/HelpSteps.tsx`
- Test: `src/components/HelpGuide/HelpSteps.test.tsx`

**Interfaces:**

- Produces: `Steps({ children: ReactNode })` and `Step({ title: string, image?: string, index?:
number, children: ReactNode })` — named exports. `Steps` injects `index` (0-based) into each
  `Step` child via `cloneElement`; callers never pass `index` themselves. `image`, when present, is
  a full relative id resolved to `/images/help/${image}.png` (e.g. `"getStarted/create-course-1"`)
  — no real images exist yet in this plan, so every `<Step>` in the content authored here omits it
  and falls back to the dashed placeholder frame (same visual as today's `HelpStepRow`).

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/HelpGuide/HelpSteps.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Step, Steps } from "./HelpSteps";

describe("<Steps />", () => {
  it("numbers each Step child starting at 1", () => {
    render(
      <Steps>
        <Step title="First">First body</Step>
        <Step title="Second">Second body</Step>
      </Steps>,
    );

    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("First")).toBeInTheDocument();
    expect(screen.getByText("First body")).toBeInTheDocument();
  });

  it("shows the dashed placeholder frame when a step has no image", () => {
    render(
      <Steps>
        <Step title="No image">Body</Step>
      </Steps>,
    );

    expect(screen.getByTestId("help-step-placeholder")).toBeInTheDocument();
  });

  it("renders a real image when the step has an image id", () => {
    render(
      <Steps>
        <Step title="With image" image="getStarted/create-course-1">
          Body
        </Step>
      </Steps>,
    );

    const img = screen.getByRole("img", { name: "With image" });
    expect(img).toHaveAttribute("src", expect.stringContaining("create-course-1"));
    expect(screen.queryByTestId("help-step-placeholder")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/HelpGuide/HelpSteps.test.tsx`
Expected: FAIL — `Cannot find module './HelpSteps'`.

- [ ] **Step 3: Write the implementation**

```tsx
// src/components/HelpGuide/HelpSteps.tsx
import { Box, Stack, Typography } from "@mui/material";
import ImageOutlined from "@mui/icons-material/ImageOutlined";
import NextImage from "next/image";
import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";

interface StepProps {
  title: string;
  image?: string;
  children: ReactNode;
  /** Injected by `<Steps>` — 0-based position. Do not pass explicitly. */
  index?: number;
}

export function Step({ title, image, children, index = 0 }: StepProps) {
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "26px 1fr", md: "30px 1fr 168px" },
        gap: 2,
        alignItems: "start",
        py: 2,
        borderTop: index === 0 ? "none" : "1px solid",
        borderColor: "divider",
      }}
    >
      <Box
        sx={{
          width: 26,
          height: 26,
          borderRadius: "50%",
          bgcolor: "primary.main",
          color: "primary.contrastText",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "var(--font-display)",
          fontWeight: 800,
          fontSize: 12.5,
        }}
      >
        {index + 1}
      </Box>
      <Box>
        <Typography sx={{ fontWeight: 700, fontSize: 14, mb: 0.5 }}>{title}</Typography>
        <Typography component="div" sx={{ fontSize: 13.5, color: "text.secondary" }}>
          {children}
        </Typography>
      </Box>
      <Box
        sx={{
          display: { xs: "none", md: "flex" },
          position: "relative",
          width: 168,
          height: 106,
          borderRadius: 1.5,
          overflow: "hidden",
          border: image ? "1px solid" : "1.5px dashed",
          borderColor: "divider",
          bgcolor: "background.default",
          alignItems: "center",
          justifyContent: "center",
          color: "text.disabled",
        }}
      >
        {image ? (
          <NextImage
            src={`/images/help/${image}.png`}
            alt={title}
            fill
            style={{ objectFit: "cover" }}
          />
        ) : (
          <ImageOutlined data-testid="help-step-placeholder" sx={{ fontSize: 22 }} />
        )}
      </Box>
    </Box>
  );
}

interface StepsProps {
  children: ReactNode;
}

export function Steps({ children }: StepsProps) {
  const items = Children.toArray(children).filter((child): child is ReactElement<StepProps> =>
    isValidElement(child),
  );

  return (
    <Stack component="ol" sx={{ listStyle: "none", m: 0, p: 0, my: 2.5 }}>
      {items.map((child, index) => (
        <Box key={child.key ?? index} component="li">
          {cloneElement(child, { index })}
        </Box>
      ))}
    </Stack>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/HelpGuide/HelpSteps.test.tsx`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/HelpGuide/HelpSteps.tsx src/components/HelpGuide/HelpSteps.test.tsx
git commit -m "feat(help): add Steps/Step MDX components"
```

---

### Task 5: MDX component map + `HelpMDXContent` renderer

**Files:**

- Create: `src/components/HelpGuide/mdx-components.tsx`
- Create: `src/components/HelpGuide/HelpMDXContent.tsx`
- Test: `src/components/HelpGuide/HelpMDXContent.test.tsx`

**Interfaces:**

- Consumes: `LocaleContent` (Task 2), `HelpTierBadge` (Task 3), `Steps`/`Step` (Task 4).
- Produces: `HelpMDXContent({ content: string })` — async default export (Server Component); renders
  into a `<div className="help-prose">` wrapper that `HelpTableOfContents` (Task 6) scopes its
  heading query to. Headings get `id` attributes via `rehype-slug`.

- [ ] **Step 1: Write the failing test**

`next-mdx-remote/rsc`'s `MDXRemote` is itself an async Server Component; calling `HelpMDXContent`
directly and awaiting it (rather than rendering it as JSX) resolves the element tree so RTL's
`render()` can mount it synchronously — same trick used to test any async Server Component.

```tsx
// src/components/HelpGuide/HelpMDXContent.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import HelpMDXContent from "./HelpMDXContent";

describe("<HelpMDXContent />", () => {
  it("compiles a heading with a slug id", async () => {
    const ui = await HelpMDXContent({ content: "## Create your first course" });
    render(ui);

    const heading = screen.getByRole("heading", { name: "Create your first course" });
    expect(heading.id).toBe("create-your-first-course");
  });

  it("renders custom components (Steps/Step) from MDX source", async () => {
    const ui = await HelpMDXContent({
      content: '<Steps>\n  <Step title="Do the thing">Body text.</Step>\n</Steps>',
    });
    render(ui);

    expect(screen.getByText("Do the thing")).toBeInTheDocument();
    expect(screen.getByText("Body text.")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/HelpGuide/HelpMDXContent.test.tsx`
Expected: FAIL — `Cannot find module './HelpMDXContent'`.

- [ ] **Step 3: Write the implementation**

```tsx
// src/components/HelpGuide/mdx-components.tsx
import type { MDXComponents } from "mdx/types";
import { Typography } from "@mui/material";
import LocaleContent from "./LocaleContent";
import HelpTierBadge from "./HelpTierBadge";
import { Step, Steps } from "./HelpSteps";

export const helpMdxComponents: MDXComponents = {
  LocaleContent,
  TierBadge: HelpTierBadge,
  Steps,
  Step,
  h2: (props) => (
    <Typography
      component="h2"
      variant="h5"
      sx={{
        fontFamily: "var(--font-display)",
        fontWeight: 800,
        mt: 5,
        mb: 1.5,
        scrollMarginTop: 96,
      }}
      {...props}
    />
  ),
  h3: (props) => (
    <Typography
      component="h3"
      variant="h6"
      sx={{ fontFamily: "var(--font-display)", fontWeight: 700, mt: 3, mb: 1, scrollMarginTop: 96 }}
      {...props}
    />
  ),
  p: (props) => <Typography sx={{ fontSize: 14, color: "text.secondary", mb: 1.5 }} {...props} />,
};
```

```tsx
// src/components/HelpGuide/HelpMDXContent.tsx
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypeSlug from "rehype-slug";
import { MDXRemote } from "next-mdx-remote/rsc";
import { helpMdxComponents } from "./mdx-components";

interface HelpMDXContentProps {
  content: string;
}

const mdxOptions = {
  mdxOptions: {
    rehypePlugins: [
      rehypeSlug,
      [
        rehypeAutolinkHeadings,
        { behavior: "wrap", properties: { className: ["help-heading-anchor"] } },
      ],
    ],
  },
};

/** Server Component — compiles and renders one group's raw MDX body. */
export default function HelpMDXContent({ content }: HelpMDXContentProps) {
  return (
    <div className="help-prose">
      <MDXRemote
        source={content}
        components={helpMdxComponents}
        options={mdxOptions as Parameters<typeof MDXRemote>[0]["options"]}
      />
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/HelpGuide/HelpMDXContent.test.tsx`
Expected: PASS (2 tests). If `MDXRemote` compilation errors under jsdom, apply
`superpowers:systematic-debugging` — the most likely cause is a missing `mdx/types` package
resolution; confirm with `npm ls @mdx-js/react` before changing test environment config.

- [ ] **Step 5: Commit**

```bash
git add src/components/HelpGuide/mdx-components.tsx src/components/HelpGuide/HelpMDXContent.tsx src/components/HelpGuide/HelpMDXContent.test.tsx
git commit -m "feat(help): add MDX component map and HelpMDXContent renderer"
```

---

### Task 6: `HelpTableOfContents`

**Files:**

- Create: `src/components/HelpGuide/HelpTableOfContents.tsx`
- Test: `src/components/HelpGuide/HelpTableOfContents.test.tsx`

**Interfaces:**

- Consumes: `Translator` type from `@/i18n`; i18n key `help.onThisPage` (added in Task 15).
- Produces: `HelpTableOfContents({ t: Translator, articleSelector?: string })` — default export,
  `"use client"`. Scans `articleSelector` (default `.help-prose`) for `h2`/`h3` elements on mount,
  renders a sticky nav linking to each by `id`, scrolls smoothly on click. Renders `null` when no
  headings are found.

- [ ] **Step 1: Write the failing test**

`IntersectionObserver` isn't implemented in jsdom — stub it locally so the component can mount;
this plan does not test the scroll-driven active-heading highlight (no existing precedent for that
in this codebase), only heading discovery and click-to-scroll, which is the behavior the group
pages actually depend on.

```tsx
// src/components/HelpGuide/HelpTableOfContents.test.tsx
import { beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HelpTableOfContents from "./HelpTableOfContents";

const t = (key: string) => key;

beforeAll(() => {
  class FakeIntersectionObserver {
    observe = vi.fn();
    disconnect = vi.fn();
    unobserve = vi.fn();
  }
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
});

function renderArticle(html: string) {
  const article = document.createElement("div");
  article.className = "help-prose";
  article.innerHTML = html;
  document.body.appendChild(article);
  return article;
}

describe("<HelpTableOfContents />", () => {
  it("renders nothing when the article has no headings", () => {
    renderArticle("<p>No headings here.</p>");
    const { container } = render(<HelpTableOfContents t={t} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists each h2/h3 found in the article, in document order", () => {
    renderArticle(
      '<h2 id="a">First topic</h2><h3 id="b">Sub topic</h3><h2 id="c">Second topic</h2>',
    );
    render(<HelpTableOfContents t={t} />);

    const items = screen.getAllByRole("button");
    expect(items.map((el) => el.textContent)).toEqual(["First topic", "Sub topic", "Second topic"]);
  });

  it("scrolls to the matching heading when a TOC entry is clicked", async () => {
    const article = renderArticle('<h2 id="target">Target heading</h2>');
    const heading = article.querySelector("#target") as HTMLElement;
    heading.getBoundingClientRect = () => ({ top: 500 }) as DOMRect;
    window.scrollTo = vi.fn();

    render(<HelpTableOfContents t={t} />);
    await userEvent.click(screen.getByRole("button", { name: "Target heading" }));

    expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: "smooth" }));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/HelpGuide/HelpTableOfContents.test.tsx`
Expected: FAIL — `Cannot find module './HelpTableOfContents'`.

- [ ] **Step 3: Write the implementation**

```tsx
// src/components/HelpGuide/HelpTableOfContents.tsx
"use client";

import { Box, Stack, Typography } from "@mui/material";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import { useEffect, useRef, useState } from "react";
import type { Translator } from "@/i18n";

interface TocItem {
  id: string;
  text: string;
  level: number;
}

interface HelpTableOfContentsProps {
  t: Translator;
  articleSelector?: string;
}

export default function HelpTableOfContents({
  t,
  articleSelector = ".help-prose",
}: HelpTableOfContentsProps) {
  const [toc, setToc] = useState<TocItem[]>([]);
  const [activeId, setActiveId] = useState("");
  const observerRef = useRef<IntersectionObserver | null>(null);

  useEffect(() => {
    const article = document.querySelector(articleSelector);
    if (!article) return;

    const headingEls = Array.from(article.querySelectorAll<HTMLElement>("h2, h3"));
    const items = headingEls
      .map((el) => ({ id: el.id, text: el.textContent ?? "", level: Number(el.tagName[1]) }))
      .filter((item) => item.id);

    setToc(items);
  }, [articleSelector]);

  useEffect(() => {
    if (toc.length === 0) return;

    observerRef.current?.disconnect();
    observerRef.current = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) setActiveId(visible[0].target.id);
      },
      { rootMargin: "-90px 0px -60% 0px", threshold: 0 },
    );

    toc.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) observerRef.current?.observe(el);
    });

    return () => observerRef.current?.disconnect();
  }, [toc]);

  if (toc.length === 0) return null;

  const handleClick = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 90;
    window.scrollTo({ top, behavior: "smooth" });
  };

  return (
    <Box
      component="nav"
      aria-label={t("help.onThisPage")}
      sx={{
        position: "sticky",
        top: 88,
        maxHeight: "calc(100vh - 120px)",
        overflowY: "auto",
        borderRadius: 2.25,
        border: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
        p: 2,
      }}
    >
      <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1.5 }}>
        <MenuBookOutlined sx={{ fontSize: 16, color: "primary.main", opacity: 0.8 }} />
        <Typography
          variant="caption"
          sx={{
            fontWeight: 700,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            color: "text.secondary",
          }}
        >
          {t("help.onThisPage")}
        </Typography>
      </Stack>
      <Box component="ol" sx={{ m: 0, p: 0, listStyle: "none" }}>
        {toc.map((item) => {
          const isActive = activeId === item.id;
          return (
            <Box key={item.id} component="li" sx={{ pl: item.level === 3 ? 2 : 0, mb: 0.25 }}>
              <Box
                component="button"
                type="button"
                onClick={() => handleClick(item.id)}
                sx={{
                  all: "unset",
                  cursor: "pointer",
                  display: "block",
                  width: "100%",
                  px: 1.25,
                  py: 0.625,
                  borderRadius: 1.5,
                  fontSize: 12.5,
                  fontWeight: isActive ? 700 : 500,
                  color: isActive ? "primary.main" : "text.secondary",
                  bgcolor: isActive ? "action.selected" : "transparent",
                  "&:hover": { bgcolor: "action.hover", color: "primary.main" },
                }}
              >
                {item.text}
              </Box>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/HelpGuide/HelpTableOfContents.test.tsx`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/HelpGuide/HelpTableOfContents.tsx src/components/HelpGuide/HelpTableOfContents.test.tsx
git commit -m "feat(help): add HelpTableOfContents"
```

---

### Task 7: Author `getStarted.mdx` (real content, migrated from i18n)

**Files:**

- Create: `src/app/help/content/getStarted.mdx`

**Interfaces:**

- Consumes: `LocaleContent`, `TierBadge`, `Steps`, `Step` (all resolved via `helpMdxComponents` at
  render time — no import needed inside the `.mdx` file itself).

- [ ] **Step 1: Write the file**

```mdx
---
title:
  en: "Getting started"
  vi: "Bắt đầu"
description:
  en: "Open your first course and invite students in."
  vi: "Mở khóa học đầu tiên và mời học viên vào lớp."
---

<LocaleContent locale="en">

## Create your first course

Every course starts from the /teach dashboard with these four steps.

<Steps>
  <Step title='Click "Create new course"'>Top-right corner of your /teach dashboard.</Step>
  <Step title="Fill in the basics">
    Title, short description, category, and level (Beginner/Intermediate/Advanced).
  </Step>
  <Step title="Choose a visibility">
    Draft (only you can see it) · Public (anyone can enroll) · Private (invite only).
  </Step>
  <Step title="Save and start adding content">
    The course starts empty — add modules and lessons next, covered in "Building your course
    content".
  </Step>
</Steps>

## Private courses: invite students

<TierBadge tier="premium" />

How many private courses you can run depends on your plan — see Plans & billing.

<Steps>
  <Step title='Open the "Invite students" tab'>In the course editor, next to the Content tab.</Step>
  <Step title="Enter an email and send the invite">
    The invited person gets an email and can start learning as soon as they sign in.
  </Step>
</Steps>

## Group courses into a series

Optional — bundle related courses into a shelf shown on the course overview page.

<Steps>
  <Step title='Open the "Course series" tab'>
    Pick an existing series or create a new one right from the course editor.
  </Step>
</Steps>

</LocaleContent>

<LocaleContent locale="vi">

## Tạo khóa học đầu tiên

Từ trang /teach, mọi khóa học đều bắt đầu bằng 4 bước sau.

<Steps>
  <Step title='Bấm "Tạo khóa học mới"'>Ở góc trên bên phải bảng điều khiển /teach.</Step>
  <Step title="Điền thông tin cơ bản">
    Tên, mô tả ngắn, danh mục và cấp độ (Cơ bản/Trung cấp/Nâng cao).
  </Step>
  <Step title="Chọn chế độ hiển thị">
    Nháp (chỉ mình bạn thấy) · Công khai (ai cũng đăng ký được) · Riêng tư (chỉ người được mời).
  </Step>
  <Step title="Lưu và bắt đầu soạn nội dung">
    Khóa học được tạo trống — bước tiếp theo là thêm Module/Bài học, xem mục "Soạn nội dung khóa
    học".
  </Step>
</Steps>

## Khóa học Riêng tư: mời học viên

<TierBadge tier="premium" />

Số lượng khóa học Riêng tư tối đa phụ thuộc gói của bạn — xem mục Gói & Thanh toán.

<Steps>
  <Step title='Mở tab "Mời học viên"'>Trong trang chỉnh sửa khóa học, cạnh tab Nội dung.</Step>
  <Step title="Nhập email và gửi lời mời">
    Người được mời sẽ nhận email và có thể vào học ngay sau khi đăng nhập.
  </Step>
</Steps>

## Ghép khóa học vào một Chuỗi (Series)

Tùy chọn — gom các khóa học liên quan lại thành một kệ sách hiển thị trên trang tổng quan.

<Steps>
  <Step title='Vào tab "Chuỗi khóa học"'>
    Chọn chuỗi có sẵn hoặc tạo chuỗi mới ngay trong trang chỉnh sửa.
  </Step>
</Steps>

</LocaleContent>
```

- [ ] **Step 2: Verify it parses**

Run: `node -e "const m=require('gray-matter'); const fs=require('fs'); const {data}=m(fs.readFileSync('src/app/help/content/getStarted.mdx','utf8')); console.log(JSON.stringify(data))"`
Expected: `{"title":{"en":"Getting started","vi":"Bắt đầu"},"description":{"en":"Open your first course and invite students in.","vi":"Mở khóa học đầu tiên và mời học viên vào lớp."}}`

- [ ] **Step 3: Commit**

```bash
git add src/app/help/content/getStarted.mdx
git commit -m "content(help): migrate getStarted group to MDX"
```

---

### Task 8: Author `quiz.mdx` (real content, migrated from i18n)

**Files:**

- Create: `src/app/help/content/quiz.mdx`

- [ ] **Step 1: Write the file**

```mdx
---
title:
  en: "Quizzes & assessments"
  vi: "Quiz & Kiểm tra"
description:
  en: "Write questions, manage your question bank, and keep quizzes honest."
  vi: "Ra đề, quản lý ngân hàng câu hỏi và giám sát tính trung thực khi làm bài."
---

<LocaleContent locale="en">

## Add questions to a quiz

Eight question types are supported: single choice, multiple choice, true/false,
fill-in-the-blank, matching, chart, drag-and-drop classification, and grouped questions.

<Steps>
  <Step title="Open a quiz lesson">In the module tree, click "Add question".</Step>
  <Step title="Pick a question type">
    Each type has its own editor — drag-and-drop for classification, direct drawing for charts.
  </Step>
  <Step title="Set a time limit & retry policy">
    How many retries a student gets depends on your plan as the teacher, not the student's.
  </Step>
</Steps>

## Shared question bank

<TierBadge tier="premium" />

Your own reusable question library, shared across courses. Capacity by plan: Free 50 ·
Premium 500 · Ultra 5000.

<Steps>
  <Step title='Open "Question bank"'>
    A dedicated area in the teaching studio, separate from any one course.
  </Step>
  <Step title="Import questions from a Word file">
    Upload a .docx in the template format to add many questions at once.
  </Step>
  <Step title="Insert into a quiz">
    Pick existing questions to add to any course — no need to rewrite them.
  </Step>
</Steps>

## Turn on quiz proctoring

<TierBadge tier="premium" />

Blocks copying the question text, logs when a student leaves the tab, and asks them to retype
an honesty pledge before starting.

<Steps>
  <Step title='Open "Proctoring settings"'>In the course editor, under the Quiz section.</Step>
  <Step title="Turn on the checks you need">
    Clipboard blocking, tab-away tracking, and the honesty pledge each switch on independently.
  </Step>
  <Step title="Review the report in the gradebook">
    Each attempt is flagged if something looks off — drill into the per-question detail.
  </Step>
</Steps>

</LocaleContent>

<LocaleContent locale="vi">

## Thêm câu hỏi vào Quiz

Hỗ trợ 8 dạng câu hỏi: Một đáp án, Nhiều đáp án, Đúng/Sai, Điền khuyết, Ghép đôi, Biểu đồ,
Phân loại (kéo-thả), Câu hỏi nhóm.

<Steps>
  <Step title="Mở bài học loại Quiz">Trong cây Module, bấm "Thêm câu hỏi".</Step>
  <Step title="Chọn dạng câu hỏi">
    Mỗi dạng có khung soạn riêng — kéo-thả cho Phân loại, vẽ trực tiếp cho Biểu đồ.
  </Step>
  <Step title="Đặt thời gian & số lần làm lại">
    Số lần học viên được làm lại quiz phụ thuộc gói của bạn (giáo viên), không phải gói học viên.
  </Step>
</Steps>

## Ngân hàng câu hỏi dùng chung

<TierBadge tier="premium" />

Thư viện câu hỏi của riêng bạn, dùng lại giữa nhiều khóa học. Giới hạn số câu theo gói: Free 50 ·
Premium 500 · Ultra 5000.

<Steps>
  <Step title='Vào "Ngân hàng câu hỏi"'>
    Mục riêng trong khu vực dạy học, tách biệt với từng khóa học.
  </Step>
  <Step title="Nhập câu hỏi từ file Word">
    Tải lên .docx theo mẫu để thêm hàng loạt câu hỏi cùng lúc.
  </Step>
  <Step title="Chèn vào một Quiz">
    Chọn câu hỏi có sẵn để thêm vào bất kỳ khóa học nào — không cần soạn lại.
  </Step>
</Steps>

## Bật giám sát làm bài (Proctoring)

<TierBadge tier="premium" />

Ngăn sao chép đề bài, ghi nhận khi học viên rời tab, và yêu cầu gõ lại cam kết trung thực trước
khi thi.

<Steps>
  <Step title='Mở "Cấu hình giám sát"'>Trong trang chỉnh sửa khóa học, mục Quiz.</Step>
  <Step title="Bật từng cơ chế cần thiết">
    Chặn sao chép, theo dõi rời tab, cam kết trung thực — bật riêng từng mục.
  </Step>
  <Step title="Xem báo cáo trong Sổ điểm">
    Mỗi lượt thi có cờ cảnh báo nếu phát hiện dấu hiệu bất thường — xem chi tiết từng câu.
  </Step>
</Steps>

</LocaleContent>
```

- [ ] **Step 2: Verify it parses**

Run: `node -e "const m=require('gray-matter'); const fs=require('fs'); const {data}=m(fs.readFileSync('src/app/help/content/quiz.mdx','utf8')); console.log(JSON.stringify(data))"`
Expected: title/description objects for both locales, no error.

- [ ] **Step 3: Commit**

```bash
git add src/app/help/content/quiz.mdx
git commit -m "content(help): migrate quiz group to MDX"
```

---

### Task 9: Author `grading.mdx` (real content, migrated from i18n)

**Files:**

- Create: `src/app/help/content/grading.mdx`

- [ ] **Step 1: Write the file**

```mdx
---
title:
  en: "Assignments & gradebook"
  vi: "Bài tập & Sổ điểm"
description:
  en: "Collect written or file submissions, grade them, and track the whole class in one table."
  vi: "Ra bài tập tự luận/nộp file, chấm điểm và theo dõi cả lớp trong một bảng."
---

<LocaleContent locale="en">

## Create an assignment with a grading rubric

Assignments per course by plan: Free 2 · Premium 20 · Ultra unlimited.

<Steps>
  <Step title='Add an "Assignment" lesson'>
    Write the prompt and due date, and allow text and/or file submissions.
  </Step>
  <Step title="Add a rubric (optional)">
    Define criteria and point values so grading stays consistent across submissions.
  </Step>
</Steps>

## Grade submissions

See every submission for one assignment on a single screen.

<Steps>
  <Step title='Open "Manage submissions"'>
    A list of every student who has or hasn't submitted this assignment.
  </Step>
  <Step title="Score and leave feedback">
    Grade against the rubric (if any) and leave written feedback for each student.
  </Step>
</Steps>

## Gradebook & CSV export

<TierBadge tier="ultra" />

The gradebook itself is free on every plan — only the CSV export button needs Ultra.

<Steps>
  <Step title='Open the course "Gradebook"'>
    A matrix of students × every quiz/assignment, with proctoring flags where relevant.
  </Step>
  <Step title="Export to CSV">Download the full gradebook to archive or import elsewhere.</Step>
</Steps>

</LocaleContent>

<LocaleContent locale="vi">

## Tạo bài tập kèm rubric chấm điểm

Số bài tập tối đa mỗi khóa học theo gói: Free 2 · Premium 20 · Ultra không giới hạn.

<Steps>
  <Step title='Thêm bài học loại "Bài tập"'>
    Viết đề bài và hạn nộp, cho phép nộp văn bản và/hoặc tệp đính kèm.
  </Step>
  <Step title="Thêm rubric (tùy chọn)">
    Định nghĩa tiêu chí và thang điểm để chấm nhất quán giữa các bài nộp.
  </Step>
</Steps>

## Chấm bài nộp

Xem tất cả bài nộp của một bài tập trong một màn hình duy nhất.

<Steps>
  <Step title='Mở "Quản lý bài nộp"'>Danh sách toàn bộ học viên đã/chưa nộp cho bài tập này.</Step>
  <Step title="Cho điểm và nhận xét">
    Chấm theo rubric (nếu có) và để lại phản hồi bằng văn bản cho từng học viên.
  </Step>
</Steps>

## Sổ điểm & xuất CSV

<TierBadge tier="ultra" />

Bảng điểm này miễn phí cho mọi gói — chỉ riêng nút xuất CSV dành cho gói Ultra.

<Steps>
  <Step title='Mở "Sổ điểm" của khóa học'>
    Ma trận Học viên × từng Quiz/Bài tập, kèm cờ cảnh báo giám sát nếu có.
  </Step>
  <Step title="Xuất ra file CSV">
    Tải toàn bộ bảng điểm để lưu trữ hoặc nhập vào hệ thống khác.
  </Step>
</Steps>

</LocaleContent>
```

- [ ] **Step 2: Verify it parses**

Run: `node -e "const m=require('gray-matter'); const fs=require('fs'); const {data}=m(fs.readFileSync('src/app/help/content/grading.mdx','utf8')); console.log(JSON.stringify(data))"`
Expected: title/description objects for both locales, no error.

- [ ] **Step 3: Commit**

```bash
git add src/app/help/content/grading.mdx
git commit -m "content(help): migrate grading group to MDX"
```

---

### Task 10: Author the 6 stub group MDX files

**Files:**

- Create: `src/app/help/content/authoring.mdx`
- Create: `src/app/help/content/classroom.mdx`
- Create: `src/app/help/content/certificates.mdx`
- Create: `src/app/help/content/appearance.mdx`
- Create: `src/app/help/content/billing.mdx`
- Create: `src/app/help/content/backup.mdx`

**Interfaces:**

- Each file sets `status: comingSoon` in frontmatter — `HelpGroupCard` (Task 11) reads this to
  show a "Coming soon" chip on the overview grid. Full content for these 6 groups is Plan 2; this
  task only ports the existing group title/description and stub-topic labels as a short bilingual
  paragraph + bullet list.

- [ ] **Step 1: Write `authoring.mdx`**

```mdx
---
title:
  en: "Building your course content"
  vi: "Soạn nội dung khóa học"
description:
  en: "The module-and-lesson tree, and the block content editor."
  vi: "Cây Module → Bài học và trình soạn thảo khối nội dung."
status: comingSoon
---

<LocaleContent locale="en">

Detailed steps for this section are still being written. Here's what it will cover:

- Organize modules & lessons
- Write content in the block editor (text, images, video, math)

</LocaleContent>

<LocaleContent locale="vi">

Nội dung chi tiết đang được biên soạn. Phần này sẽ bao gồm:

- Sắp xếp Module & Bài học
- Soạn nội dung bằng trình soạn khối (văn bản, ảnh, video, công thức)

</LocaleContent>
```

- [ ] **Step 2: Write `classroom.mdx`**

```mdx
---
title:
  en: "Classroom & communication"
  vi: "Lớp học & Giao tiếp"
description:
  en: "Discussions, announcements, co-teachers, and live sessions."
  vi: "Thảo luận, thông báo, đồng giáo viên và buổi học trực tuyến."
status: comingSoon
---

<LocaleContent locale="en">

Detailed steps for this section are still being written. Here's what it will cover:

- Per-lesson discussion
- Send classroom announcements
- Invite a co-teacher
- Schedule a live session

</LocaleContent>

<LocaleContent locale="vi">

Nội dung chi tiết đang được biên soạn. Phần này sẽ bao gồm:

- Thảo luận theo bài học
- Gửi thông báo lớp học
- Mời đồng giáo viên
- Lên lịch buổi học trực tuyến

</LocaleContent>
```

- [ ] **Step 3: Write `certificates.mdx`**

```mdx
---
title:
  en: "Certificates"
  vi: "Chứng chỉ"
description:
  en: "Set up a certificate template and handle revocation requests."
  vi: "Cấu hình mẫu chứng chỉ và xử lý yêu cầu thu hồi."
status: comingSoon
---

<LocaleContent locale="en">

Detailed steps for this section are still being written. Here's what it will cover:

- Turn on completion certificates
- Customize the certificate template
- Handle a revocation request

</LocaleContent>

<LocaleContent locale="vi">

Nội dung chi tiết đang được biên soạn. Phần này sẽ bao gồm:

- Bật chứng chỉ hoàn thành
- Tùy chỉnh mẫu chứng chỉ
- Xử lý yêu cầu thu hồi

</LocaleContent>
```

- [ ] **Step 4: Write `appearance.mdx`**

```mdx
---
title:
  en: "Course appearance & branding"
  vi: "Giao diện & Thương hiệu khóa học"
description:
  en: "The accent color and theme skin your students will see."
  vi: "Màu nhấn và giao diện (theme skin) học viên sẽ thấy."
status: comingSoon
---

<LocaleContent locale="en">

Detailed steps for this section are still being written. Here's what it will cover:

- Change the course accent color
- Choose a theme skin

</LocaleContent>

<LocaleContent locale="vi">

Nội dung chi tiết đang được biên soạn. Phần này sẽ bao gồm:

- Đổi màu nhấn khóa học
- Chọn giao diện (theme skin)

</LocaleContent>
```

- [ ] **Step 5: Write `billing.mdx`**

```mdx
---
title:
  en: "Plans & billing"
  vi: "Gói & Thanh toán"
description:
  en: "Compare plans, upgrade, and manage payment."
  vi: "So sánh gói, nâng cấp và quản lý thanh toán."
status: comingSoon
---

<LocaleContent locale="en">

Detailed steps for this section are still being written. Here's what it will cover:

- Compare Free/Premium/Ultra
- Upgrade your plan
- Pay with VietQR
- Apply a discount code

</LocaleContent>

<LocaleContent locale="vi">

Nội dung chi tiết đang được biên soạn. Phần này sẽ bao gồm:

- So sánh Free/Premium/Ultra
- Nâng cấp gói
- Thanh toán qua VietQR
- Áp mã giảm giá

</LocaleContent>
```

- [ ] **Step 6: Write `backup.mdx`**

```mdx
---
title:
  en: "Course backup & restore"
  vi: "Sao lưu & Khôi phục khóa học"
description:
  en: "Export and restore everything you've authored."
  vi: "Xuất và phục hồi toàn bộ nội dung đã soạn."
status: comingSoon
---

<LocaleContent locale="en">

<TierBadge tier="ultra" />

Detailed steps for this section are still being written. Here's what it will cover:

- Download a backup (JSON)
- Restore a course from a backup

</LocaleContent>

<LocaleContent locale="vi">

<TierBadge tier="ultra" />

Nội dung chi tiết đang được biên soạn. Phần này sẽ bao gồm:

- Tải bản sao lưu (JSON)
- Khôi phục khóa học từ bản sao lưu

</LocaleContent>
```

- [ ] **Step 7: Verify all 9 content files parse together**

Run:

```bash
node -e "
const { readdirSync } = require('fs');
const path = require('path');
const matter = require('gray-matter');
const fs = require('fs');
const dir = 'src/app/help/content';
const files = readdirSync(dir).filter((f) => f.endsWith('.mdx'));
console.log('files:', files.length);
files.forEach((f) => {
  const { data } = matter(fs.readFileSync(path.join(dir, f), 'utf8'));
  if (!data.title?.en || !data.title?.vi || !data.description?.en || !data.description?.vi) {
    throw new Error('bad frontmatter in ' + f);
  }
});
console.log('all frontmatter OK');
"
```

Expected: `files: 9` then `all frontmatter OK`.

- [ ] **Step 8: Commit**

```bash
git add src/app/help/content/authoring.mdx src/app/help/content/classroom.mdx src/app/help/content/certificates.mdx src/app/help/content/appearance.mdx src/app/help/content/billing.mdx src/app/help/content/backup.mdx
git commit -m "content(help): add coming-soon stub pages for the remaining 6 groups"
```

---

### Task 11: `HelpGroupCard` + `HelpOverviewGrid`

**Files:**

- Create: `src/components/HelpGuide/HelpGroupCard.tsx`
- Create: `src/components/HelpGuide/HelpOverviewGrid.tsx`
- Test: `src/components/HelpGuide/HelpGroupCard.test.tsx`
- Test: `src/components/HelpGuide/HelpOverviewGrid.test.tsx`

**Interfaces:**

- Consumes: `HelpGroupMeta` (Task 1), `resolveLocale` (`@/utils/resolve-locale`), `GROUP_ICONS`
  (`./groupIcons`, unchanged), `Translator` (`@/i18n`), `Locale` (`@/i18n/config`). New i18n keys
  `help.comingSoon`/`help.readGuide` (added in Task 15).
- Produces: `HelpGroupCard({ group: HelpGroupMeta, locale: Locale, t: Translator })`;
  `HelpOverviewGrid({ groups: HelpGroupMeta[], locale: Locale, t: Translator })` — both default
  exports.

- [ ] **Step 1: Write the failing tests**

```tsx
// src/components/HelpGuide/HelpGroupCard.test.tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpGroupCard from "./HelpGroupCard";
import type { HelpGroupMeta } from "@/lib/help-content";

const readyGroup: HelpGroupMeta = {
  slug: "getStarted",
  title: { en: "Getting started", vi: "Bắt đầu" },
  description: { en: "Open your first course.", vi: "Mở khóa học đầu tiên." },
  status: "ready",
};

const stubGroup: HelpGroupMeta = {
  ...readyGroup,
  slug: "backup",
  status: "comingSoon",
};

const t = (key: string) => key;

describe("<HelpGroupCard />", () => {
  it("links to the group's route and shows its resolved title/description", () => {
    renderWithProviders(<HelpGroupCard group={readyGroup} locale="en" t={t} />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/help/getStarted");
    expect(screen.getByText("Getting started")).toBeInTheDocument();
    expect(screen.getByText("Open your first course.")).toBeInTheDocument();
  });

  it("shows a coming-soon chip only for comingSoon groups", () => {
    renderWithProviders(<HelpGroupCard group={stubGroup} locale="en" t={t} />);
    expect(screen.getByText("help.comingSoon")).toBeInTheDocument();
  });

  it("does not show the coming-soon chip for ready groups", () => {
    renderWithProviders(<HelpGroupCard group={readyGroup} locale="en" t={t} />);
    expect(screen.queryByText("help.comingSoon")).not.toBeInTheDocument();
  });
});
```

```tsx
// src/components/HelpGuide/HelpOverviewGrid.test.tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpOverviewGrid from "./HelpOverviewGrid";
import type { HelpGroupMeta } from "@/lib/help-content";

const groups: HelpGroupMeta[] = [
  {
    slug: "getStarted",
    title: { en: "Getting started", vi: "Bắt đầu" },
    description: { en: "d", vi: "d" },
    status: "ready",
  },
  {
    slug: "backup",
    title: { en: "Backup", vi: "Sao lưu" },
    description: { en: "d", vi: "d" },
    status: "comingSoon",
  },
];

const t = (key: string) => key;

describe("<HelpOverviewGrid />", () => {
  it("renders one card link per group", () => {
    renderWithProviders(<HelpOverviewGrid groups={groups} locale="en" t={t} />);
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/HelpGuide/HelpGroupCard.test.tsx src/components/HelpGuide/HelpOverviewGrid.test.tsx`
Expected: FAIL — modules don't exist yet.

- [ ] **Step 3: Write the implementation**

```tsx
// src/components/HelpGuide/HelpGroupCard.tsx
import { Box, Chip, Paper, Stack, Typography } from "@mui/material";
import ArrowForwardOutlined from "@mui/icons-material/ArrowForwardOutlined";
import Link from "next/link";
import { GROUP_ICONS } from "./groupIcons";
import { resolveLocale } from "@/utils/resolve-locale";
import type { HelpGroupMeta } from "@/lib/help-content";
import type { Locale } from "@/i18n/config";
import type { Translator } from "@/i18n";

interface HelpGroupCardProps {
  group: HelpGroupMeta;
  locale: Locale;
  t: Translator;
}

export default function HelpGroupCard({ group, locale, t }: HelpGroupCardProps) {
  const Icon = GROUP_ICONS[group.slug];

  return (
    <Paper
      component={Link}
      href={`/help/${group.slug}`}
      variant="outlined"
      sx={{
        display: "block",
        p: 2.5,
        borderRadius: 2.25,
        borderColor: "divider",
        textDecoration: "none",
        color: "inherit",
        transition: "border-color 0.15s ease, transform 0.15s ease",
        "&:hover": { borderColor: "primary.main", transform: "translateY(-2px)" },
      }}
    >
      <Stack
        direction="row"
        sx={{ alignItems: "flex-start", justifyContent: "space-between", gap: 1.5, mb: 1.5 }}
      >
        <Box
          sx={{
            width: 38,
            height: 38,
            borderRadius: 1.5,
            bgcolor: "primary.light",
            color: "primary.dark",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {Icon ? <Icon sx={{ fontSize: 20 }} /> : null}
        </Box>
        {group.status === "comingSoon" ? (
          <Chip size="small" label={t("help.comingSoon")} sx={{ fontSize: 11, fontWeight: 700 }} />
        ) : null}
      </Stack>
      <Typography
        sx={{ fontFamily: "var(--font-display)", fontWeight: 800, fontSize: 16.5, mb: 0.5 }}
      >
        {resolveLocale(group.title, locale)}
      </Typography>
      <Typography sx={{ fontSize: 13.5, color: "text.secondary", mb: 1.5 }}>
        {resolveLocale(group.description, locale)}
      </Typography>
      <Stack
        direction="row"
        sx={{
          alignItems: "center",
          gap: 0.5,
          fontSize: 12.5,
          fontWeight: 700,
          color: "primary.main",
        }}
      >
        {t("help.readGuide")}
        <ArrowForwardOutlined sx={{ fontSize: 14 }} />
      </Stack>
    </Paper>
  );
}
```

```tsx
// src/components/HelpGuide/HelpOverviewGrid.tsx
import { Box } from "@mui/material";
import HelpGroupCard from "./HelpGroupCard";
import type { HelpGroupMeta } from "@/lib/help-content";
import type { Locale } from "@/i18n/config";
import type { Translator } from "@/i18n";

interface HelpOverviewGridProps {
  groups: HelpGroupMeta[];
  locale: Locale;
  t: Translator;
}

export default function HelpOverviewGrid({ groups, locale, t }: HelpOverviewGridProps) {
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", md: "1fr 1fr 1fr" },
        gap: 2.5,
      }}
    >
      {groups.map((group) => (
        <HelpGroupCard key={group.slug} group={group} locale={locale} t={t} />
      ))}
    </Box>
  );
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/components/HelpGuide/HelpGroupCard.test.tsx src/components/HelpGuide/HelpOverviewGrid.test.tsx`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/HelpGuide/HelpGroupCard.tsx src/components/HelpGuide/HelpOverviewGrid.tsx src/components/HelpGuide/HelpGroupCard.test.tsx src/components/HelpGuide/HelpOverviewGrid.test.tsx
git commit -m "feat(help): add HelpGroupCard and HelpOverviewGrid for the /help index"
```

---

### Task 12: Adapt `HelpSidebarNav` and `HelpMobileNav` — anchors to routes, add active state

**Files:**

- Modify: `src/components/HelpGuide/HelpSidebarNav.tsx` (full rewrite)
- Modify: `src/components/HelpGuide/HelpMobileNav.tsx` (full rewrite)
- Modify: `src/components/HelpGuide/HelpSidebarNav.test.tsx` (full rewrite)
- Modify: `src/components/HelpGuide/HelpMobileNav.test.tsx` (full rewrite)

**Interfaces:**

- Consumes: `HelpGroupMeta` (Task 1), `resolveLocale`, `GROUP_ICONS` (unchanged), `usePathname`
  from `next/navigation` (globally mocked in `test/setup.ts`, override per test with
  `vi.mocked(usePathname).mockReturnValue(...)`).
- Produces: `HelpSidebarNav({ groups: HelpGroupMeta[], locale: Locale, t: Translator })`;
  `HelpMobileNav({ groups: HelpGroupMeta[], locale: Locale, t: Translator })` — same default-export
  shape as before, but `groups`/`locale` replace the old `HELP_GUIDE`/key-based `t` lookups.

- [ ] **Step 1: Write the failing tests**

```tsx
// src/components/HelpGuide/HelpSidebarNav.test.tsx
import { describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { renderWithProviders, screen } from "../../../test/render";
import HelpSidebarNav from "./HelpSidebarNav";
import type { HelpGroupMeta } from "@/lib/help-content";

const groups: HelpGroupMeta[] = [
  {
    slug: "getStarted",
    title: { en: "Getting started", vi: "Bắt đầu" },
    description: { en: "d", vi: "d" },
    status: "ready",
  },
  {
    slug: "quiz",
    title: { en: "Quizzes", vi: "Quiz" },
    description: { en: "d", vi: "d" },
    status: "ready",
  },
];

const t = (key: string) => key;

describe("<HelpSidebarNav />", () => {
  it("renders one link per group, pointing at its route", () => {
    renderWithProviders(<HelpSidebarNav groups={groups} locale="en" t={t} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "/help/getStarted");
    expect(links[1]).toHaveAttribute("href", "/help/quiz");
  });

  it("labels each link with the group's resolved title", () => {
    renderWithProviders(<HelpSidebarNav groups={groups} locale="vi" t={t} />);
    expect(screen.getByRole("link", { name: "Bắt đầu" })).toBeInTheDocument();
  });

  it("marks the current route's link as active via aria-current", () => {
    vi.mocked(usePathname).mockReturnValue("/help/quiz");
    renderWithProviders(<HelpSidebarNav groups={groups} locale="en" t={t} />);
    expect(screen.getByRole("link", { name: "Quizzes" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Getting started" })).not.toHaveAttribute(
      "aria-current",
    );
  });
});
```

```tsx
// src/components/HelpGuide/HelpMobileNav.test.tsx
import { describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { renderWithProviders, screen } from "../../../test/render";
import HelpMobileNav from "./HelpMobileNav";
import type { HelpGroupMeta } from "@/lib/help-content";

const groups: HelpGroupMeta[] = [
  {
    slug: "getStarted",
    title: { en: "Getting started", vi: "Bắt đầu" },
    description: { en: "d", vi: "d" },
    status: "ready",
  },
  {
    slug: "quiz",
    title: { en: "Quizzes", vi: "Quiz" },
    description: { en: "d", vi: "d" },
    status: "ready",
  },
];

const t = (key: string) => key;

describe("<HelpMobileNav />", () => {
  it("renders one link per group, pointing at its route", () => {
    renderWithProviders(<HelpMobileNav groups={groups} locale="en" t={t} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "/help/getStarted");
  });

  it("marks the current route's chip as active via aria-current", () => {
    vi.mocked(usePathname).mockReturnValue("/help/quiz");
    renderWithProviders(<HelpMobileNav groups={groups} locale="en" t={t} />);
    expect(screen.getByRole("link", { name: "Quizzes" })).toHaveAttribute("aria-current", "page");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/HelpGuide/HelpSidebarNav.test.tsx src/components/HelpGuide/HelpMobileNav.test.tsx`
Expected: FAIL — old components still key off `HELP_GUIDE`/`#anchor` hrefs and `titleKey`; `href`/`aria-current` assertions fail.

- [ ] **Step 3: Write the implementation**

```tsx
// src/components/HelpGuide/HelpSidebarNav.tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Box, Stack, Typography } from "@mui/material";
import { GROUP_ICONS } from "./groupIcons";
import { resolveLocale } from "@/utils/resolve-locale";
import type { HelpGroupMeta } from "@/lib/help-content";
import type { Locale } from "@/i18n/config";
import type { Translator } from "@/i18n";

interface HelpSidebarNavProps {
  groups: HelpGroupMeta[];
  locale: Locale;
  t: Translator;
}

/** Persistent left nav across every /help route. Hidden below `md`; `HelpMobileNav` covers small screens. */
export default function HelpSidebarNav({ groups, locale, t }: HelpSidebarNavProps) {
  const pathname = usePathname();

  return (
    <Box
      component="nav"
      aria-label={t("help.title")}
      sx={{
        display: { xs: "none", md: "block" },
        width: 272,
        flexShrink: 0,
        position: "sticky",
        top: 88,
        alignSelf: "flex-start",
        maxHeight: "calc(100vh - 88px)",
        overflowY: "auto",
      }}
    >
      <Stack component="ul" sx={{ listStyle: "none", m: 0, p: 0, gap: 0.25 }}>
        {groups.map((group) => {
          const href = `/help/${group.slug}`;
          const isActive = pathname === href;
          const Icon = GROUP_ICONS[group.slug];
          return (
            <Box component="li" key={group.slug}>
              <Stack
                component={Link}
                href={href}
                aria-current={isActive ? "page" : undefined}
                direction="row"
                sx={{
                  alignItems: "center",
                  gap: 1.25,
                  px: 1.5,
                  py: 1.125,
                  borderRadius: 1.5,
                  textDecoration: "none",
                  color: isActive ? "primary.main" : "text.primary",
                  fontSize: 13.5,
                  fontWeight: isActive ? 800 : 600,
                  bgcolor: isActive ? "action.selected" : "transparent",
                  "&:hover": { bgcolor: "action.hover" },
                }}
              >
                {Icon ? <Icon sx={{ fontSize: 18, opacity: 0.75 }} /> : null}
                <Typography component="span" sx={{ fontSize: "inherit", fontWeight: "inherit" }}>
                  {resolveLocale(group.title, locale)}
                </Typography>
              </Stack>
            </Box>
          );
        })}
      </Stack>
    </Box>
  );
}
```

```tsx
// src/components/HelpGuide/HelpMobileNav.tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Box, Chip } from "@mui/material";
import { resolveLocale } from "@/utils/resolve-locale";
import type { HelpGroupMeta } from "@/lib/help-content";
import type { Locale } from "@/i18n/config";
import type { Translator } from "@/i18n";

interface HelpMobileNavProps {
  groups: HelpGroupMeta[];
  locale: Locale;
  t: Translator;
}

export default function HelpMobileNav({ groups, locale, t }: HelpMobileNavProps) {
  const pathname = usePathname();

  return (
    <Box
      aria-label={t("help.title")}
      sx={{
        display: { xs: "flex", md: "none" },
        gap: 1,
        overflowX: "auto",
        pb: 2,
        mb: 3,
        "&::-webkit-scrollbar": { display: "none" },
      }}
    >
      {groups.map((group) => {
        const href = `/help/${group.slug}`;
        const isActive = pathname === href;
        return (
          <Chip
            key={group.slug}
            component={Link}
            href={href}
            aria-current={isActive ? "page" : undefined}
            clickable
            label={resolveLocale(group.title, locale)}
            color={isActive ? "primary" : "default"}
            sx={{
              flexShrink: 0,
              bgcolor: isActive ? undefined : "background.paper",
              border: "1px solid",
              borderColor: isActive ? "primary.main" : "divider",
            }}
          />
        );
      })}
    </Box>
  );
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/components/HelpGuide/HelpSidebarNav.test.tsx src/components/HelpGuide/HelpMobileNav.test.tsx`
Expected: PASS (3 tests + 2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/HelpGuide/HelpSidebarNav.tsx src/components/HelpGuide/HelpMobileNav.tsx src/components/HelpGuide/HelpSidebarNav.test.tsx src/components/HelpGuide/HelpMobileNav.test.tsx
git commit -m "feat(help): switch sidebar/mobile nav from anchors to routes with active state"
```

---

### Task 13: `src/app/help/layout.tsx` + rewrite `src/app/help/page.tsx` (overview)

**Files:**

- Create: `src/app/help/layout.tsx`
- Modify: `src/app/help/page.tsx` (full rewrite)

**Interfaces:**

- Consumes: `getT`/`getLocale` (`@/i18n/server`), `getAllGroups` (`@/lib/help-content`),
  `HelpSidebarNav`/`HelpMobileNav` (Task 12), `HelpOverviewGrid` (Task 11), `PageContainer`,
  `PageHeader`, `pageTitleFromKey` (`@/lib/page-metadata`, unchanged).

- [ ] **Step 1: Write `layout.tsx`**

The layout owns the single `PageContainer` for the whole `/help` experience (sidebar + content),
so individual pages (`page.tsx`, `[slug]/page.tsx`) render only their own header + body, not
another `PageContainer`.

```tsx
// src/app/help/layout.tsx
import "server-only";

import { Box, Stack } from "@mui/material";
import { getLocale, getT } from "@/i18n/server";
import { getAllGroups } from "@/lib/help-content";
import PageContainer from "@/components/PageContainer";
import HelpSidebarNav from "@/components/HelpGuide/HelpSidebarNav";
import HelpMobileNav from "@/components/HelpGuide/HelpMobileNav";

export default async function HelpLayout({ children }: { children: React.ReactNode }) {
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const groups = getAllGroups();

  return (
    <PageContainer tier="wide">
      <HelpMobileNav groups={groups} locale={locale} t={t} />
      <Stack direction="row" sx={{ alignItems: "flex-start", gap: 4 }}>
        <HelpSidebarNav groups={groups} locale={locale} t={t} />
        <Box sx={{ minWidth: 0, flex: 1 }}>{children}</Box>
      </Stack>
    </PageContainer>
  );
}
```

- [ ] **Step 2: Rewrite `page.tsx` as the overview**

```tsx
// src/app/help/page.tsx
import "server-only";

import type { Metadata } from "next";
import { getLocale, getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { getAllGroups } from "@/lib/help-content";
import PageHeader from "@/components/PageHeader";
import HelpOverviewGrid from "@/components/HelpGuide/HelpOverviewGrid";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("help.title");
}

// Public teacher help guide overview. No DB reads and no per-user data, so this
// page stays statically renderable — do not add runtime/dynamic exports here.
export default async function HelpPage() {
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const groups = getAllGroups();

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: t("common.home"), href: "/" }, { label: t("help.title") }]}
        title={t("help.title")}
        subtitle={t("help.subtitle")}
      />
      <HelpOverviewGrid groups={groups} locale={locale} t={t} />
    </>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add src/app/help/layout.tsx src/app/help/page.tsx
git commit -m "feat(help): add /help layout shell and rewrite the overview page"
```

---

### Task 14: `src/app/help/[slug]/page.tsx`

**Files:**

- Create: `src/app/help/[slug]/page.tsx`

**Interfaces:**

- Consumes: `getAllGroups`/`getGroupBySlug` (`@/lib/help-content`), `resolveLocale`,
  `pageTitleFromLabel` (`@/lib/page-metadata`, unchanged), `HelpMDXContent` (Task 5),
  `HelpTableOfContents` (Task 6), `PageHeader`.

- [ ] **Step 1: Write the file**

```tsx
// src/app/help/[slug]/page.tsx
import "server-only";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Box } from "@mui/material";
import { getLocale, getT } from "@/i18n/server";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { getAllGroups, getGroupBySlug } from "@/lib/help-content";
import { resolveLocale } from "@/utils/resolve-locale";
import PageHeader from "@/components/PageHeader";
import HelpMDXContent from "@/components/HelpGuide/HelpMDXContent";
import HelpTableOfContents from "@/components/HelpGuide/HelpTableOfContents";

interface HelpGroupPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return getAllGroups().map((group) => ({ slug: group.slug }));
}

export async function generateMetadata({ params }: HelpGroupPageProps): Promise<Metadata> {
  const { slug } = await params;
  const group = getGroupBySlug(slug);
  if (!group) return pageTitleFromLabel("", "help.title");
  return pageTitleFromLabel(resolveLocale(group.title, "en"));
}

// Public teacher help guide, one page per group. No DB reads and no per-user
// data, so this page stays statically renderable — do not add runtime/dynamic
// exports here.
export default async function HelpGroupPage({ params }: HelpGroupPageProps) {
  const { slug } = await params;
  const group = getGroupBySlug(slug);
  if (!group) return notFound();

  const [t, locale] = await Promise.all([getT(), getLocale()]);

  return (
    <>
      <PageHeader
        breadcrumbs={[
          { label: t("common.home"), href: "/" },
          { label: t("help.title"), href: "/help" },
          { label: resolveLocale(group.title, locale) },
        ]}
        title={resolveLocale(group.title, locale)}
        subtitle={resolveLocale(group.description, locale)}
      />
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "1fr 260px" },
          gap: 4,
          alignItems: "start",
        }}
      >
        <HelpMDXContent content={group.content} />
        <Box sx={{ display: { xs: "none", md: "block" } }}>
          <HelpTableOfContents t={t} />
        </Box>
      </Box>
    </>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add "src/app/help/[slug]/page.tsx"
git commit -m "feat(help): add the per-group /help/[slug] route"
```

---

### Task 15: Trim `help.*` i18n — drop migrated prose keys, add new chrome keys

**Files:**

- Modify: `src/i18n/messages/vi.ts:2292-2509` (the `help: { ... }` block)
- Modify: `src/i18n/messages/en.ts:2329-2546` (the `help: { ... }` block)

**Interfaces:**

- Produces: `help.title`, `help.subtitle`, `help.tierBadge.premium`, `help.tierBadge.ultra`
  (unchanged), plus new `help.comingSoon`, `help.onThisPage`, `help.readGuide`. Drops
  `help.groups.*` (now sourced from MDX frontmatter via `getAllGroups()`), `help.stubNote`,
  `help.topics.*`, `help.stubTopics.*` (now MDX prose). Both files must keep the same key shape —
  `Messages = typeof vi` enforces this at compile time, so a mismatch fails `tsc`, not silently.

- [ ] **Step 1: Replace the `help` block in `vi.ts`**

Replace lines 2292–2509 (the entire `help: { ... },` block, from `help: {` through its closing
`},` right before the file's final `};`) with:

```ts
  help: {
    title: "Hướng dẫn sử dụng",
    subtitle:
      "Mọi thứ bạn cần để mở lớp, soạn bài, ra đề và theo dõi học viên trên Ngôi Nhà Nhỏ — theo từng nhóm chức năng, từng bước một.",
    tierBadge: {
      premium: "Premium+",
      ultra: "Ultra",
    },
    comingSoon: "Sắp ra mắt",
    onThisPage: "Trong trang này",
    readGuide: "Xem hướng dẫn",
  },
```

- [ ] **Step 2: Replace the `help` block in `en.ts`**

Replace lines 2329–2546 (the entire `help: { ... },` block) with:

```ts
  help: {
    title: "Teacher help guide",
    subtitle:
      "Everything you need to open a class, write lessons, build quizzes, and track students on Ngôi Nhà Nhỏ — grouped by topic, step by step.",
    tierBadge: {
      premium: "Premium+",
      ultra: "Ultra",
    },
    comingSoon: "Coming soon",
    onThisPage: "On this page",
    readGuide: "Read guide",
  },
```

- [ ] **Step 3: Verify the catalogs still typecheck against each other**

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: no new errors referencing `src/i18n/messages/{vi,en}.ts` (pre-existing unrelated errors,
if any, are out of scope for this task).

- [ ] **Step 4: Commit**

```bash
git add src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "refactor(help): trim help.* i18n to chrome-only keys, drop migrated prose"
```

---

### Task 16: Retire the typed-config components, config, and their tests

**Files:**

- Delete: `src/configs/help-guide.ts`
- Delete: `src/components/HelpGuide/HelpGroupSection.tsx`
- Delete: `src/components/HelpGuide/HelpGroupSection.test.tsx`
- Delete: `src/components/HelpGuide/HelpTopicCard.tsx`
- Delete: `src/components/HelpGuide/HelpTopicCard.test.tsx`
- Delete: `src/components/HelpGuide/HelpStepRow.tsx`
- Delete: `src/components/HelpGuide/HelpStepRow.test.tsx`
- Delete: `src/components/HelpGuide/HelpStubGroupCard.tsx`
- Delete: `src/components/HelpGuide/HelpStubGroupCard.test.tsx`
- Delete: `src/components/HelpGuide/HelpGuideView.tsx`
- Delete: `src/components/HelpGuide/HelpGuideView.test.tsx`

**Interfaces:** none — nothing outside this retired set imports these files (`layout.tsx`/`page.tsx`
were rewired to `HelpSidebarNav`/`HelpMobileNav`/`HelpOverviewGrid`/`HelpMDXContent` in Tasks 13–14).

- [ ] **Step 1: Confirm nothing else still imports the retired files**

Run: `grep -rn "HelpGuideView\|HelpGroupSection\|HelpTopicCard\|HelpStepRow\|HelpStubGroupCard\|configs/help-guide" src --include="*.tsx" --include="*.ts"`
Expected: no matches outside the 11 files listed above.

- [ ] **Step 2: Delete the files**

```bash
git rm src/configs/help-guide.ts
git rm src/components/HelpGuide/HelpGroupSection.tsx src/components/HelpGuide/HelpGroupSection.test.tsx
git rm src/components/HelpGuide/HelpTopicCard.tsx src/components/HelpGuide/HelpTopicCard.test.tsx
git rm src/components/HelpGuide/HelpStepRow.tsx src/components/HelpGuide/HelpStepRow.test.tsx
git rm src/components/HelpGuide/HelpStubGroupCard.tsx src/components/HelpGuide/HelpStubGroupCard.test.tsx
git rm src/components/HelpGuide/HelpGuideView.tsx src/components/HelpGuide/HelpGuideView.test.tsx
```

- [ ] **Step 3: Run the full test suite and typecheck**

Run: `npx vitest run && npx tsc --noEmit -p tsconfig.json`
Expected: PASS, no errors — confirms nothing else depended on the retired files.

- [ ] **Step 4: Commit**

```bash
git commit -m "refactor(help): retire the typed-config help guide components"
```

---

### Task 17: Manual smoke check of `/help` and `/help/[slug]`

Route files (`layout.tsx`/`page.tsx`) are excluded from unit coverage in this repo (see Global
Constraints) — verified by running the app, per this project's convention for UI changes.

**Files:** none (verification only).

- [ ] **Step 1: Build and start the app**

Run: `npm run build && npm run start`
Expected: build succeeds; `/help` and all 9 `/help/[slug]` routes appear in the build output as
static routes (look for `○ /help` and `● /help/[slug]` — 9 SSG paths — in the build summary).

- [ ] **Step 2: Walk the overview page**

Visit `http://localhost:3000/help`. Expected: 9 group cards render (3 without a "Coming soon" chip:
Bắt đầu/Getting started, Quiz, Bài tập & Sổ điểm/Assignments & gradebook; 6 with the chip). Click a
ready group's card.

- [ ] **Step 3: Walk a group page**

On `/help/getStarted`: sidebar highlights "Bắt đầu"/"Getting started"; the 3 topics render as H2
headings with numbered steps and dashed placeholder frames (no real images yet — expected, Plan 3
adds those); the right-hand "On this page" TOC lists the 3 topic headings and scrolls to each on
click. Toggle the language switcher in the header — both the sidebar labels and the MDX body
prose switch language without a full page reload feel (client-side locale switch).

- [ ] **Step 4: Walk a stub group page**

On `/help/backup`: page renders the Ultra tier badge and the two-item "coming soon" bullet list in
both languages (toggle to confirm); sidebar still highlights "Sao lưu & Khôi phục khóa học".

- [ ] **Step 5: Resize to mobile width and confirm the mobile nav**

At a `xs` viewport, the sidebar is hidden and the horizontal scrollable chip nav
(`HelpMobileNav`) appears instead, with the current group's chip visually distinct (active color).

- [ ] **Step 6: Run lint and format check**

Run: `npm run lint && npm run format:check`
Expected: both pass with no errors introduced by this plan's changes.

No commit for this task — it's verification only. If any step surfaces a bug, use
`superpowers:systematic-debugging` to fix it, then commit the fix with its own message before
moving to Plan 2.
