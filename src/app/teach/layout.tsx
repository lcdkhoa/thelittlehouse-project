import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { parseRailCookie, RAIL_COOKIE } from "@/components/AppShell/rail/rail-cookie";
import TeachShell from "@/components/AppShell/TeachShell";
import AuthGuard from "@/components/AuthGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Teacher area guard: only teacher/admin may author courses. Renders the area
 *  rail shell around the page (TeachShell, D-433). The active theme
 *  skin is applied app-wide at the root ThemeRegistry (D-181), so no per-area
 *  wrapper is needed here. */
export default async function TeachLayout({
  children,
  crumbs,
}: {
  children: ReactNode;
  crumbs: ReactNode;
}) {
  const store = await cookies();
  const initialRail = parseRailCookie(store.get(RAIL_COOKIE)?.value);

  return (
    <AuthGuard roles={["teacher", "admin"]}>
      <TeachShell crumbs={crumbs} initialRail={initialRail}>
        {children}
      </TeachShell>
    </AuthGuard>
  );
}
