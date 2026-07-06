import AuthGuard from "@/components/AuthGuard";
import MyLearningNav from "./components/MyLearningNav";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The learner's home requires a signed-in user. Teachers are excluded (D-150:
 *  teachers author, they don't learn — they can never hold an enrollment, so
 *  this area would always render empty for them) and sent to `/teach` instead.
 *  Renders the area sub-nav above the page, mirroring the account/admin/teach
 *  console layout. */
export default function MyLearningLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard roles={["student", "admin"]} noAccessPath="/teach">
      <MyLearningNav />
      {children}
    </AuthGuard>
  );
}
