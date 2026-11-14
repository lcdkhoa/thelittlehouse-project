import AuthGuard from "@/components/AuthGuard";
import LearnShell from "@/components/AppShell/LearnShell";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The learner's home requires a signed-in user. Teachers are excluded (D-150:
 *  teachers author, they don't learn — they can never hold an enrollment, so
 *  this area would always render empty for them) and sent to `/teach` instead.
 *  Renders the area shell (LearnShell, D-433) around the page. */
export default function MyLearningLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard roles={["student", "admin"]} noAccessPath="/teach">
      <LearnShell>{children}</LearnShell>
    </AuthGuard>
  );
}
