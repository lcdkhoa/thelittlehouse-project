import type { MDXComponents } from "mdx/types";
import ArticleCallout from "./ArticleCallout";
import ArticleCodeBlock from "./ArticleCodeBlock";
import LearningImage from "./LearningImage";
import ArticleVideoPlayer from "@/components/MdxEditor/components/ArticleVideoPlayer";
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
} from "@/components/MdxEditor/components/MDXAlignments";

/**
 * MDX component map for the Learning live preview. Mirrors the renderers used by
 * the Learning detail page (MDXContent.tsx), but LocaleContent is a passthrough
 * so both locale blocks show in the editor.
 */
export const learningPreviewComponents: MDXComponents = {
  LocaleContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  BlogImage: LearningImage,
  VideoPlayer: ArticleVideoPlayer,
  Callout: ArticleCallout,
  AlignLeft,
  AlignCenter,
  AlignRight,
  pre: ArticleCodeBlock,
  h1: (props: React.HTMLAttributes<HTMLHeadingElement>) => <h1 className="article-h1" {...props} />,
  h2: (props: React.HTMLAttributes<HTMLHeadingElement>) => <h2 className="article-h2" {...props} />,
  h3: (props: React.HTMLAttributes<HTMLHeadingElement>) => <h3 className="article-h3" {...props} />,
  blockquote: (props: React.HTMLAttributes<HTMLQuoteElement>) => (
    <blockquote className="article-blockquote" {...props} />
  ),
  table: (props: React.HTMLAttributes<HTMLTableElement>) => (
    <div className="article-table-wrapper">
      <table className="article-table" {...props} />
    </div>
  ),
  code: (props: React.HTMLAttributes<HTMLElement>) => (
    <code className="article-inline-code" {...props} />
  ),
};
