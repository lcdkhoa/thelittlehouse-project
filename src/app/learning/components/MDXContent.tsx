import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypeSlug from "rehype-slug";
import { MDXRemote } from "next-mdx-remote/rsc";
import ArticleCallout from "./ArticleCallout";
import ArticleCodeBlock from "./ArticleCodeBlock";
import LocaleContent from "./LocaleContent";
import LearningImage from "./LearningImage";
import ArticleVideoPlayer from "@/components/MdxEditor/components/ArticleVideoPlayer";
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
} from "@/components/MdxEditor/components/MDXAlignments";

// ─── Custom MDX Component Map ────────────────────────────────────────────────
const components = {
  // Locale switching
  LocaleContent,

  // Custom premium image component
  BlogImage: LearningImage,

  // Video player — <VideoPlayer url="..." title="..." caption="..." />
  VideoPlayer: ArticleVideoPlayer,

  // Text alignment wrappers — <AlignLeft>, <AlignCenter>, <AlignRight>
  AlignLeft,
  AlignCenter,
  AlignRight,

  // Callout blocks — <Callout type="tip">...</Callout>
  Callout: ArticleCallout,

  // Code — override <pre> from rehype
  pre: ArticleCodeBlock,

  // Headings — keep clean, rehype-slug already adds ids
  h1: (props: React.HTMLAttributes<HTMLHeadingElement>) => <h1 className="article-h1" {...props} />,
  h2: (props: React.HTMLAttributes<HTMLHeadingElement>) => <h2 className="article-h2" {...props} />,
  h3: (props: React.HTMLAttributes<HTMLHeadingElement>) => <h3 className="article-h3" {...props} />,

  // Blockquote
  blockquote: (props: React.HTMLAttributes<HTMLQuoteElement>) => (
    <blockquote className="article-blockquote" {...props} />
  ),

  // Table
  table: (props: React.HTMLAttributes<HTMLTableElement>) => (
    <div className="article-table-wrapper">
      <table className="article-table" {...props} />
    </div>
  ),

  // Inline code
  code: (props: React.HTMLAttributes<HTMLElement>) => (
    <code className="article-inline-code" {...props} />
  ),
};

// ─── MDX Options ─────────────────────────────────────────────────────────────
const mdxOptions = {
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
  },
};

// ─── Component ───────────────────────────────────────────────────────────────

interface MDXContentProps {
  content: string;
}

/**
 * Server Component — renders MDX content with rehype plugins and custom components.
 * No client-side serialize needed; Next.js App Router handles this natively.
 */
export default function MDXContent({ content }: MDXContentProps) {
  return (
    <div className="article-prose">
      <MDXRemote
        source={content}
        components={components}
        options={mdxOptions as Parameters<typeof MDXRemote>[0]["options"]}
      />
    </div>
  );
}
