import "server-only";

import fs from "fs";
import path from "path";
import GithubSlugger from "github-slugger";
import matter from "gray-matter";
import type { LocalizedString } from "@/utils/resolve-locale";
import { resolveLocale } from "@/utils/resolve-locale";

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

/**
 * JSX string-literal escape used to keep a literal brace out of MDX's JSX parser,
 * e.g. `{'{'}`/`{'}'}`, or more generally `{'x'}`/`{"x"}` — collapses to its quoted
 * contents.
 */
const JSX_STRING_LITERAL = /\{(['"])([\s\S]*?)\1\}/g;

/** HTML entities that show up in MDX-authored prose (e.g. `Backup &amp; Restore`). */
const HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  "#39": "'",
  nbsp: " ",
};
const HTML_ENTITY = /&(amp|lt|gt|quot|#39|nbsp);/g;

/**
 * HTML_ENTITY's capture group only matches the literal alternation
 * (amp|lt|gt|quot|#39|nbsp), which are exactly HTML_ENTITIES' keys, so the lookup
 * can never miss — the `match` fallback only guards the two getting out of sync.
 */
function entityToChar(match: string, name: string): string {
  /* v8 ignore next */
  return HTML_ENTITIES[name] ?? match;
}

/**
 * Un-escape JSX brace-string-literals, then decode HTML entities — in that order,
 * so a decoded `&#39;` can't retroactively be mistaken for a JSX string-literal
 * quote (which would only happen if entity-decoding ran first).
 */
function decodeInlineEscapes(text: string): string {
  return text.replace(JSX_STRING_LITERAL, "$2").replace(HTML_ENTITY, entityToChar);
}

/** One MDX line → the human-readable words on it (JSX and markdown stripped). */
function lineToText(line: string): string {
  const title = STEP_TITLE.exec(line);
  const withoutTags = decodeInlineEscapes(line.replace(/<[^>]*>/g, " "));
  const body = stripInline(withoutTags)
    .replace(/^#{1,6}\s*/, "")
    .replace(/^[-*]\s+/, "")
    .replace(/\s+/g, " ")
    .trim();

  const titleText = decodeInlineEscapes(title?.[1] ?? title?.[2] ?? "");
  return [titleText, body].filter(Boolean).join(" ").trim();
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
          // `text` (used only for the slug) must stay the raw stripInline output so the
          // id matches extractSections; the corpus body gets the decoded version.
          bodies.get(sectionId)?.push(decodeInlineEscapes(text));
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
          /* v8 ignore next -- `sections` (extractSections) and `bodies` (this loop) scan the
             same content, in the same order, with a fresh GithubSlugger each, so every section
             id here always has a matching `bodies` entry; `?? []` only guards the two scans
             ever falling out of sync. */
          text: (bodies.get(section.id) ?? []).join(" ").trim(),
        });
      }
    }
  }

  return entries;
}
