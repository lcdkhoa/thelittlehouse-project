import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypeSlug from "rehype-slug";
import { MDXRemote } from "next-mdx-remote/rsc";
import { helpMdxComponents } from "./mdx-components";

interface HelpMDXContentProps {
  content: string;
}

const mdxOptions = {
  mdxOptions: {
    rehypePlugins: [
      rehypeSlug,
      [
        rehypeAutolinkHeadings,
        { behavior: "wrap", properties: { className: ["help-heading-anchor"] } },
      ],
    ],
  },
};

/**
 * Server Component — compiles and renders one group's raw MDX body.
 *
 * `MDXRemote` is itself an async Server Component; it's awaited directly here
 * (rather than used as nested JSX) so the whole tree is fully resolved before
 * returning — nested unresolved async components can't be reconciled by a
 * client renderer (React Testing Library included).
 */
export default async function HelpMDXContent({ content }: HelpMDXContentProps) {
  const rendered = await MDXRemote({
    source: content,
    components: helpMdxComponents,
    options: mdxOptions as Parameters<typeof MDXRemote>[0]["options"],
  });

  return <div className="help-prose">{rendered}</div>;
}
