import { cookies } from "next/headers";
import type { ReactNode } from "react";
import LearnShell from "@/components/AppShell/LearnShell";
import { parseRailCookie, RAIL_COOKIE } from "@/components/AppShell/rail/rail-cookie";
import AuthGuard from "@/components/AuthGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The learner's home requires a signed-in user. Teachers are excluded (D-150:
 *  teachers author, they don't learn — they can never hold an enrollment, so
 *  this area would always render empty for them) and sent to `/teach` instead.
 *  Renders the area shell (LearnShell, D-433) around the page. */
export default async function MyLearningLayout({ children }: { children: ReactNode }) {
  const store = await cookies();
  const initialRail = parseRailCookie(store.get(RAIL_COOKIE)?.value);

  return (
    <AuthGuard roles={["student", "admin"]} noAccessPath="/teach">
      <LearnShell initialRail={initialRail}>{children}</LearnShell>
    </AuthGuard>
  );
}
