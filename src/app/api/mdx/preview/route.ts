import { serialize } from "next-mdx-remote/serialize";
import { NextResponse } from "next/server";
import rehypeSlug from "rehype-slug";
import rehypeAutolinkHeadings from "rehype-autolink-headings";

export const runtime = "nodejs";

// ─── POST /api/mdx/preview ────────────────────────────────────────────────────
// Generic, type-agnostic MDX serializer for the editor live preview.
// Accepts { content: string } and returns { mdxSource } for <MDXRemote>.
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const content: string = body?.content ?? "";

    const mdxSource = await serialize(content, {
      mdxOptions: {
        rehypePlugins: [
          rehypeSlug,
          [
            rehypeAutolinkHeadings,
            {
              behavior: "wrap",
              properties: { className: ["article-heading-anchor"] },
            },
          ],
        ],
        development: process.env.NODE_ENV === "development",
      },
      parseFrontmatter: true,
    });

    return NextResponse.json({ mdxSource });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to serialize MDX";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
