# Help guide UI v2 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild `/help` as a full-viewport documentation surface — docked navigation rail with categories, section-level links and diacritic-insensitive search; a wide content column with large inline screenshots; a nested sticky table of contents; prev/next paging.

**Architecture:** `/help/*` drops `PageContainer` for a full-bleed shell: a `position: fixed` 288px rail under the 64px header, and a `<main>` offset by the rail holding a max-1120px content card plus a 288px sticky TOC, the pair centered inside a 1520px block. All navigation data (`getHelpNav`) and the search corpus (`getHelpSearchIndex`) are parsed from the nine MDX files at build time in `src/lib/help-content.ts` and passed to client components as plain JSON. Pages stay statically renderable — no DB reads, no `runtime`/`dynamic` exports.

**Tech Stack:** Next.js 16 App Router (RSC), React 19, MUI 9 + Emotion, TypeScript, `next-mdx-remote/rsc` + `rehype-slug` + `github-slugger`, `gray-matter`, Vitest + React Testing Library.

**Spec:** `docs/superpowers/specs/2026-07-14-help-guide-ui-v2-design.md`

## Global Constraints

- **Every user-facing string comes from i18n** (`src/i18n/messages/{vi,en}.ts`, both locales). Never hardcode text in a component.
- **Never hardcode colors, radii or fonts.** Read from `theme.palette.*`, `theme.shape.*`, `var(--font-display)` / `var(--font-mono)`. The app is light-only (D-157) — never add `theme.applyStyles("dark", …)` or `[data-color-scheme]` selectors.
- **MUI 9:** no system props on `Box`/`Stack`/`Typography`/`Grid`/`Link` — layout goes through `sx`. `Drawer` uses `slotProps.paper`, not `PaperProps`. Icon names end in `Outlined`, never `Outline`.
- **RSC boundary:** never pass a resolved `t` (a function) from a Server Component into a Client Component — the client component calls `useTranslation()` itself. Server → client props must be plain JSON data.
- **Help routes stay static.** Do not add `export const runtime` or `export const dynamic` to any file under `src/app/help/`.
- Path alias `@/*` → `src/*`. Server-only modules start with `import "server-only";`.
- Run `npm run lint` and `npm run format` before each commit; both must be clean.
- Test command: `npm test` (Vitest, `vitest run`). Single file: `npx vitest run <path>`.

---

### Task 1: Navigation data — `getHelpNav()`

Parses each MDX file's H2 headings per locale, with anchor ids that match what `rehype-slug` generates at render time, and groups the nine help topics into four code-owned categories.

**Files:**

- Modify: `src/lib/help-content.ts` (append; leave `getAllGroups` / `getGroupBySlug` untouched)
- Modify: `package.json` (promote `github-slugger` to a direct dependency)
- Test: `src/lib/help-content.test.ts` (append; the file already exists)

**Interfaces:**

- Consumes: `HelpGroupMeta`, `HELP_GROUP_ORDER`, `getGroupBySlug` — already in `src/lib/help-content.ts`.
- Produces:
  ```ts
  export type HelpNavCategoryId = "start" | "teach" | "advanced" | "account";
  export interface HelpNavSection {
    id: string;
    text: string;
  }
  export interface HelpNavGroup extends HelpGroupMeta {
    sections: { en: HelpNavSection[]; vi: HelpNavSection[] };
  }
  export interface HelpNavCategory {
    id: HelpNavCategoryId;
    groups: HelpNavGroup[];
  }
  export const HELP_NAV_CATEGORIES: ReadonlyArray<{
    id: HelpNavCategoryId;
    groups: readonly string[];
  }>;
  export function extractSections(content: string): { en: HelpNavSection[]; vi: HelpNavSection[] };
  export function getHelpNav(contentDir?: string): HelpNavCategory[];
  ```

**Why `github-slugger`:** `HelpMDXContent` runs `rehype-slug` (`src/components/HelpGuide/HelpMDXContent.tsx:12`), and `rehype-slug` slugs headings with `github-slugger`. Using the same library, fed **every** heading (h2–h6) in document order, reproduces its output exactly — including the `-1` suffix it appends to a duplicate slug. If we only fed it h2s, a duplicate h3 earlier in the document would shift a later h2's counter and the rail would link to a dead anchor.

- [ ] **Step 1: Add the dependency**

`github-slugger@2.0.0` is already installed as a transitive dependency of `rehype-slug`, but we now import it directly, so it must be declared.

```bash
npm install --save-exact github-slugger@2.0.0
```

Expected: `package.json` gains `"github-slugger": "2.0.0"` under `dependencies`; `package-lock.json` updates.

- [ ] **Step 2: Write the failing tests**

Append to `src/lib/help-content.test.ts` (the `dir` fixture helpers at the top of that file already exist — reuse them):

````ts
import { extractSections, getHelpNav, HELP_NAV_CATEGORIES } from "./help-content";

describe("extractSections", () => {
  it("collects h2 headings per locale block, with github-slugger anchors", () => {
    const content = [
      '<LocaleContent locale="en">',
      "",
      "## Add questions to a quiz",
      "",
      "### A sub heading",
      "",
      "## Shared question bank",
      "",
      "</LocaleContent>",
      "",
      '<LocaleContent locale="vi">',
      "",
      "## Thêm câu hỏi",
      "",
      "</LocaleContent>",
    ].join("\n");

    expect(extractSections(content)).toEqual({
      en: [
        { id: "add-questions-to-a-quiz", text: "Add questions to a quiz" },
        { id: "shared-question-bank", text: "Shared question bank" },
      ],
      vi: [{ id: "thêm-câu-hỏi", text: "Thêm câu hỏi" }],
    });
  });

  it("suffixes duplicate anchors the way rehype-slug does, counting h3s too", () => {
    const content = [
      '<LocaleContent locale="en">',
      "## Overview",
      "### Overview",
      "## Overview",
      "</LocaleContent>",
    ].join("\n");

    // The h3 consumes "overview-1", so the second h2 must be "overview-2".
    expect(extractSections(content).en).toEqual([
      { id: "overview", text: "Overview" },
      { id: "overview-2", text: "Overview" },
    ]);
  });

  it("ignores headings inside fenced code blocks", () => {
    const content = [
      '<LocaleContent locale="en">',
      "## Real heading",
      "```md",
      "## Not a heading",
      "```",
      "</LocaleContent>",
    ].join("\n");

    expect(extractSections(content).en).toEqual([{ id: "real-heading", text: "Real heading" }]);
  });

  it("strips inline markdown from the heading text before slugging", () => {
    const content = [
      '<LocaleContent locale="en">',
      "## Use the `Steps` **block**",
      "</LocaleContent>",
    ].join("\n");

    expect(extractSections(content).en).toEqual([
      { id: "use-the-steps-block", text: "Use the Steps block" },
    ]);
  });
});

describe("HELP_NAV_CATEGORIES", () => {
  it("covers every group in HELP_GROUP_ORDER exactly once", () => {
    const inCategories = HELP_NAV_CATEGORIES.flatMap((category) => category.groups);
    expect([...inCategories].sort()).toEqual([...HELP_GROUP_ORDER].sort());
  });
});

describe("getHelpNav", () => {
  it("groups parsed topics into categories, each carrying its per-locale sections", () => {
    writeFixture(
      "getStarted",
      'title:\n  en: "Getting started"\n  vi: "Bat dau"\ndescription:\n  en: "d"\n  vi: "d"',
      '<LocaleContent locale="en">\n\n## First steps\n\n</LocaleContent>',
    );
    writeFixture(
      "quiz",
      'title:\n  en: "Quiz"\n  vi: "Quiz VI"\ndescription:\n  en: "d"\n  vi: "d"',
      '<LocaleContent locale="vi">\n\n## Ra de\n\n</LocaleContent>',
    );

    const nav = getHelpNav(dir);

    expect(nav.map((category) => category.id)).toEqual(["start", "teach"]);
    expect(nav[0].groups[0].slug).toBe("getStarted");
    expect(nav[0].groups[0].sections.en).toEqual([{ id: "first-steps", text: "First steps" }]);
    expect(nav[1].groups[0].sections.vi).toEqual([{ id: "ra-de", text: "Ra de" }]);
  });

  it("drops categories whose groups have no content file", () => {
    writeFixture(
      "billing",
      'title:\n  en: "Billing"\n  vi: "Thanh toan"\ndescription:\n  en: "d"\n  vi: "d"',
    );

    expect(getHelpNav(dir).map((category) => category.id)).toEqual(["account"]);
  });
});
````

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run src/lib/help-content.test.ts`
Expected: FAIL — `extractSections`, `getHelpNav`, `HELP_NAV_CATEGORIES` are not exported.

- [ ] **Step 4: Implement**

Append to `src/lib/help-content.ts`, and add `import GithubSlugger from "github-slugger";` to the imports at the top:

````ts
export type HelpNavCategoryId = "start" | "teach" | "advanced" | "account";

export interface HelpNavSection {
  /** Anchor id — matches the id `rehype-slug` puts on the rendered heading. */
  id: string;
  text: string;
}

export interface HelpNavGroup extends HelpGroupMeta {
  sections: { en: HelpNavSection[]; vi: HelpNavSection[] };
}

export interface HelpNavCategory {
  id: HelpNavCategoryId;
  groups: HelpNavGroup[];
}

/** Code-owned grouping of the nine topics. Labels live in i18n (`help.nav.*`). */
export const HELP_NAV_CATEGORIES = [
  { id: "start", groups: ["getStarted"] },
  { id: "teach", groups: ["authoring", "quiz", "grading", "classroom"] },
  { id: "advanced", groups: ["certificates", "appearance", "backup"] },
  { id: "account", groups: ["billing"] },
] as const satisfies ReadonlyArray<{ id: HelpNavCategoryId; groups: readonly string[] }>;

const LOCALE_OPEN = /^<LocaleContent\s+locale="(en|vi)"\s*>/;
const LOCALE_CLOSE = /^<\/LocaleContent>/;
const HEADING = /^(#{2,6})\s+(.+?)\s*$/;

/** Inline markdown → plain text, so the slug matches the compiled heading's textContent. */
function stripInline(text: string): string {
  return text
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .trim();
}

/**
 * H2 headings of one MDX body, split by the `<LocaleContent>` block they sit in.
 *
 * Every heading (h2–h6) is fed to a single `GithubSlugger` in document order —
 * the same library and the same order `rehype-slug` uses when the page renders
 * (`HelpMDXContent.tsx`), so the ids here are the ids in the DOM, duplicate
 * suffixes included. Skipping the h3s would desynchronize the duplicate counter.
 */
export function extractSections(content: string): { en: HelpNavSection[]; vi: HelpNavSection[] } {
  const slugger = new GithubSlugger();
  const sections: { en: HelpNavSection[]; vi: HelpNavSection[] } = { en: [], vi: [] };
  let locale: "en" | "vi" | null = null;
  let inFence = false;

  for (const line of content.split("\n")) {
    const trimmed = line.trim();

    if (trimmed.startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const open = LOCALE_OPEN.exec(trimmed);
    if (open) {
      locale = open[1] as "en" | "vi";
      continue;
    }
    if (LOCALE_CLOSE.test(trimmed)) {
      locale = null;
      continue;
    }

    const heading = HEADING.exec(trimmed);
    if (!heading) continue;

    const text = stripInline(heading[2]);
    const id = slugger.slug(text);
    if (heading[1].length === 2 && locale) sections[locale].push({ id, text });
  }

  return sections;
}

/** The rail's data: categories → groups → the group's own H2 sections. */
export function getHelpNav(contentDir: string = HELP_CONTENT_DIR): HelpNavCategory[] {
  const bySlug = new Map<string, HelpNavGroup>();

  for (const slug of HELP_GROUP_ORDER) {
    const group = getGroupBySlug(slug, contentDir);
    if (!group) continue;
    const { content, ...meta } = group;
    bySlug.set(slug, { ...meta, sections: extractSections(content) });
  }

  return HELP_NAV_CATEGORIES.map((category) => ({
    id: category.id,
    groups: category.groups.map((slug) => bySlug.get(slug)).filter((group) => group !== undefined),
  })).filter((category) => category.groups.length > 0);
}
````

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/lib/help-content.test.ts`
Expected: PASS (all suites, old and new).

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/lib/help-content.ts src/lib/help-content.test.ts
git commit -m "feat(help): parse per-locale H2 sections and nav categories from the MDX"
```

---

### Task 2: Search corpus — `getHelpSearchIndex()`

Turns the nine MDX bodies into a flat, plain-text corpus: one entry per (locale, group, H2 section).

**Files:**

- Modify: `src/lib/help-content.ts` (append)
- Test: `src/lib/help-content.test.ts` (append)

**Interfaces:**

- Consumes: `extractSections` internals (same line-walking shape), `HELP_GROUP_ORDER`, `getGroupBySlug`.
- Produces:
  ```ts
  export interface HelpSearchEntry {
    locale: "en" | "vi";
    slug: string; // group slug → /help/<slug>
    sectionId: string; // anchor → #<sectionId>
    groupTitle: string; // already resolved for `locale`
    sectionTitle: string;
    text: string; // section body as plain prose
  }
  export function getHelpSearchIndex(contentDir?: string): HelpSearchEntry[];
  ```

**Note on `<Step title="…">`:** step titles are the most searchable text in the corpus ("Import questions from a Word file"). Stripping JSX tags naively would throw them away, so the line walker pulls the `title` attribute out before it strips tags.

- [ ] **Step 1: Write the failing tests**

Append to `src/lib/help-content.test.ts`:

```ts
import { getHelpSearchIndex } from "./help-content";

describe("getHelpSearchIndex", () => {
  it("emits one entry per locale + section, with the group title resolved", () => {
    writeFixture(
      "quiz",
      'title:\n  en: "Quizzes"\n  vi: "Quiz"\ndescription:\n  en: "d"\n  vi: "d"',
      [
        '<LocaleContent locale="en">',
        "## Add questions",
        "Eight question types are supported.",
        "</LocaleContent>",
        '<LocaleContent locale="vi">',
        "## Them cau hoi",
        "Ho tro tam loai cau hoi.",
        "</LocaleContent>",
      ].join("\n"),
    );

    const index = getHelpSearchIndex(dir);

    expect(index).toEqual([
      {
        locale: "en",
        slug: "quiz",
        sectionId: "add-questions",
        groupTitle: "Quizzes",
        sectionTitle: "Add questions",
        text: "Eight question types are supported.",
      },
      {
        locale: "vi",
        slug: "quiz",
        sectionId: "them-cau-hoi",
        groupTitle: "Quiz",
        sectionTitle: "Them cau hoi",
        text: "Ho tro tam loai cau hoi.",
      },
    ]);
  });

  it("keeps <Step> titles and drops the surrounding JSX", () => {
    writeFixture(
      "quiz",
      'title:\n  en: "Quizzes"\n  vi: "Quiz"\ndescription:\n  en: "d"\n  vi: "d"',
      [
        '<LocaleContent locale="en">',
        "## Question bank",
        "<Steps>",
        '  <Step title="Import from a Word file" image="quiz/import">',
        "    Upload a .docx to add many questions at once.",
        "  </Step>",
        "</Steps>",
        "</LocaleContent>",
      ].join("\n"),
    );

    const [entry] = getHelpSearchIndex(dir);

    expect(entry.text).toBe(
      "Import from a Word file Upload a .docx to add many questions at once.",
    );
    expect(entry.text).not.toContain("<");
  });

  it("ignores content before the first heading in a locale block", () => {
    writeFixture(
      "quiz",
      'title:\n  en: "Quizzes"\n  vi: "Quiz"\ndescription:\n  en: "d"\n  vi: "d"',
      ['<LocaleContent locale="en">', "Intro line with no heading.", "</LocaleContent>"].join("\n"),
    );

    expect(getHelpSearchIndex(dir)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/lib/help-content.test.ts -t getHelpSearchIndex`
Expected: FAIL — `getHelpSearchIndex` is not exported.

- [ ] **Step 3: Implement**

Append to `src/lib/help-content.ts`:

````ts
export interface HelpSearchEntry {
  locale: "en" | "vi";
  slug: string;
  sectionId: string;
  groupTitle: string;
  sectionTitle: string;
  /** Section body flattened to plain prose — JSX and markdown syntax removed. */
  text: string;
}

const STEP_TITLE = /title=(?:"([^"]*)"|'([^']*)')/;

/** One MDX line → the human-readable words on it (JSX and markdown stripped). */
function lineToText(line: string): string {
  const title = STEP_TITLE.exec(line);
  const withoutTags = line.replace(/<[^>]*>/g, " ");
  const body = stripInline(withoutTags)
    .replace(/^#{1,6}\s*/, "")
    .replace(/^[-*]\s+/, "")
    .replace(/\s+/g, " ")
    .trim();

  return [title?.[1] ?? title?.[2] ?? "", body].filter(Boolean).join(" ").trim();
}

/** Flat, build-time search corpus over every group's sections, both locales. */
export function getHelpSearchIndex(contentDir: string = HELP_CONTENT_DIR): HelpSearchEntry[] {
  const entries: HelpSearchEntry[] = [];

  for (const slug of HELP_GROUP_ORDER) {
    const group = getGroupBySlug(slug, contentDir);
    if (!group) continue;

    const sections = extractSections(group.content);
    const bodies = new Map<string, string[]>();

    let locale: "en" | "vi" | null = null;
    let sectionId: string | null = null;
    let inFence = false;
    const slugger = new GithubSlugger();

    for (const line of group.content.split("\n")) {
      const trimmed = line.trim();

      if (trimmed.startsWith("```")) {
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;

      const open = LOCALE_OPEN.exec(trimmed);
      if (open) {
        locale = open[1] as "en" | "vi";
        sectionId = null;
        continue;
      }
      if (LOCALE_CLOSE.test(trimmed)) {
        locale = null;
        sectionId = null;
        continue;
      }

      const heading = HEADING.exec(trimmed);
      if (heading) {
        const text = stripInline(heading[2]);
        const id = slugger.slug(text);

        // Only an h2 starts a new section; an h3's text belongs to the h2 above it.
        if (heading[1].length === 2) {
          sectionId = locale ? id : null;
          if (sectionId) bodies.set(sectionId, []);
        } else if (sectionId) {
          bodies.get(sectionId)?.push(text);
        }
        continue;
      }

      if (!locale || !sectionId) continue;
      const text = lineToText(trimmed);
      if (text) bodies.get(sectionId)?.push(text);
    }

    for (const entryLocale of ["en", "vi"] as const) {
      for (const section of sections[entryLocale]) {
        entries.push({
          locale: entryLocale,
          slug,
          sectionId: section.id,
          groupTitle: resolveLocale(group.title, entryLocale),
          sectionTitle: section.text,
          text: (bodies.get(section.id) ?? []).join(" ").trim(),
        });
      }
    }
  }

  return entries;
}
````

Add `import { resolveLocale } from "@/utils/resolve-locale";` to the imports at the top of `src/lib/help-content.ts`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/lib/help-content.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/help-content.ts src/lib/help-content.test.ts
git commit -m "feat(help): build a per-locale, per-section search corpus from the MDX"
```

---

### Task 3: Search core — `src/lib/help-search.ts`

The matching logic, kept pure so it unit-tests in the fast node project and the component stays presentational.

**Files:**

- Create: `src/lib/help-search.ts`
- Test: `src/lib/help-search.test.ts`

**Interfaces:**

- Consumes: `HelpSearchEntry` from Task 2.
- Produces:
  ```ts
  export function normalize(input: string): string;
  export interface HelpSearchResult {
    slug: string;
    sectionId: string;
    groupTitle: string;
    sectionTitle: string;
    snippet: string;
    /** Range inside `snippet` to emphasize; null when the match was in a title. */
    highlight: { start: number; length: number } | null;
  }
  export function searchHelp(
    entries: HelpSearchEntry[],
    query: string,
    locale: "en" | "vi",
    limit?: number,
  ): HelpSearchResult[];
  ```

**Why hand-rolled, not a fuzzy library:** the one thing Vietnamese search must do is ignore diacritics — a teacher types `chung chi` and expects "Chứng chỉ". `String.normalize("NFD")` strips combining marks, but **`đ` does not decompose** and must be folded to `d` explicitly. Normalizing character-by-character keeps the normalized string the same length as the original, so a match index maps straight back for highlighting.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/help-search.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { normalize, searchHelp } from "./help-search";
import type { HelpSearchEntry } from "./help-content";

const entries: HelpSearchEntry[] = [
  {
    locale: "vi",
    slug: "certificates",
    sectionId: "cap-chung-chi",
    groupTitle: "Chứng chỉ",
    sectionTitle: "Cấp chứng chỉ hoàn thành",
    text: "Học viên nhận chứng chỉ khi hoàn thành khóa học.",
  },
  {
    locale: "vi",
    slug: "billing",
    sectionId: "nang-cap",
    groupTitle: "Thanh toán",
    sectionTitle: "Nâng cấp gói",
    text: "Đăng nhập rồi mở trang nâng cấp để chọn gói Premium.",
  },
  {
    locale: "en",
    slug: "quiz",
    sectionId: "question-bank",
    groupTitle: "Quizzes",
    sectionTitle: "Shared question bank",
    text: "Import questions from a Word file.",
  },
];

describe("normalize", () => {
  it("folds Vietnamese diacritics and preserves length for index mapping", () => {
    expect(normalize("Chứng chỉ")).toBe("chung chi");
    expect(normalize("Chứng chỉ")).toHaveLength("Chứng chỉ".length);
  });

  it("folds đ to d — NFD leaves it undecomposed", () => {
    expect(normalize("Đăng nhập")).toBe("dang nhap");
  });
});

describe("searchHelp", () => {
  it("matches without diacritics", () => {
    const results = searchHelp(entries, "chung chi", "vi");
    expect(results.map((r) => r.sectionId)).toEqual(["cap-chung-chi"]);
  });

  it("matches with diacritics too", () => {
    expect(searchHelp(entries, "chứng chỉ", "vi")[0].sectionId).toBe("cap-chung-chi");
  });

  it("only searches the active locale", () => {
    expect(searchHelp(entries, "question", "vi")).toEqual([]);
    expect(searchHelp(entries, "question", "en")[0].sectionId).toBe("question-bank");
  });

  it("ranks a section-title match above a body-text match", () => {
    const results = searchHelp(entries, "nang cap", "vi");
    expect(results[0].sectionTitle).toBe("Nâng cấp gói");
  });

  it("returns a body snippet with the highlight range when the match is in the text", () => {
    const [result] = searchHelp(entries, "word file", "en");
    expect(result.snippet).toContain("Word file");
    expect(
      result.snippet.slice(
        result.highlight!.start,
        result.highlight!.start + result.highlight!.length,
      ),
    ).toBe("Word file");
  });

  it("has no highlight range when the match was in a title", () => {
    expect(searchHelp(entries, "shared", "en")[0].highlight).toBeNull();
  });

  it("returns nothing for a blank or one-character query", () => {
    expect(searchHelp(entries, "  ", "en")).toEqual([]);
    expect(searchHelp(entries, "q", "en")).toEqual([]);
  });

  it("caps the number of results", () => {
    expect(searchHelp(entries, "n", "vi", 1).length).toBeLessThanOrEqual(1);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/lib/help-search.test.ts`
Expected: FAIL — `src/lib/help-search.ts` does not exist.

- [ ] **Step 3: Implement**

Create `src/lib/help-search.ts`:

```ts
import type { HelpSearchEntry } from "./help-content";

export interface HelpSearchResult {
  slug: string;
  sectionId: string;
  groupTitle: string;
  sectionTitle: string;
  snippet: string;
  /** Range inside `snippet` to emphasize. Null when the match was in a title. */
  highlight: { start: number; length: number } | null;
}

const SNIPPET_LENGTH = 120;
const MIN_QUERY_LENGTH = 2;

/**
 * Case- and diacritic-insensitive fold, so `chung chi` finds "Chứng chỉ".
 *
 * Done per character on purpose: each Vietnamese letter folds to exactly one
 * ASCII letter, so the result has the same length as the input and a match
 * index maps straight back onto the original string for highlighting. `đ` has
 * no NFD decomposition, so it is folded explicitly.
 */
export function normalize(input: string): string {
  let out = "";
  for (const char of input) {
    const stripped = char.normalize("NFD").replace(/[̀-ͯ]/g, "");
    const folded = stripped === "đ" || stripped === "Đ" ? "d" : stripped;
    out += (folded || char).toLowerCase();
  }
  return out;
}

/** A snippet of `text` centered on `matchIndex`, with the range to emphasize. */
function buildSnippet(
  text: string,
  matchIndex: number,
  matchLength: number,
): { snippet: string; highlight: { start: number; length: number } } {
  const start = Math.max(0, matchIndex - Math.floor((SNIPPET_LENGTH - matchLength) / 2));
  const end = Math.min(text.length, start + SNIPPET_LENGTH);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < text.length ? "…" : "";

  return {
    snippet: `${prefix}${text.slice(start, end)}${suffix}`,
    highlight: { start: matchIndex - start + prefix.length, length: matchLength },
  };
}

/** Rank: section title (3) > group title (2) > body text (1). */
export function searchHelp(
  entries: HelpSearchEntry[],
  query: string,
  locale: "en" | "vi",
  limit = 8,
): HelpSearchResult[] {
  const needle = normalize(query.trim());
  if (needle.length < MIN_QUERY_LENGTH) return [];

  const scored: { score: number; result: HelpSearchResult }[] = [];

  for (const entry of entries) {
    if (entry.locale !== locale) continue;

    const inSectionTitle = normalize(entry.sectionTitle).indexOf(needle);
    const inGroupTitle = normalize(entry.groupTitle).indexOf(needle);
    const inText = normalize(entry.text).indexOf(needle);

    let score = 0;
    if (inSectionTitle !== -1) score = 3;
    else if (inGroupTitle !== -1) score = 2;
    else if (inText !== -1) score = 1;
    if (score === 0) continue;

    const base = {
      slug: entry.slug,
      sectionId: entry.sectionId,
      groupTitle: entry.groupTitle,
      sectionTitle: entry.sectionTitle,
    };

    const result: HelpSearchResult =
      score === 1
        ? { ...base, ...buildSnippet(entry.text, inText, needle.length) }
        : { ...base, snippet: entry.text.slice(0, SNIPPET_LENGTH), highlight: null };

    scored.push({ score, result });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.result);
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/lib/help-search.test.ts`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/help-search.ts src/lib/help-search.test.ts
git commit -m "feat(help): diacritic-insensitive search over the help corpus"
```

---

### Task 4: i18n strings

Every string the new UI shows. Added first so later tasks can use the keys without churn.

**Files:**

- Modify: `src/i18n/messages/vi.ts` (the `help:` block, around line 2363)
- Modify: `src/i18n/messages/en.ts` (the `help:` block, around line 2372)

**Interfaces:**

- Produces: `help.nav.{start,teach,advanced,account}`, `help.nav.label`, `help.search.{placeholder,noResults,clear}`, `help.toc.open`, `help.pager.{previous,next}`, `help.scrollTop`, `help.image.{zoom,close}`. Existing keys (`help.title`, `help.subtitle`, `help.tierBadge.*`, `help.comingSoon`, `help.onThisPage`, `help.readGuide`) stay as they are.

- [ ] **Step 1: Add the Vietnamese strings**

In `src/i18n/messages/vi.ts`, inside the existing top-level `help: { … }` object (keep `title`, `subtitle`, `tierBadge`, `comingSoon`, `onThisPage`, `readGuide`):

```ts
    nav: {
      label: "Danh mục hướng dẫn",
      start: "Bắt đầu",
      teach: "Dạy học",
      advanced: "Nâng cao",
      account: "Tài khoản",
    },
    search: {
      placeholder: "Tìm trong hướng dẫn",
      noResults: "Không tìm thấy nội dung phù hợp.",
      clear: "Xóa ô tìm kiếm",
    },
    toc: {
      open: "Mục lục",
    },
    pager: {
      previous: "Bài trước",
      next: "Bài tiếp theo",
    },
    scrollTop: "Lên đầu trang",
    image: {
      zoom: "Phóng to ảnh",
      close: "Đóng ảnh",
    },
```

- [ ] **Step 2: Add the English strings**

In `src/i18n/messages/en.ts`, inside the existing top-level `help: { … }` object:

```ts
    nav: {
      label: "Guide sections",
      start: "Start here",
      teach: "Teaching",
      advanced: "Advanced",
      account: "Account",
    },
    search: {
      placeholder: "Search the guide",
      noResults: "No matching section.",
      clear: "Clear search",
    },
    toc: {
      open: "Contents",
    },
    pager: {
      previous: "Previous",
      next: "Next",
    },
    scrollTop: "Back to top",
    image: {
      zoom: "Enlarge image",
      close: "Close image",
    },
```

- [ ] **Step 3: Verify both locales typecheck**

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: no errors. (`en.ts` and `vi.ts` share a type — a key present in one but not the other fails here.)

- [ ] **Step 4: Commit**

```bash
git add src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(help): i18n strings for the rebuilt help guide UI"
```

---

### Task 5: `useActiveHeading` hook

The rail and the table of contents both need "which section am I reading right now". One observer, one hook, two consumers.

**Files:**

- Create: `src/hooks/useActiveHeading.ts`
- Test: `src/hooks/useActiveHeading.test.tsx`

**Interfaces:**

- Produces: `export function useActiveHeading(ids: string[]): string` — returns the id of the topmost heading currently in view, or `""` when none is.

- [ ] **Step 1: Write the failing test**

Create `src/hooks/useActiveHeading.test.tsx`:

```tsx
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { useActiveHeading } from "./useActiveHeading";

type ObserverCallback = (entries: IntersectionObserverEntry[]) => void;

let callbacks: ObserverCallback[] = [];

beforeEach(() => {
  callbacks = [];
  class FakeIntersectionObserver {
    constructor(callback: ObserverCallback) {
      callbacks.push(callback);
    }
    observe = vi.fn();
    disconnect = vi.fn();
    unobserve = vi.fn();
  }
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
});

afterEach(() => {
  document.querySelectorAll("h2").forEach((el) => el.remove());
});

function Probe({ ids }: { ids: string[] }) {
  const active = useActiveHeading(ids);
  return <span data-testid="active">{active}</span>;
}

function entry(id: string, top: number, isIntersecting: boolean) {
  return {
    target: { id } as Element,
    isIntersecting,
    boundingClientRect: { top } as DOMRect,
  } as IntersectionObserverEntry;
}

describe("useActiveHeading", () => {
  it("starts with no active heading", () => {
    render(<Probe ids={["a", "b"]} />);
    expect(screen.getByTestId("active")).toHaveTextContent("");
  });

  it("reports the topmost intersecting heading", () => {
    document.body.innerHTML = '<h2 id="a"></h2><h2 id="b"></h2>';
    render(<Probe ids={["a", "b"]} />);

    act(() => callbacks[0]([entry("b", 200, true), entry("a", 40, true)]));

    expect(screen.getByTestId("active")).toHaveTextContent("a");
  });

  it("ignores entries that left the viewport", () => {
    document.body.innerHTML = '<h2 id="a"></h2><h2 id="b"></h2>';
    render(<Probe ids={["a", "b"]} />);

    act(() => callbacks[0]([entry("a", -100, false), entry("b", 120, true)]));

    expect(screen.getByTestId("active")).toHaveTextContent("b");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/hooks/useActiveHeading.test.tsx`
Expected: FAIL — `src/hooks/useActiveHeading.ts` does not exist.

- [ ] **Step 3: Implement**

Create `src/hooks/useActiveHeading.ts`:

```ts
"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The id of the heading the reader is currently on — the topmost of the
 * headings intersecting the viewport band just under the sticky header.
 *
 * Shared by the help rail and the table of contents so both highlight the same
 * section from a single IntersectionObserver.
 */
export function useActiveHeading(ids: string[]): string {
  const [activeId, setActiveId] = useState("");
  const observerRef = useRef<IntersectionObserver | null>(null);
  const key = ids.join("|");

  useEffect(() => {
    const targets = ids.map((id) => document.getElementById(id)).filter((el) => el !== null);
    if (targets.length === 0) return;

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

    targets.forEach((target) => observerRef.current?.observe(target));
    return () => observerRef.current?.disconnect();
    // `key` stands in for `ids` so a new array with the same contents doesn't re-observe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return activeId;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/hooks/useActiveHeading.test.tsx`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/hooks/useActiveHeading.ts src/hooks/useActiveHeading.test.tsx
git commit -m "feat(help): shared active-heading observer hook"
```

---

### Task 6: `HelpSearch` component

The search field at the top of the rail, and its results listbox.

**Files:**

- Create: `src/components/HelpGuide/HelpSearch.tsx`
- Test: `src/components/HelpGuide/HelpSearch.test.tsx`

**Interfaces:**

- Consumes: `searchHelp` / `HelpSearchResult` (Task 3), `HelpSearchEntry` (Task 2), `help.search.*` (Task 4).
- Produces: `export default function HelpSearch({ entries, onNavigate }: { entries: HelpSearchEntry[]; onNavigate?: () => void })`. Results are real `next/link` anchors (`/help/<slug>#<sectionId>`); `onNavigate` lets the mobile drawer close itself on click.

- [ ] **Step 1: Write the failing test**

Create `src/components/HelpGuide/HelpSearch.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import HelpSearch from "./HelpSearch";
import type { HelpSearchEntry } from "@/lib/help-content";

const entries: HelpSearchEntry[] = [
  {
    locale: "en",
    slug: "quiz",
    sectionId: "question-bank",
    groupTitle: "Quizzes",
    sectionTitle: "Shared question bank",
    text: "Import questions from a Word file.",
  },
  {
    locale: "en",
    slug: "certificates",
    sectionId: "issue",
    groupTitle: "Certificates",
    sectionTitle: "Issue a certificate",
    text: "Students get a certificate when they finish the course.",
  },
];

describe("<HelpSearch />", () => {
  it("shows no listbox until the query is long enough", async () => {
    renderWithProviders(<HelpSearch entries={entries} />);
    await userEvent.type(screen.getByRole("combobox"), "q");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("links each result at the section anchor", async () => {
    renderWithProviders(<HelpSearch entries={entries} />);
    await userEvent.type(screen.getByRole("combobox"), "question bank");

    expect(screen.getByRole("option", { name: /Shared question bank/ })).toHaveAttribute(
      "href",
      "/help/quiz#question-bank",
    );
  });

  it("moves the active option with the arrow keys", async () => {
    renderWithProviders(<HelpSearch entries={entries} />);
    const input = screen.getByRole("combobox");
    await userEvent.type(input, "certificate");
    await userEvent.type(input, "{ArrowDown}");

    expect(screen.getAllByRole("option")[0]).toHaveAttribute("aria-selected", "true");
  });

  it("reports an empty state when nothing matches", async () => {
    renderWithProviders(<HelpSearch entries={entries} />);
    await userEvent.type(screen.getByRole("combobox"), "zzzz");

    expect(screen.getByText("No matching section.")).toBeInTheDocument();
  });

  it("clears the query on Escape", async () => {
    renderWithProviders(<HelpSearch entries={entries} />);
    const input = screen.getByRole("combobox");
    await userEvent.type(input, "question");
    await userEvent.type(input, "{Escape}");

    expect(input).toHaveValue("");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/components/HelpGuide/HelpSearch.test.tsx`
Expected: FAIL — `HelpSearch.tsx` does not exist.

- [ ] **Step 3: Implement**

Create `src/components/HelpGuide/HelpSearch.tsx`:

```tsx
"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Box, InputAdornment, Paper, TextField, Typography } from "@mui/material";
import SearchOutlined from "@mui/icons-material/SearchOutlined";
import { useTranslation } from "@/contexts/LocaleContext";
import { searchHelp, type HelpSearchResult } from "@/lib/help-search";
import type { HelpSearchEntry } from "@/lib/help-content";

interface HelpSearchProps {
  entries: HelpSearchEntry[];
  /** Called after a result is chosen — lets the mobile drawer close itself. */
  onNavigate?: () => void;
}

/** Emphasizes the matched range of a snippet without dangerouslySetInnerHTML. */
function Snippet({ result }: { result: HelpSearchResult }) {
  const { snippet, highlight } = result;
  if (!highlight) {
    return <>{snippet}</>;
  }

  const before = snippet.slice(0, highlight.start);
  const match = snippet.slice(highlight.start, highlight.start + highlight.length);
  const after = snippet.slice(highlight.start + highlight.length);

  return (
    <>
      {before}
      <Box component="mark" sx={{ bgcolor: "transparent", color: "primary.main", fontWeight: 700 }}>
        {match}
      </Box>
      {after}
    </>
  );
}

// Resolves its own `t`/`locale` via `useTranslation()` — a function can't cross
// the server→client prop boundary (see HelpSidebarNav.tsx).
export default function HelpSearch({ entries, onNavigate }: HelpSearchProps) {
  const { t, locale } = useTranslation();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);

  const results = useMemo(() => searchHelp(entries, query, locale), [entries, query, locale]);
  const isOpen = query.trim().length >= 2;

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      setQuery("");
      setActiveIndex(-1);
      return;
    }
    if (results.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % results.length);
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => (index <= 0 ? results.length - 1 : index - 1));
    }
    if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      document.getElementById(`help-search-option-${activeIndex}`)?.click();
    }
  };

  return (
    <Box sx={{ position: "relative", mb: 2 }}>
      <TextField
        role="combobox"
        size="small"
        fullWidth
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActiveIndex(-1);
        }}
        onKeyDown={handleKeyDown}
        placeholder={t("help.search.placeholder")}
        aria-expanded={isOpen}
        aria-controls="help-search-results"
        slotProps={{
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchOutlined sx={{ fontSize: 18, color: "text.disabled" }} />
              </InputAdornment>
            ),
          },
        }}
      />

      {isOpen ? (
        <Paper
          variant="outlined"
          sx={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            right: 0,
            zIndex: (theme) => theme.zIndex.tooltip,
            borderColor: "divider",
            borderRadius: 2,
            maxHeight: 360,
            overflowY: "auto",
            p: 0.5,
          }}
        >
          {results.length === 0 ? (
            <Typography sx={{ fontSize: 13, color: "text.secondary", px: 1.5, py: 1.25 }}>
              {t("help.search.noResults")}
            </Typography>
          ) : (
            <Box id="help-search-results" role="listbox" aria-label={t("help.search.placeholder")}>
              {results.map((result, index) => (
                <Box
                  key={`${result.slug}-${result.sectionId}`}
                  id={`help-search-option-${index}`}
                  component={Link}
                  href={`/help/${result.slug}#${result.sectionId}`}
                  role="option"
                  aria-selected={index === activeIndex}
                  onClick={() => {
                    setQuery("");
                    onNavigate?.();
                  }}
                  sx={{
                    display: "block",
                    px: 1.5,
                    py: 1,
                    borderRadius: 1.5,
                    textDecoration: "none",
                    color: "inherit",
                    bgcolor: index === activeIndex ? "action.selected" : "transparent",
                    "&:hover": { bgcolor: "action.hover" },
                  }}
                >
                  <Typography sx={{ fontSize: 11, fontWeight: 700, color: "text.disabled" }}>
                    {result.groupTitle}
                  </Typography>
                  <Typography sx={{ fontSize: 13.5, fontWeight: 700 }}>
                    {result.sectionTitle}
                  </Typography>
                  <Typography
                    sx={{
                      fontSize: 12,
                      color: "text.secondary",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    <Snippet result={result} />
                  </Typography>
                </Box>
              ))}
            </Box>
          )}
        </Paper>
      ) : null}
    </Box>
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/components/HelpGuide/HelpSearch.test.tsx`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/HelpGuide/HelpSearch.tsx src/components/HelpGuide/HelpSearch.test.tsx
git commit -m "feat(help): searchable guide index in the nav rail"
```

---

### Task 7: `HelpNavList` + `HelpSidebarNav` (the rail)

The navigation body — search, categories, groups, and the current group's sections — plus the fixed rail that hosts it on desktop. `HelpNavList` is factored out so the mobile drawer (Task 8) renders exactly the same tree.

**Files:**

- Create: `src/components/HelpGuide/constants.ts`
- Create: `src/components/HelpGuide/HelpNavList.tsx`
- Rewrite: `src/components/HelpGuide/HelpSidebarNav.tsx`
- Test: `src/components/HelpGuide/HelpNavList.test.tsx`
- Rewrite: `src/components/HelpGuide/HelpSidebarNav.test.tsx`

**Interfaces:**

- Consumes: `HelpNavCategory` / `HelpSearchEntry` (Tasks 1–2), `useActiveHeading` (Task 5), `HelpSearch` (Task 6), `GROUP_ICONS` (`src/components/HelpGuide/groupIcons.ts`), `help.nav.*` (Task 4).
- Produces:

  ```ts
  // constants.ts
  export const HELP_RAIL_WIDTH = 288;
  export const HELP_TOC_WIDTH = 288;
  export const HELP_CONTENT_MAX = 1120;
  export const HELP_BLOCK_MAX = 1520;

  export default function HelpNavList(props: {
    categories: HelpNavCategory[];
    searchIndex: HelpSearchEntry[];
    onNavigate?: () => void;
  }): JSX.Element;

  export default function HelpSidebarNav(props: {
    categories: HelpNavCategory[];
    searchIndex: HelpSearchEntry[];
  }): JSX.Element;
  ```

**Behavior:** the group whose route is active is expanded and shows its H2 sections; other groups are collapsed. A chevron button toggles a group open or closed by hand, overriding the route default. The section matching the reader's scroll position (via `useActiveHeading`) is highlighted.

- [ ] **Step 1: Write the failing test**

Create `src/components/HelpGuide/HelpNavList.test.tsx`:

```tsx
import { beforeAll, describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import HelpNavList from "./HelpNavList";
import type { HelpNavCategory } from "@/lib/help-content";

beforeAll(() => {
  class FakeIntersectionObserver {
    observe = vi.fn();
    disconnect = vi.fn();
    unobserve = vi.fn();
  }
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
});

const categories: HelpNavCategory[] = [
  {
    id: "start",
    groups: [
      {
        slug: "getStarted",
        title: { en: "Getting started", vi: "Bắt đầu" },
        description: { en: "d", vi: "d" },
        status: "ready",
        sections: { en: [{ id: "first-course", text: "Your first course" }], vi: [] },
      },
    ],
  },
  {
    id: "teach",
    groups: [
      {
        slug: "quiz",
        title: { en: "Quizzes", vi: "Quiz" },
        description: { en: "d", vi: "d" },
        status: "ready",
        sections: {
          en: [
            { id: "add-questions", text: "Add questions" },
            { id: "question-bank", text: "Shared question bank" },
          ],
          vi: [],
        },
      },
    ],
  },
];

describe("<HelpNavList />", () => {
  it("labels each category from i18n", () => {
    vi.mocked(usePathname).mockReturnValue("/help");
    renderWithProviders(<HelpNavList categories={categories} searchIndex={[]} />, { locale: "en" });

    expect(screen.getByText("Start here")).toBeInTheDocument();
    expect(screen.getByText("Teaching")).toBeInTheDocument();
  });

  it("expands the active group's sections and collapses the others", () => {
    vi.mocked(usePathname).mockReturnValue("/help/quiz");
    renderWithProviders(<HelpNavList categories={categories} searchIndex={[]} />, { locale: "en" });

    expect(screen.getByRole("link", { name: "Add questions" })).toHaveAttribute(
      "href",
      "/help/quiz#add-questions",
    );
    expect(screen.queryByRole("link", { name: "Your first course" })).not.toBeInTheDocument();
  });

  it("marks the active group's link with aria-current", () => {
    vi.mocked(usePathname).mockReturnValue("/help/quiz");
    renderWithProviders(<HelpNavList categories={categories} searchIndex={[]} />, { locale: "en" });

    expect(screen.getByRole("link", { name: "Quizzes" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Getting started" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("lets the reader expand a non-active group by hand", async () => {
    vi.mocked(usePathname).mockReturnValue("/help/quiz");
    renderWithProviders(<HelpNavList categories={categories} searchIndex={[]} />, { locale: "en" });

    await userEvent.click(screen.getByRole("button", { name: "Getting started" }));

    expect(screen.getByRole("link", { name: "Your first course" })).toBeInTheDocument();
  });

  it("resolves group titles for the active locale", () => {
    vi.mocked(usePathname).mockReturnValue("/help");
    renderWithProviders(<HelpNavList categories={categories} searchIndex={[]} />, { locale: "vi" });

    expect(screen.getByRole("link", { name: "Bắt đầu" })).toBeInTheDocument();
  });
});
```

Rewrite `src/components/HelpGuide/HelpSidebarNav.test.tsx`:

```tsx
import { beforeAll, describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { renderWithProviders, screen } from "../../../test/render";
import HelpSidebarNav from "./HelpSidebarNav";
import type { HelpNavCategory } from "@/lib/help-content";

beforeAll(() => {
  class FakeIntersectionObserver {
    observe = vi.fn();
    disconnect = vi.fn();
    unobserve = vi.fn();
  }
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
});

const categories: HelpNavCategory[] = [
  {
    id: "start",
    groups: [
      {
        slug: "getStarted",
        title: { en: "Getting started", vi: "Bắt đầu" },
        description: { en: "d", vi: "d" },
        status: "ready",
        sections: { en: [], vi: [] },
      },
    ],
  },
];

describe("<HelpSidebarNav />", () => {
  it("renders the nav list inside a labelled landmark", () => {
    vi.mocked(usePathname).mockReturnValue("/help");
    renderWithProviders(<HelpSidebarNav categories={categories} searchIndex={[]} />, {
      locale: "en",
    });

    expect(screen.getByRole("navigation", { name: "Guide sections" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Getting started" })).toHaveAttribute(
      "href",
      "/help/getStarted",
    );
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/HelpGuide/HelpNavList.test.tsx src/components/HelpGuide/HelpSidebarNav.test.tsx`
Expected: FAIL — `HelpNavList.tsx` does not exist; `HelpSidebarNav` still takes a `groups` prop.

- [ ] **Step 3: Create the layout constants**

Create `src/components/HelpGuide/constants.ts`:

```ts
// Shared geometry for the full-bleed /help shell (D-185). The rail is fixed, so
// the content column offsets itself by exactly this width — both sides read the
// number from here rather than repeating a magic value.

/** Fixed left navigation rail, from `md` up. */
export const HELP_RAIL_WIDTH = 288;
/** Sticky table of contents, from `lg` up. */
export const HELP_TOC_WIDTH = 288;
/** Cap on the prose column — wide enough for readable screenshots, narrow enough to read. */
export const HELP_CONTENT_MAX = 1120;
/** Content + TOC together; centered in whatever space is left on very wide screens. */
export const HELP_BLOCK_MAX = 1520;
```

- [ ] **Step 4: Implement `HelpNavList`**

Create `src/components/HelpGuide/HelpNavList.tsx`:

```tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Box, Collapse, IconButton, Stack, Typography } from "@mui/material";
import ExpandMoreOutlined from "@mui/icons-material/ExpandMoreOutlined";
import { GROUP_ICONS } from "./groupIcons";
import HelpSearch from "./HelpSearch";
import { useActiveHeading } from "@/hooks/useActiveHeading";
import { useTranslation } from "@/contexts/LocaleContext";
import { resolveLocale } from "@/utils/resolve-locale";
import type { HelpNavCategory, HelpSearchEntry } from "@/lib/help-content";

interface HelpNavListProps {
  categories: HelpNavCategory[];
  searchIndex: HelpSearchEntry[];
  /** Called after any link is followed — lets the mobile drawer close itself. */
  onNavigate?: () => void;
}

// Resolves its own `t`/`locale` via `useTranslation()`: this renders from a
// Server Component layout, and a function can't cross the server→client prop
// boundary.
export default function HelpNavList({ categories, searchIndex, onNavigate }: HelpNavListProps) {
  const pathname = usePathname();
  const { t, locale } = useTranslation();
  const [manualOpen, setManualOpen] = useState<Record<string, boolean>>({});

  const activeGroup = categories
    .flatMap((category) => category.groups)
    .find((group) => pathname === `/help/${group.slug}`);
  const activeSections = activeGroup ? activeGroup.sections[locale] : [];
  const activeSectionId = useActiveHeading(activeSections.map((section) => section.id));

  return (
    <>
      <HelpSearch entries={searchIndex} onNavigate={onNavigate} />

      <Stack sx={{ gap: 2.5 }}>
        {categories.map((category) => (
          <Box key={category.id}>
            <Typography
              sx={{
                px: 1.5,
                mb: 0.75,
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "text.disabled",
              }}
            >
              {t(`help.nav.${category.id}`)}
            </Typography>

            <Stack component="ul" sx={{ listStyle: "none", m: 0, p: 0, gap: 0.25 }}>
              {category.groups.map((group) => {
                const href = `/help/${group.slug}`;
                const isActive = pathname === href;
                const sections = group.sections[locale];
                const isOpen = manualOpen[group.slug] ?? isActive;
                const Icon = GROUP_ICONS[group.slug];

                return (
                  <Box component="li" key={group.slug}>
                    <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
                      <Stack
                        component={Link}
                        href={href}
                        onClick={onNavigate}
                        aria-current={isActive ? "page" : undefined}
                        direction="row"
                        sx={{
                          flex: 1,
                          minWidth: 0,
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
                        <Typography
                          component="span"
                          sx={{ fontSize: "inherit", fontWeight: "inherit" }}
                        >
                          {resolveLocale(group.title, locale)}
                        </Typography>
                      </Stack>

                      {sections.length > 0 ? (
                        <IconButton
                          size="small"
                          aria-label={resolveLocale(group.title, locale)}
                          aria-expanded={isOpen}
                          onClick={() =>
                            setManualOpen((open) => ({
                              ...open,
                              [group.slug]: !(open[group.slug] ?? isActive),
                            }))
                          }
                          sx={{
                            color: "text.disabled",
                            transform: isOpen ? "rotate(0deg)" : "rotate(-90deg)",
                            transition: (theme) => theme.transitions.create("transform"),
                          }}
                        >
                          <ExpandMoreOutlined sx={{ fontSize: 18 }} />
                        </IconButton>
                      ) : null}
                    </Stack>

                    {sections.length > 0 ? (
                      <Collapse in={isOpen} unmountOnExit>
                        <Stack
                          component="ul"
                          sx={{ listStyle: "none", m: 0, mt: 0.25, p: 0, ml: 2.75, gap: 0.125 }}
                        >
                          {sections.map((section) => {
                            const isCurrent = isActive && activeSectionId === section.id;
                            return (
                              <Box component="li" key={section.id}>
                                <Typography
                                  component={Link}
                                  href={`${href}#${section.id}`}
                                  onClick={onNavigate}
                                  sx={{
                                    display: "block",
                                    px: 1.5,
                                    py: 0.75,
                                    borderLeft: "2px solid",
                                    borderColor: isCurrent ? "primary.main" : "divider",
                                    textDecoration: "none",
                                    fontSize: 12.5,
                                    fontWeight: isCurrent ? 700 : 500,
                                    color: isCurrent ? "primary.main" : "text.secondary",
                                    "&:hover": { color: "primary.main" },
                                  }}
                                >
                                  {section.text}
                                </Typography>
                              </Box>
                            );
                          })}
                        </Stack>
                      </Collapse>
                    ) : null}
                  </Box>
                );
              })}
            </Stack>
          </Box>
        ))}
      </Stack>
    </>
  );
}
```

- [ ] **Step 5: Rewrite `HelpSidebarNav` as the fixed rail**

Replace the whole of `src/components/HelpGuide/HelpSidebarNav.tsx`:

```tsx
"use client";

import { Box } from "@mui/material";
import HelpNavList from "./HelpNavList";
import { HELP_RAIL_WIDTH } from "./constants";
import { HEADER_HEIGHT } from "@/components/Header/visibility";
import { useTranslation } from "@/contexts/LocaleContext";
import type { HelpNavCategory, HelpSearchEntry } from "@/lib/help-content";

interface HelpSidebarNavProps {
  categories: HelpNavCategory[];
  searchIndex: HelpSearchEntry[];
}

/**
 * The docked navigation rail — fixed to the viewport's left edge under the
 * header, scrolling on its own. Hidden below `md`, where `HelpMobileNav` shows
 * the same `HelpNavList` in a drawer.
 */
export default function HelpSidebarNav({ categories, searchIndex }: HelpSidebarNavProps) {
  const { t } = useTranslation();

  return (
    <Box
      component="nav"
      aria-label={t("help.nav.label")}
      sx={{
        display: { xs: "none", md: "block" },
        position: "fixed",
        top: `${HEADER_HEIGHT}px`,
        left: 0,
        bottom: 0,
        width: HELP_RAIL_WIDTH,
        overflowY: "auto",
        overscrollBehavior: "contain",
        borderRight: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
        px: 1.5,
        py: 2.5,
        zIndex: (theme) => theme.zIndex.appBar - 1,
      }}
    >
      <HelpNavList categories={categories} searchIndex={searchIndex} />
    </Box>
  );
}
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npx vitest run src/components/HelpGuide/HelpNavList.test.tsx src/components/HelpGuide/HelpSidebarNav.test.tsx`
Expected: PASS (6 tests).

- [ ] **Step 7: Commit**

```bash
git add src/components/HelpGuide/constants.ts src/components/HelpGuide/HelpNavList.tsx src/components/HelpGuide/HelpNavList.test.tsx src/components/HelpGuide/HelpSidebarNav.tsx src/components/HelpGuide/HelpSidebarNav.test.tsx
git commit -m "feat(help): docked nav rail with categories and section links"
```

---

### Task 8: `HelpMobileNav` — drawer

Below `md` the rail is hidden. The old horizontal chip strip can't express categories or sections, so it becomes a button that opens the same `HelpNavList` in a left drawer.

**Files:**

- Rewrite: `src/components/HelpGuide/HelpMobileNav.tsx`
- Rewrite: `src/components/HelpGuide/HelpMobileNav.test.tsx`

**Interfaces:**

- Consumes: `HelpNavList` (Task 7), `help.nav.label` (Task 4).
- Produces: `export default function HelpMobileNav(props: { categories: HelpNavCategory[]; searchIndex: HelpSearchEntry[] })`.

- [ ] **Step 1: Write the failing test**

Replace `src/components/HelpGuide/HelpMobileNav.test.tsx`:

```tsx
import { beforeAll, describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import HelpMobileNav from "./HelpMobileNav";
import type { HelpNavCategory } from "@/lib/help-content";

beforeAll(() => {
  class FakeIntersectionObserver {
    observe = vi.fn();
    disconnect = vi.fn();
    unobserve = vi.fn();
  }
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
});

const categories: HelpNavCategory[] = [
  {
    id: "start",
    groups: [
      {
        slug: "getStarted",
        title: { en: "Getting started", vi: "Bắt đầu" },
        description: { en: "d", vi: "d" },
        status: "ready",
        sections: { en: [], vi: [] },
      },
    ],
  },
];

describe("<HelpMobileNav />", () => {
  it("keeps the nav closed until the trigger is pressed", () => {
    vi.mocked(usePathname).mockReturnValue("/help");
    renderWithProviders(<HelpMobileNav categories={categories} searchIndex={[]} />, {
      locale: "en",
    });

    expect(screen.queryByRole("link", { name: "Getting started" })).not.toBeInTheDocument();
  });

  it("opens the drawer with the full nav list", async () => {
    vi.mocked(usePathname).mockReturnValue("/help");
    renderWithProviders(<HelpMobileNav categories={categories} searchIndex={[]} />, {
      locale: "en",
    });

    await userEvent.click(screen.getByRole("button", { name: "Guide sections" }));

    expect(screen.getByRole("link", { name: "Getting started" })).toHaveAttribute(
      "href",
      "/help/getStarted",
    );
    expect(screen.getByText("Start here")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/components/HelpGuide/HelpMobileNav.test.tsx`
Expected: FAIL — the component still renders a chip strip from a `groups` prop.

- [ ] **Step 3: Implement**

Replace `src/components/HelpGuide/HelpMobileNav.tsx`:

```tsx
"use client";

import { useState } from "react";
import { Box, Button, Drawer } from "@mui/material";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import HelpNavList from "./HelpNavList";
import { HELP_RAIL_WIDTH } from "./constants";
import { useTranslation } from "@/contexts/LocaleContext";
import type { HelpNavCategory, HelpSearchEntry } from "@/lib/help-content";

interface HelpMobileNavProps {
  categories: HelpNavCategory[];
  searchIndex: HelpSearchEntry[];
}

/** Below `md`, the rail collapses into this drawer — same `HelpNavList` inside. */
export default function HelpMobileNav({ categories, searchIndex }: HelpMobileNavProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Box sx={{ display: { xs: "block", md: "none" }, mb: 2.5 }}>
      <Button
        variant="outlined"
        size="small"
        startIcon={<MenuBookOutlined />}
        onClick={() => setIsOpen(true)}
        sx={{ borderColor: "divider", color: "text.primary" }}
      >
        {t("help.nav.label")}
      </Button>

      <Drawer
        open={isOpen}
        onClose={() => setIsOpen(false)}
        anchor="left"
        slotProps={{ paper: { sx: { width: HELP_RAIL_WIDTH, px: 1.5, py: 2.5 } } }}
      >
        <HelpNavList
          categories={categories}
          searchIndex={searchIndex}
          onNavigate={() => setIsOpen(false)}
        />
      </Drawer>
    </Box>
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/components/HelpGuide/HelpMobileNav.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/HelpGuide/HelpMobileNav.tsx src/components/HelpGuide/HelpMobileNav.test.tsx
git commit -m "feat(help): mobile nav drawer sharing the rail's nav list"
```

---

### Task 9: `HelpImage` + `HelpSteps` — big inline screenshots

The signature of the redesign. A screenshot is presented in an app-window frame — a rounded surface with a hairline border and a slim top bar carrying three muted dots — at full content width, below the step it illustrates. Click to enlarge.

**Files:**

- Create: `src/components/HelpGuide/HelpImage.tsx`
- Rewrite: `src/components/HelpGuide/HelpSteps.tsx`
- Test: `src/components/HelpGuide/HelpImage.test.tsx`
- Rewrite: `src/components/HelpGuide/HelpSteps.test.tsx`

**Interfaces:**

- Consumes: `help.image.*` (Task 4).
- Produces:
  ```ts
  export default function HelpImage(props: { src: string; alt: string }): JSX.Element; // src = the `image` slug, e.g. "quiz/quiz-lesson-editor"
  export function Step(props: {
    title: string;
    image?: string;
    children: ReactNode;
    index?: number;
  }): JSX.Element;
  export function Steps(props: { children: ReactNode }): JSX.Element;
  ```
  `Steps` keeps injecting the 0-based `index` into each `Step` — the MDX never passes it.

**What changes in `Step`:** the third grid column (the 168×106 thumbnail and its dashed empty-state box) is gone. The step is now a two-part block: the number badge + text, then `HelpImage` at full width when `image` is set, and nothing at all when it isn't.

- [ ] **Step 1: Write the failing tests**

Create `src/components/HelpGuide/HelpImage.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import HelpImage from "./HelpImage";

describe("<HelpImage />", () => {
  it("renders the screenshot from /images/help with its alt text", () => {
    renderWithProviders(<HelpImage src="quiz/question-type-picker" alt="Pick a question type" />);

    const image = screen.getByRole("img", { name: "Pick a question type" });
    expect(image.getAttribute("src")).toContain("quiz%2Fquestion-type-picker");
  });

  it("enlarges the screenshot in a dialog when clicked", async () => {
    renderWithProviders(<HelpImage src="quiz/question-type-picker" alt="Pick a question type" />);

    await userEvent.click(screen.getByRole("button", { name: "Enlarge image" }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
```

Replace `src/components/HelpGuide/HelpSteps.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import { Step, Steps } from "./HelpSteps";

describe("<Steps />", () => {
  it("numbers each step from one, in order", () => {
    renderWithProviders(
      <Steps>
        <Step title="First">Do this.</Step>
        <Step title="Second">Then this.</Step>
      </Steps>,
    );

    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("renders a step's screenshot when it has one", () => {
    renderWithProviders(
      <Steps>
        <Step title="Open a quiz lesson" image="quiz/quiz-lesson-editor">
          In the module tree, click "Add question".
        </Step>
      </Steps>,
    );

    expect(screen.getByRole("img", { name: "Open a quiz lesson" })).toBeInTheDocument();
  });

  it("renders no image and no placeholder when a step has none", () => {
    renderWithProviders(
      <Steps>
        <Step title="Set a time limit">How many retries a student gets depends on your plan.</Step>
      </Steps>,
    );

    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByTestId("help-step-placeholder")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/HelpGuide/HelpImage.test.tsx src/components/HelpGuide/HelpSteps.test.tsx`
Expected: FAIL — `HelpImage.tsx` does not exist; `Step` still renders the placeholder.

- [ ] **Step 3: Implement `HelpImage`**

Create `src/components/HelpGuide/HelpImage.tsx`:

```tsx
"use client";

import NextImage from "next/image";
import { useState } from "react";
import { Box, ButtonBase, Modal, Stack } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";

interface HelpImageProps {
  /** Path under /images/help, without the extension — e.g. "quiz/question-type-picker". */
  src: string;
  alt: string;
}

/** The three muted dots of the window frame's title bar. */
function WindowDots() {
  return (
    <Stack direction="row" sx={{ gap: 0.625, px: 1.5, py: 1 }}>
      {[0, 1, 2].map((dot) => (
        <Box key={dot} sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: "divider" }} />
      ))}
    </Stack>
  );
}

/**
 * A help screenshot in an app-window frame — the visual signature of the guide.
 * It tells the reader, without a word of copy, "this is the screen you are about
 * to see". Clicking enlarges it, because UI text in a screenshot is small.
 */
export default function HelpImage({ src, alt }: HelpImageProps) {
  const { t } = useTranslation();
  const [isZoomed, setIsZoomed] = useState(false);
  const source = `/images/help/${src}.png`;

  return (
    <>
      <ButtonBase
        onClick={() => setIsZoomed(true)}
        aria-label={t("help.image.zoom")}
        sx={{
          display: "block",
          width: "100%",
          my: 2,
          borderRadius: 2.5,
          border: "1px solid",
          borderColor: "divider",
          bgcolor: "background.paper",
          overflow: "hidden",
          textAlign: "left",
          transition: (theme) => theme.transitions.create("border-color"),
          "&:hover": { borderColor: "primary.main" },
        }}
      >
        <Box sx={{ borderBottom: "1px solid", borderColor: "divider" }}>
          <WindowDots />
        </Box>
        <Box sx={{ position: "relative", width: "100%", aspectRatio: "16 / 9" }}>
          <NextImage
            src={source}
            alt={alt}
            fill
            sizes="(max-width: 900px) 100vw, 1040px"
            style={{ objectFit: "cover" }}
          />
        </Box>
      </ButtonBase>

      <Modal open={isZoomed} onClose={() => setIsZoomed(false)} aria-label={t("help.image.close")}>
        <Box
          onClick={() => setIsZoomed(false)}
          sx={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            p: { xs: 2, md: 6 },
          }}
        >
          <Box sx={{ position: "relative", width: "100%", maxWidth: 1400, aspectRatio: "16 / 9" }}>
            <NextImage src={source} alt={alt} fill sizes="100vw" style={{ objectFit: "contain" }} />
          </Box>
        </Box>
      </Modal>
    </>
  );
}
```

- [ ] **Step 4: Rewrite `HelpSteps`**

Replace `src/components/HelpGuide/HelpSteps.tsx`:

```tsx
import { Box, Stack, Typography } from "@mui/material";
import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import HelpImage from "./HelpImage";

interface StepProps {
  title: string;
  /** Path under /images/help, without the extension. Omit for a text-only step. */
  image?: string;
  children: ReactNode;
  /** Injected by `<Steps>` — 0-based position. Do not pass explicitly. */
  index?: number;
}

export function Step({ title, image, children, index = 0 }: StepProps) {
  return (
    <Box
      sx={{
        py: 2.5,
        borderTop: index === 0 ? "none" : "1px solid",
        borderColor: "divider",
      }}
    >
      <Stack direction="row" sx={{ alignItems: "flex-start", gap: 2 }}>
        <Box
          sx={{
            flexShrink: 0,
            width: 28,
            height: 28,
            borderRadius: "50%",
            bgcolor: "primary.main",
            color: "primary.contrastText",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: "var(--font-display)",
            fontWeight: 800,
            fontSize: 13,
          }}
        >
          {index + 1}
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700, fontSize: 15, mb: 0.5 }}>{title}</Typography>
          <Typography component="div" sx={{ fontSize: 14, color: "text.secondary" }}>
            {children}
          </Typography>
        </Box>
      </Stack>

      {image ? (
        <Box sx={{ pl: { xs: 0, sm: 5.5 } }}>
          <HelpImage src={image} alt={title} />
        </Box>
      ) : null}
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

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/components/HelpGuide/HelpImage.test.tsx src/components/HelpGuide/HelpSteps.test.tsx`
Expected: PASS (5 tests).

- [ ] **Step 6: Commit**

```bash
git add src/components/HelpGuide/HelpImage.tsx src/components/HelpGuide/HelpImage.test.tsx src/components/HelpGuide/HelpSteps.tsx src/components/HelpGuide/HelpSteps.test.tsx
git commit -m "feat(help): full-width screenshots in an app-window frame"
```

---

### Task 10: `HelpTableOfContents` + `HelpTocDrawer`

The TOC keeps its scanning behavior but moves onto the shared `useActiveHeading` hook, nests h3s under their h2, and gains a mobile drawer.

**Files:**

- Rewrite: `src/components/HelpGuide/HelpTableOfContents.tsx`
- Create: `src/components/HelpGuide/HelpTocDrawer.tsx`
- Rewrite: `src/components/HelpGuide/HelpTableOfContents.test.tsx`
- Test: `src/components/HelpGuide/HelpTocDrawer.test.tsx`

**Interfaces:**

- Consumes: `useActiveHeading` (Task 5), `help.onThisPage` (existing), `help.toc.open` (Task 4).
- Produces:

  ```ts
  export default function HelpTableOfContents(props: {
    articleSelector?: string;
  }): JSX.Element | null;
  export default function HelpTocDrawer(): JSX.Element;
  ```

- [ ] **Step 1: Write the failing tests**

Replace `src/components/HelpGuide/HelpTableOfContents.test.tsx` (keep the existing `renderArticle` helper and the `.help-prose` cleanup — they still apply):

```tsx
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import HelpTableOfContents from "./HelpTableOfContents";

beforeAll(() => {
  class FakeIntersectionObserver {
    observe = vi.fn();
    disconnect = vi.fn();
    unobserve = vi.fn();
  }
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
});

afterEach(() => {
  document.querySelectorAll(".help-prose").forEach((el) => el.remove());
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
    const { container } = renderWithProviders(<HelpTableOfContents />);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists each h2/h3 found in the article, in document order", () => {
    renderArticle(
      '<h2 id="a">First topic</h2><h3 id="b">Sub topic</h3><h2 id="c">Second topic</h2>',
    );
    renderWithProviders(<HelpTableOfContents />);

    const items = screen.getAllByRole("button");
    expect(items.map((el) => el.textContent)).toEqual(["First topic", "Sub topic", "Second topic"]);
  });

  it("indents an h3 under the h2 above it", () => {
    renderArticle('<h2 id="a">First topic</h2><h3 id="b">Sub topic</h3>');
    renderWithProviders(<HelpTableOfContents />);

    expect(screen.getByRole("button", { name: "Sub topic" }).closest("li")).toHaveAttribute(
      "data-level",
      "3",
    );
  });

  it("scrolls to the matching heading when a TOC entry is clicked", async () => {
    const article = renderArticle('<h2 id="target">Target heading</h2>');
    const heading = article.querySelector("#target") as HTMLElement;
    heading.getBoundingClientRect = () => ({ top: 500 }) as DOMRect;
    window.scrollTo = vi.fn();

    renderWithProviders(<HelpTableOfContents />);
    await userEvent.click(screen.getByRole("button", { name: "Target heading" }));

    expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: "smooth" }));
  });
});
```

Create `src/components/HelpGuide/HelpTocDrawer.test.tsx`:

```tsx
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import HelpTocDrawer from "./HelpTocDrawer";

beforeAll(() => {
  class FakeIntersectionObserver {
    observe = vi.fn();
    disconnect = vi.fn();
    unobserve = vi.fn();
  }
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
});

afterEach(() => {
  document.querySelectorAll(".help-prose").forEach((el) => el.remove());
});

function renderArticle(html: string) {
  const article = document.createElement("div");
  article.className = "help-prose";
  article.innerHTML = html;
  document.body.appendChild(article);
}

describe("<HelpTocDrawer />", () => {
  it("shows the table of contents only after the trigger is pressed", async () => {
    renderArticle('<h2 id="a">First topic</h2>');
    renderWithProviders(<HelpTocDrawer />, { locale: "en" });

    expect(screen.queryByRole("button", { name: "First topic" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Contents" }));

    expect(screen.getByRole("button", { name: "First topic" })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/HelpGuide/HelpTableOfContents.test.tsx src/components/HelpGuide/HelpTocDrawer.test.tsx`
Expected: FAIL — no `data-level` attribute; `HelpTocDrawer.tsx` does not exist.

- [ ] **Step 3: Rewrite `HelpTableOfContents`**

Replace `src/components/HelpGuide/HelpTableOfContents.tsx`:

```tsx
"use client";

import { Box, Stack, Typography } from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import { useActiveHeading } from "@/hooks/useActiveHeading";
import { useTranslation } from "@/contexts/LocaleContext";
import { HEADER_HEIGHT } from "@/components/Header/visibility";

interface TocItem {
  id: string;
  text: string;
  level: number;
}

interface HelpTableOfContentsProps {
  articleSelector?: string;
}

const SCROLL_OFFSET = HEADER_HEIGHT + 26;

// Resolves its own `t` via `useTranslation()` — a function can't cross the
// server→client prop boundary.
export default function HelpTableOfContents({
  articleSelector = ".help-prose",
}: HelpTableOfContentsProps) {
  const { t } = useTranslation();
  const [toc, setToc] = useState<TocItem[]>([]);

  useEffect(() => {
    const article = document.querySelector(articleSelector);
    if (!article) return;

    const items = Array.from(article.querySelectorAll<HTMLElement>("h2, h3"))
      .map((el) => ({ id: el.id, text: el.textContent ?? "", level: Number(el.tagName[1]) }))
      .filter((item) => item.id);

    setToc(items);
  }, [articleSelector]);

  const ids = useMemo(() => toc.map((item) => item.id), [toc]);
  const activeId = useActiveHeading(ids);

  if (toc.length === 0) return null;

  const handleClick = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - SCROLL_OFFSET;
    window.scrollTo({ top, behavior: "smooth" });
  };

  return (
    <Box
      component="nav"
      aria-label={t("help.onThisPage")}
      sx={{
        maxHeight: `calc(100vh - ${HEADER_HEIGHT + 56}px)`,
        overflowY: "auto",
        borderRadius: 2.5,
        border: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
        p: 2,
      }}
    >
      <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1.5 }}>
        <Box sx={{ width: 3, height: 16, borderRadius: 1, bgcolor: "primary.main" }} />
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
            <Box
              key={item.id}
              component="li"
              data-level={item.level}
              sx={{ pl: item.level === 3 ? 1.5 : 0, mb: 0.25 }}
            >
              <Box
                component="button"
                type="button"
                onClick={() => handleClick(item.id)}
                sx={{
                  all: "unset",
                  cursor: "pointer",
                  display: "block",
                  width: "100%",
                  boxSizing: "border-box",
                  px: 1.25,
                  py: 0.625,
                  borderLeft: "2px solid",
                  borderColor: isActive ? "primary.main" : "transparent",
                  borderRadius: "0 6px 6px 0",
                  fontSize: item.level === 3 ? 12 : 12.5,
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

Note: the sticky positioning moves to the page (Task 12), so this component is now purely the card.

- [ ] **Step 4: Implement `HelpTocDrawer`**

Create `src/components/HelpGuide/HelpTocDrawer.tsx`:

```tsx
"use client";

import { useState } from "react";
import { Box, Button, Drawer } from "@mui/material";
import ListOutlined from "@mui/icons-material/ListOutlined";
import HelpTableOfContents from "./HelpTableOfContents";
import { HELP_TOC_WIDTH } from "./constants";
import { useTranslation } from "@/contexts/LocaleContext";

/** Below `lg`, the sticky TOC column is hidden — this button brings it back in a drawer. */
export default function HelpTocDrawer() {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Box sx={{ display: { xs: "block", lg: "none" }, mb: 2 }}>
      <Button
        variant="outlined"
        size="small"
        startIcon={<ListOutlined />}
        onClick={() => setIsOpen(true)}
        sx={{ borderColor: "divider", color: "text.primary" }}
      >
        {t("help.toc.open")}
      </Button>

      <Drawer
        open={isOpen}
        onClose={() => setIsOpen(false)}
        anchor="right"
        slotProps={{ paper: { sx: { width: HELP_TOC_WIDTH + 32, p: 2 } } }}
      >
        <Box onClick={() => setIsOpen(false)}>
          <HelpTableOfContents />
        </Box>
      </Drawer>
    </Box>
  );
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/components/HelpGuide/HelpTableOfContents.test.tsx src/components/HelpGuide/HelpTocDrawer.test.tsx`
Expected: PASS (5 tests).

- [ ] **Step 6: Commit**

```bash
git add src/components/HelpGuide/HelpTableOfContents.tsx src/components/HelpGuide/HelpTableOfContents.test.tsx src/components/HelpGuide/HelpTocDrawer.tsx src/components/HelpGuide/HelpTocDrawer.test.tsx
git commit -m "feat(help): nested table of contents with a mobile drawer"
```

---

### Task 11: `HelpPager` + `HelpScrollTop`

Sequential reading and a way back up a long page.

**Files:**

- Create: `src/components/HelpGuide/HelpPager.tsx`
- Create: `src/components/HelpGuide/HelpScrollTop.tsx`
- Test: `src/components/HelpGuide/HelpPager.test.tsx`
- Test: `src/components/HelpGuide/HelpScrollTop.test.tsx`

**Interfaces:**

- Consumes: `HelpGroupMeta` (`src/lib/help-content.ts`), `help.pager.*` / `help.scrollTop` (Task 4).
- Produces:

  ```ts
  export default function HelpPager(props: {
    previous?: HelpGroupMeta;
    next?: HelpGroupMeta;
  }): JSX.Element | null;
  export default function HelpScrollTop(): JSX.Element | null;
  ```

- [ ] **Step 1: Write the failing tests**

Create `src/components/HelpGuide/HelpPager.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpPager from "./HelpPager";
import type { HelpGroupMeta } from "@/lib/help-content";

const authoring: HelpGroupMeta = {
  slug: "authoring",
  title: { en: "Authoring", vi: "Soạn bài" },
  description: { en: "d", vi: "d" },
  status: "ready",
};
const grading: HelpGroupMeta = {
  slug: "grading",
  title: { en: "Grading", vi: "Chấm điểm" },
  description: { en: "d", vi: "d" },
  status: "ready",
};

describe("<HelpPager />", () => {
  it("links both neighbours when they exist", () => {
    renderWithProviders(<HelpPager previous={authoring} next={grading} />, { locale: "en" });

    expect(screen.getByRole("link", { name: /Authoring/ })).toHaveAttribute(
      "href",
      "/help/authoring",
    );
    expect(screen.getByRole("link", { name: /Grading/ })).toHaveAttribute("href", "/help/grading");
  });

  it("omits the previous link on the first group", () => {
    renderWithProviders(<HelpPager next={grading} />, { locale: "en" });

    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.queryByText("Previous")).not.toBeInTheDocument();
  });

  it("renders nothing when the group has no neighbours", () => {
    const { container } = renderWithProviders(<HelpPager />, { locale: "en" });
    expect(container).toBeEmptyDOMElement();
  });

  it("resolves neighbour titles for the active locale", () => {
    renderWithProviders(<HelpPager previous={authoring} />, { locale: "vi" });
    expect(screen.getByRole("link", { name: /Soạn bài/ })).toBeInTheDocument();
  });
});
```

Create `src/components/HelpGuide/HelpScrollTop.test.tsx`:

```tsx
import { describe, expect, it, vi } from "vitest";
import { act, renderWithProviders, screen, userEvent } from "../../../test/render";
import HelpScrollTop from "./HelpScrollTop";

describe("<HelpScrollTop />", () => {
  it("stays hidden until the reader has scrolled past the first screen", () => {
    renderWithProviders(<HelpScrollTop />, { locale: "en" });
    expect(screen.queryByRole("button", { name: "Back to top" })).not.toBeInTheDocument();
  });

  it("appears after scrolling and returns to the top when pressed", async () => {
    window.scrollTo = vi.fn();
    renderWithProviders(<HelpScrollTop />, { locale: "en" });

    act(() => {
      Object.defineProperty(window, "scrollY", { value: 900, writable: true });
      window.dispatchEvent(new Event("scroll"));
    });

    await userEvent.click(screen.getByRole("button", { name: "Back to top" }));

    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });
});
```

(`act` comes from `test/render.tsx`, which re-exports all of `@testing-library/react` — not from `vitest`.)

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/HelpGuide/HelpPager.test.tsx src/components/HelpGuide/HelpScrollTop.test.tsx`
Expected: FAIL — neither component exists.

- [ ] **Step 3: Implement `HelpPager`**

Create `src/components/HelpGuide/HelpPager.tsx`:

```tsx
"use client";

import Link from "next/link";
import { Box, Paper, Stack, Typography } from "@mui/material";
import ArrowBackOutlined from "@mui/icons-material/ArrowBackOutlined";
import ArrowForwardOutlined from "@mui/icons-material/ArrowForwardOutlined";
import { useTranslation } from "@/contexts/LocaleContext";
import { resolveLocale } from "@/utils/resolve-locale";
import type { HelpGroupMeta } from "@/lib/help-content";

interface HelpPagerProps {
  previous?: HelpGroupMeta;
  next?: HelpGroupMeta;
}

/** Read the guide end to end without going back to the rail. */
export default function HelpPager({ previous, next }: HelpPagerProps) {
  const { t, locale } = useTranslation();
  if (!previous && !next) return null;

  const card = {
    flex: 1,
    p: 2,
    borderRadius: 2.5,
    borderColor: "divider",
    textDecoration: "none",
    color: "inherit",
    transition: (theme: { transitions: { create: (p: string) => string } }) =>
      theme.transitions.create("border-color"),
    "&:hover": { borderColor: "primary.main" },
  } as const;

  return (
    <Stack
      direction={{ xs: "column", sm: "row" }}
      sx={{ gap: 2, mt: 6, pt: 3, borderTop: "1px solid", borderColor: "divider" }}
    >
      {previous ? (
        <Paper component={Link} href={`/help/${previous.slug}`} variant="outlined" sx={card}>
          <Stack
            direction="row"
            sx={{ alignItems: "center", gap: 0.5, color: "text.disabled", mb: 0.25 }}
          >
            <ArrowBackOutlined sx={{ fontSize: 14 }} />
            <Typography sx={{ fontSize: 11, fontWeight: 700 }}>
              {t("help.pager.previous")}
            </Typography>
          </Stack>
          <Typography sx={{ fontFamily: "var(--font-display)", fontWeight: 800, fontSize: 15 }}>
            {resolveLocale(previous.title, locale)}
          </Typography>
        </Paper>
      ) : (
        <Box sx={{ flex: 1 }} />
      )}

      {next ? (
        <Paper
          component={Link}
          href={`/help/${next.slug}`}
          variant="outlined"
          sx={{ ...card, textAlign: "right" }}
        >
          <Stack
            direction="row"
            sx={{
              alignItems: "center",
              justifyContent: "flex-end",
              gap: 0.5,
              color: "text.disabled",
              mb: 0.25,
            }}
          >
            <Typography sx={{ fontSize: 11, fontWeight: 700 }}>{t("help.pager.next")}</Typography>
            <ArrowForwardOutlined sx={{ fontSize: 14 }} />
          </Stack>
          <Typography sx={{ fontFamily: "var(--font-display)", fontWeight: 800, fontSize: 15 }}>
            {resolveLocale(next.title, locale)}
          </Typography>
        </Paper>
      ) : (
        <Box sx={{ flex: 1 }} />
      )}
    </Stack>
  );
}
```

- [ ] **Step 4: Implement `HelpScrollTop`**

Create `src/components/HelpGuide/HelpScrollTop.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import { Fab } from "@mui/material";
import ArrowUpwardOutlined from "@mui/icons-material/ArrowUpwardOutlined";
import { useTranslation } from "@/contexts/LocaleContext";

const SHOW_AFTER = 600;

/** Guide pages are long — this brings the reader back to the top of one. */
export default function HelpScrollTop() {
  const { t } = useTranslation();
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setIsVisible(window.scrollY > SHOW_AFTER);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!isVisible) return null;

  return (
    <Fab
      size="small"
      color="primary"
      aria-label={t("help.scrollTop")}
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      sx={{ position: "fixed", right: 24, bottom: 24, zIndex: (theme) => theme.zIndex.speedDial }}
    >
      <ArrowUpwardOutlined fontSize="small" />
    </Fab>
  );
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/components/HelpGuide/HelpPager.test.tsx src/components/HelpGuide/HelpScrollTop.test.tsx`
Expected: PASS (6 tests).

- [ ] **Step 6: Commit**

```bash
git add src/components/HelpGuide/HelpPager.tsx src/components/HelpGuide/HelpPager.test.tsx src/components/HelpGuide/HelpScrollTop.tsx src/components/HelpGuide/HelpScrollTop.test.tsx
git commit -m "feat(help): prev/next pager and back-to-top control"
```

---

### Task 12: The shell — layout and pages

Wire everything together and drop `PageContainer` from `/help`.

**Files:**

- Rewrite: `src/app/help/layout.tsx`
- Rewrite: `src/app/help/[slug]/page.tsx`
- Modify: `src/app/help/page.tsx`
- Modify: `src/components/HelpGuide/HelpOverviewGrid.tsx`
- Modify: `src/components/HelpGuide/HelpOverviewGrid.test.tsx` (only if the column assertion breaks)

**Interfaces:**

- Consumes: everything from Tasks 1–11.
- Produces: no new exports. Both pages remain Server Components with `generateStaticParams` / `generateMetadata` intact.

- [ ] **Step 1: Rewrite the layout**

Replace `src/app/help/layout.tsx`:

```tsx
import "server-only";

import { Box } from "@mui/material";
import { getHelpNav, getHelpSearchIndex } from "@/lib/help-content";
import HelpSidebarNav from "@/components/HelpGuide/HelpSidebarNav";
import HelpMobileNav from "@/components/HelpGuide/HelpMobileNav";
import HelpScrollTop from "@/components/HelpGuide/HelpScrollTop";
import { HELP_RAIL_WIDTH } from "@/components/HelpGuide/constants";

// The one route that does not use PageContainer (D-185): /help is a
// documentation surface, not an app screen. The rail is fixed to the viewport's
// left edge and <main> offsets itself by exactly the rail's width.
export default async function HelpLayout({ children }: { children: React.ReactNode }) {
  const categories = getHelpNav();
  const searchIndex = getHelpSearchIndex();

  return (
    <>
      <HelpSidebarNav categories={categories} searchIndex={searchIndex} />
      <Box
        component="main"
        sx={{
          ml: { xs: 0, md: `${HELP_RAIL_WIDTH}px` },
          px: { xs: 2, md: 4 },
          py: { xs: 3, md: 5 },
        }}
      >
        <HelpMobileNav categories={categories} searchIndex={searchIndex} />
        {children}
      </Box>
      <HelpScrollTop />
    </>
  );
}
```

- [ ] **Step 2: Rewrite the group page**

Replace `src/app/help/[slug]/page.tsx`:

```tsx
import "server-only";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Box, Paper, Typography } from "@mui/material";
import { getLocale, getT } from "@/i18n/server";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { getAllGroups, getGroupBySlug, HELP_GROUP_ORDER } from "@/lib/help-content";
import { resolveLocale } from "@/utils/resolve-locale";
import ModernBreadcrumb from "@/components/ModernBreadcrumb";
import HelpMDXContent from "@/components/HelpGuide/HelpMDXContent";
import HelpTableOfContents from "@/components/HelpGuide/HelpTableOfContents";
import HelpTocDrawer from "@/components/HelpGuide/HelpTocDrawer";
import HelpPager from "@/components/HelpGuide/HelpPager";
import { HELP_BLOCK_MAX, HELP_CONTENT_MAX, HELP_TOC_WIDTH } from "@/components/HelpGuide/constants";
import { HEADER_HEIGHT } from "@/components/Header/visibility";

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

  const groups = getAllGroups();
  const index = HELP_GROUP_ORDER.indexOf(slug as (typeof HELP_GROUP_ORDER)[number]);
  const previous = index > 0 ? groups[index - 1] : undefined;
  const next = index >= 0 && index < groups.length - 1 ? groups[index + 1] : undefined;

  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: {
          xs: "1fr",
          lg: `minmax(0, ${HELP_CONTENT_MAX}px) ${HELP_TOC_WIDTH}px`,
        },
        gap: 4,
        alignItems: "start",
        maxWidth: HELP_BLOCK_MAX,
        mx: "auto",
      }}
    >
      <Paper
        variant="outlined"
        sx={{ minWidth: 0, p: { xs: 2.5, md: 5 }, borderRadius: 3, borderColor: "divider" }}
      >
        <ModernBreadcrumb
          items={[
            { label: t("common.home"), href: "/" },
            { label: t("help.title"), href: "/help" },
            { label: resolveLocale(group.title, locale) },
          ]}
          sx={{ mb: 2 }}
        />
        <Typography
          component="h1"
          sx={{
            fontFamily: "var(--font-display)",
            fontWeight: 800,
            fontSize: { xs: 26, md: 34 },
            mb: 1,
          }}
        >
          {resolveLocale(group.title, locale)}
        </Typography>
        <Typography sx={{ fontSize: 15, color: "text.secondary", mb: 3 }}>
          {resolveLocale(group.description, locale)}
        </Typography>

        <HelpTocDrawer />
        <HelpMDXContent content={group.content} />
        <HelpPager previous={previous} next={next} />
      </Paper>

      <Box
        sx={{
          display: { xs: "none", lg: "block" },
          position: "sticky",
          top: `${HEADER_HEIGHT + 24}px`,
        }}
      >
        <HelpTableOfContents />
      </Box>
    </Box>
  );
}
```

- [ ] **Step 3: Widen the overview page**

In `src/app/help/page.tsx`, wrap the existing `PageHeader` + `HelpOverviewGrid` in the shell's centered block. Replace the returned JSX:

```tsx
return (
  <Box sx={{ maxWidth: HELP_BLOCK_MAX, mx: "auto" }}>
    <PageHeader
      breadcrumbs={[{ label: t("common.home"), href: "/" }, { label: t("help.title") }]}
      title={t("help.title")}
      subtitle={t("help.subtitle")}
    />
    <HelpOverviewGrid groups={groups} />
  </Box>
);
```

Add the imports it needs:

```tsx
import { Box } from "@mui/material";
import { HELP_BLOCK_MAX } from "@/components/HelpGuide/constants";
```

- [ ] **Step 4: Give the overview grid a fourth column on wide screens**

In `src/components/HelpGuide/HelpOverviewGrid.tsx`, replace the `gridTemplateColumns` value:

```tsx
        gridTemplateColumns: {
          xs: "1fr",
          sm: "repeat(2, 1fr)",
          md: "repeat(3, 1fr)",
          xl: "repeat(4, 1fr)",
        },
```

- [ ] **Step 5: Run the full test suite**

Run: `npm test`
Expected: PASS. If `HelpOverviewGrid.test.tsx` asserts on the old column string, update that assertion to the new value — do not change the component to satisfy a stale test.

- [ ] **Step 6: Typecheck, lint and build**

```bash
npx tsc --noEmit -p tsconfig.json
npm run lint
npm run format
npm run build
```

Expected: all clean. The build must still emit `/help/[slug]` as static (`●` / `○` in the route table, never `ƒ`).

- [ ] **Step 7: Commit**

```bash
git add src/app/help src/components/HelpGuide/HelpOverviewGrid.tsx src/components/HelpGuide/HelpOverviewGrid.test.tsx
git commit -m "feat(help): full-bleed documentation shell for /help"
```

---

### Task 13: Verify in the browser, then record the decision

**Files:**

- Modify: `docs/learning-platform-redesign.md` (Decision Log)

- [ ] **Step 1: Run the app and look at it**

```bash
npm run dev
```

Open `http://localhost:3000/help/quiz` and check, at 1920px and at 390px:

1. The rail is docked to the left edge, scrolls on its own, and the **Quizzes** group is expanded showing its H2 sections.
2. Clicking a section link jumps to that heading — **no dead anchors** (this is the one thing most likely to be broken; it means `getHelpNav`'s slugs disagree with `rehype-slug`).
3. Scrolling highlights the current section in both the rail and the TOC.
4. Typing `ngan hang` (no diacritics, `vi` locale) in the search box surfaces "Ngân hàng câu hỏi"; Enter opens it.
5. Screenshots render large in the window frame, and click enlarges them.
6. Prev/next at the foot of the page goes to the neighbouring guides.
7. At 390px: the rail is a drawer behind the nav button, the TOC is a drawer behind the "Mục lục" button, and nothing scrolls sideways.
8. Toggle the language switch — nav sections, search results and content all follow the locale.

- [ ] **Step 2: Record the decision**

Append a `D-185` entry to the Decision Log in `docs/learning-platform-redesign.md`, matching the format of the entries around it:

```markdown
- **D-185 — Help guide gets a full-bleed documentation shell (2026-07-14).** `/help` is the
  one route that does not use `PageContainer`: the nav rail is fixed to the viewport's left
  edge under the header and the content column runs to 1120px with a 288px sticky TOC beside
  it, because a documentation surface is not an app screen. The rail now carries code-owned
  categories (`HELP_NAV_CATEGORIES`), each group's own H2 sections, and a
  diacritic-insensitive search over a build-time corpus — both parsed from the MDX in
  `src/lib/help-content.ts` (`getHelpNav` / `getHelpSearchIndex`), with anchors slugged by
  `github-slugger` so they match `rehype-slug`'s output exactly. `<Step>` screenshots moved
  from a 168px thumbnail to a full-width app-window frame with click-to-enlarge. Pages stay
  statically rendered.
```

- [ ] **Step 3: Commit**

```bash
git add docs/learning-platform-redesign.md
git commit -m "docs: record D-185 (full-bleed help guide shell) in the Decision Log"
```

---

## Self-review notes

- **Spec coverage:** shell (Task 12) · rail with categories + sections (Tasks 1, 7) · search (Tasks 2, 3, 6) · inline screenshots + window frame (Task 9) · nested TOC (Task 10) · pager + scroll-top (Task 11) · mobile drawers (Tasks 8, 10) · i18n (Task 4) · overview grid kept (Task 12) · Decision Log (Task 13). Every spec section maps to a task.
- **Anchor-drift risk** (the spec's top risk) is covered by the duplicate-suffix test in Task 1 Step 2 and by browser check #2 in Task 13.
- **Type consistency:** `HelpNavCategory` / `HelpNavGroup` / `HelpNavSection` / `HelpSearchEntry` (Tasks 1–2) are consumed unchanged by Tasks 3, 6, 7, 8, 11, 12. `HELP_RAIL_WIDTH` / `HELP_TOC_WIDTH` / `HELP_CONTENT_MAX` / `HELP_BLOCK_MAX` (Task 7) are consumed by Tasks 8, 10, 12.
- **Deleted behavior:** `HelpSidebarNav`'s `groups` prop and `HelpMobileNav`'s chip strip are gone; both now take `categories` + `searchIndex`. `Step`'s dashed image placeholder (and its `help-step-placeholder` test id) is gone. Task 12's build step catches any caller left behind.
