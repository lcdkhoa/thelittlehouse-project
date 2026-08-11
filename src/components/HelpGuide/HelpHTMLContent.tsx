/**
 * Server Component — renders a pre-compiled HTML body for a help guide page.
 *
 * The HTML is produced from `.html` files in `src/app/help/content/`.
 * It is safe to inject via `dangerouslySetInnerHTML` because:
 *   - the files are committed to the repository (no user-supplied HTML)
 *   - they are read at build time / server render only
 *
 * Replaces the old `HelpMDXContent` (MDXRemote) after the MDX → HTML migration.
 */
interface HelpHTMLContentProps {
  content: string;
}

export default function HelpHTMLContent({ content }: HelpHTMLContentProps) {
  return (
    <div
      className="help-prose"
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: content }}
    />
  );
}
