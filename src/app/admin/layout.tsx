import AuthGuard from "@/components/AuthGuard";
import AdminNav from "./components/AdminNav";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admin console guard: admin-only (see docs/auth.md §3). */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard roles={["admin"]}>
      <AdminNav />
      {children}
    </AuthGuard>
  );
}
