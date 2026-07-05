export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * No blanket guard here (D-147): /courses/[slug] is the PUBLIC course overview.
 * The listing page guards itself inline and the player guards via
 * courses/[slug]/learn/layout.tsx.
 */
export default function CoursesLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
