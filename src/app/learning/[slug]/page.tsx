import { Container } from "@mui/material";
import { Box } from "@mui/material";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { resolveLocale, getPostBySlug } from "@/utils/get-learning-post";
import ArticleContainer from "../components/ArticleContainer";
import ArticleHero from "../components/ArticleHero";
import BreadcrumbArticle from "../components/BreadcrumbArticle";
import MDXContent from "../components/MDXContent";
import TableOfContents from "../components/TableOfContents";

// Fully dynamic: content lives only in R2 (DB-driven), rendered per request.
export const dynamic = "force-dynamic";

interface LearningPostProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPostBySlug(slug);

  if (!post) return { title: "Not found" };

  const title = resolveLocale(post.title, "en");
  const description = resolveLocale(post.excerpt, "en");

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      ...(post.coverImage ? { images: [post.coverImage] } : {}),
    },
  };
}

export default async function LearningPostPage({ params }: LearningPostProps) {
  const { slug } = await params;
  const post = await getPostBySlug(slug);

  if (!post) return notFound();

  return (
    <>
      {/* ── Article Hero (full-width, outside max-width constraint) ── */}
      <Box
        sx={{
          px: { xs: 0, md: 3 },
          maxWidth: 1200,
          mx: "auto",
          pt: { xs: 0, md: 2 },
        }}
      >
        <ArticleHero post={post} />
      </Box>

      <Container maxWidth="lg" sx={{ maxWidth: "1200px !important" }}>
        {/* ── Breadcrumb ── */}
        <BreadcrumbArticle post={post} />

        {/* ── 2-column: article body + TOC sidebar ── */}
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "1fr",
              md: "1fr 280px",
            },
            gap: { xs: 0, md: 4 },
            alignItems: "start",
            pb: 8,
          }}
        >
          {/* ── Article body ── */}
          <ArticleContainer>
            <MDXContent content={post.content} />
          </ArticleContainer>

          {/* ── TOC Sidebar (hidden on mobile) ── */}
          <Box sx={{ display: { xs: "none", md: "block" } }}>
            <TableOfContents />
          </Box>
        </Box>
      </Container>
    </>
  );
}
