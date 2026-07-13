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
