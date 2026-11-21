import AuthGuard from "@/components/AuthGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The player requires a signed-in user (any role) — the parent /courses/[slug]
 * segment is the PUBLIC overview page (D-147), so the guard lives here.
 */
export default function LearnLayout({
  children,
}: {
  children: React.ReactNode;
  params?: Promise<{ slug: string }>;
}) {
  return <AuthGuard>{children}</AuthGuard>;
}
