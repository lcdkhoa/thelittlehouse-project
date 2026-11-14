import AuthGuard from "@/components/AuthGuard";
import TeachShell from "@/components/AppShell/TeachShell";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Teacher area guard: only teacher/admin may author courses. Renders the area
 *  rail shell around the page (TeachShell, D-433). The active theme
 *  skin is applied app-wide at the root ThemeRegistry (D-181), so no per-area
 *  wrapper is needed here. */
export default function TeachLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard roles={["teacher", "admin"]}>
      <TeachShell>{children}</TeachShell>
    </AuthGuard>
  );
}
