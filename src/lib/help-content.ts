import "server-only";

import fs from "fs";
import path from "path";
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
  const flatPath = path.join(contentDir, `${slug}.html`);
  if (fs.existsSync(flatPath)) return flatPath;

  if (role) {
    const rolePath = path.join(contentDir, role, `${slug}.html`);
    if (fs.existsSync(rolePath)) return rolePath;
  }

  const teacherPath = path.join(contentDir, "teacher", `${slug}.html`);
  if (fs.existsSync(teacherPath)) return teacherPath;

  const studentPath = path.join(contentDir, "student", `${slug}.html`);
  if (fs.existsSync(studentPath)) return studentPath;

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

function parseHelpFile(filePath: string, slug: string): HelpGroupContent {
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
      .filter((file) => file.endsWith(".html"));
    if (files.length > 0) {
      return files
        .map((file) =>
          parseHelpFile(
            path.join(contentDir, file),
            file.replace(/\.html$/, ""),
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
 * HTML files use `<section data-locale="vi|en">` wrapper elements:
 * ```html
 * <section data-locale="vi">
 *   <h2 id="tao-khoa-hoc">Tạo khóa học</h2>
 * </section>
 * ```
 */
export function extractSections(content: string): { en: HelpNavSection[]; vi: HelpNavSection[] } {
  const sections: { en: HelpNavSection[]; vi: HelpNavSection[] } = { en: [], vi: [] };

  const sectionRe = /<section[^>]+data-locale="(en|vi)"[^>]*>([\s\S]*?)<\/section>/gi;
  const h2Re = /<h2[^>]*\sid="([^"]+)"[^>]*>([\s\S]*?)<\/h2>/gi;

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
      .filter((file) => file.endsWith(".html"));
    for (const file of files) {
      const slug = file.replace(/\.html$/, "");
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
          .filter((f) => f.endsWith(".html"))
          .map((f) => f.replace(/\.html$/, ""))
      : getGroupOrder(role);

  const entries: HelpSearchEntry[] = [];

  for (const slug of targetOrder) {
    const group = getGroupBySlug(slug, role, contentDir);
    if (!group) continue;

    const sectionRe = /<section[^>]+data-locale="(en|vi)"[^>]*>([\s\S]*?)<\/section>/gi;
    let sectionMatch: RegExpExecArray | null;

    while ((sectionMatch = sectionRe.exec(group.content)) !== null) {
      const locale = sectionMatch[1] as "en" | "vi";
      const sectionBody = sectionMatch[2];

      // Walk through the section body, splitting on <h2> boundaries.
      // We use a position-based scan (exec loop) instead of split() so that
      // capture groups never bleed into the surrounding text parts.
      const h2Re = /<h2[^>]*\sid="([^"]+)"[^>]*>([\s\S]*?)<\/h2>/gi;
      let lastIndex = 0;
      let currentSectionId: string | null = null;
      let currentTitle = "";
      let bodyParts: string[] = [];
      let h2Match: RegExpExecArray | null;

      while ((h2Match = h2Re.exec(sectionBody)) !== null) {
        // Text between previous h2 (or start) and this h2 → body of current section
        if (currentSectionId) {
          const between = sectionBody.slice(lastIndex, h2Match.index);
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

        currentSectionId = h2Match[1];
        currentTitle = htmlToText(h2Match[2]);
        bodyParts = [];
        lastIndex = h2Match.index + h2Match[0].length;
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
  }

  return entries;
}
