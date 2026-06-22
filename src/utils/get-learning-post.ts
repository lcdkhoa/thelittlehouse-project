import "server-only";
import matter from "gray-matter";
import { prisma } from "@/lib/prisma";
import { getObjectText } from "@/utils/cloudflare-bucket";
export { resolveLocale } from "./resolve-locale";

const R2_FOLDER = "learning";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface LocalizedString {
  en: string;
  vi: string;
}

export interface LearningPost {
  id?: string;
  slug: string;
  /** Localized title — { en, vi } */
  title: LocalizedString | string;
  /** Localized excerpt — { en, vi } */
  excerpt: LocalizedString | string;
  date: string;
  /** Raw MDX content (includes both locale blocks) */
  content: string;
  tags?: string[];
  category?: string;
  coverImage?: string;
  author?: string;
  featured?: boolean;
  readTime?: number;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Parse a raw MDX string (frontmatter + body) into a LearningPost.
 * `resolvedId` is the matching DB row id, used when the frontmatter omits one.
 */
function parseRaw(raw: string, slug: string, resolvedId?: string): LearningPost | null {
  try {
    const { data, content } = matter(raw);
    if (!data.title || !data.date) return null;

    return {
      id: data.id ?? resolvedId ?? slug,
      slug,
      title: data.title as LocalizedString | string,
      excerpt: (data.excerpt ?? "") as LocalizedString | string,
      date: String(data.date),
      content,
      tags: Array.isArray(data.tags) ? data.tags : [],
      category: data.category ?? undefined,
      coverImage: data.coverImage ?? undefined,
      author: data.author ?? undefined,
      featured: data.featured ?? false,
      readTime: data.readTime ?? undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Resolve the raw MDX for a post from R2 (`learning/<id>.mdx`, the single source
 * of truth). Returns null when the object is missing.
 */
async function readRawContent(id?: string): Promise<string | null> {
  if (!id) return null;
  return getObjectText(`${R2_FOLDER}/${id}.mdx`).catch(() => null);
}

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Lists posts from the database (the source of truth for which posts exist).
 * Content is omitted here — callers that need the body use getPostBySlug.
 */
export async function getAllPosts(): Promise<LearningPost[]> {
  const rows = await prisma.learning
    .findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    })
    .catch(() => []);

  return rows
    .map((r) => ({
      id: r.id,
      slug: r.slug.startsWith("/learning/") ? r.slug.replace("/learning/", "") : r.slug,
      title: r.title,
      excerpt: r.excerpt,
      date: r.date,
      content: "",
      tags: r.tags,
      category: r.category ?? undefined,
      coverImage: r.coverImage,
      author: r.author ?? undefined,
      featured: r.featured,
      readTime: r.readTime ?? undefined,
    }))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

export async function getPostBySlug(slug: string): Promise<LearningPost | null> {
  const cleanSlug = slug.startsWith("/learning/") ? slug.replace("/learning/", "") : slug;

  const row = await prisma.learning
    .findUnique({ where: { slug: `/learning/${cleanSlug}` }, select: { id: true } })
    .catch(() => null);

  const raw = await readRawContent(row?.id);
  if (!raw) return null;

  return parseRaw(raw, cleanSlug, row?.id);
}
