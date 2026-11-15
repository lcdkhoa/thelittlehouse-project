import { cookies } from "next/headers";
import type { ReactNode } from "react";
import AdminShell from "@/components/AppShell/AdminShell";
import { parseRailCookie, RAIL_COOKIE } from "@/components/AppShell/rail/rail-cookie";
import AuthGuard from "@/components/AuthGuard";
import { getAdminBadges } from "@/lib/admin-overview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function AdminShellWithBadges({
  children,
  crumbs,
}: {
  children: ReactNode;
  crumbs: ReactNode;
}) {
  const store = await cookies();
  const initialRail = parseRailCookie(store.get(RAIL_COOKIE)?.value);

  let badges: { certificates: number; orders: number; health: number };
  try {
    badges = await getAdminBadges(new Date());
  } catch (err) {
    console.error("[admin] badges failed", err);
    badges = { certificates: 0, orders: 0, health: 0 };
  }
  return (
    <AdminShell badges={badges} crumbs={crumbs} initialRail={initialRail}>
      {children}
    </AdminShell>
  );
}

/** Admin console guard: admin-only (see docs/auth.md §3). Renders AdminShell with 5-group rail. */
export default function AdminLayout({
  children,
  crumbs,
}: {
  children: ReactNode;
  crumbs: ReactNode;
}) {
  return (
    <AuthGuard roles={["admin"]}>
      <AdminShellWithBadges crumbs={crumbs}>{children}</AdminShellWithBadges>
    </AuthGuard>
  );
}
