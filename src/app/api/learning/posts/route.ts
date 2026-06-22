import { NextResponse } from "next/server";
import { getPostBySlug } from "@/utils/get-learning-post";
import { prisma } from "@/lib/prisma";

// ─── GET /api/learning/posts?id=xxxx ──────────────────────────────────────────
// Resolves the slug from the config ID, loads and parses the corresponding MDX file,
// and returns both raw content and metadata.
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Missing post ID" }, { status: 400 });
    }

    // 1. Find matching learning row in the database
    const configPost = await prisma.learning.findUnique({
      where: { id },
      select: { slug: true },
    });

    // 2. Resolve slug (e.g. "/learning/bio-rag" -> "bio-rag")
    let slug = id;
    if (configPost) {
      slug = configPost.slug.startsWith("/learning/")
        ? configPost.slug.replace("/learning/", "")
        : configPost.slug;
    }

    // 3. Read and parse the MDX file
    const post = await getPostBySlug(slug);

    if (!post) {
      return NextResponse.json({ error: "Article not found" }, { status: 404 });
    }

    // Safely extract string title/excerpt
    const titleStr = typeof post.title === "string" ? post.title : post.title.vi || post.title.en;

    const excerptStr =
      typeof post.excerpt === "string" ? post.excerpt : post.excerpt.vi || post.excerpt.en;

    return NextResponse.json({
      content: post.content,
      metadata: {
        title: titleStr,
        excerpt: excerptStr,
        date: post.date,
        author: post.author || "Dang Khoa",
        tags: post.tags || [],
        category: post.category || "",
        coverImage: post.coverImage || "",
        slug: slug, // Use the clean slug for the export filename
        readTime: post.readTime || 5,
        featured: post.featured || false,
      },
    });
  } catch (error) {
    console.error("[GET /api/learning/posts] Error fetching post:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
