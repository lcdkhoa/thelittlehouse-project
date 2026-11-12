import AuthGuard from "@/components/AuthGuard";
import AdminShell from "@/components/AppShell/AdminShell";
import { getAdminBadges } from "@/lib/admin-overview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function AdminShellWithBadges({ children }: { children: React.ReactNode }) {
  const badges = await getAdminBadges(new Date());
  return <AdminShell badges={badges}>{children}</AdminShell>;
}

/** Admin console guard: admin-only (see docs/auth.md §3). Renders AdminShell with 5-group rail. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard roles={["admin"]}>
      <AdminShellWithBadges>{children}</AdminShellWithBadges>
    </AuthGuard>
  );
}
