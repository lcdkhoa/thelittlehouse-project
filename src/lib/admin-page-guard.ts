import "server-only";
import { notFound } from "next/navigation";
import { getCurrentUser, type AuthUser } from "@/lib/auth";

/**
 * Server-side admin gate for individual admin pages.
 *
 * The admin layout wraps every page in an `AuthGuard roles={["admin"]}`, but
 * Next.js does not re-render layouts on client navigation (partial rendering):
 * a crafted RSC request can render only the page segment, skipping the layout
 * guard, so each server page re-checks admin itself (defence in depth).
 * `getCurrentUser` is `React.cache`d, so layout + page share one session lookup.
 */
export async function requireAdminPage(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") notFound();
  return user;
}

/**
 * Non-throwing admin check for `generateMetadata`. Metadata must never throw:
 * a `notFound()` there can race the layout `AuthGuard`'s redirect to /login,
 * so callers return `{}` instead. Never throws for a non-admin.
 */
export async function isAdminPageViewer(): Promise<boolean> {
  const user = await getCurrentUser();
  return user?.role === "admin";
}
