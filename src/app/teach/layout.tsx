import AuthGuard from "@/components/AuthGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Teacher area guard: only teacher/admin may author courses. */
export default function TeachLayout({ children }: { children: React.ReactNode }) {
  return <AuthGuard roles={["teacher", "admin"]}>{children}</AuthGuard>;
}
