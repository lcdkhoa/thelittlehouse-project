import AuthGuard from "@/components/AuthGuard";
import TeachNav from "./components/TeachNav";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Teacher area guard: only teacher/admin may author courses. Renders the area
 *  sub-nav above the page (mirrors the admin console layout). The active theme
 *  skin is applied app-wide at the root ThemeRegistry (D-181), so no per-area
 *  wrapper is needed here. */
export default function TeachLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard roles={["teacher", "admin"]}>
      <TeachNav />
      {children}
    </AuthGuard>
  );
}
