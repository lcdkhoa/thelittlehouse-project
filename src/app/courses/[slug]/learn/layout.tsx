import { headers } from "next/headers";
import AuthGuard from "@/components/AuthGuard";
import { resolveShareGuest } from "@/lib/share-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The player requires a signed-in user (any role) — the parent /courses/[slug]
 * segment is the PUBLIC overview page (D-147), so the guard lives here.
 *
 * Exception (D-233): a shared-link guest is authorized by a valid `?share=`
 * token, not a session. Layouts receive no `searchParams`, so `AuthGuard`
 * (which builds its /login redirect from `x-pathname`) can't see the token and
 * would bounce the guest to sign-in — the bug that made "anyone with link"
 * links demand a login. We resolve the token here from the `x-pathname` header
 * the middleware sets, and when it is a VALID guest for this course we skip the
 * guard; the page loader re-resolves it and still enforces module gating. An
 * absent / invalid / rotated token falls through to `AuthGuard` (→ sign-in), so
 * this never widens access to a public course beyond a real share link.
 */
export default async function LearnLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const path = (await headers()).get("x-pathname") ?? "";
  const token = new URLSearchParams(path.split("?")[1] ?? "").get("share");
  if (token) {
    const { slug } = await params;
    if (await resolveShareGuest(slug, token)) return <>{children}</>;
  }
  return <AuthGuard>{children}</AuthGuard>;
}
