// ─── AuthGuard — server-side route protection ────────────────────────────────
// Authoritative gate for protected segments: it validates the Better Auth
// session on the server (not just a cookie), so a guarded page never renders or
// ships data to a signed-out visitor. Wrap a route's layout with it.
//
//   <AuthGuard>                      → any signed-in user
//   <AuthGuard roles={["teacher","admin"]}>  → role-restricted
//
// The middleware (src/proxy.ts) does a fast optimistic redirect for requests
// with no session cookie; this is the backstop that also catches expired/forged
// cookies and enforces roles. Keep both.
import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser, type Role } from "@/lib/auth";

interface AuthGuardProps {
  children: React.ReactNode;
  /** Allowed roles. Omit to allow any authenticated user. */
  roles?: Role[];
  /** Where to send a signed-out visitor (a `?next=` is appended). */
  signInPath?: string;
  /** Where to send a signed-in user who lacks the required role. */
  noAccessPath?: string;
}

export default async function AuthGuard({
  children,
  roles,
  signInPath = "/login",
  noAccessPath = "/courses",
}: AuthGuardProps) {
  const user = await getCurrentUser();

  if (!user) {
    const path = (await headers()).get("x-pathname");
    const next = path ? `?next=${encodeURIComponent(path)}` : "";
    redirect(`${signInPath}${next}`);
  }

  if (roles && !roles.includes(user.role)) {
    redirect(noAccessPath);
  }

  return <>{children}</>;
}
