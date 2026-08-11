import "server-only";

import fs from "fs";
import path from "path";
import GithubSlugger from "github-slugger";
import type { LocalizedString } from "@/utils/resolve-locale";
import { resolveLocale } from "@/utils/resolve-locale";

export type HelpGroupStatus = "ready" | "comingSoon";
export type HelpTargetRole = "teacher" | "student";

export interface HelpGroupMeta {
  slug: string;
  title: LocalizedString;
  description: LocalizedString;
  status: HelpGroupStatus;
}

export interface HelpGroupContent extends HelpGroupMeta {
  /** Raw HTML body — already compiled, ready to render via dangerouslySetInnerHTML. */
  content: string;
}

/** Fixed display order for Teacher guides — mirrors `GROUP_ICONS` in `groupIcons.ts`. */
export const TEACHER_HELP_GROUP_ORDER = [
  "getStarted",
  "authoring",
  "quiz",
  "grading",
  "multimedia",
  "classroom",
  "certificates",
  "appearance",
  "billing",
  "backup",
] as const;

/** Fixed display order for Student guides — mirrors `GROUP_ICONS` in `groupIcons.ts`. */
export const STUDENT_HELP_GROUP_ORDER = [
  "studentGetStarted",
  "studentLearning",
  "studentQuizGrading",
  "studentClassroom",
  "studentCertificatesProfile",
] as const;

export const HELP_GROUP_ORDER = [
  ...TEACHER_HELP_GROUP_ORDER,
  ...STUDENT_HELP_GROUP_ORDER,
] as const;

const HELP_CONTENT_DIR = path.join(process.cwd(), "src/app/help/content");

function isRole(value?: string): value is HelpTargetRole {
  return value === "teacher" || value === "student";
}

function getGroupOrder(role: HelpTargetRole = "teacher"): readonly string[] {
  return role === "student" ? STUDENT_HELP_GROUP_ORDER : TEACHER_HELP_GROUP_ORDER;
}

function orderIndex(slug: string, role: HelpTargetRole = "teacher"): number {
  const order = getGroupOrder(role);
  const index = order.indexOf(slug);
  return index === -1 ? order.length : index;
}

function resolveFilePath(
  slug: string,
  role?: HelpTargetRole,
  contentDir: string = HELP_CONTENT_DIR,
): string | null {
  // .html takes priority; fall back to .mdx for backward compat during migration
  const exts = [".html", ".mdx"];

  for (const ext of exts) {
    const flatPath = path.join(contentDir, `${slug}${ext}`);
    if (fs.existsSync(flatPath)) return flatPath;

    if (role) {
      const rolePath = path.join(contentDir, role, `${slug}${ext}`);
      if (fs.existsSync(rolePath)) return rolePath;
    }

    const teacherPath = path.join(contentDir, "teacher", `${slug}${ext}`);
    if (fs.existsSync(teacherPath)) return teacherPath;

    const studentPath = path.join(contentDir, "student", `${slug}${ext}`);
    if (fs.existsSync(studentPath)) return studentPath;
  }

  return null;
}

/**
 * Parses the metadata comment block at the top of a `.html` help file.
 *
 * Expected format (the comment must be the first thing in the file):
 * ```html
 * <!-- meta
 * title-vi: Bắt đầu
 * title-en: Getting started
 * description-vi: Mở khóa học đầu tiên và mời học viên vào lớp.
 * description-en: Open your first course and invite students in.
 * status: ready
 * -->
 * ```
 */
function parseHtmlMeta(
  raw: string,
  slug: string,
): { title: LocalizedString; description: LocalizedString; status: HelpGroupStatus; body: string } {
  const metaMatch = raw.match(/^<!--\s*meta\s*\n([\s\S]*?)-->/);
  if (!metaMatch) {
    throw new Error(
      `help content "${slug}.html" is missing required <!-- meta ... --> comment block`,
    );
  }

  const metaBlock = metaMatch[1];

  function extractLine(key: string): string {
    const m = metaBlock.match(new RegExp(`^${key}:\\s*(.+)$`, "m"));
    return m ? m[1].trim() : "";
  }

  const titleVi = extractLine("title-vi");
  const titleEn = extractLine("title-en");
  const descVi = extractLine("description-vi");
  const descEn = extractLine("description-en");

  if (!titleVi || !titleEn || !descVi || !descEn) {
    throw new Error(
      `help content "${slug}.html" is missing required frontmatter (title-vi, title-en, description-vi, description-en)`,
    );
  }

  const statusRaw = extractLine("status");
  const status: HelpGroupStatus = statusRaw === "comingSoon" ? "comingSoon" : "ready";

  // Strip the meta comment, return the remaining HTML body
  const body = raw.slice(metaMatch[0].length).trimStart();

  return {
    title: { vi: titleVi, en: titleEn },
    description: { vi: descVi, en: descEn },
    status,
    body,
  };
}

/**
 * Parses a `.mdx` file using frontmatter YAML (legacy, for backward compat
 * during migration). Dynamically imports gray-matter only when needed.
 */
async function parseMdxFileLegacy(filePath: string, slug: string): Promise<HelpGroupContent> {
  const { default: matter } = await import("gray-matter");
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

function parseHelpFile(filePath: string, slug: string): HelpGroupContent {
  if (filePath.endsWith(".mdx")) {
    // Synchronous path for .mdx — gray-matter is still present during migration.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const matter = require("gray-matter") as typeof import("gray-matter");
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

  // .html path
  const raw = fs.readFileSync(filePath, "utf8");
  const { title, description, status, body } = parseHtmlMeta(raw, slug);
  return { slug, title, description, status, content: body };
}

export function getAllGroups(
  roleOrDir?: HelpTargetRole | string,
  dir?: string,
): HelpGroupMeta[] {
  const role: HelpTargetRole = isRole(roleOrDir) ? roleOrDir : "teacher";
  const contentDir =
    typeof roleOrDir === "string" && !isRole(roleOrDir) ? roleOrDir : (dir ?? HELP_CONTENT_DIR);

  if (contentDir !== HELP_CONTENT_DIR && fs.existsSync(contentDir)) {
    const files = fs
      .readdirSync(contentDir)
      .filter((file) => file.endsWith(".html") || file.endsWith(".mdx"));
    if (files.length > 0) {
      return files
        .map((file) =>
          parseHelpFile(
            path.join(contentDir, file),
            file.replace(/\.(html|mdx)$/, ""),
          ),
        )
        .sort((a, b) => orderIndex(a.slug, role) - orderIndex(b.slug, role))
        .map(({ content: _content, ...meta }) => meta);
    }
  }

  const targetOrder = getGroupOrder(role);
  const result: HelpGroupMeta[] = [];

  for (const slug of targetOrder) {
    const filePath = resolveFilePath(slug, role, contentDir);
    if (!filePath) continue;
    const { content: _content, ...meta } = parseHelpFile(filePath, slug);
    result.push(meta);
  }

  return result;
}

export function getGroupBySlug(
  slug: string,
  roleOrDir?: HelpTargetRole | string,
  dir?: string,
): HelpGroupContent | null {
  const role: HelpTargetRole = isRole(roleOrDir) ? roleOrDir : "teacher";
  const contentDir =
    typeof roleOrDir === "string" && !isRole(roleOrDir) ? roleOrDir : (dir ?? HELP_CONTENT_DIR);

  const filePath = resolveFilePath(slug, role, contentDir);
  if (!filePath) return null;
  return parseHelpFile(filePath, slug);
}

export type HelpNavCategoryId = "start" | "teach" | "advanced" | "account";

export interface HelpNavSection {
  /** Anchor id — matches the `id` attribute on the rendered `<h2>`. */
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

/** Code-owned grouping of Teacher topics. */
export const TEACHER_HELP_NAV_CATEGORIES = [
  { id: "start", groups: ["getStarted"] },
  { id: "teach", groups: ["authoring", "quiz", "grading", "multimedia", "classroom"] },
  { id: "advanced", groups: ["certificates", "appearance", "backup"] },
  { id: "account", groups: ["billing"] },
] as const satisfies ReadonlyArray<{ id: HelpNavCategoryId; groups: readonly string[] }>;

/** Code-owned grouping of Student topics. */
export const STUDENT_HELP_NAV_CATEGORIES = [
  { id: "start", groups: ["studentGetStarted"] },
  { id: "teach", groups: ["studentLearning", "studentQuizGrading", "studentClassroom"] },
  { id: "account", groups: ["studentCertificatesProfile"] },
] as const satisfies ReadonlyArray<{ id: HelpNavCategoryId; groups: readonly string[] }>;

export const HELP_NAV_CATEGORIES = TEACHER_HELP_NAV_CATEGORIES;

/**
 * Extracts H2 headings per locale section from HTML content.
 *
 * HTML content uses `data-locale="vi"` / `data-locale="en"` wrapper sections:
 * ```html
 * <section data-locale="vi">
 *   <h2 id="tao-khoa-hoc">Tạo khóa học</h2>
 * </section>
 * ```
 *
 * For legacy `.mdx` content (during migration), falls back to the old
 * `<LocaleContent locale="...">` / `## heading` parsing.
 */
export function extractSections(content: string): { en: HelpNavSection[]; vi: HelpNavSection[] } {
  const sections: { en: HelpNavSection[]; vi: HelpNavSection[] } = { en: [], vi: [] };

  // HTML path — look for <section data-locale="...">...</section>
  if (content.includes('data-locale=')) {
    const sectionRe = /<section[^>]+data-locale="(en|vi)"[^>]*>([\s\S]*?)<\/section>/gi;
    const h2Re = /<h2[^>]*\sid="([^"]+)"[^>]*>([\s\S]*?)<\/h2>/gi;
    const tagRe = /<[^>]+>/g;

    let sectionMatch: RegExpExecArray | null;
    while ((sectionMatch = sectionRe.exec(content)) !== null) {
      const locale = sectionMatch[1] as "en" | "vi";
      const sectionBody = sectionMatch[2];

      let h2Match: RegExpExecArray | null;
      h2Re.lastIndex = 0;
      while ((h2Match = h2Re.exec(sectionBody)) !== null) {
        const id = h2Match[1];
        const text = htmlToText(h2Match[2]);
        if (id && text) sections[locale].push({ id, text });
      }
    }
    return sections;
  }

  // Legacy MDX path — old `<LocaleContent>` + `## heading` format
  const slugger = new GithubSlugger();
  const LOCALE_OPEN = /^<LocaleContent\s+locale="(en|vi)"\s*>/;
  const LOCALE_CLOSE = /^<\/LocaleContent>/;
  const HEADING = /^(#{2,6})\s+(.+?)\s*$/;

  function stripInline(text: string): string {
    return text
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .trim();
  }

  let locale: "en" | "vi" | null = null;
  let inFence = false;

  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) { inFence = !inFence; continue; }
    if (inFence) continue;
    const open = LOCALE_OPEN.exec(trimmed);
    if (open) { locale = open[1] as "en" | "vi"; continue; }
    if (LOCALE_CLOSE.test(trimmed)) { locale = null; continue; }
    const heading = HEADING.exec(trimmed);
    if (!heading) continue;
    const text = stripInline(heading[2]);
    const id = slugger.slug(text);
    if (heading[1].length === 2 && locale) sections[locale].push({ id, text });
  }

  return sections;
}

/** The rail's data: categories → groups → the group's own H2 sections. */
export function getHelpNav(
  roleOrDir?: HelpTargetRole | string,
  dir?: string,
): HelpNavCategory[] {
  const role: HelpTargetRole = isRole(roleOrDir) ? roleOrDir : "teacher";
  const contentDir =
    typeof roleOrDir === "string" && !isRole(roleOrDir) ? roleOrDir : (dir ?? HELP_CONTENT_DIR);

  const bySlug = new Map<string, HelpNavGroup>();
  const targetOrder = getGroupOrder(role);
  const categories = role === "student" ? STUDENT_HELP_NAV_CATEGORIES : TEACHER_HELP_NAV_CATEGORIES;

  if (contentDir !== HELP_CONTENT_DIR && fs.existsSync(contentDir)) {
    const files = fs
      .readdirSync(contentDir)
      .filter((file) => file.endsWith(".html") || file.endsWith(".mdx"));
    for (const file of files) {
      const slug = file.replace(/\.(html|mdx)$/, "");
      const group = getGroupBySlug(slug, role, contentDir);
      if (!group) continue;
      const { content, ...meta } = group;
      bySlug.set(slug, { ...meta, sections: extractSections(content) });
    }
    return HELP_NAV_CATEGORIES.map((category) => ({
      id: category.id,
      groups: category.groups
        .map((slug) => bySlug.get(slug))
        .filter((group): group is HelpNavGroup => group !== undefined),
    })).filter((category) => category.groups.length > 0);
  }

  for (const slug of targetOrder) {
    const group = getGroupBySlug(slug, role, contentDir);
    if (!group) continue;
    const { content, ...meta } = group;
    bySlug.set(slug, { ...meta, sections: extractSections(content) });
  }

  return categories
    .map((category) => ({
      id: category.id,
      groups: category.groups
        .map((slug) => bySlug.get(slug))
        .filter((group): group is HelpNavGroup => group !== undefined),
    }))
    .filter((category) => category.groups.length > 0);
}

export interface HelpSearchEntry {
  locale: "en" | "vi";
  slug: string;
  sectionId: string;
  groupTitle: string;
  sectionTitle: string;
  /** Section body flattened to plain prose — HTML tags removed. */
  text: string;
}

/** Strips HTML tags and decodes common entities to plain text. */
function htmlToText(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+([.,;:!?)])/g, "$1") // collapse space before punctuation
    .replace(/\s+/g, " ")
    .trim();
}

/** Flat, build-time search corpus over every group's sections, both locales. */
export function getHelpSearchIndex(
  roleOrDir?: HelpTargetRole | string,
  dir?: string,
): HelpSearchEntry[] {
  const role: HelpTargetRole = isRole(roleOrDir) ? roleOrDir : "teacher";
  const contentDir =
    typeof roleOrDir === "string" && !isRole(roleOrDir) ? roleOrDir : (dir ?? HELP_CONTENT_DIR);
  const targetOrder =
    contentDir !== HELP_CONTENT_DIR && fs.existsSync(contentDir)
      ? fs
          .readdirSync(contentDir)
          .filter((f) => f.endsWith(".html") || f.endsWith(".mdx"))
          .map((f) => f.replace(/\.(html|mdx)$/, ""))
      : getGroupOrder(role);

  const entries: HelpSearchEntry[] = [];

  for (const slug of targetOrder) {
    const group = getGroupBySlug(slug, role, contentDir);
    if (!group) continue;

    const sections = extractSections(group.content);

    // HTML path — extract text from each locale section
    if (group.content.includes('data-locale=')) {
      const sectionRe = /<section[^>]+data-locale="(en|vi)"[^>]*>([\s\S]*?)<\/section>/gi;
      let sectionMatch: RegExpExecArray | null;

      while ((sectionMatch = sectionRe.exec(group.content)) !== null) {
        const locale = sectionMatch[1] as "en" | "vi";
        const sectionBody = sectionMatch[2];

        // Walk through the section body, splitting on <h2> boundaries.
        // We use a position-based scan (exec loop) instead of split() so that
        // capture groups never bleed into the surrounding text parts.
        const h2Re2 = /<h2[^>]*\sid="([^"]+)"[^>]*>([\s\S]*?)<\/h2>/gi;
        let lastIndex = 0;
        let currentSectionId: string | null = null;
        let currentTitle = "";
        let bodyParts: string[] = [];
        let h2MatchInner: RegExpExecArray | null;

        while ((h2MatchInner = h2Re2.exec(sectionBody)) !== null) {
          // Text between previous h2 (or start) and this h2 → body of current section
          if (currentSectionId) {
            const between = sectionBody.slice(lastIndex, h2MatchInner.index);
            const text = htmlToText(between);
            if (text) bodyParts.push(text);

            entries.push({
              locale,
              slug,
              sectionId: currentSectionId,
              groupTitle: resolveLocale(group.title, locale),
              sectionTitle: currentTitle,
              text: bodyParts.join(" ").trim(),
            });
          }

          currentSectionId = h2MatchInner[1];
          currentTitle = htmlToText(h2MatchInner[2]);
          bodyParts = [];
          lastIndex = h2MatchInner.index + h2MatchInner[0].length;
        }

        // Flush last section (text after the last h2)
        if (currentSectionId) {
          const tail = sectionBody.slice(lastIndex);
          const text = htmlToText(tail);
          if (text) bodyParts.push(text);
          entries.push({
            locale,
            slug,
            sectionId: currentSectionId,
            groupTitle: resolveLocale(group.title, locale),
            sectionTitle: currentTitle,
            text: bodyParts.join(" ").trim(),
          });
        }
      }
      continue;
    }

    // Legacy MDX path
    const STEP_TITLE = /title=(?:"([^"]*)"|'([^']*)')/;
    const JSX_STRING_LITERAL = /\{(['""])([\s\S]*?)\1\}/g;
    const HTML_ENTITY = /&(amp|lt|gt|quot|#39|nbsp);/g;
    const HTML_ENTITIES: Record<string, string> = {
      amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " ",
    };
    const LOCALE_OPEN = /^<LocaleContent\s+locale="(en|vi)"\s*>/;
    const LOCALE_CLOSE = /^<\/LocaleContent>/;
    const HEADING = /^(#{2,6})\s+(.+?)\s*$/;

    function stripInline(text: string): string {
      return text
        .replace(/`([^`]+)`/g, "$1")
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/\*([^*]+)\*/g, "$1")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .trim();
    }
    function decodeInlineEscapes(text: string): string {
      return text
        .replace(JSX_STRING_LITERAL, "$2")
        .replace(HTML_ENTITY, (match, name: string) => HTML_ENTITIES[name] ?? match);
    }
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

    const bodies = new Map<string, string[]>();
    let locale: "en" | "vi" | null = null;
    let sectionId: string | null = null;
    let inFence = false;
    const slugger = new GithubSlugger();

    for (const line of group.content.split("\n")) {
      const trimmed = line.trim();
      if (trimmed.startsWith("```")) { inFence = !inFence; continue; }
      if (inFence) continue;
      const open = LOCALE_OPEN.exec(trimmed);
      if (open) { locale = open[1] as "en" | "vi"; sectionId = null; continue; }
      if (LOCALE_CLOSE.test(trimmed)) { locale = null; sectionId = null; continue; }
      const heading = HEADING.exec(trimmed);
      if (heading) {
        const text = stripInline(heading[2]);
        const id = slugger.slug(text);
        if (heading[1].length === 2) {
          sectionId = locale ? id : null;
          if (sectionId) bodies.set(sectionId, []);
        } else if (sectionId) {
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
          text: (bodies.get(section.id) ?? []).join(" ").trim(),
        });
      }
    }
  }

  return entries;
}

// Unused export kept for unused import lint avoidance during migration
export { parseMdxFileLegacy };
